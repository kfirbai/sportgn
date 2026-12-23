// Upgrades stored state from older versions in place. Safe to run on every load.
import { COMP_KEYS, SCHEMA_VERSION, defaultPlacePoints } from './defaults.js';

export function migrate(state) {
  if (!state || (state.schemaVersion ?? 1) >= SCHEMA_VERSION) return state;
  // v1 -> v2: per-competition placement points (10/5 for basketball & pochivoli, 10/6/3 for dodgeball & table tennis),
  // group stage: win 3, draw 1, loss 0, top 2 advance; draws allowed where a tie is possible.
  const s = state.settings;
  s.placePoints = defaultPlacePoints();
  delete s.scoring;
  delete s.weights;
  for (const k of ['basketball', 'dodgeball', 'pochivoli']) {
    const c = state.competitions[k];
    if (!c) continue;
    c.points = { win: 3, draw: 1, loss: 0 };
    c.qualification = { ...(c.qualification || {}), perGroup: 2 };
    if (c.scoreMode !== 'target') c.allowDraws = true;
    if (typeof c.rules === 'string' && !c.rules.includes('תיקו מזכה')) {
      c.rules = c.rules.replace('בשלבי הנוקאאוט אין תיקו', 'בשלב הבתים תיקו מזכה בנקודה. בשלבי הנוקאאוט אין תיקו');
    }
  }
  for (const k of COMP_KEYS) if (!s.placePoints[k]) s.placePoints[k] = { first: 0, second: 0, third: 0 };
  state.schemaVersion = SCHEMA_VERSION;
  return state;
}
