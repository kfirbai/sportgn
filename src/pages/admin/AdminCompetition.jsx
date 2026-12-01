import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useStore } from '../../store.jsx';
import { Empty, SaveBar, Section, StatusPill, TeamBadge, useDraft } from '../../ui.jsx';
import { Bracket, Side, StandingsTable, stageText } from '../../components/Sports.jsx';
import { ResultModal } from './AdminCommon.jsx';
import { OrderList } from './AdminPages.jsx';
import TTAdmin from './AdminTT.jsx';
import { compGames, compParticipants, compStatus, computePlacements, groupStandings, isKO, STATUS_LABEL, TIEBREAKERS } from '../../../shared/logic.js';

export default function CompetitionAdmin() {
  const { key } = useParams();
  const { state } = useStore();
  const c = state.competitions[key];
  if (!c) return <Empty text="תחרות לא קיימת" />;
  if (c.type === 'individual') return <TTAdmin />;
  return <TeamCompAdmin k={key} />;
}

function TeamCompAdmin({ k }) {
  const { state } = useStore();
  const c = state.competitions[k];
  const games = compGames(state, k);
  const groupGames = games.filter((g) => g.stage === 'group');
  const steps = [
    ['בחירת משתתפים', c.participantsConfirmed],
    ['חלוקה לבתים', c.groupsConfirmed || c.groups.some((g) => g.teamIds.length)],
    ['אישור הבתים', c.groupsConfirmed],
    ['יצירת לוח', groupGames.length > 0],
    ['עריכת משחקים', groupGames.length > 0],
    ['פרסום', c.schedulePublished],
  ];
  const current = steps.findIndex(([, done]) => !done);
  return (
    <div style={{ '--c': c.color }}>
      <div className="comp-hero admin">
        <span className="ch-icon">{c.icon}</span>
        <div><h1>ניהול {c.name}</h1><p>{c.audience} · {c.playersPerTeam} שחקנים · {c.format}</p></div>
        <StatusPill status={compStatus(state, k)} />
      </div>
      <ol className="stepper">
        {steps.map(([l, done], i) => <li key={l} className={done ? 'done' : i === current ? 'current' : ''}><span>{done ? '✓' : i + 1}</span>{l}</li>)}
      </ol>
      <ParticipantsStep k={k} />
      {c.participantsConfirmed && <GroupsStep k={k} />}
      {c.groupsConfirmed && <ScheduleStep k={k} />}
      {groupGames.length > 0 && <StandingsAdmin k={k} />}
      <KnockoutAdmin k={k} />
      <PlacementsAdmin k={k} />
      <CompSettings k={k} />
    </div>
  );
}

function ParticipantsStep({ k }) {
  const { state, dispatch } = useStore();
  const c = state.competitions[k];
  const [sel, setSel] = useState(compParticipants(state, k));
  useEffect(() => setSel(compParticipants(state, k)), [c.participants]); // eslint-disable-line
  const active = state.teams.filter((t) => t.active);
  if (c.participantsConfirmed) {
    return (
      <Section title="שלב 1: משתתפים" icon="✅" actions={!c.groupsConfirmed && <button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: 'comp.setParticipants', comp: k, teamIds: sel, confirmed: false })}>עריכה</button>}>
        <div className="row gap wrap">{compParticipants(state, k).map((id) => <TeamBadge key={id} team={state.teams.find((t) => t.id === id)} />)}</div>
      </Section>
    );
  }
  return (
    <Section title="שלב 1: בחירת הכיתות המשתתפות" icon="1️⃣">
      <div className="chips">
        {active.map((t) => (
          <label key={t.id} className={`chip team-chip ${sel.includes(t.id) ? 'on' : ''}`} style={{ '--tc': t.color }}>
            <input type="checkbox" checked={sel.includes(t.id)} onChange={(e) => setSel(e.target.checked ? [...sel, t.id] : sel.filter((x) => x !== t.id))} />{t.name}
          </label>
        ))}
      </div>
      <div className="row gap"><button className="btn btn-primary" onClick={() => dispatch({ type: 'comp.setParticipants', comp: k, teamIds: sel, confirmed: true })}>אישור {sel.length} משתתפים ←</button></div>
    </Section>
  );
}

