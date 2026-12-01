import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../../store.jsx';
import { Confetti, Empty, Section, StatusPill, TeamBadge, useCountdown } from '../../ui.jsx';
import { Bracket, CompCard, CompStandings, GameCard, OverallTable, Podium, Side, competitionsList, sortGames, TiebreakList } from '../../components/Sports.jsx';
import { compGames, compStatus, computeOverall, isKO, STAGE_LABEL, STATUS_LABEL } from '../../../shared/logic.js';

export function useCelebrate(id, cond) {
  const [run, setRun] = useState(false);
  useEffect(() => {
    if (!cond) return;
    const k = `celebrated-${id}`;
    let seen = false;
    try { seen = sessionStorage.getItem(k); sessionStorage.setItem(k, '1'); } catch { /* ignore */ }
    if (!seen) setRun(true);
  }, [id, cond]);
  return run;
}

export function Brand({ small }) {
  const { state } = useStore();
  const s = state.settings;
  return (
    <Link to="/" className={`brand ${small ? 'small' : ''}`}>
      {s.logo ? <img src={s.logo} alt={s.schoolName} className="brand-logo" /> : <span className="brand-logo ph">🏆</span>}
      <span className="brand-text">
        <b>יום הספורט</b>
        <span>{s.schoolName} · {s.year}</span>
      </span>
    </Link>
  );
}

const NAV = [
  ['/', 'בית', '🏠'], ['/competitions', 'תחרויות', '🏅'], ['/results', 'תוצאות', '📋'], ['/standings', 'טבלאות', '📊'],
  ['/knockout', 'נוקאאוט', '🏆'], ['/overall', 'דירוג כללי', '⭐'],
];

export function PublicLayout() {
  const { online } = useStore();
  return (
    <div className="public">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <Link to="/display" className="btn btn-sm btn-display" title="מצב תצוגה למסך גדול">📺 <span className="hide-sm">מסך גדול</span></Link>
        </div>
        <nav className="mainnav" aria-label="ניווט ראשי">
          {NAV.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className="navlink"><span>{icon}</span>{label}</NavLink>
          ))}
        </nav>
      </header>
      {!online && <div className="offline">⚠️ אין חיבור לשרת - מנסה להתחבר מחדש…</div>}
      <main className="container"><Outlet /></main>
      <footer className="footer">
        <span>בית ספר גן נחום · יום הספורט 2026/27</span>
        <Link to="/admin" className="muted">כניסת מנהל</Link>
      </footer>
    </div>
  );
}

function Countdown() {
  const { state } = useStore();
  const s = state.settings;
  const cd = useCountdown(s.eventDate, s.startTime);
  if (!s.showCountdown || !cd) return null;
  if (cd.done) return <div className="countdown live">🔥 יום הספורט בעיצומו!</div>;
  return (
    <div className="countdown" aria-label="ספירה לאחור">
      {[['ימים', cd.days], ['שעות', cd.hours], ['דקות', cd.mins], ['שניות', cd.secs]].map(([l, v]) => (
        <div key={l} className="cd-box"><b>{String(v).padStart(2, '0')}</b><span>{l}</span></div>
      ))}
    </div>
  );
}

