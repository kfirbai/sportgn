// Server-side admin authentication: scrypt password hash + HMAC-signed tokens.
import crypto from 'node:crypto';
import { loadDoc, saveDoc } from './store.js';

let auth = null;
const TOKEN_TTL = 1000 * 60 * 60 * 24 * 3; // 3 days

const hash = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');

export async function initAuth() {
  auth = await loadDoc('auth', () => null);
  if (!auth) {
    const salt = crypto.randomBytes(16).toString('hex');
    auth = { salt, hash: hash(process.env.ADMIN_PASSWORD || 'sport2027', salt), secret: crypto.randomBytes(32).toString('hex') };
    await saveDoc('auth', auth);
  }
}

export function checkPassword(pw) {
  if (typeof pw !== 'string' || !pw) return false;
  const a = Buffer.from(hash(pw, auth.salt), 'hex'), b = Buffer.from(auth.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function setPassword(pw) {
  auth.salt = crypto.randomBytes(16).toString('hex');
  auth.hash = hash(pw, auth.salt);
  auth.secret = crypto.randomBytes(32).toString('hex'); // invalidates existing sessions
  await saveDoc('auth', auth);
}

const sign = (payload) => crypto.createHmac('sha256', auth.secret).update(payload).digest('base64url');

export function issueToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + TOKEN_TTL })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const good = sign(payload);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
