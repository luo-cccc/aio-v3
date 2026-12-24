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
  dmgReduce: Object.freeze([0, 200]),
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

/**
 * Verified S2 sealed artifacts for non-destructive trial simulation.
 * star=1/2/3 maps to 3级/2级/1级; flat stats scale by (lv + 5) / 5 (lv = player level 1..70).
 */
const sScale = (lv) => (clamp(num(lv, 70), 1, 70) + 5) / 5;
const sIdx = (star) => clamp(Math.round(num(star, 2)), 1, 3) - 1;
const NOTARY_LAYERS = [40, 50, 60];

export const SEALED_ARTIFACTS = Object.freeze([
  Object.freeze({
    id: "clover",
    name: "幸运草（满 5 层）",
    shortName: "幸运草",
    slot: "攻击位",
    sideHint: "offense",
    tag: "暴击/技强",
    caveat: "普攻与非解控技能叠满 5 层（结束 4 秒移速与体力恢复 -20%）",
    stats({ lv, combatLv, star = 2 }) {
      const s = sScale(lv ?? combatLv);
      const st = sIdx(star);
      const crit = Math.round((24 + 9 * st) * s * 5);
      const skEnh = Math.round((5 + 1.5 * st) * s * 5 * 10) / 10;
      return { offense: { crit, skEnh }, defense: {}, summary: `暴击 +${crit} · 技强 +${skEnh}` };
    },
  }),
  Object.freeze({
    id: "notary",
    name: "公证书（满层）",
    shortName: "公证书",
    slot: "攻击位",
    sideHint: "offense",
    tag: "攻击/技强",
    caveat: "按对应品阶满层常驻估算（3/2/1级为40/50/60层）；溢出消耗另享当次 +10% 增伤与治疗增幅",
    stats({ lv, combatLv, star = 2 }) {
      const s = sScale(lv ?? combatLv);
      const layers = NOTARY_LAYERS[sIdx(star)];
      const atk = Math.round(2.5 * s * layers);
      const skEnh = Math.round(0.5 * s * layers * 10) / 10;
      return { offense: { atk, skEnh }, defense: {}, summary: `${layers}层 攻+${atk} · 技强+${skEnh}` };
    },
  }),
  Object.freeze({
    id: "crimson-moon",
    name: "深红月冕（双效）",
    shortName: "深红月冕",
    slot: "特化位",
    sideHint: "both",
    tag: "增伤/减伤",
    caveat: "输出取腐蚀之爪（5s/10s CD）；承伤取满月诅咒（8 米内受击生效）",
    stats({ star = 2 }) {
      const st = sIdx(star);
      const up = 10 + 4 * st;
      const reduce = 12 + 4 * st;
      return { offense: { up }, defense: { reduce }, summary: `增伤 +${up}% · 8m减伤 +${reduce}%` };
    },
  }),
  Object.freeze({
    id: "wallet",
    name: "正义钱包（常驻+满防）",
    shortName: "正义钱包",
    slot: "防御位",
    sideHint: "defense",
    tag: "减伤/防御",
    caveat: "减伤常驻；满额防御需受击累计伤害叠满（负面：移速 -10%、体力恢复 -25%）",
    stats({ lv, combatLv, star = 2 }) {
      const s = sScale(lv ?? combatLv);
      const st = sIdx(star);
      const reduce = 12 + 3 * st;
      const def = Math.round((60 + 15 * st) * s);
      return { offense: {}, defense: { reduce, def }, summary: `减伤 +${reduce}% · 满层防 +${def}` };
    },
  }),
  Object.freeze({
    id: "dusk-mask",
    name: "黄昏面具（爆发期）",
    shortName: "黄昏面具",
    slot: "攻击位",
    sideHint: "offense",
    tag: "20s爆发",
    caveat: "仅 20 秒爆发窗 / 60 秒 CD（不含攻速与 CD 返还；结束挂 -5% 攻与 -15% 移速虚弱）",
    stats({ lv, combatLv, star = 2 }) {
      const s = sScale(lv ?? combatLv);
      const val = Math.round((120 + 30 * sIdx(star)) * s);
      return { offense: { atk: val, crit: val }, defense: {}, summary: `攻击 +${val} · 暴击 +${val}` };
    },
  }),
]);

export function evalSealedLoadout({
  side = "offense",
  mode = "pve",
  activeIds = [],
  lv,
  combatLv,
  star = 2,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
}) {
  const isOff = side === "offense";
  const resolvedMode = mode === "pvp" ? "pvp" : "pve";
  const effLv = lv ?? combatLv ?? 70;
  const baseExpected = evalCombat({ mode: resolvedMode, attacker, defender, pathwayMul, combatTable }).expected;
  const set = new Set(Array.isArray(activeIds) ? activeIds : []);
  const activeItems = [];
  const bonuses = {};
  for (const art of SEALED_ARTIFACTS) {
    if (!set.has(art.id)) continue;
    const calc = art.stats({ lv: effLv, star });
    const part = isOff ? calc.offense : calc.defense;
    activeItems.push({ ...art, bonus: part, summary: calc.summary });
    for (const [k, v] of Object.entries(part)) {
      if (Number.isFinite(v) && v !== 0) bonuses[k] = (bonuses[k] || 0) + v;
    }
  }
  const nextAtk = isOff ? { ...attacker } : attacker;
  const nextDef = isOff ? defender : { ...defender };
  const tgt = isOff ? nextAtk : nextDef;
  for (const [k, v] of Object.entries(bonuses)) tgt[k] = Math.max(0, num(tgt[k], 0) + v);
  const nextExpected = evalCombat({ mode: resolvedMode, attacker: nextAtk, defender: nextDef, pathwayMul, combatTable }).expected;
  const dmgDeltaPct = baseExpected > 0 ? (nextExpected / baseExpected - 1) * 100 : 0;
  let gainPct = baseExpected > 0 && nextExpected > 0 ? (isOff ? nextExpected / baseExpected - 1 : baseExpected / nextExpected - 1) * 100 : 0;
  void maxHp;
  return { baseExpected, nextExpected, dmgDeltaPct, gainPct: Math.abs(gainPct) < 1e-12 ? 0 : gainPct, bonuses, activeItems };
}
