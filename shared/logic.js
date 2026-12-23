// Pure tournament logic shared by server and client.
import { COMP_KEYS, uid } from './defaults.js';

export class UserError extends Error {
  constructor(message, code = 'USER', extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}
const fail = (m) => { throw new UserError(m); };

export const STAGE_LABEL = {
  group: 'שלב הבתים', r64: 'סיבוב 64', r32: 'סיבוב 32', r16: 'שמינית גמר',
  qf: 'רבע גמר', sf: 'חצי גמר', final: 'גמר', third: 'משחק על המקום ה-3',
};
export const KO_STAGES = ['r64', 'r32', 'r16', 'qf', 'sf', 'final', 'third'];
export const KO_ORDER = { r64: 0, r32: 1, r16: 2, qf: 3, sf: 4, final: 5, third: 6 };
export const STAGE_BY_SIZE = { 2: 'final', 4: 'sf', 8: 'qf', 16: 'r16', 32: 'r32', 64: 'r64' };
export const STATUS_LABEL = { scheduled: 'מתוכנן', live: 'משוחק עכשיו', done: 'הסתיים', bye: 'עלייה ללא משחק' };
export const TIEBREAKERS = {
  points: 'נקודות בטבלה', wins: 'מספר ניצחונות', h2h: 'מפגש ישיר', diff: 'הפרש נקודות/סלים',
  scored: 'סך נקודות זכות', manual: 'הכרעת מנהל',
};
export const OVERALL_TIEBREAKERS = { firsts: 'מספר מקומות ראשונים', seconds: 'מספר מקומות שניים', thirds: 'מספר מקומות שלישיים' };

export const isKO = (g) => g.stage !== 'group';
export const gameById = (state, id) => state.games.find((g) => g.id === id);
export const compGames = (state, key) => state.games.filter((g) => g.comp === key);

// ---------- names ----------
export function teamById(state, id) { return state.teams.find((t) => t.id === id); }
export function playerById(state, id) { return state.competitions.tabletennis.players.find((p) => p.id === id); }
export function sideEntity(state, comp, id) {
  if (!id) return null;
  if (state.competitions[comp]?.type === 'individual') {
    const p = playerById(state, id);
    if (!p) return { id, name: '?', team: null };
    return { id, name: p.name, team: teamById(state, p.teamId), player: p };
  }
  const t = teamById(state, id);
  return t ? { id, name: t.name, team: t } : { id, name: '?', team: null };
}

// ---------- participants ----------
export function compParticipants(state, key) {
  const c = state.competitions[key];
  const active = state.teams.filter((t) => t.active).map((t) => t.id);
  if (!c.participants) return active;
  return c.participants.filter((id) => state.teams.some((t) => t.id === id));
}

// ---------- score validation ----------
function parseScore(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) fail('תוצאה חייבת להיות מספר שלם אי-שלילי');
  if (n > 999) fail('תוצאה לא סבירה');
  return n;
}

