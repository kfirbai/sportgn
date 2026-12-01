import { useState } from 'react';
import { useStore } from '../../store.jsx';
import { Empty, ImageInput, Modal, Section, StatusPill, TeamBadge } from '../../ui.jsx';
import { Bracket } from '../../components/Sports.jsx';
import { ResultModal } from './AdminCommon.jsx';
import { CompSettings, PlacementsAdmin } from './AdminCompetition.jsx';
import { compGames, compStatus } from '../../../shared/logic.js';

export default function TTAdmin() {
  const { state, dispatch } = useStore();
  const c = state.competitions.tabletennis;
  const [sel, setSel] = useState(null);
  const [swapA, setSwapA] = useState(null);
  const b = c.bracket;
  const games = compGames(state, 'tabletennis');
  const played = games.filter((g) => g.status === 'done').length;
  const activeTeams = state.teams.filter((t) => t.active);
  const totalReps = c.players.filter((p) => p.active !== false).length;

  const onSelect = (g) => {
    if (b?.status === 'locked') return setSel(g);
    // draft: swap tool
    const pid = g.a; // picking first slot of match; offer explicit picker
    setSwapA({ game: g, pid });
  };

  return (
    <div style={{ '--c': c.color }}>
      <div className="comp-hero admin">
        <span className="ch-icon">{c.icon}</span>
        <div><h1>ניהול טניס שולחן</h1><p>טורניר נוקאאוט אישי · עד {c.target}, הפרש 2 · {c.repsPerTeam} נציגים לכל כיתה</p></div>
        <StatusPill status={compStatus(state, 'tabletennis')} />
      </div>
      <ol className="stepper">
        {[['רישום נציגים', totalReps >= 2], ['הגרלה', !!b], ['תצוגה מקדימה ואישור', b?.status === 'locked'], ['משחקים', played > 0], ['פודיום', c.placements?.confirmed]].map(([l, d], i) => (
          <li key={l} className={d ? 'done' : ''}><span>{d ? '✓' : i + 1}</span>{l}</li>
        ))}
      </ol>

      <Section title={`רישום נציגים (${totalReps}/${activeTeams.length * c.repsPerTeam})`} icon="👥">
        {b && <p className="notice small">ההגרלה בוצעה - הוספה/מחיקה/שינוי כיתה דורשים איפוס הטורניר. ניתן לערוך שם או להחליף שחקן שעוד לא שיחק.</p>}
        <div className="tt-classes">
          {activeTeams.map((t) => <ClassReps key={t.id} team={t} locked={!!b} />)}
        </div>
      </Section>

      <Section title="הגרלת טבלת הטורניר" icon="🎲" actions={b && <button className="btn btn-sm btn-ghost danger" onClick={() => dispatch({ type: 'tt.reset' })}>🧨 איפוס הטורניר</button>}>
        <ul className="small muted rules-list">
          <li>ההגרלה אקראית, אך נציגי אותה כיתה לא ייפגשו בסיבוב הראשון - ומשובצים בחצאים שונים של הטבלה (ייפגשו לכל המוקדם בגמר).</li>
          <li>אם מספר השחקנים אינו חזקה של 2 - מחולקות עליות ללא משחק (BYE) באופן אקראי ומאוזן. BYE אינו נספר כמשחק.</li>
        </ul>
        {!b && <button className="btn btn-primary btn-lg" disabled={totalReps < 2} onClick={() => dispatch({ type: 'tt.generate' })}>🎲 ביצוע הגרלה</button>}
        {b?.status === 'draft' && (
          <div className="draft-box">
            <b>📝 טיוטת הגרלה</b> - לא מוצגת לציבור. {b.players} שחקנים, טבלת {b.size}{b.byes ? `, ${b.byes} BYE` : ''}.
            <p className="small">ניתן ללחוץ על משחק כדי להחליף מיקום בין שני שחקנים.</p>
            <div className="row gap wrap">
              <button className="btn btn-ghost" onClick={() => dispatch({ type: 'tt.generate' })}>🔄 הגרלה מחדש</button>
              <button className="btn btn-primary" onClick={() => dispatch({ type: 'tt.lock' })}>🔒 אישור, נעילה ופרסום</button>
            </div>
          </div>
        )}
        {b?.status === 'locked' && (
          <div className="row gap wrap"><b className="ok">🔒 ההגרלה נעולה ומפורסמת.</b><button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: 'tt.unlock' })}>ביטול נעילה</button></div>
        )}
      </Section>

      {b && (
        <Section title={b.status === 'locked' ? 'טבלת הטורניר - לחצו על משחק להזנת תוצאה' : 'תצוגה מקדימה'} icon="🌳">
          <Bracket comp="tabletennis" onSelect={onSelect} />
        </Section>
      )}
      {!b && <Section title="טבלת הטורניר" icon="🌳"><Empty icon="🎲" text="טרם בוצעה הגרלה" /></Section>}

      <PlacementsAdmin k="tabletennis" />
      <CompSettings k="tabletennis" />
      {sel && <ResultModal game={sel} onClose={() => setSel(null)} />}
      {swapA && <SwapModal g={swapA.game} onClose={() => setSwapA(null)} />}
    </div>
  );
}

