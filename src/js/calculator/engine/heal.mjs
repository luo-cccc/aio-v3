/* ==========================================================================
   engine/heal.mjs — S2 Spectator Healing Conversion & Skill Output Model
   Pure zero-DOM ESM module.
   ========================================================================== */

import { clamp, num } from "./math.mjs";
import { NON_ROLLABLE_STAT_NOTES } from "./scaling.mjs";

export const HEAL_SKILLS = Object.freeze([
  Object.freeze({
    id: "mind-control",
    name: "意识操纵",
    timing: "每秒一次（7跳）",
    ratios: Object.freeze([0.612, 0.612, 0.612, 0.612, 0.612, 0.612, 0.612]),
    talentBoost: true,
  }),
  Object.freeze({
    id: "mind-guide",
    name: "心灵引导",
    timing: "首个目标（单段）",
    ratios: Object.freeze([1.133]),
    talentBoost: false,
  }),
  Object.freeze({
    id: "dream-analysis",
    name: "梦境分析",
    timing: "首段 + 7跳持续",
    ratios: Object.freeze([0.644, 0.184, 0.184, 0.184, 0.184, 0.184, 0.184, 0.184]),
    talentBoost: false,
  }),
  Object.freeze({
    id: "psychotherapy",
    name: "心理治疗",
    timing: "每 1.5 秒一次（7跳）",
    ratios: Object.freeze([0.249, 0.249, 0.249, 0.249, 0.249, 0.249, 0.249]),
    talentBoost: true,
  }),
  Object.freeze({
    id: "soothe",
    name: "安抚",
    timing: "三段连招",
    ratios: Object.freeze([0.149, 0.179, 0.224]),
    talentBoost: false,
  }),
  Object.freeze({
    id: "fantasy-stance",
    name: "空想姿态",
    timing: "受控自疗（4跳）",
    ratios: Object.freeze([0.25, 0.25, 0.25, 0.25]),
    talentBoost: false,
  }),
]);

export const HEAL_MAIN_STATS = Object.freeze({
  mainPower: Object.freeze({ pd: 1.81, skEnh: 0.6 }),
  agility: Object.freeze({ pen: 1.85 }),
  will: Object.freeze({ crit: 0.98 }),
});

const HEAL_STAT_CAPS = Object.freeze({
  ignorePct: 100,
  monsterSup: 100,
  pathSup: 100,
  critDmg: 300,
  deep: 200,
});

const HEAL_PCT_STATS = new Set(["ignorePct", "monsterSup", "pathSup", "critDmg", "deep"]);
const NON_ROLLABLE_HEAL_KEYS = new Set(["monsterSup", "pathSup", "pathResist", "armorBreak", "lastDmg", "lastResist"]);

const HEAL_UNIT_SPECS = Object.freeze([
  Object.freeze({ statKey: "skEnh", label: "技能增强", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "pd", label: "破防", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "armorBreak", label: "破甲", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "pen", label: "穿刺", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "crit", label: "暴击", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "lastDmg", label: "最终增伤", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "monsterSpec", label: "怪物专攻", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "pathAtk", label: "途径专攻", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "ctrlAcc", label: "控制精准", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "ctrlEnh", label: "控制增强", unit: 100, unitLabel: "+100" }),
  Object.freeze({ statKey: "ignorePct", label: "忽视防御", unit: 1, unitLabel: "+1%", isPct: true }),
  Object.freeze({ statKey: "critDmg", label: "暴击伤害", unit: 1, unitLabel: "+1%", isPct: true }),
  Object.freeze({ statKey: "deep", label: "伤害加深", unit: 1, unitLabel: "+1%", isPct: true }),
  Object.freeze({ statKey: "monsterSup", label: "怪物压制", unit: 1, unitLabel: "+1%", isPct: true }),
  Object.freeze({ statKey: "pathSup", label: "途径压制", unit: 1, unitLabel: "+1%", isPct: true }),
  Object.freeze({ statKey: "mainPower", label: "力量 / 智慧", unit: 100, unitLabel: "+100", isMainStat: true }),
  Object.freeze({ statKey: "agility", label: "敏捷", unit: 100, unitLabel: "+100", isMainStat: true }),
  Object.freeze({ statKey: "will", label: "意志", unit: 100, unitLabel: "+100", isMainStat: true }),
]);