function Hero() {
  const { state } = useStore();
  const s = state.settings;
  return (
    <div className="hero" style={s.banner ? { '--banner': `url(${s.banner})` } : undefined}>
      <div className="hero-inner">
        {s.logo && <img src={s.logo} alt="" className="hero-logo" />}
        <h1>{s.title}</h1>
        {s.subtitle && <p className="hero-sub">{s.subtitle}</p>}
        {s.eventDate && <p className="hero-date">📅 {new Date(s.eventDate).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{s.startTime && ` · ${s.startTime}`}</p>}
        <Countdown />
      </div>
      <div className="hero-balls" aria-hidden="true">🏀 🎯 🏐 🏓</div>
    </div>
  );
}

export function OverallStatus() {
  const { state, team } = useStore();
  const o = computeOverall(state);
  const comps = competitionsList(state);
  const done = comps.filter((k) => state.competitions[k].placements?.confirmed).length;
  if (o.final && !o.unresolvedTop) {
    const champ = team(o.rows[0].teamId);
    return (
      <Link to="/overall" className="champ-banner">
        <span className="trophy">🏆</span>
        <div><small>אלופת יום הספורט</small><b style={{ color: champ.color }}>{champ.name}</b><small>{o.rows[0].total} נקודות</small></div>
      </Link>
    );
  }
  return (
    <div className="overall-status">
      <div className="row gap wrap center">{comps.map((k) => {
        const c = state.competitions[k];
        return <span key={k} className={`os-chip ${c.placements?.confirmed ? 'done' : ''}`}>{c.icon} {c.name} {c.placements?.confirmed ? '✓' : '…'}</span>;
      })}</div>
      <div className="progress big"><div style={{ width: `${(done / comps.length) * 100}%` }} /></div>
      <p>{done}/{comps.length} תחרויות הוכרעו. אליפות יום הספורט תוכרע לאחר סיום כל התחרויות והגמרים.</p>
    </div>
  );
}

export function Home() {
  const { state } = useStore();
  const comps = competitionsList(state);
  const games = state.games.filter((g) => g.status !== 'bye' && state.competitions[g.comp].enabled !== false);
  const live = sortGames(games.filter((g) => g.status === 'live'));
  const latest = [...games.filter((g) => g.status === 'done')].reverse().slice(0, 6);
  const upcoming = sortGames(games.filter((g) => g.status === 'scheduled' && g.a && g.b)).slice(0, 6);
  const teamComps = comps.filter((k) => state.competitions[k].type === 'team' && state.competitions[k].groups.length);
  const ko = comps.filter((k) => compGames(state, k).some(isKO));
  return (
    <>
      <Hero />
      <div className="comp-grid">{comps.map((k) => <CompCard key={k} comp={k} />)}</div>
      <Section title="דירוג כללי" icon="⭐"><OverallStatus /></Section>
      {live.length > 0 && (
        <Section title="משוחקים עכשיו" icon="🔴" className="live-section">
          <div className="games-grid">{live.map((g) => <GameCard key={g.id} game={g} />)}</div>
        </Section>
      )}
      <div className="grid-2">
        <Section title="תוצאות אחרונות" icon="✅" actions={<Link to="/results" className="btn btn-link">לכל התוצאות ←</Link>}>
          {latest.length ? <div className="games-list">{latest.map((g) => <GameCard key={g.id} game={g} compact />)}</div> : <Empty text="עוד לא נרשמו תוצאות" icon="⏳" />}
        </Section>
        <Section title="המשחקים הבאים" icon="⏭️" actions={<Link to="/results?status=scheduled" className="btn btn-link">ללוח המלא ←</Link>}>
          {upcoming.length ? <div className="games-list">{upcoming.map((g) => <GameCard key={g.id} game={g} compact />)}</div> : <Empty text="אין משחקים מתוכננים כרגע" icon="📅" />}
        </Section>
      </div>
      {teamComps.length > 0 && (
        <Section title="טבלאות הבתים" icon="📊" actions={<Link to="/standings" className="btn btn-link">לכל הטבלאות ←</Link>}>
          <CompTabs comps={teamComps} render={(k) => <CompStandings comp={k} compact />} />
        </Section>
      )}
      {ko.length > 0 && (
        <Section title="שלבי ההכרעה" icon="🏆" actions={<Link to="/knockout" className="btn btn-link">לכל העצים ←</Link>}>
          <CompTabs comps={ko} render={(k) => <Bracket comp={k} compact />} initial={ko.includes('tabletennis') ? 'tabletennis' : ko[0]} />
        </Section>
      )}
    </>
  );
}

export function CompTabs({ comps, render, initial }) {
  const { state } = useStore();
  const [tab, setTab] = useState(initial || comps[0]);
  const cur = comps.includes(tab) ? tab : comps[0];
  return (
    <>
      <div className="tabs" role="tablist">
        {comps.map((k) => (
          <button key={k} role="tab" aria-selected={cur === k} className={`tab ${cur === k ? 'active' : ''}`} style={{ '--c': state.competitions[k].color }} onClick={() => setTab(k)}>
            {state.competitions[k].icon} {state.competitions[k].name}
          </button>
        ))}
      </div>
      <div className="tab-body">{render(cur)}</div>
    </>
  );
}

export function Competitions() {
  const { state } = useStore();
  return (
    <>
      <h1 className="page-title">🏅 התחרויות</h1>
      <div className="comp-grid">{competitionsList(state).map((k) => <CompCard key={k} comp={k} />)}</div>
    </>
  );
}

export function CompetitionPage() {
  const { key } = useParams();
  const { state } = useStore();
  const c = state.competitions[key];
  const [tab, setTab] = useState('overview');
  const confirmed = !!c?.placements?.confirmed;
  const celebrate = useCelebrate(`comp-${key}-${c?.placements?.confirmedAt}`, confirmed);
  if (!c || c.enabled === false) return <Empty icon="🤷" text="התחרות לא נמצאה" />;
  const st = compStatus(state, key);
  const games = compGames(state, key);
  const groupGames = sortGames(games.filter((g) => g.stage === 'group'));
  const tabs = [['overview', 'סקירה'], ['schedule', 'לוח ותוצאות'], ...(c.type === 'team' ? [['groups', 'טבלאות']] : []), ['ko', c.type === 'team' ? 'נוקאאוט' : 'טבלת הטורניר'], ['rules', 'חוקים']];
  return (
    <div style={{ '--c': c.color }}>
      <Confetti run={celebrate} />
      <div className="comp-hero">
        <span className="ch-icon">{c.icon}</span>
        <div>
          <h1>{c.name}</h1>
          <p>{c.audience} · {c.format}</p>
        </div>
        <StatusPill status={st} />
      </div>
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'overview' && (
        <>
          <Section title="פודיום" icon="🏆"><Podium comp={key} /></Section>
          {c.type === 'team' ? <Section title="טבלאות הבתים" icon="📊"><CompStandings comp={key} compact /></Section> : null}
          <Section title={c.type === 'team' ? 'שלב הנוקאאוט' : 'טבלת הטורניר'} icon="🌳"><Bracket comp={key} /></Section>
        </>
      )}
      {tab === 'schedule' && (
        <>
          {c.type === 'team' && (
            <Section title="שלב הבתים" icon="📅">
              {groupGames.length ? <div className="games-grid">{groupGames.map((g) => <GameCard key={g.id} game={g} showComp={false} />)}</div> : <Empty text="לוח המשחקים טרם פורסם" icon="📅" />}
            </Section>
          )}
          <Section title={c.type === 'team' ? 'חצי גמר וגמר' : 'משחקי הטורניר'} icon="🏆">
            {games.some(isKO) ? <div className="games-grid">{sortGames(games.filter((g) => isKO(g) && g.status !== 'bye')).map((g) => <GameCard key={g.id} game={g} showComp={false} />)}</div> : <Empty text="טרם נקבע" icon="⏳" />}
          </Section>
        </>
      )}
      {tab === 'groups' && <Section title="טבלאות הבתים" icon="📊"><CompStandings comp={key} /><h4>שוברי שוויון</h4><TiebreakList list={c.tiebreakers} /></Section>}
      {tab === 'ko' && <Section icon="🌳" title={c.type === 'team' ? 'נוקאאוט' : 'טבלת הטורניר'}><Bracket comp={key} /></Section>}
      {tab === 'rules' && (
        <Section title="חוקי התחרות" icon="📜">
          <dl className="facts">
            {c.type === 'team' && <><dt>שחקנים בקבוצה</dt><dd>{c.playersPerTeam}</dd></>}
            <dt>משתתפים</dt><dd>{c.audience}</dd>
            <dt>משך משחק</dt><dd>{c.gameDuration}</dd>
            <dt>מבנה</dt><dd>{c.format}</dd>
            {c.scoreMode === 'target' && <><dt>ניקוד</dt><dd>עד {c.target} נקודות{c.winBy2 ? ', ניצחון בהפרש 2' : ''}</dd></>}
            {c.type === 'team' && <><dt>ניקוד בטבלה</dt><dd>ניצחון {c.points.win} · {c.allowDraws ? `תיקו ${c.points.draw} · ` : ''}הפסד {c.points.loss}</dd></>}
            <dt>מקום שלישי</dt><dd>{c.thirdPlace === 'match' ? 'משחק על המקום ה-3' : 'מקום 3 משותף למפסידות חצי הגמר'}</dd>
          </dl>
          <div className="rules-text">{c.rules}</div>
        </Section>
      )}
    </div>
  );
}

