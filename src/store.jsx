import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useUI } from './ui.jsx';
import { sideEntity, teamById } from '../shared/logic.js';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const TOKEN_KEY = 'gn-sports-admin-token';
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
const putToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } };

export function StoreProvider({ children }) {
  const { toast, confirm } = useUI();
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [token, setTokenState] = useState(getToken);
  const [online, setOnline] = useState(true);
  const versionRef = useRef(0);
  const tokenRef = useRef(token);
  const setToken = (t) => { tokenRef.current = t; putToken(t); setTokenState(t); };

  const load = useCallback(async (v) => {
    try {
      const admin = !!tokenRef.current;
      const res = admin
        ? await fetch('/api/admin-state', { headers: { Authorization: `Bearer ${tokenRef.current}` }, cache: 'no-store' })
        : await fetch(`/api/public-state${v ? `?v=${v}` : ''}`);
      if (admin && res.status === 401) { setToken(null); return; }
      if (!res.ok) throw new Error();
      const s = await res.json();
      versionRef.current = s.version;
      setState(s); setError(null); setOnline(true);
    } catch {
      setOnline(false);
      setError((e) => e || 'לא ניתן להתחבר לשרת');
    }
  }, []);

  useEffect(() => { load(); }, [load, token]);

  // live updates: poll a cheap, CDN-cached version endpoint while the tab is visible
  useEffect(() => {
    let timer, stopped = false;
    const tick = async () => {
      if (!document.hidden) {
        try {
          const res = await fetch('/api/version');
          if (!res.ok) throw new Error();
          const { version } = await res.json();
          setOnline(true);
          if (version !== versionRef.current) await load(version);
        } catch { setOnline(false); }
      }
      if (!stopped) timer = setTimeout(tick, tokenRef.current ? 3000 : 5000);
    };
    timer = setTimeout(tick, 3000);
    const onVis = () => { if (!document.hidden) { clearTimeout(timer); tick(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  const dispatch = useCallback(async (action, { silent = false } = {}) => {
    const send = async (a) => {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenRef.current}` },
        body: JSON.stringify(a),
      });
      const body = await res.json().catch(() => ({ error: 'שגיאת תקשורת' }));
      return { res, body };
    };
    try {
      let { res, body } = await send(action);
      if (res.status === 400 && body.code === 'CONFIRM') {
        const ok = await confirm(body.error, { danger: true });
        if (!ok) return false;
        ({ res, body } = await send({ ...action, force: true }));
      }
      if (res.status === 401) { setToken(null); toast('פג תוקף ההתחברות - התחבר מחדש', 'err'); return false; }
      if (res.status === 409) { toast(body.error, 'err'); load(); return false; }
      if (!res.ok) { toast(body.error || 'שגיאה', 'err'); return false; }
      versionRef.current = body.state.version;
      setState((prev) => ({ ...body.state, storage: prev?.storage }));
      if (!silent) toast(body.message);
      return true;
    } catch {
      toast('אין חיבור לשרת - השינוי לא נשמר', 'err');
      return false;
    }
  }, [confirm, toast, load]);

  const login = async (password) => {
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'שגיאה בהתחברות');
    setToken(body.token);
  };
  const logout = () => { setToken(null); };

  const api = async (path, opts = {}) => {
    const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenRef.current}`, ...(opts.headers || {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'שגיאה');
    return body;
  };

  const helpers = useMemo(() => state && {
    team: (id) => teamById(state, id),
    side: (comp, id) => sideEntity(state, comp, id),
  }, [state]);

  return (
    <Ctx.Provider value={{ state, error, online, isAdmin: !!token && !!state?.admin, token, setToken, login, logout, dispatch, reload: load, api, ...helpers }}>
      {children}
    </Ctx.Provider>
  );
}
