/* ==========================================================================
   engine/scaling.mjs — PVP Divinity Scaling & XMat Single-Roll Gain Ranking
   Pure zero-DOM ESM module.
   ========================================================================== */

import { clamp, num, parseDivinity } from "./math.mjs";
import { applyStatDelta, evalCombat } from "./combat.mjs";

export const PVP_ANCHOR_DIVINITY = 41;

const DEFAULT_PVP_DIVINITY_CURVE = Object.freeze([
  Object.freeze([0, 0.2968]),
  Object.freeze([35, 0.961]),
  Object.freeze([37, 0.9798]),
  Object.freeze([40, 0.9969]),
  Object.freeze([41, 1]),
  Object.freeze([42, 1.004]),
  Object.freeze([50, 1.0334]),
  Object.freeze([51, 1.0334]),
  Object.freeze([60, 1.0695]),
  Object.freeze([70, 1.114]),
  Object.freeze([80, 1.1599]),
  Object.freeze([90, 1.204]),
  Object.freeze([150, 1.204]),
]);

export const NON_ROLLABLE_STAT_NOTES = Object.freeze({
  monsterSup:
    "怪物压制不在普通装备与非凡物质词条池中，无法像普通词条一样洗出；实际来源为人脉「历史研究」、冒险套装及后期赛季神话词条。",
  pathSup:
    "途径压制不在普通装备与非凡物质词条池中，无法像普通词条一样洗出；实际来源为人脉「历史研究」、竞技套装及后期赛季神话词条。",
  pathResist:
    "途径抵抗不在普通装备与非凡物质词条池中，无法像普通词条一样洗出；实际来源为人脉「历史研究」、竞技套装及后期赛季神话词条。",
  armorBreak:
    "破甲不在常规非凡物质随机词条池中；实际来源多为武器固定属性、成长系统或特定套装效果。",
  lastDmg:
    "最终增伤不在普通装备与非凡物质词条池中；实际来源为人脉「历史研究」、特定套装及后期赛季神话词条。",
  lastResist:
    "最终抵抗不在普通装备与非凡物质词条池中；实际来源为人脉「历史研究」、特定套装及后期赛季神话词条。",
});

const STRICT_NON_ROLLABLE_KEYS = new Set(["monsterSup", "pathSup", "pathResist"]);

const INT_SCALE_FIELDS = Object.freeze([
  "def",
  "armor",
  "skResist",
  "block",
  "antiCrit",
  "pathDef",
  "atk",
  "pd",
  "armorBreak",
  "pen",
  "crit",
  "skEnh",
  "pathAtk",
]);

const PCT_SCALE_LIMITS = Object.freeze({
  reduce: Object.freeze([0, 200]),
  dmgReduce: Object.freeze([0, 100]),
  pathResist: Object.freeze([0, 200]),
  pathSup: Object.freeze([0, 200]),
  deep: Object.freeze([0, 500]),
  up: Object.freeze([-100, 500]),
});

function interpolateCurve(divinity, curve) {
  const first = curve[0];
  const last = curve[curve.length - 1];
  const d = clamp(divinity, Math.max(0, num(first[0], 0)), Math.min(150, num(last[0], 150)));
  if (d <= first[0]) return num(first[1], 1);
  if (d >= last[0]) return num(last[1], 1);
  for (let i = 1; i < curve.length; i += 1) {
    const [x0, y0] = curve[i - 1];
    const [x1, y1] = curve[i];
    if (d <= x1) {
      if (d === x1) return num(y1, 1);
      if (x1 === x0) return num(y1, 1);
      const t = (d - x0) / (x1 - x0);
      return num(y0, 1) + t * (num(y1, 1) - num(y0, 1));
    }
  }
  return num(last[1], 1);
}

/**
 * Piecewise linear PVP divinity scale ratio normalized to anchorDivinity (1.0 at 41).
 */
export function getDivinityScaleRatio(targetDivinity, data = null) {
  const parsed = parseDivinity(targetDivinity);
  if (parsed === null) return 1;
  const anchorDiv = clamp(num(data?.pvpAnchorDivinity, PVP_ANCHOR_DIVINITY), 0, 150);
  const clampedTarget = clamp(parsed, 0, 150);
  if (clampedTarget === anchorDiv) return 1;

  const curve =
    Array.isArray(data?.pvpDivinityCurve) && data.pvpDivinityCurve.length >= 2
      ? data.pvpDivinityCurve
      : DEFAULT_PVP_DIVINITY_CURVE;
  const anchorVal = interpolateCurve(anchorDiv, curve);
  const targetVal = interpolateCurve(clampedTarget, curve);
  if (!Number.isFinite(anchorVal) || anchorVal <= 0) return 1;
  return targetVal / anchorVal;
}

