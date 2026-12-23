// All state mutations. apply(state, action) mutates `state` in place and returns a message.
// Throws UserError on invalid input, or UserError with code 'CONFIRM' when force is required.
import { COMP_KEYS, defaultState, uid } from './defaults.js';
import { migrate } from './migrate.js';
import {
  UserError, validateResult, propagate, dependents, clearResult, gameById, compGames, isKO, computePlacements,
  buildGroupSchedule, drawBracket, buildBracketGames, groupStandings, compParticipants, KO_ORDER,
} from './logic.js';

const fail = (m) => { throw new UserError(m); };
const confirm = (m, force) => { if (!force) throw new UserError(m, 'CONFIRM'); };

function comp(state, key) {
  const c = state.competitions[key];
  if (!c) fail('תחרות לא קיימת');
  return c;
}
function game(state, id) {
  const g = gameById(state, id);
  if (!g) fail('משחק לא נמצא');
  return g;
}
const str = (v, max = 200) => String(v ?? '').slice(0, max).trim();
const isColor = (v) => /^#[0-9a-fA-F]{6}$/.test(v);
const isImage = (v) => v === null || (typeof v === 'string' && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/.test(v) && v.length < 3_000_000);

function unconfirmIfNeeded(state, key, force) {
  const c = state.competitions[key];
  if (c.placements?.confirmed) {
    confirm('הדירוג של תחרות זו כבר אושר. השינוי יבטל את אישור הדירוג (יידרש לאשר מחדש). להמשיך?', force);
    c.placements = { confirmed: false, first: null, second: null, third: [] };
  }
}

function teamHasGames(state, id) {
  return state.games.some((g) => g.a === id || g.b === id) ||
    state.competitions.tabletennis.players.some((p) => p.teamId === id && state.games.some((g) => g.a === p.id || g.b === p.id));
}

function validSide(state, key, id) {
  if (id === null || id === '' || id === undefined) return null;
  const c = state.competitions[key];
  if (c.type === 'individual') { if (!c.players.some((p) => p.id === id)) fail('שחקן לא קיים'); }
  else if (!state.teams.some((t) => t.id === id)) fail('קבוצה לא קיימת');
  return id;
}