function SwapModal({ g, onClose }) {
  const { state, dispatch } = useStore();
  const c = state.competitions.tabletennis;
  const r1 = compGames(state, 'tabletennis').filter((x) => !x.src);
  const inR1 = r1.flatMap((x) => [x.a, x.b]).filter(Boolean);
  const [a, setA] = useState(g.a || '');
  const [b, setB] = useState('');
  if (g.src) return <Modal title="החלפת מיקום" onClose={onClose}><p>ניתן להחליף מיקומים רק בסיבוב הראשון.</p></Modal>;
  const label = (id) => { const p = c.players.find((x) => x.id === id); return `${p?.name} (${state.teams.find((t) => t.id === p?.teamId)?.name})`; };
  return (
    <Modal title="החלפת מיקום בין שחקנים (טיוטה)" onClose={onClose}>
      <div className="form-grid">
        <label className="field">שחקן<select value={a} onChange={(e) => setA(e.target.value)}>{[g.a, g.b].filter(Boolean).map((id) => <option key={id} value={id}>{label(id)}</option>)}</select></label>
        <label className="field">להחליף עם<select value={b} onChange={(e) => setB(e.target.value)}><option value="">--</option>{inR1.filter((id) => id !== a).map((id) => <option key={id} value={id}>{label(id)}</option>)}</select></label>
      </div>
      <button className="btn btn-primary" disabled={!a || !b} onClick={async () => { if (await dispatch({ type: 'tt.swap', a, b })) onClose(); }}>החלפה</button>
    </Modal>
  );
}

function ClassReps({ team, locked }) {
  const { state, dispatch } = useStore();
  const c = state.competitions.tabletennis;
  const reps = c.players.filter((p) => p.teamId === team.id);
  const [name, setName] = useState('');
  const [num, setNum] = useState('');
  const full = reps.filter((p) => p.active !== false).length >= c.repsPerTeam;
  return (
    <div className="tt-class" style={{ '--tc': team.color }}>
      <div className="tt-class-head"><TeamBadge team={team} /><span className={`small ${full ? 'ok' : 'muted'}`}>{reps.length}/{c.repsPerTeam}</span></div>
      {reps.map((p) => <PlayerRow key={p.id} p={p} locked={locked} />)}
      {!full && !locked && (
        <form className="row gap-s" onSubmit={async (e) => { e.preventDefault(); if (await dispatch({ type: 'tt.addPlayer', name, teamId: team.id, number: num })) { setName(''); setNum(''); } }}>
          <input className="grow" placeholder="שם מלא" value={name} onChange={(e) => setName(e.target.value)} required />
          <input className="w-num" placeholder="מס׳" value={num} onChange={(e) => setNum(e.target.value)} />
          <button className="btn btn-sm btn-primary">+</button>
        </form>
      )}
    </div>
  );
}

function PlayerRow({ p, locked }) {
  const { state, dispatch } = useStore();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: p.name, number: p.number || '', teamId: p.teamId });
  const [replace, setReplace] = useState(false);
  if (!edit && !replace) {
    return (
      <div className={`player-row ${p.active === false ? 'inactive' : ''}`}>
        {p.photo ? <img src={p.photo} alt="" className="pl-photo" /> : <span className="pl-photo ph">🏓</span>}
        <span className="grow">{p.name}{p.number && <span className="muted small"> #{p.number}</span>}</span>
        <button className="icon-btn" title="עריכה" onClick={() => setEdit(true)}>✏️</button>
        {locked && <button className="icon-btn" title="החלפת שחקן" onClick={() => setReplace(true)}>🔁</button>}
        {!locked && <button className="icon-btn danger" title="הסרה" onClick={() => dispatch({ type: 'tt.deletePlayer', id: p.id })}>🗑️</button>}
      </div>
    );
  }
  if (replace) {
    return (
      <form className="player-edit" onSubmit={async (e) => { e.preventDefault(); if (await dispatch({ type: 'tt.replacePlayer', id: p.id, name: f.name, number: f.number })) setReplace(false); }}>
        <b className="small">החלפת {p.name} בשחקן אחר מאותה כיתה:</b>
        <input placeholder="שם השחקן המחליף" value={f.name === p.name ? '' : f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <div className="row gap-s"><button className="btn btn-sm btn-primary">החלפה</button><button type="button" className="btn btn-sm btn-ghost" onClick={() => setReplace(false)}>ביטול</button></div>
      </form>
    );
  }
  return (
    <form className="player-edit" onSubmit={async (e) => {
      e.preventDefault();
      const patch = { name: f.name, number: f.number };
      if (!locked && f.teamId !== p.teamId) patch.teamId = f.teamId;
      if (await dispatch({ type: 'tt.updatePlayer', id: p.id, patch })) setEdit(false);
    }}>
      <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required aria-label="שם" />
      <div className="row gap-s">
        <input className="w-num" placeholder="מס׳" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} />
        {!locked && <select value={f.teamId} onChange={(e) => setF({ ...f, teamId: e.target.value })} aria-label="כיתה">{state.teams.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
      </div>
      <ImageInput value={p.photo} onChange={(photo) => dispatch({ type: 'tt.updatePlayer', id: p.id, patch: { photo } })} max={200} label="תמונה" round />
      <div className="row gap-s"><button className="btn btn-sm btn-primary">שמירה</button><button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdit(false)}>ביטול</button></div>
    </form>
  );
}