function roundPct(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Scale opponent combat panel stats from baseStats.divinity to targetDivinity.
 * Flat reference stats (critDmgRed, critDmg, lastResist, lastDmg, skillLv, maxHp) stay untouched.
 */
export function scaleOpponentStatsForDivinity(baseStats = {}, targetDivinity, data = null) {
  const out = Object.assign({}, baseStats);
  if (targetDivinity === null || targetDivinity === undefined || targetDivinity === "") {
    return out;
  }
  const parsedTarget = parseDivinity(targetDivinity);
  if (parsedTarget === null) return out;

  const targetDiv = clamp(parsedTarget, 0, 150);
  const anchorDiv = clamp(num(data?.pvpAnchorDivinity, PVP_ANCHOR_DIVINITY), 0, 150);
  const parsedBase = parseDivinity(baseStats?.divinity);
  const baseDiv = parsedBase === null ? anchorDiv : clamp(parsedBase, 0, 150);

  if (targetDiv === baseDiv) {
    out.divinity = targetDiv;
    return out;
  }

  const baseRatio = getDivinityScaleRatio(baseDiv, data);
  const targetRatio = getDivinityScaleRatio(targetDiv, data);
  const factor = baseRatio > 0 ? targetRatio / baseRatio : 1;

  for (const key of INT_SCALE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(baseStats, key)) continue;
    const raw = baseStats[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const val = Number(raw);
    if (!Number.isFinite(val)) continue;
    out[key] = Math.max(0, Math.round(val * factor));
  }

  for (const [key, limits] of Object.entries(PCT_SCALE_LIMITS)) {
    if (!Object.prototype.hasOwnProperty.call(baseStats, key)) continue;
    const raw = baseStats[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const val = Number(raw);
    if (!Number.isFinite(val)) continue;
    const [lo, hi] = limits;
    out[key] = clamp(roundPct(val * factor), lo, hi);
  }

  out.divinity = targetDiv;
  return out;
}

/**
 * Evaluate and rank single-roll Extraordinary Material (非凡物质) affix gains at a given saturation.
 */
export function computeXmatRollGains({
  side = "offense",
  mode = "pve",
  saturation = 1,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0, // reserved for caller signature parity; single-roll XMat pool has no maxHp affix
  xmatAffixes = null,
}) {
  void maxHp;
  const isOffense = side === "offense";
  const resolvedMode = mode === "pvp" ? "pvp" : "pve";
  const sat = clamp(num(saturation, 1), 0.5, 1);
  const pool = Array.isArray(xmatAffixes?.[side]) ? xmatAffixes[side] : [];

  const baseState = evalCombat({
    mode: resolvedMode,
    attacker,
    defender,
    pathwayMul,
    combatTable,
  });
  const baseE = baseState.expected;

  const rows = [];
  for (const affix of pool) {
    if (!affix || !affix.statKey) continue;
    if (STRICT_NON_ROLLABLE_KEYS.has(affix.statKey)) continue;
    if (affix.modeOnly && affix.modeOnly !== resolvedMode) continue;

    const amount = Math.round(num(affix.maxVal, 0) * sat);
    const rawAmount = affix.rawMax ? Math.round(num(affix.rawMax, 0) * sat) : amount;
    const nextPair = applyStatDelta({
      side: isOffense ? "offense" : "defense",
      statKey: affix.statKey,
      effects: affix.effects || null,
      delta: amount,
      attacker,
      defender,
    });
    const nextE = evalCombat({
      mode: resolvedMode,
      attacker: nextPair.attacker,
      defender: nextPair.defender,
      pathwayMul,
      combatTable,
    }).expected;

    let gainPct = 0;
    if (baseE > 0 && nextE > 0) {
      gainPct = isOffense ? (nextE / baseE - 1) * 100 : (baseE / nextE - 1) * 100;
    }
    if (Math.abs(gainPct) < 1e-12) gainPct = 0;

    rows.push({
      id: affix.id || `x-${affix.statKey}`,
      statKey: affix.statKey,
      label: affix.label || affix.statKey,
      amount,
      rawAmount,
      gainPct,
      capped: gainPct <= 1e-9,
      isMainStat: Boolean(affix.isMainStat),
      note: affix.note || "",
    });
  }

  rows.sort((a, b) => (b.gainPct - a.gainPct) || (b.amount - a.amount) || a.id.localeCompare(b.id));
  return rows;
}