export function Results() {
  const { state } = useStore();
  const [sp, setSp] = useSearchParams();
  const f = { comp: sp.get('comp') || '', team: sp.get('team') || '', group: sp.get('group') || '', stage: sp.get('stage') || '', status: sp.get('status') || '' };
  const setF = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };
  const comps = competitionsList(state);
  const groups = comps.flatMap((k) => state.competitions[k].groups?.map((g) => ({ ...g, comp: k })) || []);
  const teamOf = (comp, id) => (state.competitions[comp].type === 'individual' ? state.competitions.tabletennis.players.find((p) => p.id === id)?.teamId : id);
  const list = useMemo(() => sortGames(state.games.filter((g) => {
    if (g.status === 'bye' || !comps.includes(g.comp)) return false;
    if (f.comp && g.comp !== f.comp) return false;
    if (f.group && g.groupId !== f.group) return false;
    if (f.stage && (f.stage === 'group' ? g.stage !== 'group' : f.stage === 'ko' ? g.stage === 'group' : g.stage !== f.stage)) return false;
    if (f.status && g.status !== f.status) return false;
    if (f.team && teamOf(g.comp, g.a) !== f.team && teamOf(g.comp, g.b) !== f.team) return false;
    return true;
  })), [state, sp]); // eslint-disable-line
  return (
    <>
      <h1 className="page-title">📋 לוח משחקים ותוצאות</h1>
      <div className="filters card">
        <label>תחרות<select value={f.comp} onChange={(e) => { setF('comp', e.target.value); }}><option value="">הכול</option>{comps.map((k) => <option key={k} value={k}>{state.competitions[k].icon} {state.competitions[k].name}</option>)}</select></label>
        <label>כיתה<select value={f.team} onChange={(e) => setF('team', e.target.value)}><option value="">הכול</option>{state.teams.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>בית<select value={f.group} onChange={(e) => setF('group', e.target.value)}><option value="">הכול</option>{groups.filter((g) => !f.comp || g.comp === f.comp).map((g) => <option key={g.id} value={g.id}>{state.competitions[g.comp].name} - {g.name}</option>)}</select></label>
        <label>שלב<select value={f.stage} onChange={(e) => setF('stage', e.target.value)}><option value="">הכול</option><option value="group">שלב הבתים</option><option value="ko">כל שלבי ההכרעה</option>{['r16', 'qf', 'sf', 'final', 'third'].map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
        <label>סטטוס<select value={f.status} onChange={(e) => setF('status', e.target.value)}><option value="">הכול</option>{['scheduled', 'live', 'done'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
        {[...sp.keys()].length > 0 && <button className="btn btn-link" onClick={() => setSp({})}>ניקוי סינון</button>}
      </div>
      <p className="muted small">{list.length} משחקים</p>
      {list.length ? <div className="games-grid">{list.map((g) => <GameCard key={g.id} game={g} />)}</div> : <Empty text="אין משחקים התואמים לסינון" icon="🔍" />}
    </>
  );
}

export function Standings() {
  const { state } = useStore();
  const comps = competitionsList(state).filter((k) => state.competitions[k].type === 'team');
  return (
    <>
      <h1 className="page-title">📊 טבלאות הבתים</h1>
      {comps.map((k) => (
        <Section key={k} title={state.competitions[k].name} icon={state.competitions[k].icon} actions={<StatusPill status={compStatus(state, k)} />}>
          <CompStandings comp={k} />
        </Section>
      ))}
    </>
  );
}

export function Knockout() {
  const { state } = useStore();
  return (
    <>
      <h1 className="page-title">🏆 שלבי ההכרעה</h1>
      {competitionsList(state).map((k) => (
        <Section key={k} title={state.competitions[k].name} icon={state.competitions[k].icon} actions={<StatusPill status={compStatus(state, k)} />}>
          <Bracket comp={k} />
          {state.competitions[k].placements?.confirmed && <Podium comp={k} />}
        </Section>
      ))}
    </>
  );
}

export function Overall() {
  const { state, team } = useStore();
  const o = computeOverall(state);
  const s = state.settings;
  const celebrate = useCelebrate('overall-' + (o.final ? o.rows[0]?.teamId : ''), o.final && !o.unresolvedTop);
  const champ = o.final && !o.unresolvedTop ? team(o.rows[0].teamId) : null;
  return (
    <>
      <Confetti run={celebrate} duration={7000} />
      <h1 className="page-title">⭐ סיכום יום הספורט - דירוג כללי</h1>
      {champ ? (
        <div className="champion" style={{ '--c': champ.color }}>
          <div className="champion-trophy">🏆</div>
          <small>אלופת יום הספורט {s.year}</small>
          <h2>{champ.name}</h2>
          <p>{o.rows[0].total} נקודות</p>
        </div>
      ) : (
        <Section><OverallStatus />{o.final && o.unresolvedTop && <p className="warn">קיים שוויון במקום הראשון - ממתין להכרעת מנהל.</p>}</Section>
      )}
      <Section title={o.final ? 'טבלת הדירוג הסופית' : 'נקודות שנצברו עד כה (לא סופי)'} icon="📊">
        {!o.final && <p className="notice">⏳ הטבלה אינה סופית. אליפות יום הספורט תוכרע לאחר סיום כל התחרויות והגמרים.</p>}
        <OverallTable highlight={o.final} />
      </Section>
      <Section title="שיטת הניקוד" icon="ℹ️">
        <div className="row gap wrap">
          <span className="score-chip">🥇 מקום 1 = {s.scoring.first} נק׳</span>
          <span className="score-chip">🥈 מקום 2 = {s.scoring.second} נק׳</span>
          <span className="score-chip">🥉 מקום 3 = {s.scoring.third} נק׳</span>
        </div>
        <p className="small muted">בטניס שולחן הנקודות של כל נציג נזקפות לכיתה שהוא מייצג{s.ttCombine ? ' (נקודות שני הנציגים מצטברות)' : ' (נספרת התוצאה הטובה ביותר)'}. שוברי שוויון: מספר מקומות ראשונים, שניים ושלישיים.</p>
      </Section>
    </>
  );
}

export { TeamBadge, Side };
