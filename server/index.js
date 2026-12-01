import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { loadState, saveState, storeKind } from './store.js';
import { initAuth, checkPassword, issueToken, verifyToken, setPassword } from './auth.js';
import { apply } from '../shared/actions.js';
import { publicView, UserError } from '../shared/logic.js';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

let state = await loadState();
await initAuth();

// --- live updates (SSE) ---
const clients = new Set();
function broadcast() {
  for (const res of clients) res.write(`data: ${state.version}\n\n`);
}
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`data: ${state.version}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

const isAdmin = (req) => verifyToken((req.headers.authorization || '').replace(/^Bearer /, ''));
const requireAdmin = (req, res, next) => (isAdmin(req) ? next() : res.status(401).json({ error: 'נדרשת התחברות מחדש' }));

app.get('/api/state', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(isAdmin(req) ? { ...state, admin: true } : publicView(state));
});

// --- auth ---
const attempts = new Map();
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 10 * 60 * 1000) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 10) return res.status(429).json({ error: 'יותר מדי ניסיונות. נסה שוב בעוד כמה דקות' });
  if (!checkPassword(req.body?.password)) {
    a.n++; attempts.set(ip, a);
    return res.status(401).json({ error: 'סיסמה שגויה' });
  }
  attempts.delete(ip);
  res.json({ token: issueToken() });
});
app.get('/api/me', (req, res) => res.json({ admin: isAdmin(req) }));
app.post('/api/password', requireAdmin, async (req, res) => {
  const { current, next } = req.body || {};
  if (!checkPassword(current)) return res.status(400).json({ error: 'הסיסמה הנוכחית שגויה' });
  if (typeof next !== 'string' || next.length < 6) return res.status(400).json({ error: 'הסיסמה החדשה צריכה להכיל לפחות 6 תווים' });
  await setPassword(next);
  res.json({ message: 'הסיסמה הוחלפה. יש להתחבר מחדש', token: issueToken() });
});

// --- actions (serialized) ---
let queue = Promise.resolve();
app.post('/api/action', requireAdmin, (req, res) => {
  queue = queue.then(async () => {
    const draft = structuredClone(state);
    try {
      const message = apply(draft, req.body || {});
      draft.version = (state.version || 0) + 1;
      draft.updatedAt = new Date().toISOString();
      await saveState(draft);
      state = draft;
      broadcast();
      res.json({ ok: true, message, state: { ...state, admin: true } });
    } catch (e) {
      if (e instanceof UserError) return res.status(400).json({ error: e.message, code: e.code });
      console.error(e);
      res.status(500).json({ error: 'שגיאת שרת - הנתונים לא נשמרו' });
    }
  });
});
app.get('/api/export', requireAdmin, (req, res) => {
  res.set('Content-Disposition', `attachment; filename="sportsday-backup-${new Date().toISOString().slice(0, 16).replace(':', '-')}.json"`);
  res.json(state);
});
app.get('/api/health', (req, res) => res.json({ ok: true, store: storeKind, version: state.version }));

// --- static client ---
const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, () => console.log(`Sports day server on http://localhost:${PORT} (storage: ${storeKind})`));
