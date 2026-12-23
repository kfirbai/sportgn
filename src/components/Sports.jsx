import { Link } from 'react-router-dom';
import { useStore } from '../store.jsx';
import { TeamBadge, StatusPill, Empty } from '../ui.jsx';
import {
  STAGE_LABEL, STATUS_LABEL, KO_ORDER, groupStandings, compGames, isKO, compStatus, computeOverall, TIEBREAKERS,
} from '../../shared/logic.js';
import { COMP_KEYS } from '../../shared/defaults.js';

export function Side({ comp, id, size }) {
  const { side, state } = useStore();
  const e = side(comp, id);
  if (!e) return <TeamBadge size={size} />;
  if (state.competitions[comp].type === 'individual') return <TeamBadge team={e.team} name={e.name} sub={e.team?.name} size={size} />;
  return <TeamBadge team={e.team} size={size} />;
}

export function stageText(state, g) {
  if (g.stage === 'group') {
    const grp = state.competitions[g.comp].groups.find((x) => x.id === g.groupId);
    return grp ? grp.name : 'שלב הבתים';
  }
  return STAGE_LABEL[g.stage];
}

export function GameCard({ game: g, onClick, compact, showComp = true }) {
  const { state } = useStore();
  const c = state.competitions[g.comp];
  const done = g.status === 'done';
  const scores = g.scoreA !== null && g.scoreB !== null;
  const cls = (s) => (done && g.winner === s ? 'win' : done && g.winner && g.winner !== 'draw' ? 'lose' : '');
  return (
    <div className={`game-card status-${g.status} ${onClick ? 'clickable' : ''} ${compact ? 'compact' : ''}`} style={{ '--c': c.color }}
      onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => onClick && (e.key === 'Enter' || e.key === ' ') && onClick()}>
      <div className="gc-top">
        {showComp && <span className="gc-comp">{c.icon} {c.name}</span>}
        <span className="gc-stage">{stageText(state, g)}</span>
        <span className="gc-meta">{g.time && <>🕒 {g.time}</>}{g.location && <> · 📍 {g.location}</>}</span>
      </div>
      <div className="gc-body">
        <div className={`gc-side ${cls('a')}`}><Side comp={g.comp} id={g.a} /><span className="gc-score">{g.status === 'bye' ? '' : g.scoreA ?? (done && g.winner === 'a' ? '✓' : '')}</span></div>
        <div className={`gc-side ${cls('b')}`}>
          {g.status === 'bye' ? <span className="bye">עולה ללא משחק (BYE)</span> : <Side comp={g.comp} id={g.b} />}
          <span className="gc-score">{g.status === 'bye' ? '' : g.scoreB ?? (done && g.winner === 'b' ? '✓' : '')}</span>
        </div>
      </div>
      <div className="gc-foot">
        <span className={`gstatus gs-${g.status}`}>{g.status === 'live' && <i className="live-dot" />}{STATUS_LABEL[g.status]}</span>
        {done && g.winner === 'draw' && <span className="muted">תיקו</span>}
        {done && !scores && g.winner !== 'draw' && <span className="muted">ניצחון</span>}
      </div>
    </div>
  );
}

export function sortGames(games) {
  return [...games].sort((x, y) => (x.time || '99').localeCompare(y.time || '99') || (KO_ORDER[x.stage] ?? -1) - (KO_ORDER[y.stage] ?? -1) || (x.order ?? 0) - (y.order ?? 0) || x.slot - y.slot);
}

