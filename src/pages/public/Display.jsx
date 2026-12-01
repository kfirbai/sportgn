import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../store.jsx';
import { Confetti } from '../../ui.jsx';
import { Bracket, CompStandings, GameCard, OverallTable, Podium, competitionsList, sortGames } from '../../components/Sports.jsx';
import { compGames, computeOverall, isKO } from '../../../shared/logic.js';
import { OverallStatus } from './Public.jsx';

export default function Display() {
  const { state, team } = useStore();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [clock, setClock] = useState(new Date());
  const s = state.settings;
  const o = computeOverall(state);
  const champ = o.final && !o.unresolvedTop ? team(o.rows[0].teamId) : null;

  const slides = useMemo(() => {
    const out = [];
    const comps = competitionsList(state);
    const games = state.games.filter((g) => g.status !== 'bye' && comps.includes(g.comp));
    if (champ) out.push({ key: 'champ', title: '🏆 אלופת יום הספורט', body: 'champ' });
    const live = sortGames(games.filter((g) => g.status === 'live'));
    const latest = [...games.filter((g) => g.status === 'done')].reverse().slice(0, 6);
    if (live.length || latest.length) out.push({ key: 'now', title: live.length ? '🔴 משוחקים עכשיו ותוצאות אחרונות' : '✅ תוצאות אחרונות', games: [...live, ...latest].slice(0, 8) });
    const upcoming = sortGames(games.filter((g) => g.status === 'scheduled' && g.a && g.b)).slice(0, 8);
    if (upcoming.length) out.push({ key: 'next', title: '⏭️ המשחקים הבאים', games: upcoming });
    for (const k of comps) {
      const c = state.competitions[k];
      if (c.placements?.confirmed) out.push({ key: `pod-${k}`, title: `${c.icon} ${c.name} - הפודיום`, podium: k });
      if (c.type === 'team' && c.groups.length && !compGames(state, k).some((g) => isKO(g) && g.status === 'done')) out.push({ key: `st-${k}`, title: `${c.icon} ${c.name} - טבלאות הבתים`, standings: k });
      if (compGames(state, k).some(isKO) && !c.placements?.confirmed) out.push({ key: `ko-${k}`, title: `${c.icon} ${c.name} - ${c.type === 'team' ? 'שלב ההכרעה' : 'טבלת הטורניר'}`, bracket: k });
    }
    if (s.display?.showOverall !== false) out.push({ key: 'overall', title: o.final ? '⭐ הדירוג הכללי - סופי' : '⭐ הדירוג הכללי', overall: true });
    return out;
  }, [state, champ]); // eslint-disable-line

  const n = slides.length;
  const cur = slides[n ? i % n : 0];
  useEffect(() => {
    if (paused || n < 2) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), (s.display?.rotateSeconds || 15) * 1000);
    return () => clearTimeout(t);
  }, [i, paused, n, s.display?.rotateSeconds]);
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'ArrowLeft') setI((x) => (x + 1) % n);
      if (e.key === 'ArrowRight') setI((x) => (x - 1 + n) % n);
      if (e.key === ' ') setPaused((p) => !p);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [n]);

  const fs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

  return (
    <div className="display">
      <Confetti run={cur?.key === 'champ'} duration={8000} key={cur?.key === 'champ' ? i : 'x'} />
      <header className="d-head">
        <div className="d-brand">
          {s.logo && <img src={s.logo} alt="" />}
          <div><b>{s.title}</b><span>{s.subtitle}</span></div>
        </div>
        <div className="d-clock">{clock.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div>
      </header>
      <main className="d-main">
        {cur && (
          <div className="d-slide" key={cur.key}>
            <h2 className="d-title">{cur.title}</h2>
            {cur.games && <div className="d-games">{cur.games.map((g) => <GameCard key={g.id} game={g} />)}</div>}
            {cur.standings && <CompStandings comp={cur.standings} compact />}
            {cur.bracket && <Bracket comp={cur.bracket} />}
            {cur.podium && <Podium comp={cur.podium} big />}
            {cur.overall && (o.final ? <OverallTable /> : <div className="d-pending"><OverallStatus /></div>)}
            {cur.body === 'champ' && (
              <div className="champion big" style={{ '--c': champ.color }}>
                <div className="champion-trophy">🏆</div>
                <small>אלופת יום הספורט {s.year}</small>
                <h2>{champ.name}</h2>
                <p>{o.rows[0].total} נקודות</p>
              </div>
            )}
          </div>
        )}
      </main>
      <footer className="d-foot">
        <div className="d-dots">{slides.map((sl, j) => <button key={sl.key} className={j === i % n ? 'on' : ''} onClick={() => setI(j)} aria-label={sl.title} />)}</div>
        <div className="d-ctrl">
          <button onClick={() => setPaused((p) => !p)}>{paused ? '▶️' : '⏸️'}</button>
          <button onClick={fs} title="מסך מלא">⛶</button>
          <Link to="/">✕</Link>
        </div>
      </footer>
    </div>
  );
}
