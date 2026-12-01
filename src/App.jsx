import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { useStore } from './store.jsx';
import { Spinner } from './ui.jsx';
import { PublicLayout, Home, Competitions, CompetitionPage, Results, Standings, Knockout, Overall } from './pages/public/Public.jsx';
import Display from './pages/public/Display.jsx';
import { AdminLayout } from './pages/admin/AdminCommon.jsx';
import { Dashboard, GamesAdmin, TeamsAdmin, OverallAdmin, SettingsAdmin } from './pages/admin/AdminPages.jsx';
import CompetitionAdmin from './pages/admin/AdminCompetition.jsx';

export default function App() {
  const { state, error, reload } = useStore();
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { if (state) document.title = state.settings.title; }, [state?.settings.title]); // eslint-disable-line
  if (!state) {
    return (
      <div className="boot">
        {error ? <><p>⚠️ {error}</p><button className="btn btn-primary" onClick={reload}>נסה שוב</button></> : <><Spinner /><p>טוען את יום הספורט…</p></>}
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/display" element={<Display />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="games" element={<GamesAdmin />} />
        <Route path="c/:key" element={<CompetitionAdmin />} />
        <Route path="teams" element={<TeamsAdmin />} />
        <Route path="overall" element={<OverallAdmin />} />
        <Route path="settings" element={<SettingsAdmin />} />
      </Route>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="competitions" element={<Competitions />} />
        <Route path="c/:key" element={<CompetitionPage />} />
        <Route path="results" element={<Results />} />
        <Route path="standings" element={<Standings />} />
        <Route path="knockout" element={<Knockout />} />
        <Route path="overall" element={<Overall />} />
        <Route path="*" element={<div className="empty"><div className="empty-icon">🤷</div><p>העמוד לא נמצא</p></div>} />
      </Route>
    </Routes>
  );
}