const handlers = {
  // ----- settings -----
  'settings.update'(state, { patch }) {
    const s = state.settings;
    for (const k of ['schoolName', 'title', 'year', 'subtitle', 'eventDate', 'startTime']) if (k in patch) s[k] = str(patch[k]);
    if ('showCountdown' in patch) s.showCountdown = !!patch.showCountdown;
    for (const k of ['logo', 'banner']) if (k in patch) { if (!isImage(patch[k])) fail('קובץ תמונה לא תקין או גדול מדי'); s[k] = patch[k]; }
    if (patch.display) s.display = { rotateSeconds: Math.min(120, Math.max(5, Number(patch.display.rotateSeconds) || 15)), showOverall: patch.display.showOverall !== false };
    return 'ההגדרות נשמרו';
  },
  'scoring.update'(state, { patch }) {
    const s = state.settings;
    if (patch.placePoints) {
      const pp = {};
      for (const k of COMP_KEYS) {
        const src = patch.placePoints[k] || s.placePoints?.[k] || {};
        pp[k] = {};
        for (const f of ['first', 'second', 'third']) {
          const n = Number(src[f] ?? 0);
          if (!Number.isFinite(n) || n < 0) fail('ניקוד לא תקין');
          pp[k][f] = n;
        }
      }
      s.placePoints = pp;
    }
    if ('ttCount' in patch) s.ttCount = !!patch.ttCount;
    if ('ttCombine' in patch) s.ttCombine = !!patch.ttCombine;
    if (patch.overallTiebreakers) s.overallTiebreakers = patch.overallTiebreakers.filter((x) => ['firsts', 'seconds', 'thirds'].includes(x));
    if (patch.overallManualOrder) s.overallManualOrder = patch.overallManualOrder.filter((id) => state.teams.some((t) => t.id === id));
    return 'הגדרות הדירוג נשמרו';
  },

  // ----- teams -----
  'team.add'(state, { name, color }) {
    name = str(name, 40);
    if (!name) fail('יש להזין שם קבוצה');
    if (state.teams.some((t) => t.name === name)) fail('כבר קיימת קבוצה בשם זה');
    const t = { id: uid('t'), name, color: isColor(color) ? color : '#2563eb', icon: null, active: true };
    state.teams.push(t);
    for (const k of COMP_KEYS) { const c = state.competitions[k]; if (c.participants && !c.participantsConfirmed) c.participants.push(t.id); }
    return `הקבוצה ${name} נוספה`;
  },
  'team.update'(state, { id, patch }) {
    const t = state.teams.find((x) => x.id === id) || fail('קבוצה לא נמצאה');
    if ('name' in patch) {
      const n = str(patch.name, 40);
      if (!n) fail('שם קבוצה ריק');
      if (state.teams.some((x) => x.id !== id && x.name === n)) fail('כבר קיימת קבוצה בשם זה');
      t.name = n;
    }
    if ('color' in patch) { if (!isColor(patch.color)) fail('צבע לא תקין'); t.color = patch.color; }
    if ('icon' in patch) { if (!isImage(patch.icon)) fail('קובץ תמונה לא תקין'); t.icon = patch.icon; }
    if ('active' in patch) {
      if (!patch.active && teamHasGames(state, id)) fail('לקבוצה יש משחקים - לא ניתן להשבית. מחק/ערוך את המשחקים קודם');
      t.active = !!patch.active;
    }
    return 'הקבוצה עודכנה';
  },
  'team.delete'(state, { id }) {
    if (!state.teams.some((t) => t.id === id)) fail('קבוצה לא נמצאה');
    if (teamHasGames(state, id)) fail('לקבוצה (או לנציגיה בטניס שולחן) יש משחקים - יש למחוק את המשחקים קודם');
    state.teams = state.teams.filter((t) => t.id !== id);
    for (const k of COMP_KEYS) {
      const c = state.competitions[k];
      if (c.participants) c.participants = c.participants.filter((x) => x !== id);
      if (c.groups) c.groups.forEach((g) => (g.teamIds = g.teamIds.filter((x) => x !== id)));
    }
    const tt = state.competitions.tabletennis;
    tt.players = tt.players.filter((p) => p.teamId !== id);
    return 'הקבוצה נמחקה';
  },
  'team.merge'(state, { ids, name, color }) {
    if (!Array.isArray(ids) || ids.length < 2) fail('יש לבחור לפחות 2 כיתות לאיחוד');
    for (const id of ids) if (teamHasGames(state, id)) fail('לא ניתן לאחד כיתות שכבר יש להן משחקים');
    const src = ids.map((id) => state.teams.find((t) => t.id === id) || fail('קבוצה לא נמצאה'));
    name = str(name, 40) || src.map((t) => t.name).join('+');
    const keep = src[0];
    keep.name = name;
    if (isColor(color)) keep.color = color;
    const removed = new Set(ids.slice(1));
    state.teams = state.teams.filter((t) => !removed.has(t.id));
    for (const k of COMP_KEYS) {
      const c = state.competitions[k];
      if (c.participants) c.participants = c.participants.filter((x) => !removed.has(x));
      if (c.groups) c.groups.forEach((g) => (g.teamIds = g.teamIds.filter((x) => !removed.has(x))));
    }
    state.competitions.tabletennis.players.forEach((p) => { if (removed.has(p.teamId)) p.teamId = keep.id; });
    return `הכיתות אוחדו לקבוצה ${name}`;
  },

  // ----- competition config -----
  'comp.update'(state, { comp: key, patch, force }) {
    const c = comp(state, key);
    for (const k of ['name', 'audience', 'gameDuration', 'format', 'icon']) if (k in patch) c[k] = str(patch[k], 100);
    if ('rules' in patch) c.rules = str(patch.rules, 4000);
    if ('color' in patch) { if (!isColor(patch.color)) fail('צבע לא תקין'); c.color = patch.color; }
    if ('enabled' in patch) c.enabled = !!patch.enabled;
    if ('playersPerTeam' in patch) c.playersPerTeam = Math.max(1, Number(patch.playersPerTeam) || 1);
    const ruleChange = ['scoreMode', 'target', 'winBy2', 'allowDraws', 'requireScore', 'points', 'tiebreakers', 'qualification'].some((k) => k in patch);
    if (ruleChange && compGames(state, key).some((g) => g.status === 'done') && c.type === 'team') {
      confirm('כבר הוזנו תוצאות בתחרות זו. שינוי חוקי הניקוד יחושב מחדש על כל הטבלאות. להמשיך?', force);
    }
    if (c.type === 'team') {
      if ('scoreMode' in patch) c.scoreMode = patch.scoreMode === 'target' ? 'target' : 'free';
      if ('requireScore' in patch) c.requireScore = !!patch.requireScore;
      if ('allowDraws' in patch) c.allowDraws = !!patch.allowDraws;
      if (patch.points) for (const k of ['win', 'draw', 'loss']) { const n = Number(patch.points[k]); if (!Number.isFinite(n)) fail('ניקוד לא תקין'); c.points[k] = n; }
      if (patch.tiebreakers) c.tiebreakers = patch.tiebreakers.filter((x) => ['points', 'wins', 'h2h', 'diff', 'scored', 'manual'].includes(x));
      if (patch.qualification) c.qualification.perGroup = Math.max(1, Number(patch.qualification.perGroup) || 2);
    }
    if ('target' in patch) { const n = Number(patch.target); if (!Number.isInteger(n) || n < 1) fail('יעד נקודות לא תקין'); c.target = n; }
    if ('winBy2' in patch && key !== 'tabletennis') c.winBy2 = !!patch.winBy2;
    if ('thirdPlace' in patch) {
      const v = patch.thirdPlace === 'shared' ? 'shared' : 'match';
      if (v !== c.thirdPlace) {
        const third = compGames(state, key).find((g) => g.stage === 'third');
        if (v === 'shared' && third) {
          if (third.status === 'done') confirm('משחק המקום ה-3 כבר שוחק. מעבר ל"מקום 3 משותף" ימחק אותו. להמשיך?', force);
          state.games = state.games.filter((g) => g !== third);
        }
        if (v === 'match' && !third) {
          const semis = compGames(state, key).filter((g) => g.stage === 'sf').sort((a, b) => a.slot - b.slot);
          if (semis.length === 2) state.games.push(newGame(key, 'third', { slot: 0, src: { a: { g: semis[0].id, take: 'loser' }, b: { g: semis[1].id, take: 'loser' } } }));
        }
        unconfirmIfNeeded(state, key, force);
        c.thirdPlace = v;
        propagate(state, key);
      }
    }
    return 'הגדרות התחרות נשמרו';
  },
  'comp.setManualTiebreak'(state, { comp: key, groupId, order }) {
    const c = comp(state, key);
    c.manualTiebreak = { ...(c.manualTiebreak || {}), [groupId]: order };
    if (!c.tiebreakers.includes('manual')) c.tiebreakers.push('manual');
    return 'הכרעת המנהל נשמרה';
  },

  // ----- groups workflow -----
  'comp.setParticipants'(state, { comp: key, teamIds, confirmed }) {
    const c = comp(state, key);
    if (c.groupsConfirmed) fail('הבתים כבר אושרו - יש לבטל את אישור הבתים לפני שינוי משתתפים');
    const ids = teamIds.filter((id) => state.teams.some((t) => t.id === id));
    if (confirmed && ids.length < 2) fail('נדרשות לפחות 2 קבוצות');
    c.participants = ids;
    c.participantsConfirmed = !!confirmed;
    const set = new Set(ids);
    c.groups.forEach((g) => (g.teamIds = g.teamIds.filter((x) => set.has(x))));
    return confirmed ? 'המשתתפים אושרו' : 'המשתתפים נשמרו';
  },
  'comp.setGroups'(state, { comp: key, groups }) {
    const c = comp(state, key);
    if (c.groupsConfirmed) fail('הבתים כבר אושרו - בטל אישור כדי לערוך');
    const parts = new Set(compParticipants(state, key));
    const seen = new Set();
    c.groups = groups.map((g) => ({
      id: g.id || uid('grp'),
      name: str(g.name, 30) || 'בית',
      teamIds: (g.teamIds || []).filter((id) => { if (!parts.has(id) || seen.has(id)) return false; seen.add(id); return true; }),
    }));
    return 'הבתים נשמרו (טרם אושרו)';
  },
  'comp.confirmGroups'(state, { comp: key }) {
    const c = comp(state, key);
    if (!c.participantsConfirmed) fail('יש לאשר קודם את רשימת המשתתפים');
    const parts = compParticipants(state, key);
    const assigned = c.groups.flatMap((g) => g.teamIds);
    const missing = parts.filter((id) => !assigned.includes(id));
    if (missing.length) fail(`יש קבוצות שלא שובצו לבית: ${missing.map((id) => state.teams.find((t) => t.id === id)?.name).join(', ')}`);
    if (c.groups.length < 1) fail('יש ליצור לפחות בית אחד');
    if (c.groups.some((g) => g.teamIds.length < 2)) fail('בכל בית צריכות להיות לפחות 2 קבוצות');
    c.groupsConfirmed = true;
    return 'חלוקת הבתים אושרה';
  },
  'comp.unconfirmGroups'(state, { comp: key, force }) {
    const c = comp(state, key);
    const gg = compGames(state, key).filter((g) => g.stage === 'group');
    if (gg.some((g) => g.status === 'done')) fail('כבר הוזנו תוצאות בשלב הבתים - לא ניתן לשנות את הבתים. אפס את התוצאות קודם');
    if (gg.length) confirm(`ביטול האישור ימחק את ${gg.length} משחקי שלב הבתים שנוצרו. להמשיך?`, force);
    state.games = state.games.filter((g) => !(g.comp === key && g.stage === 'group'));
    c.groupsConfirmed = false;
    c.schedulePublished = false;
    return 'אישור הבתים בוטל';
  },
  'comp.generateSchedule'(state, { comp: key, startTime, interval, locations, force }) {
    const c = comp(state, key);
    if (!c.groupsConfirmed) fail('יש לאשר את חלוקת הבתים לפני יצירת לוח משחקים');
    const existing = compGames(state, key).filter((g) => g.stage === 'group');
    if (existing.some((g) => g.status === 'done' || g.status === 'live')) fail('כבר יש תוצאות בשלב הבתים - לא ניתן ליצור לוח מחדש. ערוך משחקים ידנית');
    if (existing.length) confirm(`לוח המשחקים הקיים (${existing.length} משחקים) יוחלף. להמשיך?`, force);
    state.games = state.games.filter((g) => !(g.comp === key && g.stage === 'group'));
    const locs = (Array.isArray(locations) ? locations : String(locations || '').split(',')).map((x) => str(x, 40)).filter(Boolean);
    const sched = buildGroupSchedule(c.groups, { startTime: str(startTime, 5), interval: Math.max(1, Number(interval) || 15), locations: locs });
    sched.forEach((s, i) => state.games.push(newGame(key, 'group', { ...s, order: i })));
    c.schedulePublished = false;
    return `נוצרו ${sched.length} משחקים בשלב הבתים (טרם פורסמו)`;
  },
  'comp.publishSchedule'(state, { comp: key, published }) {
    const c = comp(state, key);
    if (published && !compGames(state, key).some((g) => g.stage === 'group')) fail('אין משחקים לפרסום');
    c.schedulePublished = !!published;
    return published ? 'לוח המשחקים פורסם לציבור' : 'לוח המשחקים הוסתר מהציבור';
  },

  // ----- games -----
  'game.add'(state, { comp: key, stage, groupId, a, b, time, location }) {
    const c = comp(state, key);
    if (c.type === 'individual') fail('משחקי טניס שולחן נוצרים מתוך ההגרלה');
    if (!['group', 'sf', 'final', 'third'].includes(stage)) fail('שלב לא תקין');
    a = validSide(state, key, a); b = validSide(state, key, b);
    if (stage === 'group') {
      if (!a || !b) fail('יש לבחור שתי קבוצות');
      const grp = c.groups.find((g) => g.id === groupId) || fail('יש לבחור בית');
      if (!grp.teamIds.includes(a) || !grp.teamIds.includes(b)) fail('שתי הקבוצות חייבות להיות באותו בית');
    }
    if (a && a === b) fail('קבוצה לא יכולה לשחק נגד עצמה');
    if (stage !== 'group') {
      const same = compGames(state, key).filter((g) => g.stage === stage);
      const max = stage === 'sf' ? 2 : 1;
      if (same.length >= max) fail(`כבר קיימים משחקי ${stage === 'sf' ? 'חצי גמר' : stage === 'final' ? 'גמר' : 'מקום 3'} - ערוך אותם`);
    }
    const order = Math.max(-1, ...compGames(state, key).map((g) => g.order ?? 0)) + 1;
    const slot = compGames(state, key).filter((g) => g.stage === stage).length;
    state.games.push(newGame(key, stage, { groupId: stage === 'group' ? groupId : null, a, b, time: str(time, 5), location: str(location, 40), order, slot }));
    return 'המשחק נוסף';
  },
  'game.update'(state, { id, patch, force }) {
    const g = game(state, id);
    const c = comp(state, g.comp);
    if ('time' in patch) g.time = str(patch.time, 5);
    if ('location' in patch) g.location = str(patch.location, 40);
    if ('a' in patch || 'b' in patch) {
      if (c.type === 'individual' && c.bracket?.status === 'locked') fail('ההגרלה נעולה - בטל נעילה כדי לערוך משתתפים');
      if (g.status === 'done' || g.status === 'live') fail('לא ניתן להחליף משתתפים במשחק שכבר התחיל/הסתיים - אפס את המשחק קודם');
      if (g.src && !force) fail('משתתפי משחק זה נקבעים אוטומטית לפי תוצאות קודמות');
      const a = 'a' in patch ? validSide(state, g.comp, patch.a) : g.a;
      const b = 'b' in patch ? validSide(state, g.comp, patch.b) : g.b;
      if (a && a === b) fail('משתתף לא יכול לשחק נגד עצמו');
      if (g.stage === 'group') {
        const grp = c.groups.find((x) => x.id === g.groupId);
        if (grp && ((a && !grp.teamIds.includes(a)) || (b && !grp.teamIds.includes(b)))) fail('הקבוצות חייבות להיות מאותו בית');
        if (!a || !b) fail('יש לבחור שתי קבוצות');
      }
      g.a = a; g.b = b;
    }
    return 'המשחק עודכן';
  },
  'game.move'(state, { id, dir }) {
    const g = game(state, id);
    const list = compGames(state, g.comp).filter((x) => x.stage === 'group').sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
    list.forEach((x, i) => (x.order = i));
    const i = list.indexOf(g), j = i + (dir === 'up' ? -1 : 1);
    if (j < 0 || j >= list.length) return 'אין שינוי';
    [list[i].order, list[j].order] = [list[j].order, list[i].order];
    // swap times too, so slots stay in chronological order
    [list[i].time, list[j].time] = [list[j].time, list[i].time];
    return 'הסדר עודכן';
  },
  'game.delete'(state, { id, force }) {
    const g = game(state, id);
    const c = comp(state, g.comp);
    if (c.type === 'individual') fail('לא ניתן למחוק משחק בודד מהגרלה - אפס את הטורניר');
    if (dependents(state, id).length) fail('משחק זה מזין משחקים אחרים (גמר/מקום 3). אפס את שלב הנוקאאוט במקום');
    if (g.status === 'done') confirm('המשחק כבר הסתיים ותוצאתו תימחק. למחוק?', force);
    if (g.status === 'done' && isKO(g)) unconfirmIfNeeded(state, g.comp, true);
    state.games = state.games.filter((x) => x !== g);
    return 'המשחק נמחק';
  },
  'game.result'(state, { id, scoreA, scoreB, winner, live, force }) {
    const g = game(state, id);
    const c = comp(state, g.comp);
    if (g.status === 'bye') fail('זהו משחק עלייה ללא יריב (BYE)');
    if (c.type === 'individual' && c.bracket?.status !== 'locked') fail('יש לאשר ולנעול את ההגרלה לפני הזנת תוצאות');
    if (g.stage === 'group' && !c.groupsConfirmed) fail('יש לאשר את הבתים קודם');
    if (live) {
      if (!g.a || !g.b) fail('יש לקבוע את שני המשתתפים');
      if (g.status === 'done') confirm('המשחק כבר מסומן כמסתיים. להחזיר אותו למצב "משוחק עכשיו"?', force);
      const deps = dependents(state, id).filter((d) => d.status === 'done' || d.status === 'live');
      if (g.status === 'done' && deps.length) fail('המשחק הבא כבר התחיל/הסתיים - אפס אותו קודם');
      if (g.status === 'done') unconfirmIfNeeded(state, g.comp, force);
      const n = (v) => (v === '' || v === null || v === undefined ? null : Math.max(0, parseInt(v, 10) || 0));
      g.scoreA = n(scoreA); g.scoreB = n(scoreB); g.winner = null; g.status = 'live';
      propagate(state, g.comp);
      return 'המשחק סומן כמשוחק עכשיו';
    }
    const r = validateResult(c, g, { scoreA, scoreB, winner });
    const wasDone = g.status === 'done';
    const oldWinner = wasDone ? g.winner : null;
    if (wasDone && (r.scoreA !== g.scoreA || r.scoreB !== g.scoreB || r.winner !== g.winner)) {
      if (!force) throw new UserError('לתוצאה זו כבר הוזנה תוצאה סופית. לעדכן אותה?', 'CONFIRM');
    }
    if (wasDone && isKO(g) && oldWinner !== r.winner) {
      const deps = dependents(state, id).filter((d) => d.status === 'done' || d.status === 'live');
      if (deps.length) confirm(`שינוי המנצח ישפיע על ${deps.length} משחקים שכבר שוחקו בהמשך - התוצאות שלהם יאופסו. להמשיך?`, force);
    }
    if (isKO(g) || wasDone) unconfirmIfNeeded(state, g.comp, force);
    Object.assign(g, r, { status: 'done' });
    propagate(state, g.comp);
    return 'התוצאה נשמרה';
  },
  'game.reset'(state, { id, force }) {
    const g = game(state, id);
    if (g.status === 'bye') fail('לא ניתן לאפס משחק BYE');
    if (g.status === 'scheduled') return 'המשחק כבר מאופס';
    const deps = dependents(state, id).filter((d) => d.status === 'done' || d.status === 'live');
    confirm(deps.length ? `איפוס המשחק יאפס גם ${deps.length} משחקים שתלויים בו. להמשיך?` : 'לאפס את תוצאת המשחק?', force);
    unconfirmIfNeeded(state, g.comp, true);
    clearResult(g);
    propagate(state, g.comp);
    return 'המשחק אופס';
  },

  // ----- knockout (team comps) -----
  'ko.createFromGroups'(state, { comp: key, force }) {
    const c = comp(state, key);
    if (c.type !== 'team') fail('לא רלוונטי לתחרות זו');
    if (compGames(state, key).some(isKO)) fail('שלב הנוקאאוט כבר נוצר - אפס אותו כדי ליצור מחדש');
    if (!c.groups.length) fail('אין בתים');
    const st = c.groups.map((g) => ({ g, s: groupStandings(state, key, g) }));
    if (st.some((x) => !x.s.complete)) confirm('לא כל משחקי שלב הבתים הסתיימו. ליצור חצי גמר לפי המצב הנוכחי?', force);
    if (st.some((x) => x.s.rows.slice(0, 3).some((r) => r.tied))) confirm('יש שוויון לא מוכרע בטבלה. מומלץ להגדיר הכרעת מנהל. להמשיך בכל זאת?', force);
    let pairs;
    if (c.groups.length === 2) {
      const [A, B] = st.map((x) => x.s.rows.map((r) => r.teamId));
      if (A.length < 2 || B.length < 2) fail('בכל בית צריכות להיות לפחות 2 קבוצות');
      pairs = [[A[0], B[1]], [B[0], A[1]]];
    } else if (c.groups.length === 1) {
      const A = st[0].s.rows.map((r) => r.teamId);
      if (A.length < 4) fail('נדרשות 4 קבוצות לחצי גמר');
      pairs = [[A[0], A[3]], [A[1], A[2]]];
    } else fail('יצירה אוטומטית נתמכת עבור 1 או 2 בתים. צור משחקי חצי גמר ידנית');
    buildBracketGames(key, 4, pairs, { thirdPlace: c.thirdPlace }).forEach((g) => state.games.push(g));
    propagate(state, key);
    return 'נוצרו משחקי חצי הגמר, הגמר' + (c.thirdPlace === 'match' ? ' והמשחק על המקום ה-3' : '');
  },
  'ko.createEmpty'(state, { comp: key }) {
    const c = comp(state, key);
    if (c.type !== 'team') fail('לא רלוונטי');
    if (compGames(state, key).some(isKO)) fail('שלב הנוקאאוט כבר קיים');
    buildBracketGames(key, 4, [[null, null], [null, null]], { thirdPlace: c.thirdPlace }).forEach((g) => { if (g.stage === 'sf') { g.status = 'scheduled'; g.winner = null; } state.games.push(g); });
    return 'נוצר שלד נוקאאוט ריק - בחר משתתפים לחצי הגמר';
  },
  'ko.reset'(state, { comp: key, force }) {
    const c = comp(state, key);
    if (c.type !== 'team') fail('לא רלוונטי');
    const ko = compGames(state, key).filter(isKO);
    if (!ko.length) return 'אין שלב נוקאאוט';
    confirm('כל משחקי חצי הגמר, הגמר והמקום ה-3 (כולל תוצאות) יימחקו. תוצאות שלב הבתים לא ייפגעו. להמשיך?', force);
    state.games = state.games.filter((g) => !ko.includes(g));
    c.placements = { confirmed: false, first: null, second: null, third: [] };
    return 'שלב הנוקאאוט אופס';
  },

  // ----- placements -----
  'placements.confirm'(state, { comp: key }) {
    const c = comp(state, key);
    const p = computePlacements(state, key);
    if (!p.complete) fail('לא ניתן לאשר: ' + p.missing.join(', '));
    c.placements = { confirmed: true, first: p.first, second: p.second, third: p.third, confirmedAt: new Date().toISOString() };
    return `הדירוג ב${c.name} אושר ופורסם! 🏆`;
  },
  'placements.unconfirm'(state, { comp: key }) {
    const c = comp(state, key);
    c.placements = { confirmed: false, first: null, second: null, third: [] };
    return 'אישור הדירוג בוטל';
  },

  // ----- table tennis -----
  'tt.addPlayer'(state, { name, teamId, number, photo }) {
    const c = state.competitions.tabletennis;
    name = str(name, 60);
    if (!name) fail('יש להזין שם שחקן');
    if (!state.teams.some((t) => t.id === teamId)) fail('יש לבחור כיתה');
    if (c.bracket) fail('ההגרלה כבר בוצעה - אפס את ההגרלה כדי להוסיף שחקנים, או השתמש ב"החלפת שחקן"');
    const n = c.players.filter((p) => p.teamId === teamId && p.active !== false).length;
    if (n >= c.repsPerTeam) fail(`לכל כיתה מותרים ${c.repsPerTeam} נציגים בלבד`);
    if (photo !== undefined && !isImage(photo)) fail('קובץ תמונה לא תקין');
    c.players.push({ id: uid('p'), name, teamId, number: str(number, 10), photo: photo || null, active: true });
    return `${name} נרשם/ה`;
  },
  'tt.updatePlayer'(state, { id, patch }) {
    const c = state.competitions.tabletennis;
    const p = c.players.find((x) => x.id === id) || fail('שחקן לא נמצא');
    if ('name' in patch) { const n = str(patch.name, 60); if (!n) fail('שם ריק'); p.name = n; }
    if ('number' in patch) p.number = str(patch.number, 10);
    if ('photo' in patch) { if (!isImage(patch.photo)) fail('קובץ תמונה לא תקין'); p.photo = patch.photo; }
    if ('teamId' in patch && patch.teamId !== p.teamId) {
      if (c.bracket) fail('לא ניתן לשנות כיתה לאחר ההגרלה - אפס את ההגרלה');
      if (!state.teams.some((t) => t.id === patch.teamId)) fail('כיתה לא קיימת');
      if (c.players.filter((x) => x.teamId === patch.teamId && x.active !== false).length >= c.repsPerTeam) fail(`לכיתה זו כבר יש ${c.repsPerTeam} נציגים`);
      p.teamId = patch.teamId;
    }
    if ('active' in patch) {
      if (c.bracket) fail('לא ניתן לשנות השתתפות לאחר ההגרלה');
      if (patch.active && c.players.filter((x) => x.teamId === p.teamId && x.active !== false && x.id !== p.id).length >= c.repsPerTeam) fail('לכיתה כבר יש מספיק נציגים פעילים');
      p.active = !!patch.active;
    }
    return 'פרטי השחקן עודכנו';
  },
  'tt.replacePlayer'(state, { id, name, number }) {
    // replace a player in place (same slot) - only before the player has played
    const c = state.competitions.tabletennis;
    const p = c.players.find((x) => x.id === id) || fail('שחקן לא נמצא');
    if (state.games.some((g) => g.comp === 'tabletennis' && (g.a === id || g.b === id) && g.status === 'done')) fail('השחקן כבר שיחק - לא ניתן להחליפו');
    const n = str(name, 60);
    if (!n) fail('יש להזין שם');
    p.name = n; p.number = str(number, 10); p.photo = null;
    return 'השחקן הוחלף';
  },
  'tt.deletePlayer'(state, { id }) {
    const c = state.competitions.tabletennis;
    if (c.bracket) fail('לא ניתן למחוק שחקן לאחר ההגרלה - אפס את ההגרלה');
    c.players = c.players.filter((p) => p.id !== id);
    return 'השחקן הוסר';
  },
  'tt.generate'(state, { force }) {
    const c = state.competitions.tabletennis;
    if (c.bracket?.status === 'locked') fail('ההגרלה נעולה. בטל נעילה כדי להגריל מחדש');
    const players = c.players.filter((p) => p.active !== false && state.teams.some((t) => t.id === p.teamId && t.active));
    if (players.length < 2) fail('נדרשים לפחות 2 שחקנים');
    if (c.bracket) confirm('להגריל מחדש? ההגרלה הנוכחית תוחלף', force);
    const { size, byes, pairs } = drawBracket(players);
    state.games = state.games.filter((g) => g.comp !== 'tabletennis');
    buildBracketGames('tabletennis', size, pairs, { thirdPlace: c.thirdPlace }).forEach((g) => state.games.push(g));
    propagate(state, 'tabletennis');
    c.bracket = { status: 'draft', size, byes, players: players.length, createdAt: new Date().toISOString() };
    c.placements = { confirmed: false, first: null, second: null, third: [] };
    return `בוצעה הגרלה: ${players.length} שחקנים, טבלת ${size}${byes ? `, ${byes} עליות ללא משחק (BYE)` : ''}. בדוק ואשר`;
  },
  'tt.swap'(state, { a, b }) {
    // swap two players' positions in the first round (draft only)
    const c = state.competitions.tabletennis;
    if (c.bracket?.status !== 'draft') fail('ניתן להחליף מיקומים רק בטיוטת הגרלה');
    const r1 = state.games.filter((g) => g.comp === 'tabletennis' && !g.src);
    const find = (pid) => { for (const g of r1) for (const s of ['a', 'b']) if (g[s] === pid) return [g, s]; return null; };
    const fa = find(a), fb = find(b);
    if (!fa || !fb) fail('שחקן לא נמצא בסיבוב הראשון');
    fa[0][fa[1]] = b; fb[0][fb[1]] = a;
    for (const g of r1) {
      const pa = c.players.find((p) => p.id === g.a), pb = c.players.find((p) => p.id === g.b);
      if (pa && pb && pa.teamId === pb.teamId) { fa[0][fa[1]] = a; fb[0][fb[1]] = b; fail('ההחלפה תיצור מפגש בין נציגי אותה כיתה בסיבוב הראשון'); }
    }
    propagate(state, 'tabletennis');
    return 'המיקומים הוחלפו';
  },
  'tt.lock'(state) {
    const c = state.competitions.tabletennis;
    if (!c.bracket) fail('אין הגרלה');
    c.bracket.status = 'locked';
    c.bracket.lockedAt = new Date().toISOString();
    return 'ההגרלה אושרה, ננעלה ופורסמה';
  },
  'tt.unlock'(state, { force }) {
    const c = state.competitions.tabletennis;
    if (!c.bracket) fail('אין הגרלה');
    if (state.games.some((g) => g.comp === 'tabletennis' && (g.status === 'done' || g.status === 'live')))
      confirm('כבר הוזנו תוצאות. ביטול הנעילה יסתיר את הטבלה מהציבור עד לנעילה מחדש (התוצאות יישמרו). להמשיך?', force);
    c.bracket.status = 'draft';
    return 'נעילת ההגרלה בוטלה';
  },
  'tt.reset'(state, { force }) {
    const c = state.competitions.tabletennis;
    confirm('איפוס הטורניר ימחק את ההגרלה ואת כל התוצאות (השחקנים יישמרו). להמשיך?', force);
    state.games = state.games.filter((g) => g.comp !== 'tabletennis');
    c.bracket = null;
    c.placements = { confirmed: false, first: null, second: null, third: [] };
    return 'טורניר טניס השולחן אופס';
  },

  // ----- data -----
  'data.reset'(state, { force }) {
    confirm('פעולה זו תמחק את כל הנתונים ותחזיר את המערכת למצב ההתחלתי. להמשיך?', force);
    const fresh = defaultState();
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, fresh);
    return 'המערכת אופסה';
  },
  'data.import'(state, { data, force }) {
    if (!data || !data.settings || !data.teams || !data.competitions || !Array.isArray(data.games)) fail('קובץ גיבוי לא תקין');
    confirm('ייבוא הגיבוי יחליף את כל הנתונים הנוכחיים. להמשיך?', force);
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, migrate(data));
    return 'הגיבוי שוחזר';
  },
};

export function newGame(comp, stage, extra = {}) {
  return {
    id: uid('g'), comp, stage, groupId: null, slot: 0, order: 0, a: null, b: null, src: null,
    scoreA: null, scoreB: null, winner: null, status: 'scheduled', time: '', location: '', ...extra,
  };
}

export function apply(state, action) {
  const h = handlers[action?.type];
  if (!h) throw new UserError('פעולה לא מוכרת');
  return h(state, action) || 'נשמר';
}

export const ACTION_TYPES = Object.keys(handlers);
export { KO_ORDER };