function readCritDmg(panel) {
  const raw = panel?.critDmg;
  if (raw === undefined || raw === "" || raw === null) return 150;
  return num(raw, 150);
}

function applyHealStatValue(key, rawValue, delta) {
  const baseVal = key === "critDmg" && (rawValue === undefined || rawValue === "" || rawValue === null)
    ? 150
    : num(rawValue, key === "critDmg" ? 150 : 0);
  const rawNext = Math.max(0, baseVal + num(delta, 0));
  return Object.prototype.hasOwnProperty.call(HEAL_STAT_CAPS, key)
    ? Math.min(HEAL_STAT_CAPS[key], rawNext)
    : rawNext;
}

function applyHealDelta(panel, statKey, delta) {
  const next = Object.assign({}, panel);
  const mainEffects = Object.prototype.hasOwnProperty.call(HEAL_MAIN_STATS, statKey)
    ? HEAL_MAIN_STATS[statKey]
    : null;
  if (mainEffects) {
    for (const [k, factor] of Object.entries(mainEffects)) {
      next[k] = applyHealStatValue(k, next[k], delta * factor);
    }
    return next;
  }
  next[statKey] = applyHealStatValue(statKey, next[statKey], delta);
  return next;
}

/**
 * Exact S2 client conversion model for Spectator healing output.
 */
export function evalHeal(panel = {}, { convert = true, talent = false } = {}) {
  const spec = num(panel.monsterSpec) + num(panel.pathAtk);
  const press = (num(panel.monsterSup) + num(panel.pathSup)) / 100;
  const ignore = clamp(num(panel.ignorePct), 0, 100) / 100;
  const critDmgVal = readCritDmg(panel);
  const extraCrit = Math.max(0, (critDmgVal - 150) / 100);
  const depth = num(panel.deep) / 100;

  const base =
    num(panel.baseHealEnh) +
    num(panel.pd) * 0.11 +
    num(panel.armorBreak) * 0.02 +
    num(panel.skEnh) * 0.33 +
    num(panel.pen) * 0.06 +
    num(panel.crit) * 0.1 +
    num(panel.lastDmg) * 0.73 +
    spec * 0.06 +
    num(panel.ctrlAcc) * 0.98 +
    num(panel.ctrlEnh) * 0.22;

  const flat = base + ignore * 405 + extraCrit * 261.32 + (depth + press) * 1270;
  const scale =
    base *
    (1 + press * 0.6369) *
    (1 + ignore * 0.2 + extraCrit * 0.1309 + depth * 0.6369);
  const activeMethod = Math.abs(flat - scale) < 1e-8 ? "equal" : scale > flat ? "scale" : "flat";
  const enhanced = convert ? Math.max(flat, scale) : num(panel.directHealEnh);
  const skillLv = Math.max(1, num(panel.skillLv, 53));
  const core = 0.06 * num(panel.atk) + enhanced + 57.6 * skillLv;
  const panelHeal = core * Math.max(0.05, 1 + num(panel.healAmp) / 100);
  const adjusted =
    panelHeal *
    1.2 *
    Math.max(0, 1 + num(panel.targetRecvMod) / 100) *
    Math.max(0, 1 + num(panel.sceneHealMod) / 100);

  const rows = HEAL_SKILLS.map((sk) => {
    const bonus = talent && sk.talentBoost ? 1.1 : 1;
    const hits = sk.ratios.map((c) => Math.floor(Math.max(0, c * adjusted * bonus) + 1e-8));
    const total = hits.reduce((sum, val) => sum + val, 0);
    return {
      id: sk.id,
      name: sk.name,
      timing: sk.timing,
      ratios: sk.ratios,
      talentBoost: sk.talentBoost,
      bonus,
      hits,
      total,
    };
  });

  return {
    convert: Boolean(convert),
    talent: Boolean(talent),
    base,
    flat,
    scale,
    activeMethod,
    enhanced,
    convertedGain: Math.max(0, enhanced - num(panel.baseHealEnh)),
    core,
    panelHeal,
    adjusted,
    rows,
  };
}

/**
 * Evaluate the marginal effect of adding `delta` of a stat (or main stat) to a heal panel.
 */