function GroupsStep({ k }) {
  const { state, dispatch } = useStore();
  const c = state.competitions[k];
  const parts = compParticipants(state, k);
  const initial = c.groups.length ? c.groups : [{ name: 'בית א׳', teamIds: [] }, { name: 'בית ב׳', teamIds: [] }];
  const { draft: groups, setDraft: setGroups, dirty, reset } = useDraft(initial);
  const unassigned = parts.filter((id) => !groups.some((g) => g.teamIds.includes(id)));
  const moveTo = (id, gi) => setGroups(groups.map((g, i) => ({ ...g, teamIds: i === gi ? [...g.teamIds.filter((x) => x !== id), id] : g.teamIds.filter((x) => x !== id) })));
  const suggest = () => {
    const sh = [...parts].sort(() => Math.random() - 0.5);
    const n = groups.length;
    const sizes = groups.map((_, i) => Math.floor(sh.length / n) + (i < sh.length % n ? 1 : 0));
    let p = 0;
    setGroups(groups.map((g, i) => ({ ...g, teamIds: sh.slice(p, (p += sizes[i])) })));
  };
  const team = (id) => state.teams.find((t) => t.id === id);

  if (c.groupsConfirmed) {
    return (
      <Section title="שלבים 2-3: הבתים (מאושר)" icon="✅" actions={<button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: 'comp.unconfirmGroups', comp: k })}>ביטול אישור ועריכה</button>}>
        <div className="groups-view">{c.groups.map((g) => (
          <div key={g.id} className="group-box"><h4>{g.name}</h4>{g.teamIds.map((id) => <TeamBadge key={id} team={team(id)} />)}</div>
        ))}</div>
      </Section>
    );
  }
  return (
    <Section title="שלב 2: חלוקה לבתים" icon="2️⃣" actions={<>
      <button className="btn btn-sm btn-ghost" onClick={suggest}>🎲 הצעת חלוקה אקראית</button>
      <button className="btn btn-sm btn-ghost" onClick={() => setGroups([...groups, { name: `בית ${'אבגדהו'[groups.length] || groups.length + 1}׳`, teamIds: [] }])}>+ בית</button>
    </>}>
      <p className="small muted">ברירת המחדל: בית א׳ - 4 כיתות, בית ב׳ - 3 כיתות. החלוקה לא נשמרת ולא מאושרת אוטומטית.</p>
      {unassigned.length > 0 && (
        <div className="unassigned">
          <b>טרם שובצו:</b>
          {unassigned.map((id) => (
            <span key={id} className="assign">
              <TeamBadge team={team(id)} />
              {groups.map((g, gi) => <button key={gi} className="btn btn-xs btn-ghost" onClick={() => moveTo(id, gi)}>← {g.name}</button>)}
            </span>
          ))}
        </div>
      )}
      <div className="groups-edit">
        {groups.map((g, gi) => (
          <div key={gi} className="group-box">
            <div className="row gap">
              <input className="group-name" value={g.name} onChange={(e) => setGroups(groups.map((x, i) => (i === gi ? { ...x, name: e.target.value } : x)))} aria-label="שם הבית" />
              {groups.length > 1 && !g.teamIds.length && <button className="icon-btn danger" onClick={() => setGroups(groups.filter((_, i) => i !== gi))}>✕</button>}
            </div>
            {g.teamIds.map((id) => (
              <div key={id} className="group-team">
                <TeamBadge team={team(id)} />
                <select value={gi} onChange={(e) => (e.target.value === '-1' ? setGroups(groups.map((x) => ({ ...x, teamIds: x.teamIds.filter((y) => y !== id) }))) : moveTo(id, Number(e.target.value)))} aria-label="העברה לבית">
                  {groups.map((x, i) => <option key={i} value={i}>{x.name}</option>)}
                  <option value="-1">הוצאה</option>
                </select>
              </div>
            ))}
            {!g.teamIds.length && <p className="muted small">ריק</p>}
            <span className="small muted">{g.teamIds.length} קבוצות</span>
          </div>
        ))}
      </div>
      <SaveBar dirty={dirty} onReset={reset} onSave={() => dispatch({ type: 'comp.setGroups', comp: k, groups })} />
      <div className="step-confirm">
        <h4>שלב 3: בדיקה ואישור</h4>
        <p className="small">{groups.map((g) => `${g.name}: ${g.teamIds.map((id) => team(id)?.name).join(', ') || '-'}`).join(' | ')}</p>
        <button className="btn btn-primary" disabled={dirty || unassigned.length > 0} onClick={() => dispatch({ type: 'comp.confirmGroups', comp: k })}>✔ אישור חלוקת הבתים</button>
        {(dirty || unassigned.length > 0) && <span className="small muted"> {dirty ? 'יש לשמור קודם' : 'יש לשבץ את כל הקבוצות'}</span>}
      </div>
    </Section>
  );
}