export function StandingsTable({ comp, group, compact }) {
  const { state } = useStore();
  const c = state.competitions[comp];
  const st = groupStandings(state, comp, group);
  const hasScores = c.scoreMode === 'target' || c.requireScore;
  return (
    <div className="standings">
      <div className="standings-head">
        <h3>{group.name}</h3>
        <span className="muted small">{st.doneGames}/{st.totalGames} משחקים{st.complete ? ' · הסתיים' : ''}</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>#</th><th className="ta-start">קבוצה</th><th title="משחקים">מש׳</th><th title="ניצחונות">נ׳</th>
              {c.allowDraws && <th title="תיקו">ת׳</th>}<th title="הפסדים">ה׳</th>
              {hasScores && !compact && <th title="נקודות זכות-חובה">זכות-חובה</th>}
              {hasScores && <th title="הפרש">+/-</th>}<th title="נקודות">נק׳</th>
            </tr>
          </thead>
          <tbody>
            {st.rows.map((r) => (
              <tr key={r.teamId} className={r.qualified ? 'qualified' : ''}>
                <td><span className={`pos pos-${r.pos}`}>{r.pos}</span></td>
                <td className="ta-start"><Side comp={comp} id={r.teamId} />{r.tied && <span className="tie-flag" title="שוויון שלא הוכרע">=</span>}</td>
                <td>{r.played}</td><td>{r.w}</td>{c.allowDraws && <td>{r.d}</td>}<td>{r.l}</td>
                {hasScores && !compact && <td className="ltr">{r.pf}-{r.pa}</td>}
                {hasScores && <td className="ltr">{r.diff > 0 ? '+' : ''}{r.diff}</td>}
                <td><b>{r.pts}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!compact && <p className="legend"><span className="q-mark" /> עולות לחצי הגמר ({c.qualification.perGroup} ראשונות){st.complete ? '' : ' - מצב נוכחי'}</p>}
    </div>
  );
}

export function CompStandings({ comp, compact }) {
  const { state } = useStore();
  const c = state.competitions[comp];
  if (c.type !== 'team') return null;
  if (!c.groups.length) return <Empty icon="🗂️" text="חלוקת הבתים טרם פורסמה" />;
  return <div className="grid-2">{c.groups.map((g) => <StandingsTable key={g.id} comp={comp} group={g} compact={compact} />)}</div>;
}

export function Bracket({ comp, onSelect, compact }) {
  const { state } = useStore();
  const games = compGames(state, comp).filter(isKO);
  if (!games.length) return <Empty icon="🏆" text="שלב הנוקאאוט טרם נקבע" />;
  const stages = [...new Set(games.filter((g) => g.stage !== 'third').map((g) => g.stage))].sort((a, b) => KO_ORDER[a] - KO_ORDER[b]);
  const third = games.find((g) => g.stage === 'third');
  const c = state.competitions[comp];
  return (
    <div className={`bracket-wrap ${compact ? 'compact' : ''}`} style={{ '--c': c.color }}>
      <div className="bracket">
        {stages.map((st) => (
          <div className="b-col" key={st}>
            <div className="b-title">{STAGE_LABEL[st]}</div>
            <div className="b-matches">
              {games.filter((g) => g.stage === st).sort((a, b) => a.slot - b.slot).map((g) => <BMatch key={g.id} g={g} onSelect={onSelect} final={st === 'final'} />)}
            </div>
          </div>
        ))}
      </div>
      {third && (
        <div className="b-third">
          <div className="b-title">🥉 {STAGE_LABEL.third}</div>
          <BMatch g={third} onSelect={onSelect} />
        </div>
      )}
    </div>
  );
}

function BMatch({ g, onSelect, final }) {
  const done = g.status === 'done' || g.status === 'bye';
  const row = (s) => {
    const id = g[s];
    const isW = done && (g.status === 'bye' ? s === 'a' : g.winner === s);
    const score = s === 'a' ? g.scoreA : g.scoreB;
    return (
      <div className={`bm-row ${isW ? 'win' : done && id ? 'lose' : ''}`}>
        {g.status === 'bye' && s === 'b' ? <span className="bye">BYE</span> : <Side comp={g.comp} id={id} size="sm" />}
        <span className="bm-score">{g.status === 'bye' ? '' : score ?? (isW && g.status === 'done' ? '✓' : '')}</span>
      </div>
    );
  };
  return (
    <div className={`bmatch st-${g.status} ${final ? 'final' : ''} ${onSelect ? 'clickable' : ''}`} onClick={() => onSelect?.(g)}
      role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined}>
      {g.status === 'live' && <span className="bm-live"><i className="live-dot" />חי</span>}
      {row('a')}{row('b')}
      {(g.time || g.location) && <div className="bm-meta">{g.time} {g.location}</div>}
    </div>
  );
}

export function Podium({ comp, big }) {
  const { state, side } = useStore();
  const c = state.competitions[comp];
  const p = c.placements;
  if (!p?.confirmed) return <Empty icon="🏅" text="הפודיום יוצג לאחר סיום התחרות ואישור הדירוג" />;
  const spot = (id, place, i) => {
    const e = side(comp, id);
    return (
      <div key={`${place}-${i}`} className={`podium-spot place-${place}`}>
        <div className="medal">{place === 1 ? '🥇' : place === 2 ? '🥈' : '🥉'}</div>
        {c.type === 'individual' && e?.player?.photo && <img src={e.player.photo} alt="" className="podium-photo" />}
        <div className="podium-name" style={{ color: e?.team?.color }}>{e?.name || '-'}</div>
        {c.type === 'individual' && <div className="podium-sub">{e?.team?.name}</div>}
        <div className="podium-block">{place}</div>
      </div>
    );
  };
  return (
    <div className={`podium ${big ? 'big' : ''}`}>
      {spot(p.second, 2, 0)}
      {spot(p.first, 1, 0)}
      {(p.third.length ? p.third : [null]).map((id, i) => spot(id, 3, i))}
    </div>
  );
}

export function CompCard({ comp }) {
  const { state } = useStore();
  const c = state.competitions[comp];
  const st = compStatus(state, comp);
  const games = compGames(state, comp).filter((g) => g.status !== 'bye');
  const done = games.filter((g) => g.status === 'done').length;
  const live = games.filter((g) => g.status === 'live').length;
  return (
    <Link to={`/c/${comp}`} className="comp-card" style={{ '--c': c.color }}>
      <div className="cc-icon">{c.icon}</div>
      <div className="cc-body">
        <h3>{c.name}</h3>
        <p className="muted small">{c.audience}{c.playersPerTeam && c.type === 'team' ? ` · ${c.playersPerTeam} שחקנים` : ''}</p>
        <div className="row gap wrap">
          <StatusPill status={st} />
          {live > 0 && <span className="pill pill-live"><i className="live-dot" />{live} חי</span>}
        </div>
        <div className="progress"><div style={{ width: `${games.length ? (done / games.length) * 100 : 0}%` }} /></div>
        <p className="small muted">{done}/{games.length} משחקים הסתיימו</p>
      </div>
    </Link>
  );
}

const placeText = (p) => ({ 1: '🥇 1', 2: '🥈 2', 3: '🥉 3' }[p]);

export function OverallTable({ provisional, highlight = true }) {
  const { state, team } = useStore();
  const o = computeOverall(state, { provisional });
  const showMedals = highlight && (o.final || provisional);
  return (
    <div className="table-wrap">
      <table className="table overall">
        <thead>
          <tr>
            <th>דירוג</th><th className="ta-start">כיתה</th>
            {o.comps.map((k) => <th key={k} title={state.competitions[k].name}>{state.competitions[k].icon}<span className="hide-sm"> {state.competitions[k].name}</span></th>)}
            <th>סה״כ</th>
          </tr>
        </thead>
        <tbody>
          {o.rows.map((r) => (
            <tr key={r.teamId} className={showMedals && r.rank <= 3 ? `top top-${r.rank}` : ''}>
              <td><span className={`pos pos-${showMedals ? r.rank : 0}`}>{r.rank}</span>{r.tied && <span className="tie-flag" title="שוויון">=</span>}</td>
              <td className="ta-start"><TeamBadge team={team(r.teamId)} /></td>
              {o.comps.map((k) => {
                const x = r.comps[k];
                return (
                  <td key={k} className="oc-cell">
                    {x ? <>
                      <div className="oc-places">{x.places.map((p, i) => <span key={i} title={p.label || ''}>{placeText(p.place)}</span>)}</div>
                      <div className="oc-pts">{x.points} נק׳</div>
                    </> : <span className="muted">-</span>}
                  </td>
                );
              })}
              <td><b className="total">{r.total}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TiebreakList({ list }) {
  return <ol className="tb-list">{list.map((t) => <li key={t}>{TIEBREAKERS[t] || t}</li>)}</ol>;
}

export const competitionsList = (state) => COMP_KEYS.filter((k) => state.competitions[k].enabled !== false);

// Champion + runner-up announcement (only rendered once the overall ranking is final).
export function ChampionCard({ o, big }) {
  const { state, team } = useStore();
  if (!o.champion) return null;
  const champ = team(o.champion.teamId);
  const second = o.runnerUp ? team(o.runnerUp.teamId) : null;
  return (
    <div className={`champion-wrap ${big ? 'big' : ''}`}>
      <div className={`champion ${big ? 'big' : ''}`} style={{ '--c': champ.color }}>
        <div className="champion-trophy">🏆</div>
        <small>אלופת יום הספורט {state.settings.year}</small>
        <h2>{champ.name}</h2>
        <p>{o.champion.total} נקודות</p>
      </div>
      {second ? (
        <div className="runner-up" style={{ '--c': second.color }}>
          <span className="ru-medal">🥈</span>
          <div><small>סגנית האלופה - מקום שני</small><b>{second.name}</b><small>{o.runnerUp.total} נקודות</small></div>
        </div>
      ) : o.unresolvedSecond ? <p className="warn">קיים שוויון על המקום השני - ממתין להכרעת מנהל.</p> : null}
    </div>
  );
}

// Placement points per competition, as shown to the public.
export function ScoringTable() {
  const { state } = useStore();
  const pp = state.settings.placePoints || {};
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th className="ta-start">תחרות</th><th>🥇 מקום 1</th><th>🥈 מקום 2</th><th>🥉 מקום 3</th></tr></thead>
        <tbody>{competitionsList(state).map((k) => (
          <tr key={k}>
            <td className="ta-start"><b>{state.competitions[k].icon} {state.competitions[k].name}</b></td>
            {['first', 'second', 'third'].map((f) => <td key={f}>{pp[k]?.[f] ? <b>{pp[k][f]} נק׳</b> : <span className="muted">-</span>}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
