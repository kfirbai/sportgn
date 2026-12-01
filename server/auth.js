// Server-side admin authentication: scrypt password hash + HMAC-signed tokens.
// The auth document is cached briefly so serverless instances stay cheap but pick up password changes.
import crypto from 'node:crypto';
import { getDoc, putDoc } from './store.js';

let auth = null;
let loadedAt = 0;
const CACHE_MS = 30_000;
const TOKEN_TTL = 1000 * 60 * 60 * 24 * 3; // 3 days

const hash = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');

export async function ensureAuth(force = false) {
  if (auth && !force && Date.now() - loadedAt < CACHE_MS) return auth;
  const doc = await getDoc('auth');
  if (doc?.data?.hash) {
    auth = doc.data;
  } else {
    const salt = crypto.randomBytes(16).toString('hex');
    auth = { salt, hash: hash(process.env.ADMIN_PASSWORD || 'sport2027', salt), secret: crypto.randomBytes(32).toString('hex'), version: 1 };
    await putDoc('auth', auth);
  }
  loadedAt = Date.now();
  return auth;
}

export async function checkPassword(pw) {
  if (typeof pw !== 'string' || !pw) return false;
  const a = await ensureAuth(true);
  const x = Buffer.from(hash(pw, a.salt), 'hex'), y = Buffer.from(a.hash, 'hex');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function setPassword(pw) {
  const a = await ensureAuth(true);
  const salt = crypto.randomBytes(16).toString('hex');
  auth = { salt, hash: hash(pw, salt), secret: crypto.randomBytes(32).toString('hex'), version: (a.version || 1) + 1 }; // new secret = log out other devices
  await putDoc('auth', auth);
  loadedAt = Date.now();
}

const sign = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

export async function issueToken() {
  const a = await ensureAuth();
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + TOKEN_TTL })).toString('base64url');
  return `${payload}.${sign(a.secret, payload)}`;
}

export async function verifyToken(token) {
  if (!token || typeof token !== 'string') return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const ok = (secret) => {
    const good = sign(secret, payload);
    return good.length === sig.length && crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig));
  };
  let a = await ensureAuth();
  if (!ok(a.secret)) {
    // maybe another instance changed the password recently - re-read once
    a = await ensureAuth(true);
    if (!ok(a.secret)) return false;
  }
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