function ScheduleStep({ k }) {
  const { state, dispatch } = useStore();
  const c = state.competitions[k];
  const [opts, setOpts] = useState({ startTime: state.settings.startTime || '09:00', interval: 12, locations: '' });
  const [sel, setSel] = useState(null);
  const [add, setAdd] = useState({ groupId: c.groups[0]?.id, a: '', b: '', time: '', location: '' });
  const games = compGames(state, k).filter((g) => g.stage === 'group').sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  const grp = c.groups.find((g) => g.id === add.groupId);
  return (
    <>
      <Section title="שלב 4: יצירת לוח משחקים (סבב - כל קבוצה נגד כל קבוצה בבית)" icon="4️⃣">
        <div className="form-grid">
          <label className="field">שעת המשחק הראשון<input type="time" value={opts.startTime} onChange={(e) => setOpts({ ...opts, startTime: e.target.value })} /></label>
          <label className="field">דקות בין משחקים<input type="number" min="1" value={opts.interval} onChange={(e) => setOpts({ ...opts, interval: e.target.value })} /></label>
          <label className="field span-2">מגרשים (מופרדים בפסיק - משחקים במקביל)<input value={opts.locations} placeholder="לדוגמה: מגרש צפוני, מגרש דרומי" onChange={(e) => setOpts({ ...opts, locations: e.target.value })} /></label>
        </div>
        <button className="btn btn-primary" onClick={() => dispatch({ type: 'comp.generateSchedule', comp: k, ...opts })}>{games.length ? '↻ יצירה מחדש' : '⚙️ יצירת לוח משחקים'}</button>
      </Section>
      {games.length > 0 && (
        <Section title={`שלב 5: עריכת משחקי הבתים (${games.length})`} icon="5️⃣">
          <div className="sched-list">
            {games.map((g, i) => (
              <div key={g.id} className={`sched-row status-${g.status}`}>
                <span className="row gap-s">
                  <button className="icon-btn" disabled={!i} onClick={() => dispatch({ type: 'game.move', id: g.id, dir: 'up' }, { silent: true })} aria-label="למעלה">▲</button>
                  <button className="icon-btn" disabled={i === games.length - 1} onClick={() => dispatch({ type: 'game.move', id: g.id, dir: 'down' }, { silent: true })} aria-label="למטה">▼</button>
                </span>
                <span className="sr-time">{g.time || '--:--'}</span>
                <span className="sr-group">{stageText(state, g)}</span>
                <span className="sr-teams"><Side comp={k} id={g.a} size="sm" /> {g.status === 'done' && g.scoreA !== null ? <b className="sr-score"><span>{g.scoreA}</span><span>:</span><span>{g.scoreB}</span></b> : <b>נגד</b>} <Side comp={k} id={g.b} size="sm" /></span>
                <span className="sr-loc small muted">{g.location}</span>
                <span className={`gstatus gs-${g.status}`}>{STATUS_LABEL[g.status]}</span>
                <button className="btn btn-sm btn-primary" onClick={() => setSel(g)}>תוצאה / עריכה</button>
              </div>
            ))}
          </div>
          <details className="add-game">
            <summary>+ הוספת משחק ידנית</summary>
            <div className="form-grid">
              <label className="field">בית<select value={add.groupId} onChange={(e) => setAdd({ ...add, groupId: e.target.value, a: '', b: '' })}>{c.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
              <label className="field">קבוצה א׳<select value={add.a} onChange={(e) => setAdd({ ...add, a: e.target.value })}><option value="">--</option>{grp?.teamIds.map((id) => <option key={id} value={id}>{state.teams.find((t) => t.id === id)?.name}</option>)}</select></label>
              <label className="field">קבוצה ב׳<select value={add.b} onChange={(e) => setAdd({ ...add, b: e.target.value })}><option value="">--</option>{grp?.teamIds.map((id) => <option key={id} value={id}>{state.teams.find((t) => t.id === id)?.name}</option>)}</select></label>
              <label className="field">שעה<input type="time" value={add.time} onChange={(e) => setAdd({ ...add, time: e.target.value })} /></label>
              <label className="field">מיקום<input value={add.location} onChange={(e) => setAdd({ ...add, location: e.target.value })} /></label>
            </div>
            <button className="btn btn-primary btn-sm" onClick={async () => { if (await dispatch({ type: 'game.add', comp: k, stage: 'group', ...add })) setAdd({ ...add, a: '', b: '' }); }}>הוספה</button>
          </details>
        </Section>
      )}
      {games.length > 0 && (
        <Section title="שלב 6: פרסום לוח המשחקים" icon="6️⃣">
          {c.schedulePublished
            ? <div className="row gap wrap"><b className="ok">✓ הלוח מפורסם באתר</b><button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: 'comp.publishSchedule', comp: k, published: false })}>הסתרה מהציבור</button></div>
            : <div className="row gap wrap"><span>הלוח והבתים עדיין לא מוצגים לציבור.</span><button className="btn btn-primary" onClick={() => dispatch({ type: 'comp.publishSchedule', comp: k, published: true })}>📢 אישור ופרסום</button></div>}
        </Section>
      )}
      {sel && <ResultModal game={sel} onClose={() => setSel(null)} />}
    </>
  );
}

