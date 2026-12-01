import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useStore } from '../../store.jsx';
import { Modal } from '../../ui.jsx';
import { Side, stageText } from '../../components/Sports.jsx';
import { STATUS_LABEL, compParticipants } from '../../../shared/logic.js';
import { COMP_KEYS } from '../../../shared/defaults.js';

export function Login() {
  const { login, state } = useStore();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await login(pw); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-page">
      <form className="card login" onSubmit={submit}>
        {state.settings.logo ? <img src={state.settings.logo} alt="" className="login-logo" /> : <div className="login-logo ph">🏆</div>}
        <h1>ממשק ניהול</h1>
        <p className="muted">{state.settings.title}</p>
        <label className="field">
          סיסמת מנהל
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="current-password" required />
        </label>
        {err && <div className="form-error" role="alert">{err}</div>}
        <button className="btn btn-primary btn-lg w100" disabled={busy || !pw}>{busy ? 'מתחבר…' : 'כניסה'}</button>
        <Link to="/" className="btn btn-link">← חזרה לאתר</Link>
      </form>
    </div>
  );
}

export function AdminLayout() {
  const { isAdmin, logout, state, online } = useStore();
  const loc = useLocation();
  if (!isAdmin) return <Login />;
  const links = [
    ['/admin', 'לוח בקרה', '📊'], ['/admin/games', 'הזנת תוצאות', '⚡'],
    ...COMP_KEYS.map((k) => [`/admin/c/${k}`, state.competitions[k].name, state.competitions[k].icon]),
    ['/admin/teams', 'כיתות וקבוצות', '👥'], ['/admin/overall', 'דירוג כללי', '⭐'], ['/admin/settings', 'הגדרות אירוע', '⚙️'],
  ];
  return (
    <div className="admin">
      <header className="admin-top">
        <Link to="/admin" className="admin-brand">⚙️ ניהול יום הספורט</Link>
        <div className="row gap">
          {!online && <span className="pill pill-err">לא מחובר</span>}
          <Link to="/" target="_blank" className="btn btn-sm btn-ghost-light">👁️ <span className="hide-sm">לאתר</span></Link>
          <button className="btn btn-sm btn-ghost-light" onClick={logout}>יציאה</button>
        </div>
      </header>
      <nav className="admin-nav" aria-label="ניווט ניהול">
        {links.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/admin'} className="admin-link"><span>{icon}</span>{label}</NavLink>
        ))}
      </nav>
      {state.storage && !state.storage.persistent && (
        <div className="offline">⚠️ מסד הנתונים עדיין לא מחובר - שינויים לא יישמרו לצמיתות. אין להזין נתונים אמיתיים עד לחיבור Supabase.</div>
      )}
      <main className="admin-main container" key={loc.pathname}><Outlet /></main>
    </div>
  );
}

