// Stateless Express API: every request reads from the store, so it runs both as a
// long-lived Node server and as a Vercel serverless function.
import express from 'express';
import { getDoc, putDoc, getVersion, storeKind, ConflictError } from './store.js';
import { checkPassword, issueToken, verifyToken, setPassword } from './auth.js';
import { apply } from '../shared/actions.js';
import { publicView, UserError } from '../shared/logic.js';
import { defaultState } from '../shared/defaults.js';
import { migrate } from '../shared/migrate.js';

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

async function loadState() {
  const doc = await getDoc('state');
  if (doc?.data) return migrate(doc.data);
  const s = defaultState();
  try { await putDoc('state', s, null); } catch { /* another instance created it */ }
  return s;
}

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  if (!res.headersSent) res.status(500).json({ error: 'שגיאת שרת - נסו שוב' });
});
const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');
const requireAdmin = (fn) => wrap(async (req, res) => {
  if (!(await verifyToken(bearer(req)))) return res.status(401).json({ error: 'נדרשת התחברות מחדש' });
  return fn(req, res);
});

// Cheap, CDN-cacheable version check used by clients to poll for changes.
app.get('/api/version', wrap(async (req, res) => {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=2, stale-while-revalidate=4');
  res.json({ version: await getVersion('state') });
}));

// Public state. Clients pass ?v=<version> so each version is a distinct, safely cacheable URL.
app.get('/api/public-state', wrap(async (req, res) => {
  const s = await loadState();
  res.set('Cache-Control', req.query.v && Number(req.query.v) === s.version ? 'public, max-age=0, s-maxage=600' : 'no-store');
  res.json(publicView(s));
}));

app.get('/api/admin-state', requireAdmin(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ...(await loadState()), admin: true, storage: { kind: storeKind, persistent: storeKind === 'supabase' || !process.env.VERCEL } });
}));

// --- auth ---
const attempts = new Map(); // best-effort per instance
app.post('/api/login', wrap(async (req, res) => {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.ip;
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 10 * 60 * 1000) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 10) return res.status(429).json({ error: 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות' });
  if (!(await checkPassword(req.body?.password))) {
    a.n++; attempts.set(ip, a);
    return res.status(401).json({ error: 'סיסמה שגויה' });
  }
  attempts.delete(ip);
  res.json({ token: await issueToken() });
}));
app.post('/api/password', requireAdmin(async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await checkPassword(current))) return res.status(400).json({ error: 'הסיסמה הנוכחית שגויה' });
  if (typeof next !== 'string' || next.length < 6) return res.status(400).json({ error: 'הסיסמה החדשה צריכה להכיל לפחות 6 תווים' });
  await setPassword(next);
  res.json({ message: 'הסיסמה הוחלפה', token: await issueToken() });
}));

// --- actions: read-modify-write with optimistic concurrency ---
app.post('/api/action', requireAdmin(async (req, res) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const base = await loadState();
    const draft = structuredClone(base);
    let message;
    try {
      message = apply(draft, req.body || {});
    } catch (e) {
      if (e instanceof UserError) return res.status(400).json({ error: e.message, code: e.code });
      throw e;
    }
    draft.version = (base.version || 0) + 1;
    draft.updatedAt = new Date().toISOString();
    try {
      await putDoc('state', draft, base.version);
    } catch (e) {
      if (e instanceof ConflictError) continue; // someone else saved first - retry on fresh state
      throw e;
    }
    return res.json({ ok: true, message, state: { ...draft, admin: true } });
  }
  res.status(409).json({ error: 'הנתונים עודכנו במקביל ממכשיר אחר - נסו שוב' });
}));

app.get('/api/export', requireAdmin(async (req, res) => {
  res.set('Content-Disposition', `attachment; filename="sportsday-backup.json"`);
  res.json(await loadState());
}));

app.get('/api/health', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, store: storeKind, persistent: storeKind === 'supabase' || !process.env.VERCEL, version: await getVersion('state') });
}));

export default app;