function StandingsAdmin({ k }) {
  const { state, dispatch } = useStore();
  const c = state.competitions[k];
  return (
    <Section title="טבלאות הבתים" icon="📊">
      <div className="grid-2">{c.groups.map((g) => {
        const st = groupStandings(state, k, g);
        const tied = st.rows.some((r) => r.tied);
        return (
          <div key={g.id}>
            <StandingsTable comp={k} group={g} />
            {tied && (
              <div className="warn small">
                יש שוויון שלא הוכרע. קבעו סדר ידני:
                <ManualOrder ids={st.rows.map((r) => r.teamId)} onSave={(order) => dispatch({ type: 'comp.setManualTiebreak', comp: k, groupId: g.id, order })} />
              </div>
            )}
          </div>
        );
      })}</div>
    </Section>
  );
}

function ManualOrder({ ids, onSave }) {
  const { state } = useStore();
  const [order, setOrder] = useState(ids);
  const move = (i, d) => { const a = [...order]; [a[i], a[i + d]] = [a[i + d], a[i]]; setOrder(a); };
  return (
    <>
      <ol className="order-list">{order.map((id, i) => (
        <li key={id}><TeamBadge team={state.teams.find((t) => t.id === id)} size="sm" />
          <span className="row gap-s"><button className="icon-btn" disabled={!i} onClick={() => move(i, -1)}>▲</button><button className="icon-btn" disabled={i === order.length - 1} onClick={() => move(i, 1)}>▼</button></span></li>
      ))}</ol>
      <button className="btn btn-sm btn-primary" onClick={() => onSave(order)}>שמירת הכרעה</button>
    </>
  );
}