export function testHealDelta(panel = {}, statKey, delta, { convert = true, talent = false } = {}) {
  const baseRes = evalHeal(panel, { convert, talent });
  const nextPanel = applyHealDelta(panel, statKey, delta);
  const nextRes = evalHeal(nextPanel, { convert, talent });
  const deltaEnhanced = nextRes.enhanced - baseRes.enhanced;
  const flatDelta = nextRes.flat - baseRes.flat;
  const pctGain = baseRes.enhanced > 0 ? (deltaEnhanced / baseRes.enhanced) * 100 : 0;
  return {
    baseRes,
    nextRes,
    deltaEnhanced,
    flatDelta,
    pctGain,
    methodChanged: baseRes.activeMethod !== nextRes.activeMethod,
  };
}

/**
 * Binary-search the minimum stat delta required to increase enhanced heal power by goalDeltaEnhanced.
 * Uses integer steps for flat stats / main stats and 0.01 steps for percentage stats.
 */
export function solveHealTarget(panel = {}, statKey, goalDeltaEnhanced, opts = {}) {
  const { convert = true, talent = false } = opts;
  const goal = num(goalDeltaEnhanced, 0);
  if (goal <= 0) return 0;
  if (!convert || !statKey) return null;

  const isPct = HEAL_PCT_STATS.has(statKey);
  const step = isPct ? 0.01 : 1;
  const baseRes = evalHeal(panel, { convert, talent });
  const target = baseRes.enhanced + goal - 1e-8;
  const evalUnits = (units) => {
    const delta = isPct ? Math.round(units) / 100 : units;
    return testHealDelta(panel, statKey, delta, { convert, talent }).nextRes.enhanced;
  };

  let hi = 1;
  if (Object.prototype.hasOwnProperty.call(HEAL_STAT_CAPS, statKey)) {
    const cur = statKey === "critDmg" ? readCritDmg(panel) : num(panel[statKey], 0);
    const maxDelta = Math.max(0, HEAL_STAT_CAPS[statKey] - cur);
    hi = Math.floor(maxDelta / step + 1e-9);
    if (hi <= 0 || evalUnits(hi) < target) return null;
  } else {
    while (hi <= 1e9 && evalUnits(hi) < target) {
      hi *= 2;
    }
    if (hi > 1e9) return null;
  }

  let lo = 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (evalUnits(mid) >= target) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return isPct ? Math.round(lo) / 100 : lo;
}

/**
 * Build both standard-unit (+100 / +1%) and single-roll XMat heal conversion tables.
 */
export function computeHealConversionRows(panel = {}, { saturation = 1, xmatAffixes = null, talent = false } = {}) {
  const sat = clamp(num(saturation, 1), 0.5, 1);

  const unitRows = HEAL_UNIT_SPECS.map((spec) => {
    const nonRollable = NON_ROLLABLE_HEAL_KEYS.has(spec.statKey);
    const probe = testHealDelta(panel, spec.statKey, spec.unit, { convert: true, talent });
    return {
      statKey: spec.statKey,
      label: spec.label,
      unit: spec.unit,
      unitLabel: spec.unitLabel,
      isPct: Boolean(spec.isPct),
      isMainStat: Boolean(spec.isMainStat),
      nonRollable,
      flatGain: probe.flatDelta,
      actualGain: probe.deltaEnhanced,
      pctGain: probe.pctGain,
      methodChanged: probe.methodChanged,
      note: nonRollable ? NON_ROLLABLE_STAT_NOTES[spec.statKey] || "" : "",
    };
  });

  const pool = Array.isArray(xmatAffixes?.heal) ? xmatAffixes.heal : [];
  const xmatRows = [];
  for (const affix of pool) {
    if (!affix || !affix.statKey) continue;
    if (NON_ROLLABLE_HEAL_KEYS.has(affix.statKey)) continue;
    const rawScaled = num(affix.maxVal, 0) * sat;
    const amount = affix.rawMax ? Math.round(rawScaled * 10) / 10 : Math.round(rawScaled);
    const rawAmount = affix.rawMax ? Math.round(num(affix.rawMax, 0) * sat) : amount;
    const probe = testHealDelta(panel, affix.statKey, amount, { convert: true, talent });
    xmatRows.push({
      id: affix.id || `xh-${affix.statKey}`,
      statKey: affix.statKey,
      label: affix.label || affix.statKey,
      amount,
      rawAmount,
      flatGain: probe.flatDelta,
      actualGain: probe.deltaEnhanced,
      pctGain: probe.pctGain,
      methodChanged: probe.methodChanged,
      isMainStat: Boolean(affix.isMainStat),
      note: affix.note || "",
    });
  }

  xmatRows.sort((a, b) => (b.actualGain - a.actualGain) || (b.flatGain - a.flatGain) || a.id.localeCompare(b.id));
  return { unitRows, xmatRows };
}