export function validateResult(comp, game, input) {
  const scoreA = parseScore(input.scoreA);
  const scoreB = parseScore(input.scoreB);
  let winner = input.winner || null;
  const ko = isKO(game);
  const drawOk = !ko && comp.allowDraws;
  if (!game.a || !game.b) fail('יש לקבוע את שני המשתתפים לפני הזנת תוצאה');
  if (game.a === game.b) fail('משתתף לא יכול לשחק נגד עצמו');

  if (comp.scoreMode === 'target') {
    if (scoreA === null || scoreB === null) fail('יש להזין את התוצאה של שני הצדדים');
    if (scoreA === scoreB) fail('אין תיקו במשחק זה');
    const hi = Math.max(scoreA, scoreB), lo = Math.min(scoreA, scoreB), t = comp.target;
    if (comp.winBy2) {
      if (hi < t) fail(`המנצח חייב להגיע ל-${t} נקודות לפחות`);
      if (hi === t && lo > t - 2) fail(`ב-${t - 1}-${t - 1} המשחק ממשיך עד יתרון של 2 נקודות`);
      if (hi > t && hi - lo !== 2) fail(`מעבר ל-${t} המשחק מסתיים ברגע שיש יתרון 2 - ההפרש חייב להיות בדיוק 2`);
    } else {
      if (hi !== t) fail(`המשחק מסתיים כשקבוצה מגיעה ל-${t} נקודות בדיוק`);
    }
    winner = scoreA > scoreB ? 'a' : 'b';
    return { scoreA, scoreB, winner };
  }

  // free scoring
  const both = scoreA !== null && scoreB !== null;
  if ((scoreA === null) !== (scoreB === null)) fail('יש להזין את התוצאה של שני הצדדים, או להשאיר את שתיהן ריקות');
  if (comp.requireScore && !both) fail('יש להזין תוצאה');
  if (both && scoreA !== scoreB) {
    const w = scoreA > scoreB ? 'a' : 'b';
    if (winner && winner !== w) fail('המנצח שנבחר לא תואם לתוצאה');
    return { scoreA, scoreB, winner: w };
  }
  if (both && scoreA === scoreB) {
    if (drawOk && (!winner || winner === 'draw')) return { scoreA, scoreB, winner: 'draw' };
    if (comp.requireScore) fail(ko ? 'אין תיקו בשלב הנוקאאוט - יש להזין תוצאה סופית כולל הארכה' : 'תיקו אינו מותר בתחרות זו - יש להזין תוצאה סופית');
    if (winner !== 'a' && winner !== 'b') fail('תוצאה שוויונית - יש לבחור מנצח');
    return { scoreA, scoreB, winner };
  }
  // no scores
  if (winner === 'draw' && drawOk) return { scoreA: null, scoreB: null, winner };
  if (winner !== 'a' && winner !== 'b') fail('יש לבחור מנצח');
  return { scoreA: null, scoreB: null, winner };
}

// ---------- game outcome ----------
export function winnerId(g) {
  if (g.status === 'bye') return g.a || g.b;
  if (g.status !== 'done') return null;
  return g.winner === 'a' ? g.a : g.winner === 'b' ? g.b : null;
}
export function loserId(g) {
  if (g.status !== 'done') return null;
  return g.winner === 'a' ? g.b : g.winner === 'b' ? g.a : null;
}
function resolveSrc(state, src) {
  const sg = gameById(state, src.g);
  if (!sg) return null;
  return src.take === 'loser' ? loserId(sg) : winnerId(sg);
}

export function dependents(state, gameId) {
  const out = [];
  const queue = [gameId];
  while (queue.length) {
    const id = queue.shift();
    for (const g of state.games) {
      if (g.src && Object.values(g.src).some((s) => s && s.g === id) && !out.includes(g)) {
        out.push(g);
        queue.push(g.id);
      }
    }
  }
  return out;
}

export function clearResult(g) {
  g.scoreA = null; g.scoreB = null; g.winner = null;
  if (g.status !== 'bye') g.status = 'scheduled';
}

// Recompute participants of knockout games fed by other games.
export function propagate(state, compKey) {
  const ko = compGames(state, compKey).filter(isKO).sort((x, y) => KO_ORDER[x.stage] - KO_ORDER[y.stage] || x.slot - y.slot);
  for (const g of ko) {
    if (!g.src) continue;
    for (const side of ['a', 'b']) {
      const s = g.src[side];
      if (!s) continue;
      const val = resolveSrc(state, s);
      if (g[side] !== val) {
        if (g.status === 'done' || g.status === 'live') clearResult(g);
        g[side] = val;
      }
    }
  }
}

// ---------- standings ----------
function emptyRow(teamId) { return { teamId, played: 0, w: 0, d: 0, l: 0, pf: 0, pa: 0, diff: 0, pts: 0 }; }