function KnockoutAdmin({ k }) {
  const { state, dispatch } = useStore();
  const [sel, setSel] = useState(null);
  const c = state.competitions[k];
  const ko = compGames(state, k).filter(isKO);
  return (
    <Section title="שלב הנוקאאוט - חצי גמר וגמר" icon="🏆" actions={ko.length ? <button className="btn btn-sm btn-ghost danger" onClick={() => dispatch({ type: 'ko.reset', comp: k })}>↺ איפוס שלב הנוקאאוט</button> : null}>
      {!ko.length ? (
        <div>
          <p className="small muted">ברירת מחדל: 2 הראשונות מכל בית. חצי גמר 1: ראשונה בית א׳ נגד שנייה בית ב׳ · חצי גמר 2: ראשונה בית ב׳ נגד שנייה בית א׳.</p>
          <div className="row gap wrap">
            <button className="btn btn-primary" disabled={!c.groups.length} onClick={() => dispatch({ type: 'ko.createFromGroups', comp: k })}>⚡ יצירת חצי גמר לפי טבלאות הבתים</button>
            <button className="btn btn-ghost" onClick={() => dispatch({ type: 'ko.createEmpty', comp: k })}>יצירה ידנית (בחירת משתתפים)</button>
          </div>
        </div>
      ) : (
        <>
          <p className="small muted">לחצו על משחק כדי להזין תוצאה או לשנות משתתפים בחצי הגמר. המנצחות עולות לגמר אוטומטית.</p>
          <Bracket comp={k} onSelect={setSel} />
        </>
      )}
      {sel && <ResultModal game={sel} onClose={() => setSel(null)} />}
    </Section>
  );
}

export function PlacementsAdmin({ k }) {
  const { state, dispatch, side } = useStore();
  const c = state.competitions[k];
  const p = computePlacements(state, k);
  const conf = c.placements?.confirmed;
  const show = conf ? c.placements : p;
  const name = (id) => { const e = side(k, id); return e ? `${e.name}${c.type === 'individual' ? ` (${e.team?.name})` : ''}` : '-'; };
  return (
    <Section title="דירוג סופי ופודיום" icon="🥇">
      <div className="placements">
        <div>🥇 {name(show.first)}</div>
        <div>🥈 {name(show.second)}</div>
        <div>🥉 {show.third?.length ? show.third.map(name).join(' + ') : '-'}{c.thirdPlace === 'shared' && show.third?.length > 1 ? ' (משותף)' : ''}</div>
      </div>
      {conf ? (
        <div className="row gap wrap"><b className="ok">✓ הדירוג אושר ומפורסם באתר</b><button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: 'placements.unconfirm', comp: k })}>ביטול אישור</button></div>
      ) : p.complete ? (
        <button className="btn btn-primary btn-lg" onClick={() => dispatch({ type: 'placements.confirm', comp: k })}>🏆 אישור ופרסום הפודיום</button>
      ) : (
        <p className="small muted">ממתין: {p.missing.join(' · ')}</p>
      )}
      <p className="small muted">שיטת מקום 3: {c.thirdPlace === 'match' ? 'משחק על המקום ה-3' : 'מקום 3 משותף לשתי המפסידות בחצי הגמר'} (ניתן לשנות בהגדרות התחרות).</p>
    </Section>
  );
}

