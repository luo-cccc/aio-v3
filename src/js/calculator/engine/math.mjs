/* ==========================================================================
   engine/math.mjs — Core S2 Scalar Math, Level Scaling & Display Reconciliation
   Pure zero-DOM ESM module.
   ========================================================================== */

export const EPS_REL = 1e-9;
export const WAKE_REL = 1e-11;
export const TARGET_REL = 0.01;
export const MAX_UNBOUNDED_DELTA = 1e12;

export function clamp(value, lo, hi) {
  const n = Number(value);
  if (!Number.isFinite(n)) return lo;
  return n < lo ? lo : n > hi ? hi : n;
}

export function num(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parseDivinity(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function divinityToCombat(divinity, combatTable) {
  const table = Array.isArray(combatTable) && combatTable.length ? combatTable : [19];
  const idx = clamp(Math.floor(num(divinity, 0)), 0, table.length - 1);
  return table[idx];
}

export function levelScale(combatLv) {
  const L = Math.max(1, num(combatLv, 1));
  return L <= 45 ? 1.12 * L : 50.4 + 0.48 * (L - 45);
}

export function armorFix(armorBreak, armor) {
  const P = Math.max(0, num(armorBreak, 0));
  const H = Math.max(0, num(armor, 0));
  if (P >= H) return (P - H) / 3;
  if (P > H / 4) return (2 * (P - H)) / 3;
  return 2 * P - H;
}

/**
 * Format three mutually exclusive probabilities so displayed percentages sum strictly to 100.0%.
 */
export function formatProbTriplet(pBlock, pNorm, pCrit, decimals = 1) {
  const scale = Math.pow(10, decimals);
  const totalUnits = 100 * scale;
  const raw = [pBlock, pNorm, pCrit].map((v) => Math.max(0, num(v, 0)));
  const sum = raw[0] + raw[1] + raw[2] || 1;
  const scaled = raw.map((v) => (v / sum) * totalUnits);
  const floored = scaled.map((v) => Math.floor(v));
  const remainder = totalUnits - (floored[0] + floored[1] + floored[2]);
  const order = [0, 1, 2].sort((a, b) => (scaled[b] - floored[b]) - (scaled[a] - floored[a]) || a - b);
  for (let i = 0; i < remainder; i += 1) {
    floored[order[i % 3]] += 1;
  }
  return floored.map((u) => (u / scale).toFixed(decimals));
}

export function formatSignedUnits(units, decimals = 2) {
  const scale = Math.pow(10, Math.max(0, Math.floor(decimals)));
  if (units === 0) return `${(0).toFixed(decimals)}%`;
  return `${units > 0 ? "+" : "-"}${(Math.abs(units) / scale).toFixed(decimals)}%`;
}

/**
 * Signed largest-remainder display reconciliation (e.g. basis points for decimals = 2).
 * Locks exact zero entries to 0 so no inert stat receives a phantom +/-0.01%.
 */
export function reconcileSignedDisplay(values, targetTotal, decimals = 2) {
  const dec = Math.max(0, Math.floor(num(decimals, 2)));
  const scale = Math.pow(10, dec);
  const list = Array.isArray(values) ? values : [];
  const rawUnits = list.map((v) => num(v, 0) * scale);
  const units = new Array(list.length).fill(0);
  const unlocked = [];
  for (let i = 0; i < rawUnits.length; i += 1) {
    if (Math.abs(rawUnits[i]) < 1e-10) {
      units[i] = 0;
    } else {
      unlocked.push(i);
    }
  }
  if (unlocked.length === 0) {
    const zeroText = formatSignedUnits(0, dec);
    return {
      targetUnits: 0,
      targetText: zeroText,
      units,
      texts: list.map(() => zeroText),
    };
  }
  const targetUnits = Math.round(num(targetTotal, 0) * scale);
  const floored = new Array(rawUnits.length).fill(0);
  const frac = new Array(rawUnits.length).fill(0);
  let flooredSum = 0;
  for (let idx = 0; idx < unlocked.length; idx += 1) {
    const i = unlocked[idx];
    const f = Math.floor(rawUnits[i]);
    floored[i] = f;
    units[i] = f;
    frac[i] = rawUnits[i] - f;
    flooredSum += f;
  }
  const rem = targetUnits - flooredSum;
  if (rem > 0) {
    const order = unlocked
      .slice()
      .sort((a, b) => (frac[b] - frac[a]) || (Math.abs(rawUnits[b]) - Math.abs(rawUnits[a])) || (a - b));
    for (let k = 0; k < rem; k += 1) {
      units[order[k % order.length]] += 1;
    }
  } else if (rem < 0) {
    const order = unlocked
      .slice()
      .sort((a, b) => (frac[a] - frac[b]) || (Math.abs(rawUnits[b]) - Math.abs(rawUnits[a])) || (a - b));
    const count = -rem;
    for (let k = 0; k < count; k += 1) {
      units[order[k % order.length]] -= 1;
    }
  }
  return {
    targetUnits,
    targetText: formatSignedUnits(targetUnits, dec),
    units,
    texts: units.map((u) => formatSignedUnits(u, dec)),
  };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