function tally(rows, games, pts) {
  for (const g of games) {
    const ra = rows[g.a], rb = rows[g.b];
    if (!ra || !rb) continue;
    ra.played++; rb.played++;
    if (g.scoreA !== null && g.scoreB !== null) {
      ra.pf += g.scoreA; ra.pa += g.scoreB; rb.pf += g.scoreB; rb.pa += g.scoreA;
    }
    if (g.winner === 'a') { ra.w++; rb.l++; ra.pts += pts.win; rb.pts += pts.loss; }
    else if (g.winner === 'b') { rb.w++; ra.l++; rb.pts += pts.win; ra.pts += pts.loss; }
    else { ra.d++; rb.d++; ra.pts += pts.draw; rb.pts += pts.draw; }
  }
  for (const r of Object.values(rows)) r.diff = r.pf - r.pa;
}

function rankCluster(rows, crits, games, pts, manual) {
  if (rows.length <= 1) return rows.map((r) => [r]);
  if (!crits.length) return [rows];
  const [c, ...rest] = crits;
  let val;
  if (c === 'h2h') {
    const ids = new Set(rows.map((r) => r.teamId));
    const mini = {};
    rows.forEach((r) => (mini[r.teamId] = emptyRow(r.teamId)));
    tally(mini, games.filter((g) => ids.has(g.a) && ids.has(g.b)), pts);
    val = (r) => mini[r.teamId].pts * 10000 + mini[r.teamId].diff;
  } else if (c === 'manual') {
    val = (r) => { const i = manual.indexOf(r.teamId); return i === -1 ? -9999 : -i; };
  } else {
    const f = { points: 'pts', wins: 'w', diff: 'diff', scored: 'pf' }[c];
    val = (r) => r[f];
  }
  const sorted = [...rows].sort((x, y) => val(y) - val(x));
  const clusters = [];
  for (const r of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && val(last[0]) === val(r)) last.push(r); else clusters.push([r]);
  }
  return clusters.flatMap((cl) => rankCluster(cl, rest, games, pts, manual));
}

export function groupStandings(state, compKey, group) {
  const comp = state.competitions[compKey];
  const games = compGames(state, compKey).filter((g) => g.stage === 'group' && g.groupId === group.id);
  const done = games.filter((g) => g.status === 'done');
  const rows = {};
  group.teamIds.forEach((id) => (rows[id] = emptyRow(id)));
  tally(rows, done, comp.points);
  const crits = comp.tiebreakers.includes('points') ? comp.tiebreakers : ['points', ...comp.tiebreakers];
  const clusters = rankCluster(Object.values(rows), crits, done, comp.points, comp.manualTiebreak?.[group.id] || []);
  const complete = games.length > 0 && games.every((g) => g.status === 'done');
  const per = comp.qualification?.perGroup ?? 2;
  const out = [];
  clusters.forEach((cl) => {
    const tied = cl.length > 1 && cl[0].played > 0;
    cl.forEach((r) => out.push({ ...r, tied }));
  });
  out.forEach((r, i) => { r.pos = i + 1; r.qualified = i < per; });
  return { rows: out, complete, totalGames: games.length, doneGames: done.length };
}

// ---------- round-robin ----------
export function roundRobin(teamIds) {
  const t = [...teamIds];
  if (t.length < 2) return [];
  if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a && b) round.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(round);
    t.splice(1, 0, t.pop());
  }
  return rounds;
}

