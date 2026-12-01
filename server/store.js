// Persistence: local JSON file (default) or Supabase (if SUPABASE_URL + SUPABASE_SERVICE_KEY are set).
import fs from 'node:fs/promises';
import path from 'node:path';
import { defaultState } from '../shared/defaults.js';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const FILE = path.join(DATA_DIR, 'state.json');
const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_KEY;
const SB_TABLE = process.env.SUPABASE_TABLE || 'sportsday_state';

async function sb(method, query = '', body) {
  const res = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}${query}`, {
    method,
    headers: {
      apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Supabase ${method} failed: ${res.status} ${await res.text()}`);
  return method === 'GET' ? res.json() : null;
}

export const storeKind = SB_URL && SB_KEY ? 'supabase' : 'file';

export async function loadDoc(id, fallback) {
  if (storeKind === 'supabase') {
    const rows = await sb('GET', `?id=eq.${id}&select=data`);
    return rows[0]?.data ?? fallback();
  }
  try {
    return JSON.parse(await fs.readFile(id === 'state' ? FILE : path.join(DATA_DIR, `${id}.json`), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return fallback();
  }
}

export async function saveDoc(id, data) {
  if (storeKind === 'supabase') return sb('POST', '', { id, data, updated_at: new Date().toISOString() });
  await fs.mkdir(DATA_DIR, { recursive: true });
  const file = id === 'state' ? FILE : path.join(DATA_DIR, `${id}.json`);
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}

export const loadState = () => loadDoc('state', defaultState);
export const saveState = (s) => saveDoc('state', s);