// ---------- result entry ----------
export function ResultModal({ game: g0, onClose }) {
  const { state, dispatch } = useStore();
  const g = state.games.find((x) => x.id === g0.id) || g0;
  const c = state.competitions[g.comp];
  const [a, setA] = useState(g.scoreA ?? '');
  const [b, setB] = useState(g.scoreB ?? '');
  const [winner, setWinner] = useState(g.winner || '');
  const [busy, setBusy] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const ko = g.stage !== 'group';
  const winnerPick = c.scoreMode === 'free' && !c.requireScore;
  const drawOk = !ko && c.allowDraws;
  const ready = g.a && g.b;

  const run = async (action) => { setBusy(true); const ok = await dispatch(action); setBusy(false); return ok; };
  const save = async () => { if (await run({ type: 'game.result', id: g.id, scoreA: a, scoreB: b, winner: winner || null })) onClose(); };
  const live = async () => { await run({ type: 'game.result', id: g.id, scoreA: a, scoreB: b, live: true }); };
  const reset = async () => { if (await run({ type: 'game.reset', id: g.id })) { setA(''); setB(''); setWinner(''); } };
  const inc = (set, v) => set((x) => Math.max(0, (Number(x) || 0) + v));
  const target = c.scoreMode === 'target' ? c.target : null;
  const quickWin = (other) => { const o = Number(other) || 0; return !c.winBy2 || o <= target - 2 ? target : o + 2; };

  const scoreBox = (side, val, set) => (
    <div className={`score-box ${winner === side ? 'is-winner' : ''}`}>
      <Side comp={g.comp} id={g[side]} size="lg" />
      <div className="score-ctrl">
        <button type="button" className="sc-btn" onClick={() => inc(set, -1)} aria-label="הפחת">−</button>
        <input className="score-input" inputMode="numeric" pattern="[0-9]*" value={val} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} aria-label="תוצאה" />
        <button type="button" className="sc-btn" onClick={() => inc(set, 1)} aria-label="הוסף">+</button>
      </div>
      {target && <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(String(quickWin(side === 'a' ? b : a)))}>🏆 ניצחון</button>}
      {winnerPick && <button type="button" className={`btn btn-sm ${winner === side ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setWinner(winner === side ? '' : side)}>🏆 מנצח/ת</button>}
    </div>
  );

  return (
    <Modal title={`${c.icon} ${c.name} · ${stageText(state, g)}`} onClose={onClose}>
      {g.status === 'bye' ? <p>משחק BYE - השחקן עולה אוטומטית לשלב הבא.</p> : !ready ? (
        <p className="notice">המשתתפים במשחק זה טרם נקבעו{g.src ? ' - הם ייקבעו אוטומטית לפי תוצאות המשחקים הקודמים.' : '.'}</p>
      ) : (
        <>
          <div className="score-entry">
            {scoreBox('a', a, setA)}
            <div className="vs">VS</div>
            {scoreBox('b', b, setB)}
          </div>
          {drawOk && <div className="center"><button type="button" className={`btn btn-sm ${winner === 'draw' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setWinner(winner === 'draw' ? '' : 'draw')}>🤝 תיקו</button></div>}
          <p className="hint">
            {c.scoreMode === 'target' ? `משחק עד ${c.target}${c.winBy2 ? `, ניצחון בהפרש 2 (ב-${c.target - 1}:${c.target - 1} ממשיכים עד יתרון 2)` : ''}.`
              : winnerPick ? 'אפשר להזין תוצאה, או רק לבחור מנצח/ת.' : ko ? 'בשלב זה אין תיקו - יש להזין תוצאה סופית כולל הארכה.' : 'יש להזין תוצאה סופית.'}
          </p>
          <div className="row gap wrap modal-actions">
            <button className="btn btn-primary btn-lg grow" disabled={busy} onClick={save}>✅ שמירת תוצאה סופית</button>
            <button className="btn btn-live" disabled={busy} onClick={live}>🔴 עדכון חי</button>
            {g.status !== 'scheduled' && <button className="btn btn-ghost danger" disabled={busy} onClick={reset}>↺ איפוס</button>}
          </div>
          <p className="small muted center">סטטוס נוכחי: {STATUS_LABEL[g.status]}</p>
        </>
      )}
      <button className="btn btn-link" onClick={() => setShowEdit((x) => !x)}>{showEdit ? '▲' : '▼'} עריכת פרטי משחק (שעה, מיקום{!g.src ? ', משתתפים' : ''})</button>
      {showEdit && <GameDetailsForm g={g} onDeleted={onClose} />}
    </Modal>
  );
}

function GameDetailsForm({ g, onDeleted }) {
  const { state, dispatch } = useStore();
  const c = state.competitions[g.comp];
  const [time, setTime] = useState(g.time || '');
  const [location, setLocation] = useState(g.location || '');
  const [pa, setPa] = useState(g.a || '');
  const [pb, setPb] = useState(g.b || '');
  const options = c.type === 'individual'
    ? c.players.map((p) => ({ id: p.id, name: `${p.name} (${state.teams.find((t) => t.id === p.teamId)?.name})` }))
    : (g.stage === 'group' ? c.groups.find((x) => x.id === g.groupId)?.teamIds || [] : compParticipants(state, g.comp)).map((id) => ({ id, name: state.teams.find((t) => t.id === id)?.name }));
  const canEditSides = !g.src && g.status === 'scheduled' && !(c.type === 'individual');
  const save = () => {
    const patch = { time, location };
    if (canEditSides && (pa !== (g.a || '') || pb !== (g.b || ''))) Object.assign(patch, { a: pa || null, b: pb || null });
    dispatch({ type: 'game.update', id: g.id, patch });
  };
  return (
    <div className="details-form">
      <div className="form-grid">
        <label className="field">שעה<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className="field">מגרש / מיקום<input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="לדוגמה: אולם ספורט" /></label>
        {canEditSides && <>
          <label className="field">צד א׳<select value={pa} onChange={(e) => setPa(e.target.value)}><option value="">-- טרם נקבע --</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
          <label className="field">צד ב׳<select value={pb} onChange={(e) => setPb(e.target.value)}><option value="">-- טרם נקבע --</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        </>}
      </div>
      {!canEditSides && !g.src && g.status !== 'scheduled' && c.type === 'team' && <p className="small muted">כדי להחליף משתתפים יש לאפס את המשחק קודם.</p>}
      <div className="row gap wrap">
        <button className="btn btn-primary btn-sm" onClick={save}>שמירת פרטים</button>
        {c.type === 'team' && !g.src && (
          <button className="btn btn-ghost btn-sm danger" onClick={async () => { if (await dispatch({ type: 'game.delete', id: g.id })) onDeleted(); }}>🗑️ מחיקת משחק</button>
        )}
      </div>
    </div>
  );
}