export function addMinutes(hhmm, mins) {
  if (!/^\d{1,2}:\d{2}$/.test(hhmm || '')) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const tot = h * 60 + m + mins;
  return `${String(Math.floor(tot / 60) % 24).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
}

// Builds an interleaved schedule over groups and assigns time slots / courts without team clashes.
export function buildGroupSchedule(groups, { startTime = '', interval = 15, locations = [] } = {}) {
  const perGroup = groups.map((g) => roundRobin(g.teamIds).map((r) => r.map(([a, b]) => ({ a, b, groupId: g.id }))));
  const maxR = Math.max(0, ...perGroup.map((r) => r.length));
  const queue = [];
  for (let r = 0; r < maxR; r++) perGroup.forEach((rounds) => rounds[r] && queue.push(...rounds[r]));
  const courts = Math.max(1, locations.length);
  const out = [];
  let slot = 0;
  while (queue.length) {
    const used = new Set();
    const picked = [];
    for (let i = 0; i < queue.length && picked.length < courts; i++) {
      const g = queue[i];
      if (used.has(g.a) || used.has(g.b)) continue;
      used.add(g.a); used.add(g.b);
      picked.push(i);
    }
    picked.reverse().map((i) => queue.splice(i, 1)[0]).reverse().forEach((g, ci) => {
      out.push({ ...g, time: startTime ? addMinutes(startTime, slot * interval) : '', location: locations[ci] || '' });
    });
    slot++;
  }
  return out;
}

// ---------- table tennis draw ----------
function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Recursively splits players into bracket halves, spreading each class's representatives and the byes evenly.
function splitSlots(players, byes, size, rnd) {
  if (size === 1) return [players[0] || null];
  const half = size / 2;
  const leftByes = byes % 2 ? (rnd() < 0.5 ? Math.floor(byes / 2) : Math.ceil(byes / 2)) : byes / 2;
  const cap = { L: half - leftByes, R: half - (byes - leftByes) };
  const sides = { L: [], R: [] };
  const byClass = {};
  players.forEach((p) => (byClass[p.teamId] ||= []).push(p));
  const classes = shuffle(Object.values(byClass), rnd).sort((x, y) => y.length - x.length);
  for (const members of classes) {
    for (const p of shuffle(members, rnd)) {
      const remL = cap.L - sides.L.length, remR = cap.R - sides.R.length;
      const cntL = sides.L.filter((x) => x.teamId === p.teamId).length;
      const cntR = sides.R.filter((x) => x.teamId === p.teamId).length;
      let side;
      if (remL <= 0) side = 'R';
      else if (remR <= 0) side = 'L';
      else if (cntL !== cntR) side = cntL < cntR ? 'L' : 'R';
      else if (remL !== remR) side = remL > remR ? 'L' : 'R';
      else side = rnd() < 0.5 ? 'L' : 'R';
      sides[side].push(p);
    }
  }
  return [...splitSlots(sides.L, leftByes, half, rnd), ...splitSlots(sides.R, byes - leftByes, half, rnd)];
}

export function drawBracket(players, rnd = Math.random) {
  const n = players.length;
  if (n < 2) fail('נדרשים לפחות 2 שחקנים כדי ליצור טורניר');
  let size = 2;
  while (size < n) size *= 2;
  const byes = size - n;
  const counts = {};
  players.forEach((p) => (counts[p.teamId] = (counts[p.teamId] || 0) + 1));
  if (Math.max(...Object.values(counts)) > size / 2 && n > 2)
    fail('לכיתה אחת יש יותר מדי נציגים - לא ניתן להבטיח שנציגי אותה כיתה לא ייפגשו בסיבוב הראשון');
  for (let attempt = 0; attempt < 500; attempt++) {
    const slots = splitSlots(players, byes, size, rnd);
    const pairs = [];
    for (let i = 0; i < size; i += 2) pairs.push([slots[i], slots[i + 1]]);
    const bad = pairs.some(([a, b]) => (!a && !b) || (a && b && a.teamId === b.teamId));
    if (!bad || n === 2) {
      // put the real player on side A for bye matches
      return { size, byes, pairs: pairs.map(([a, b]) => (a ? [a.id, b ? b.id : null] : [b.id, null])) };
    }
  }
  fail('לא נמצאה הגרלה חוקית - בדוק את רשימת השחקנים');
}

// Builds knockout games from first-round pairs.
export function buildBracketGames(compKey, size, pairs, { thirdPlace = 'match' } = {}) {
  const games = [];
  let roundGames = pairs.map(([a, b], i) => ({
    id: uid('g'), comp: compKey, stage: STAGE_BY_SIZE[size], slot: i, a, b, src: null,
    scoreA: null, scoreB: null, winner: b ? null : 'a', status: b ? 'scheduled' : 'bye', time: '', location: '',
  }));
  games.push(...roundGames);
  let s = size / 2;
  let semis = size === 4 ? roundGames : null;
  while (s >= 2) {
    const next = [];
    for (let i = 0; i < s / 2; i++) {
      next.push({
        id: uid('g'), comp: compKey, stage: STAGE_BY_SIZE[s], slot: i, a: null, b: null,
        src: { a: { g: roundGames[2 * i].id, take: 'winner' }, b: { g: roundGames[2 * i + 1].id, take: 'winner' } },
        scoreA: null, scoreB: null, winner: null, status: 'scheduled', time: '', location: '',
      });
    }
    if (s === 4) semis = next;
    games.push(...next);
    roundGames = next;
    s /= 2;
  }
  if (thirdPlace === 'match' && semis && semis.length === 2) {
    games.push({
      id: uid('g'), comp: compKey, stage: 'third', slot: 0, a: null, b: null,
      src: { a: { g: semis[0].id, take: 'loser' }, b: { g: semis[1].id, take: 'loser' } },
      scoreA: null, scoreB: null, winner: null, status: 'scheduled', time: '', location: '',
    });
  }
  return games;
}

// ---------- placements ----------
export function computePlacements(state, compKey) {
  const comp = state.competitions[compKey];
  const ko = compGames(state, compKey).filter(isKO);
  const final = ko.find((g) => g.stage === 'final');
  const res = { first: null, second: null, third: [], complete: false, missing: [] };
  if (!final) { res.missing.push('לא נוצר גמר'); return res; }
  if (final.status !== 'done') res.missing.push('הגמר טרם הסתיים');
  else { res.first = winnerId(final); res.second = loserId(final); }
  if (comp.thirdPlace === 'match') {
    const third = ko.find((g) => g.stage === 'third');
    if (!third) res.missing.push('לא נוצר משחק על המקום ה-3');
    else if (third.status !== 'done') res.missing.push('המשחק על המקום ה-3 טרם הסתיים');
    else res.third = [winnerId(third)];
  } else {
    const semis = ko.filter((g) => g.stage === 'sf');
    if (semis.some((g) => g.status !== 'done')) res.missing.push('חצאי הגמר טרם הסתיימו');
    else res.third = semis.map(loserId).filter(Boolean);
  }
  res.complete = res.missing.length === 0;
  return res;
}

// ---------- status ----------
export function compStatus(state, key) {
  const comp = state.competitions[key];
  if (comp.placements?.confirmed) return { key: 'done', label: 'הסתיים' };
  const games = compGames(state, key);
  const ko = games.filter(isKO);
  const started = games.some((g) => g.status === 'done' || g.status === 'live');
  const final = ko.find((g) => g.stage === 'final');
  if (final && final.status === 'done') return { key: 'final', label: 'גמר', note: 'ממתין לאישור דירוג' };
  if (final && final.a && final.b) return { key: 'final', label: 'גמר' };
  const semis = ko.filter((g) => g.stage === 'sf');
  if (semis.length && semis.some((g) => g.a && g.b)) return { key: 'sf', label: 'חצי גמר' };
  if (!started) return { key: 'pending', label: 'טרם התחיל' };
  if (comp.type === 'team') return { key: 'groups', label: 'שלב בתים' };
  return { key: 'progress', label: 'בתהליך' };
}

// ---------- overall ranking ----------
export function computeOverall(state, { provisional = false } = {}) {
  const s = state.settings;
  const comps = COMP_KEYS.filter((k) => state.competitions[k].enabled !== false);
  const rows = {};
  state.teams.filter((t) => t.active).forEach((t) => {
    rows[t.id] = { teamId: t.id, comps: {}, total: 0, firsts: 0, seconds: 0, thirds: 0 };
  });
  const confirmedAll = comps.every((k) => state.competitions[k].placements?.confirmed);
  for (const k of comps) {
    const comp = state.competitions[k];
    let pl = null;
    if (comp.placements?.confirmed) pl = comp.placements;
    else if (provisional) { const p = computePlacements(state, k); pl = p; }
    if (!pl) continue;
    const pp = s.placePoints?.[k] || { first: 0, second: 0, third: 0 };
    const pts = { 1: Number(pp.first) || 0, 2: Number(pp.second) || 0, 3: Number(pp.third) || 0 };
    const entries = [];
    if (pl.first) entries.push([pl.first, 1]);
    if (pl.second) entries.push([pl.second, 2]);
    (pl.third || []).forEach((id) => id && entries.push([id, 3]));
    for (const [id, place] of entries) {
      let teamId = id, label = null;
      if (comp.type === 'individual') {
        if (!s.ttCount) continue;
        const p = playerById(state, id);
        if (!p) continue;
        teamId = p.teamId; label = p.name;
      }
      const row = rows[teamId];
      if (!row) continue;
      const c = (row.comps[k] ||= { places: [], points: 0 });
      const p = pts[place];
      if (comp.type === 'individual' && !s.ttCombine) {
        if (p > c.points) { c.points = p; c.places = [{ place, label }]; }
        else if (!c.places.length) c.places.push({ place, label });
      } else {
        c.places.push({ place, label });
        c.points += p;
      }
    }
  }
  for (const r of Object.values(rows)) {
    r.total = Object.values(r.comps).reduce((a, c) => a + c.points, 0);
    for (const c of Object.values(r.comps)) for (const { place } of c.places) {
      if (place === 1) r.firsts++; else if (place === 2) r.seconds++; else if (place === 3) r.thirds++;
    }
  }
  const crits = ['total', ...(s.overallTiebreakers || []), 'manual'];
  const manual = s.overallManualOrder || [];
  const val = (r, c) => (c === 'manual' ? (manual.includes(r.teamId) ? -manual.indexOf(r.teamId) : -9999) : r[c]);
  const sorted = Object.values(rows).sort((x, y) => {
    for (const c of crits) { const d = val(y, c) - val(x, c); if (d) return d; }
    return 0;
  });
  // rank with ties
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    const same = prev && crits.every((c) => val(prev, c) === val(r, c));
    r.rank = same ? prev.rank : i + 1;
    r.tied = false;
  });
  sorted.forEach((r) => { r.tied = sorted.filter((x) => x.rank === r.rank).length > 1; });
  const unresolvedTop = sorted.length > 1 && sorted[0].tied;
  // runner-up: the best class below the champion (only meaningful once the top spot is decided)
  const second = !unresolvedTop ? sorted.find((r) => r.rank === 2) : null;
  const unresolvedSecond = !!second && second.tied;
  return { rows: sorted, final: confirmedAll, comps, unresolvedTop, champion: unresolvedTop ? null : sorted[0] || null, runnerUp: unresolvedSecond ? null : second || null, unresolvedSecond };
}

// ---------- public view ----------
export function publicView(state) {
  const s = JSON.parse(JSON.stringify(state));
  for (const k of COMP_KEYS) {
    const c = s.competitions[k];
    if (!c.placements?.confirmed) c.placements = { confirmed: false, first: null, second: null, third: [] };
    if (c.type === 'team' && !c.schedulePublished) {
      s.games = s.games.filter((g) => !(g.comp === k && g.stage === 'group'));
      c.groups = c.groupsConfirmed ? c.groups : [];
    }
    if (c.type === 'individual' && c.bracket?.status !== 'locked') {
      s.games = s.games.filter((g) => g.comp !== k);
    }
  }
  return s;
}
