import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../store.jsx';
import { Empty, ImageInput, SaveBar, Section, StatusPill, TeamBadge, useDraft, useUI } from '../../ui.jsx';
import { GameCard, OverallTable, sortGames, competitionsList } from '../../components/Sports.jsx';
import { ResultModal } from './AdminCommon.jsx';
import { compGames, compStatus, computeOverall, computePlacements, groupStandings, OVERALL_TIEBREAKERS, STATUS_LABEL } from '../../../shared/logic.js';
import { COMP_KEYS } from '../../../shared/defaults.js';

// ---------- dashboard ----------
export function Dashboard() {
  const { state, side } = useStore();
  const [sel, setSel] = useState(null);
  const comps = competitionsList(state);
  const games = state.games.filter((g) => g.status !== 'bye' && comps.includes(g.comp));
  const cnt = (st) => games.filter((g) => g.status === st).length;
  const o = computeOverall(state, { provisional: true });
  const confirmed = comps.filter((k) => state.competitions[k].placements?.confirmed).length;
  const live = sortGames(games.filter((g) => g.status === 'live'));
  const next = sortGames(games.filter((g) => g.status === 'scheduled' && g.a && g.b)).slice(0, 4);
  return (
    <>
      <h1 className="page-title">📊 לוח בקרה</h1>
      <div className="stats">
        <Stat n={state.teams.filter((t) => t.active).length} label="כיתות משתתפות" icon="👥" />
        <Stat n={comps.length} label="תחרויות" icon="🏅" />
        <Stat n={games.length} label="סה״כ משחקים" icon="📋" />
        <Stat n={cnt('done')} label="הסתיימו" icon="✅" />
        <Stat n={cnt('live')} label="משוחקים עכשיו" icon="🔴" />
        <Stat n={cnt('scheduled')} label="ממתינים" icon="⏳" />
      </div>
      <Section title="מצב התחרויות" icon="🏅">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th className="ta-start">תחרות</th><th>סטטוס</th><th>התקדמות</th><th className="ta-start">מובילים / תוצאה</th><th></th></tr></thead>
            <tbody>
              {comps.map((k) => {
                const c = state.competitions[k];
                const g = compGames(state, k).filter((x) => x.status !== 'bye');
                const d = g.filter((x) => x.status === 'done').length;
                const p = computePlacements(state, k);
                const leaders = c.type === 'team' && c.groups.length && !p.first
                  ? c.groups.map((grp) => { const r = groupStandings(state, k, grp).rows[0]; return r && r.played ? `${grp.name}: ${side(k, r.teamId)?.name}` : null; }).filter(Boolean).join(' · ')
                  : p.first ? `🥇 ${side(k, p.first)?.name}` : '';
                return (
                  <tr key={k}>
                    <td className="ta-start"><b>{c.icon} {c.name}</b></td>
                    <td><StatusPill status={compStatus(state, k)} /></td>
                    <td><div className="progress sm"><div style={{ width: `${g.length ? (d / g.length) * 100 : 0}%` }} /></div><span className="small muted">{d}/{g.length}</span></td>
                    <td className="ta-start small">{leaders || <span className="muted">-</span>}</td>
                    <td><Link className="btn btn-sm btn-ghost" to={`/admin/c/${k}`}>ניהול</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
      <div className="grid-2">
        <Section title="משוחקים עכשיו" icon="🔴" actions={<Link to="/admin/games" className="btn btn-sm btn-primary">⚡ הזנת תוצאות</Link>}>
          {live.length ? <div className="games-list">{live.map((g) => <GameCard key={g.id} game={g} compact onClick={() => setSel(g)} />)}</div> : <Empty icon="😴" text="אין משחקים חיים" />}
          {next.length > 0 && <><h4>הבאים בתור</h4><div className="games-list">{next.map((g) => <GameCard key={g.id} game={g} compact onClick={() => setSel(g)} />)}</div></>}
        </Section>
        <Section title="דירוג כללי (פנימי)" icon="⭐" actions={<Link to="/admin/overall" className="btn btn-sm btn-ghost">פירוט</Link>}>
          <p className="small">{confirmed}/{comps.length} תחרויות אושרו. {o.final ? <b className="ok">הדירוג הסופי מפורסם.</b> : 'הדירוג הכללי עדיין לא מוצג כסופי בציבור.'}</p>
          <ol className="mini-rank">{o.rows.slice(0, 7).map((r) => <li key={r.teamId}><span>{r.rank}.</span><TeamBadge team={state.teams.find((t) => t.id === r.teamId)} /><b>{r.total}</b></li>)}</ol>
        </Section>
      </div>
      {sel && <ResultModal game={sel} onClose={() => setSel(null)} />}
    </>
  );
}
const Stat = ({ n, label, icon }) => <div className="stat card"><span className="stat-icon">{icon}</span><b>{n}</b><span>{label}</span></div>;

// ---------- quick results ----------
export function GamesAdmin() {
  const { state } = useStore();
  const [comp, setComp] = useState('');
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null);
  const comps = competitionsList(state);
  const list = sortGames(state.games.filter((g) => {
    if (g.status === 'bye' || !comps.includes(g.comp)) return false;
    if (comp && g.comp !== comp) return false;
    if (state.competitions[g.comp].type === 'individual' && state.competitions[g.comp].bracket?.status !== 'locked') return false;
    if (status === 'open' && g.status === 'done') return false;
    if (status && status !== 'open' && g.status !== status) return false;
    if (q) {
      const names = [g.a, g.b].map((id) => (state.competitions[g.comp].type === 'individual'
        ? state.competitions.tabletennis.players.find((p) => p.id === id)?.name + ' ' + state.teams.find((t) => t.id === state.competitions.tabletennis.players.find((p) => p.id === id)?.teamId)?.name
        : state.teams.find((t) => t.id === id)?.name)).join(' ');
      if (!names.includes(q)) return false;
    }
    return true;
  }));
  return (
    <>
      <h1 className="page-title">⚡ הזנת תוצאות מהירה</h1>
      <p className="muted">לחצו על משחק כדי להזין תוצאה. משחקים שעדיין אין להם משתתפים (למשל גמר) יתעדכנו אוטומטית.</p>
      <div className="filters card">
        <div className="chips">
          <button className={`chip ${!comp ? 'on' : ''}`} onClick={() => setComp('')}>הכול</button>
          {comps.map((k) => <button key={k} className={`chip ${comp === k ? 'on' : ''}`} onClick={() => setComp(k)}>{state.competitions[k].icon} {state.competitions[k].name}</button>)}
        </div>
        <div className="chips">
          {[['open', 'פתוחים'], ['live', STATUS_LABEL.live], ['scheduled', STATUS_LABEL.scheduled], ['done', STATUS_LABEL.done], ['', 'הכול']].map(([v, l]) => (
            <button key={v} className={`chip ${status === v ? 'on' : ''}`} onClick={() => setStatus(v)}>{l}</button>
          ))}
        </div>
        <input className="search" placeholder="🔍 חיפוש כיתה / שחקן" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.length ? <div className="games-grid">{list.map((g) => <GameCard key={g.id} game={g} onClick={() => setSel(g)} />)}</div> : <Empty icon="🎉" text="אין משחקים להצגה" />}
      {sel && <ResultModal game={sel} onClose={() => setSel(null)} />}
    </>
  );
}

// ---------- teams ----------
export function TeamsAdmin() {
  const { state, dispatch } = useStore();
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0891b2');
  const [merge, setMerge] = useState([]);
  const [mergeName, setMergeName] = useState('');
  const add = async (e) => { e.preventDefault(); if (await dispatch({ type: 'team.add', name, color })) setName(''); };
  return (
    <>
      <h1 className="page-title">👥 כיתות וקבוצות</h1>
      <Section title="הוספת כיתה / קבוצה" icon="➕">
        <form className="row gap wrap align-end" onSubmit={add}>
          <label className="field grow">שם<input value={name} onChange={(e) => setName(e.target.value)} placeholder="לדוגמה: י׳9" required /></label>
          <label className="field">צבע<input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
          <button className="btn btn-primary">הוספה</button>
        </form>
      </Section>
      <Section title={`כיתות (${state.teams.length})`} icon="🎽">
        <div className="team-list">
          {state.teams.map((t) => <TeamRow key={t.id} t={t} sel={merge.includes(t.id)} onSel={(v) => setMerge((m) => (v ? [...m, t.id] : m.filter((x) => x !== t.id)))} />)}
        </div>
      </Section>
      <Section title="איחוד כיתות" icon="🔗">
        <p className="small muted">סמנו 2 כיתות או יותר ברשימה למעלה (☐ איחוד) כדי לאחד אותן לקבוצה אחת (כמו י׳7+י׳8). ניתן לאחד רק כיתות שעדיין לא שיחקו.</p>
        <div className="row gap wrap align-end">
          <span>נבחרו: {merge.map((id) => state.teams.find((t) => t.id === id)?.name).join(' + ') || '-'}</span>
          <label className="field">שם הקבוצה המאוחדת<input value={mergeName} onChange={(e) => setMergeName(e.target.value)} placeholder="אוטומטי" /></label>
          <button className="btn btn-primary" disabled={merge.length < 2} onClick={async () => { if (await dispatch({ type: 'team.merge', ids: merge, name: mergeName })) { setMerge([]); setMergeName(''); } }}>איחוד</button>
        </div>
      </Section>
      <Section title="שיבוץ לתחרויות" icon="🗂️">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th className="ta-start">כיתה</th>{COMP_KEYS.map((k) => <th key={k}>{state.competitions[k].icon} {state.competitions[k].name}</th>)}</tr></thead>
            <tbody>{state.teams.filter((t) => t.active).map((t) => (
              <tr key={t.id}><td className="ta-start"><TeamBadge team={t} /></td>{COMP_KEYS.map((k) => {
                const c = state.competitions[k];
                if (c.type === 'individual') return <td key={k}>{c.players.filter((p) => p.teamId === t.id).length}/{c.repsPerTeam} נציגים</td>;
                const inC = !c.participants || c.participants.includes(t.id);
                const grp = c.groups.find((g) => g.teamIds.includes(t.id));
                return <td key={k}>{inC ? (grp ? grp.name : '✓') : '—'}</td>;
              })}</tr>
            ))}</tbody>
          </table>
        </div>
        <p className="small muted">שיבוץ משתתפים ובתים מתבצע בעמוד הניהול של כל תחרות. נציגי טניס שולחן נרשמים בעמוד טניס שולחן.</p>
      </Section>
    </>
  );
}

function TeamRow({ t, sel, onSel }) {
  const { dispatch } = useStore();
  const [name, setName] = useState(t.name);
  const up = (patch) => dispatch({ type: 'team.update', id: t.id, patch });
  return (
    <div className={`team-row ${t.active ? '' : 'inactive'}`}>
      <ImageInput value={t.icon} onChange={(icon) => up({ icon })} max={128} label="סמל" round />
      <input type="color" value={t.color} onChange={(e) => up({ color: e.target.value })} aria-label="צבע" />
      <input className="grow" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== t.name && up({ name })} aria-label="שם" />
      <label className="check"><input type="checkbox" checked={t.active} onChange={(e) => up({ active: e.target.checked })} /> פעילה</label>
      <label className="check"><input type="checkbox" checked={sel} onChange={(e) => onSel(e.target.checked)} /> איחוד</label>
      <button className="icon-btn danger" title="מחיקה" onClick={() => dispatch({ type: 'team.delete', id: t.id })}>🗑️</button>
    </div>
  );
}

// ---------- overall ----------
export function OverallAdmin() {
  const { state, dispatch } = useStore();
  const s = state.settings;
  const { draft, set, dirty, reset } = useDraft({ placePoints: s.placePoints, ttCount: s.ttCount, ttCombine: s.ttCombine, overallTiebreakers: s.overallTiebreakers });
  const o = computeOverall(state, { provisional: true });
  const comps = competitionsList(state);
  const [manual, setManual] = useState(s.overallManualOrder?.length ? s.overallManualOrder : o.rows.map((r) => r.teamId));
  const tied = o.unresolvedTop || o.unresolvedSecond; // only ties that block crowning champion / runner-up
  const move = (arr, i, d) => { const a = [...arr]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a; };
  return (
    <>
      <h1 className="page-title">⭐ דירוג כללי</h1>
      <Section title="מצב" icon="📌">
        <div className="row gap wrap">{comps.map((k) => {
          const c = state.competitions[k];
          return <span key={k} className={`os-chip ${c.placements?.confirmed ? 'done' : ''}`}>{c.icon} {c.name}: {c.placements?.confirmed ? 'אושר ✓' : 'טרם אושר'}</span>;
        })}</div>
        <p>{o.final ? <b className="ok">כל התחרויות אושרו - הדירוג הסופי, האלופה והסגנית מוצגים לציבור 🎉</b> : 'הדירוג הסופי יוצג לציבור רק לאחר אישור הדירוג בכל 4 התחרויות. למטה: חישוב פנימי זמני (כולל תוצאות שטרם אושרו).'}</p>
      </Section>
      <Section title={o.final ? 'הדירוג הסופי' : 'חישוב זמני (פנימי בלבד)'} icon="📊"><OverallTable provisional /></Section>
      <Section title="הגדרות ניקוד" icon="🧮">
        <p className="small muted">נקודות שהכיתה מקבלת בדירוג הכללי לפי המקום הסופי שלה בכל תחרות.</p>
        <div className="table-wrap">
          <table className="table pp-table">
            <thead><tr><th className="ta-start">תחרות</th><th>🥇 מקום 1</th><th>🥈 מקום 2</th><th>🥉 מקום 3</th></tr></thead>
            <tbody>{COMP_KEYS.map((k) => (
              <tr key={k}>
                <td className="ta-start"><b>{state.competitions[k].icon} {state.competitions[k].name}</b></td>
                {['first', 'second', 'third'].map((f) => (
                  <td key={f}><input type="number" min="0" aria-label={`${state.competitions[k].name} ${f}`} value={draft.placePoints?.[k]?.[f] ?? 0}
                    onChange={(e) => set('placePoints', { ...draft.placePoints, [k]: { ...draft.placePoints?.[k], [f]: e.target.value } })} /></td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <h4>טניס שולחן</h4>
        <label className="check"><input type="checkbox" checked={draft.ttCount} onChange={(e) => set('ttCount', e.target.checked)} /> נקודות טניס שולחן נזקפות לכיתות</label>
        <label className="check"><input type="checkbox" checked={draft.ttCombine} onChange={(e) => set('ttCombine', e.target.checked)} /> אם שני נציגי הכיתה זכו במקום - הנקודות שלהם מצטברות (אחרת נספרת התוצאה הטובה)</label>
        <h4>סדר שוברי שוויון</h4>
        <OrderList items={draft.overallTiebreakers} labels={OVERALL_TIEBREAKERS} all={Object.keys(OVERALL_TIEBREAKERS)} onChange={(v) => set('overallTiebreakers', v)} />
        <p className="small muted">אם עדיין יש שוויון - נדרשת הכרעת מנהל (למטה).</p>
        <SaveBar dirty={dirty} onReset={reset} onSave={() => dispatch({ type: 'scoring.update', patch: draft })} />
      </Section>
      <Section title="הכרעת מנהל בשוויון" icon="⚖️">
        {tied ? <p className="warn">יש שוויון שמונע הכרזה על האלופה או על הסגנית. קבעו סדר הכרעה ושמרו.</p> : <p className="small muted">אין כרגע שוויון שלא הוכרע. הסדר כאן משמש רק כשכל שוברי השוויון זהים.</p>}
        <ol className="order-list">
          {manual.map((id, i) => (
            <li key={id}><TeamBadge team={state.teams.find((t) => t.id === id)} />
              <span className="row gap-s"><button className="icon-btn" disabled={!i} onClick={() => setManual(move(manual, i, -1))}>▲</button><button className="icon-btn" disabled={i === manual.length - 1} onClick={() => setManual(move(manual, i, 1))}>▼</button></span>
            </li>
          ))}
        </ol>
        <button className="btn btn-primary btn-sm" onClick={() => dispatch({ type: 'scoring.update', patch: { overallManualOrder: manual } })}>שמירת סדר הכרעה</button>
      </Section>
    </>
  );
}

export function OrderList({ items, labels, all, onChange }) {
  const off = all.filter((x) => !items.includes(x));
  const move = (i, d) => { const a = [...items]; [a[i], a[i + d]] = [a[i + d], a[i]]; onChange(a); };
  return (
    <div>
      <ol className="order-list">
        {items.map((k, i) => (
          <li key={k}><span>{labels[k]}</span>
            <span className="row gap-s">
              <button type="button" className="icon-btn" disabled={!i} onClick={() => move(i, -1)}>▲</button>
              <button type="button" className="icon-btn" disabled={i === items.length - 1} onClick={() => move(i, 1)}>▼</button>
              <button type="button" className="icon-btn danger" onClick={() => onChange(items.filter((x) => x !== k))}>✕</button>
            </span>
          </li>
        ))}
      </ol>
      {off.length > 0 && <div className="chips">{off.map((k) => <button type="button" key={k} className="chip" onClick={() => onChange([...items, k])}>+ {labels[k]}</button>)}</div>}
    </div>
  );
}

// ---------- event settings ----------
export function SettingsAdmin() {
  const { state, dispatch, api, setToken, token } = useStore();
  const { toast } = useUI();
  const s = state.settings;
  const { draft, set, dirty, reset } = useDraft({
    title: s.title, schoolName: s.schoolName, year: s.year, subtitle: s.subtitle, eventDate: s.eventDate, startTime: s.startTime,
    showCountdown: s.showCountdown, logo: s.logo, banner: s.banner, display: s.display,
  });
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const fileRef = useRef();
  const changePw = async (e) => {
    e.preventDefault();
    if (pw.next !== pw.again) return toast('הסיסמאות החדשות אינן תואמות', 'err');
    try {
      const r = await api('/api/password', { method: 'POST', body: JSON.stringify({ current: pw.current, next: pw.next }) });
      setToken(r.token); setPw({ current: '', next: '', again: '' }); toast('הסיסמה הוחלפה');
    } catch (x) { toast(x.message, 'err'); }
  };
  const exportData = async () => {
    const res = await fetch('/api/export', { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sportsday-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    a.click();
  };
  const importData = async (f) => {
    try { const data = JSON.parse(await f.text()); await dispatch({ type: 'data.import', data }); } catch { toast('קובץ לא תקין', 'err'); }
  };
  return (
    <>
      <h1 className="page-title">⚙️ הגדרות אירוע</h1>
      <Section title="מיתוג ופרטי האירוע" icon="🎨">
        <div className="form-grid">
          <label className="field span-2">כותרת האירוע<input value={draft.title} onChange={(e) => set('title', e.target.value)} /></label>
          <label className="field">שם בית הספר<input value={draft.schoolName} onChange={(e) => set('schoolName', e.target.value)} /></label>
          <label className="field">שנה<input value={draft.year} onChange={(e) => set('year', e.target.value)} /></label>
          <label className="field span-2">כותרת משנה<input value={draft.subtitle} onChange={(e) => set('subtitle', e.target.value)} /></label>
          <label className="field">תאריך האירוע<input type="date" value={draft.eventDate} onChange={(e) => set('eventDate', e.target.value)} /></label>
          <label className="field">שעת התחלה<input type="time" value={draft.startTime} onChange={(e) => set('startTime', e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={draft.showCountdown} onChange={(e) => set('showCountdown', e.target.checked)} /> הצגת ספירה לאחור בעמוד הבית</label>
        <div className="grid-2">
          <div><h4>לוגו בית הספר</h4><ImageInput value={draft.logo} onChange={(v) => set('logo', v)} max={400} /></div>
          <div><h4>תמונת רקע (באנר)</h4><ImageInput value={draft.banner} onChange={(v) => set('banner', v)} max={1600} /></div>
        </div>
        <h4>מצב תצוגה (מסך גדול) · <a href="/display" target="_blank" rel="noreferrer">פתיחה ↗</a></h4>
        <div className="form-grid">
          <label className="field">שניות לכל שקופית<input type="number" min="5" max="120" value={draft.display.rotateSeconds} onChange={(e) => set('display', { ...draft.display, rotateSeconds: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={draft.display.showOverall !== false} onChange={(e) => set('display', { ...draft.display, showOverall: e.target.checked })} /> הצגת שקופית דירוג כללי</label>
        </div>
        <SaveBar dirty={dirty} onReset={reset} onSave={() => dispatch({ type: 'settings.update', patch: draft })} />
      </Section>
      <Section title="החלפת סיסמת מנהל" icon="🔒">
        <form className="form-grid" onSubmit={changePw}>
          <label className="field">סיסמה נוכחית<input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></label>
          <label className="field">סיסמה חדשה<input type="password" minLength={6} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></label>
          <label className="field">אימות סיסמה<input type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} required /></label>
          <div className="align-end row"><button className="btn btn-primary">החלפה</button></div>
        </form>
        <p className="small muted">החלפת הסיסמה מנתקת את כל המכשירים האחרים המחוברים כמנהל.</p>
      </Section>
      <Section title="גיבוי ושחזור" icon="💾">
        <p className="small muted">מומלץ להוריד גיבוי לפני האירוע ובמהלכו.</p>
        <div className="row gap wrap">
          <button className="btn btn-primary" onClick={exportData}>⬇️ הורדת גיבוי</button>
          <button className="btn btn-ghost" onClick={() => fileRef.current.click()}>⬆️ שחזור מגיבוי</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; f && importData(f); }} />
          <button className="btn btn-danger" onClick={() => dispatch({ type: 'data.reset' })}>🧨 איפוס כל המערכת</button>
        </div>
      </Section>
    </>
  );
}