/**
 * Group reverse-solve results by unit family (flat/integer vs percentage) so
 * % values and integer points are never sorted on the same raw numeric scale.
 */
export function computeHealReverseGroups(
  panel = {},
  specs = [],
  goalDeltaEnhanced = 100,
  { saturation = 1, xmatAffixes = null, talent = false } = {},
) {
  const goal = Math.max(0, num(goalDeltaEnhanced, 0));
  const sat = clamp(num(saturation, 1), 0.5, 1);
  const rollSizeMap = new Map();
  const pool = Array.isArray(xmatAffixes?.heal) ? xmatAffixes.heal : [];
  for (const affix of pool) {
    if (!affix || !affix.statKey || NON_ROLLABLE_HEAL_KEYS.has(affix.statKey)) continue;
    const sz = num(affix.maxVal, 0) * sat;
    if (sz <= 0) continue;
    const prev = rollSizeMap.get(affix.statKey) || 0;
    if (sz > prev) rollSizeMap.set(affix.statKey, sz);
  }

  const intRows = [];
  const pctRows = [];
  for (const spec of specs) {
    const need = goal > 0 ? solveHealTarget(panel, spec.key, goal, { convert: true, talent }) : 0;
    const singleRoll = !spec.isPct ? rollSizeMap.get(spec.key) || 0 : 0;
    const rollsNeeded = need !== null && singleRoll > 0 ? need / singleRoll : null;
    const item = { ...spec, need, singleRoll, rollsNeeded };
    if (spec.isPct) pctRows.push(item);
    else intRows.push(item);
  }

  const cmpInt = (a, b) => {
    const aOk = a.need !== null;
    const bOk = b.need !== null;
    if (aOk !== bOk) return aOk ? -1 : 1;
    if (Boolean(a.nonRollable) !== Boolean(b.nonRollable)) return a.nonRollable ? 1 : -1;
    if (!aOk) return 0;
    const aRoll = a.rollsNeeded !== null;
    const bRoll = b.rollsNeeded !== null;
    if (aRoll !== bRoll) return aRoll ? -1 : 1;
    if (aRoll && bRoll) return a.rollsNeeded - b.rollsNeeded || a.need - b.need;
    return a.need - b.need;
  };
  const cmpPct = (a, b) => {
    const aOk = a.need !== null;
    const bOk = b.need !== null;
    if (aOk !== bOk) return aOk ? -1 : 1;
    if (Boolean(a.nonRollable) !== Boolean(b.nonRollable)) return a.nonRollable ? 1 : -1;
    if (!aOk) return 0;
    return a.need - b.need;
  };

  intRows.sort(cmpInt);
  pctRows.sort(cmpPct);
  return { intRows, pctRows };
}

/**
 * Lightweight A/B snapshot comparison for Spectator healing panels.
 */
export function compareHealPanels(beforePanel = {}, afterPanel = {}, { convert = true, talent = false } = {}) {
  const before = evalHeal(beforePanel, { convert, talent });
  const after = evalHeal(afterPanel, { convert, talent });
  const deltaEnhanced = after.enhanced - before.enhanced;
  const pctEnhanced = before.enhanced > 0 ? (deltaEnhanced / before.enhanced) * 100 : 0;
  const deltaAdjusted = after.adjusted - before.adjusted;
  const pctAdjusted = before.adjusted > 0 ? (deltaAdjusted / before.adjusted) * 100 : 0;
  const skillDiffs = after.rows.map((row, idx) => {
    const prev = before.rows[idx];
    const diff = row.total - (prev ? prev.total : 0);
    const pct = prev && prev.total > 0 ? (diff / prev.total) * 100 : 0;
    return { id: row.id, name: row.name, beforeTotal: prev ? prev.total : 0, afterTotal: row.total, diff, pct };
  });
  const verdict = Math.abs(deltaAdjusted) < 0.5 ? "tie" : deltaAdjusted > 0 ? "gain" : "loss";
  return { before, after, deltaEnhanced, pctEnhanced, deltaAdjusted, pctAdjusted, skillDiffs, verdict };
}
