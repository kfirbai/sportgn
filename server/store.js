// Persistence backends.
// - Supabase (SUPABASE_URL + SUPABASE_KEY + STORE_SECRET): documents live in a table that only
//   SECURITY DEFINER functions can touch, and those functions check STORE_SECRET (server-only env var).
// - File (default): JSON files in DATA_DIR. Used for local / single-server hosting.
import fs from 'node:fs/promises';
import path from 'node:path';

const SB_URL = process.env.SUPABASE_URL?.replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_KEY;
const SECRET = process.env.STORE_SECRET;
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/sportsday-data' : path.resolve('data'));

export const storeKind = SB_URL && SB_KEY && SECRET ? 'supabase' : 'file';

export class ConflictError extends Error {}

async function rpc(fn, args) {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    if (text.includes('version_conflict')) throw new ConflictError('conflict');
    throw new Error(`Supabase ${fn} failed: ${res.status} ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

const file = (id) => path.join(DATA_DIR, `${id}.json`);

/** @returns {Promise<{data:any, version:number}|null>} */
export async function getDoc(id) {
  if (storeKind === 'supabase') return rpc('sd_get', { p_secret: SECRET, p_id: id });
  try {
    const data = JSON.parse(await fs.readFile(file(id), 'utf8'));
    return { data, version: data?.version ?? 0 };
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/** Saves a document. If expectedVersion is a number, fails with ConflictError when the stored version differs. */
export async function putDoc(id, data, expectedVersion = null) {
  const version = data?.version ?? 0;
  if (storeKind === 'supabase') {
    await rpc('sd_put', { p_secret: SECRET, p_id: id, p_data: data, p_version: version, p_expected: expectedVersion });
    return;
  }
  if (expectedVersion !== null) {
    const cur = await getDoc(id);
    if ((cur?.version ?? null) !== expectedVersion && cur) throw new ConflictError('conflict');
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = file(id) + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file(id));
}

export async function getVersion(id = 'state') {
  if (storeKind === 'supabase') return (await rpc('sd_version', { p_id: id })) ?? 0;
  return (await getDoc(id))?.version ?? 0;
}