export function CompSettings({ k }) {
  const { state, dispatch } = useStore();
  const c = state.competitions[k];
  const pick = (({ name, icon, color, audience, playersPerTeam, gameDuration, format, rules, scoreMode, target, winBy2, allowDraws, requireScore, points, tiebreakers, qualification, thirdPlace, enabled }) =>
    ({ name, icon, color, audience, playersPerTeam, gameDuration, format, rules, scoreMode, target, winBy2, allowDraws, requireScore, points, tiebreakers, qualification, thirdPlace, enabled }));
  const { draft, set, dirty, reset } = useDraft(JSON.parse(JSON.stringify(pick(c))));
  const team = c.type === 'team';
  return (
    <details className="card section settings-details" open={false}>
      <summary><h2>⚙️ הגדרות וחוקי התחרות</h2></summary>
      <div className="form-grid">
        <label className="field">שם<input value={draft.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="field">אייקון<input value={draft.icon} onChange={(e) => set('icon', e.target.value)} /></label>
        <label className="field">צבע<input type="color" value={draft.color} onChange={(e) => set('color', e.target.value)} /></label>
        <label className="field">משתתפים<input value={draft.audience} onChange={(e) => set('audience', e.target.value)} /></label>
        {team && <label className="field">שחקנים בקבוצה<input type="number" min="1" value={draft.playersPerTeam} onChange={(e) => set('playersPerTeam', e.target.value)} /></label>}
        <label className="field">משך משחק<input value={draft.gameDuration} onChange={(e) => set('gameDuration', e.target.value)} /></label>
        <label className="field span-2">מבנה<input value={draft.format} onChange={(e) => set('format', e.target.value)} /></label>
        <label className="field span-all">חוקים (מוצג לציבור)<textarea rows={5} value={draft.rules} onChange={(e) => set('rules', e.target.value)} /></label>
      </div>
      <h4>שיטת ניקוד משחק</h4>
      <div className="form-grid">
        {team && (
          <label className="field">סוג תוצאה<select value={draft.scoreMode} onChange={(e) => set('scoreMode', e.target.value)}>
            <option value="free">תוצאה חופשית (נקודות/סלים)</option><option value="target">משחק עד מספר נקודות</option>
          </select></label>
        )}
        {draft.scoreMode === 'target' && <label className="field">עד כמה נקודות<input type="number" min="1" value={draft.target ?? 15} onChange={(e) => set('target', e.target.value)} /></label>}
        {draft.scoreMode === 'target' && k !== 'tabletennis' && <label className="check"><input type="checkbox" checked={!!draft.winBy2} onChange={(e) => set('winBy2', e.target.checked)} /> נדרש הפרש של 2 נקודות</label>}
        {k === 'tabletennis' && <p className="small muted">ניצחון בהפרש 2 - קבוע לפי חוקי התחרות.</p>}
        {team && draft.scoreMode === 'free' && <label className="check"><input type="checkbox" checked={!draft.requireScore} onChange={(e) => set('requireScore', !e.target.checked)} /> אפשר להזין רק מנצח (בלי תוצאה)</label>}
        {team && <label className="check"><input type="checkbox" checked={!!draft.allowDraws} onChange={(e) => set('allowDraws', e.target.checked)} /> תיקו מותר בשלב הבתים</label>}
      </div>
      {team && <>
        <h4>ניקוד בטבלה ועלייה</h4>
        <div className="form-grid">
          <label className="field">ניצחון<input type="number" value={draft.points.win} onChange={(e) => set('points', { ...draft.points, win: e.target.value })} /></label>
          <label className="field">תיקו<input type="number" value={draft.points.draw} onChange={(e) => set('points', { ...draft.points, draw: e.target.value })} /></label>
          <label className="field">הפסד<input type="number" value={draft.points.loss} onChange={(e) => set('points', { ...draft.points, loss: e.target.value })} /></label>
          <label className="field">עולות מכל בית<input type="number" min="1" value={draft.qualification.perGroup} onChange={(e) => set('qualification', { perGroup: e.target.value })} /></label>
        </div>
        <h4>סדר שוברי שוויון</h4>
        <OrderList items={draft.tiebreakers} labels={TIEBREAKERS} all={Object.keys(TIEBREAKERS)} onChange={(v) => set('tiebreakers', v)} />
      </>}
      <h4>מקום שלישי</h4>
      <div className="chips">
        <label className={`chip ${draft.thirdPlace === 'match' ? 'on' : ''}`}><input type="radio" checked={draft.thirdPlace === 'match'} onChange={() => set('thirdPlace', 'match')} /> משחק על המקום ה-3</label>
        <label className={`chip ${draft.thirdPlace === 'shared' ? 'on' : ''}`}><input type="radio" checked={draft.thirdPlace === 'shared'} onChange={() => set('thirdPlace', 'shared')} /> מקום 3 משותף למפסידי חצי הגמר</label>
      </div>
      <label className="check"><input type="checkbox" checked={draft.enabled !== false} onChange={(e) => set('enabled', e.target.checked)} /> התחרות פעילה (נכללת באתר ובדירוג הכללי)</label>
      <SaveBar dirty={dirty} onReset={reset} onSave={() => {
        const orig = pick(c);
        const patch = Object.fromEntries(Object.entries(draft).filter(([f, v]) => JSON.stringify(v) !== JSON.stringify(orig[f])));
        dispatch({ type: 'comp.update', comp: k, patch });
      }} />
    </details>
  );
}
