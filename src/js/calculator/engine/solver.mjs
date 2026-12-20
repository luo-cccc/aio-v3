/* ==========================================================================
   engine/solver.mjs — +1% Bisection Solver, Step Bars & Stat Row Analysis
   Pure zero-DOM ESM module.
   ========================================================================== */

import { EPS_REL, MAX_UNBOUNDED_DELTA, TARGET_REL, WAKE_REL, num } from "./math.mjs";
import { applyStatDelta, evalCombat, getSingleStatCap } from "./combat.mjs";

export const DEFAULT_STEP_SIZES = Object.freeze({
  atk: 1000,
  pd: 500,
  ignorePct: 4,
  armorBreak: 200,
  pen: 500,
  crit: 500,
  critDmg: 15,
  skEnh: 300,
  deep: 5,
  up: 5,
  def: 1000,
  armor: 250,
  block: 500,
  antiCrit: 400,
  skResist: 300,
  reduce: 5,
  dmgReduce: 5,
  critDmgRed: 15,
  maxHp: 10000,
});

function findWakeDelta({ evalAt, E0, hi, isOffense }) {
  const eps = Math.min(1e-4, hi * 1e-4);
  if (eps <= 0) return 0;
  const eEps = evalAt(eps);
  const diffEps = isOffense ? eEps - E0 : E0 - eEps;
  if (diffEps > WAKE_REL * E0) return 0;

  let lo = 0;
  let right = hi;
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + right) / 2;
    const eMid = evalAt(mid);
    const diffMid = isOffense ? eMid - E0 : E0 - eMid;
    if (diffMid > WAKE_REL * E0) {
      right = mid;
    } else {
      lo = mid;
    }
  }
  return right;
}

/**
 * Solve exact delta for +1% offense damage OR +1% defense survivability (E_new <= E0 / 1.01).
 * Returns 4 clean states: "normal" | "wake_then_gain" | "partial_cap" | "capped".
 */
export function solveDeltaForOnePct({
  side = "offense",
  mode = "pve",
  statKey,
  effects = null,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
}) {
  const isOffense = side === "offense";
  if (!isOffense && statKey === "maxHp") {
    const hp = num(maxHp, 0);
    if (hp <= 0) {
      return { status: "unset", statKey, delta: null, wakeDelta: 0, deltaCap: null, overflow: 0, maxGainPct: 0 };
    }
    return {
      status: "normal",
      statKey,
      delta: hp * TARGET_REL,
      wakeDelta: 0,
      deltaCap: null,
      overflow: 0,
      maxGainPct: null,
    };
  }

  const baseState = evalCombat({ mode, attacker, defender, pathwayMul, combatTable });
  const E0 = baseState.expected;
  if (!Number.isFinite(E0) || E0 <= 0) {
    return { status: "capped", statKey, delta: null, wakeDelta: 0, deltaCap: 0, overflow: 0, maxGainPct: 0 };
  }
  if (!isOffense && E0 <= 1 + 1e-12) {
    return { status: "capped", statKey, delta: null, wakeDelta: 0, deltaCap: 0, overflow: 0, maxGainPct: 0 };
  }

  const targetE = isOffense ? E0 * (1 + TARGET_REL) : E0 / (1 + TARGET_REL);
  const evalAt = (delta) => {
    const next = applyStatDelta({ side, statKey, effects, delta, attacker, defender });
    return evalCombat({ mode, attacker: next.attacker, defender: next.defender, pathwayMul, combatTable }).expected;
  };
  const relGain = (eVal) => (isOffense ? eVal / E0 - 1 : eVal > 0 ? E0 / eVal - 1 : Infinity);

  let bounded = false;
  let deltaCap = Infinity;
  let overflow = 0;

  if (effects && typeof effects === "object") {
    const entries = Object.entries(effects);
    let allBounded = true;
    let maxNeeded = 0;
    for (const [k, factor] of entries) {
      const info = getSingleStatCap(side, k, baseState, attacker, defender);
      if (!info.bounded || info.cap === null) {
        allBounded = false;
        break;
      }
      const remaining = Math.max(0, info.cap - info.cur);
      if (factor > 0) {
        maxNeeded = Math.max(maxNeeded, remaining / factor);
      }
    }
    if (allBounded) {
      bounded = true;
      deltaCap = maxNeeded;
    }
  } else {
    const capInfo = getSingleStatCap(side, statKey, baseState, attacker, defender);
    if (capInfo.bounded) {
      bounded = true;
      if (capInfo.cap === null) {
        deltaCap = 0;
        overflow = 0;
      } else {
        deltaCap = Math.max(0, capInfo.cap - capInfo.cur);
        overflow = Math.max(0, capInfo.cur - capInfo.cap);
      }
    }
  }

  if (bounded) {
    if (deltaCap <= 1e-12) {
      return {
        status: "capped",
        statKey,
        delta: null,
        wakeDelta: 0,
        deltaCap: 0,
        overflow,
        maxGainPct: 0,
      };
    }
    const eCap = evalAt(deltaCap);
    const maxRel = relGain(eCap);
    if (maxRel <= EPS_REL) {
      return {
        status: "capped",
        statKey,
        delta: null,
        wakeDelta: 0,
        deltaCap: 0,
        overflow,
        maxGainPct: 0,
      };
    }
    if (maxRel < TARGET_REL) {
      return {
        status: "partial_cap",
        statKey,
        delta: null,
        wakeDelta: 0,
        deltaCap,
        overflow: 0,
        maxGainPct: maxRel * 100,
      };
    }
  }

  const meetsTarget = (eVal) => (isOffense ? eVal >= targetE : eVal <= targetE);
  let hi = bounded ? deltaCap : 1;
  if (!bounded) {
    let eHi = evalAt(hi);
    while (!meetsTarget(eHi) && hi < MAX_UNBOUNDED_DELTA) {
      hi *= 2;
      eHi = evalAt(hi);
    }
    if (!meetsTarget(eHi)) {
      const maxRel = relGain(eHi);
      if (maxRel <= EPS_REL) {
        return {
          status: "capped",
          statKey,
          delta: null,
          wakeDelta: 0,
          deltaCap: 0,
          overflow,
          maxGainPct: 0,
        };
      }
      return {
        status: "partial_cap",
        statKey,
        delta: null,
        wakeDelta: 0,
        deltaCap: hi,
        overflow: 0,
        maxGainPct: maxRel * 100,
      };
    }
  }

  let lo = 0;
  let right = hi;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + right) / 2;
    if (meetsTarget(evalAt(mid))) {
      right = mid;
    } else {
      lo = mid;
    }
  }
  const delta = right;
  const wakeDelta = findWakeDelta({ evalAt, E0, hi: delta, isOffense });
  if (wakeDelta > 1e-4) {
    return {
      status: "wake_then_gain",
      statKey,
      delta,
      wakeDelta,
      deltaCap: bounded ? deltaCap : null,
      overflow: 0,
      maxGainPct: null,
    };
  }

  return {
    status: "normal",
    statKey,
    delta,
    wakeDelta: 0,
    deltaCap: bounded ? deltaCap : null,
    overflow: 0,
    maxGainPct: null,
  };
}

/**
 * 6-step diminishing-return bar data (current + 5 clean integer steps).
 * Distinguishes "base" | "gain" | "blind" (not yet effective) | "capped" (hit ceiling).
 */
export function buildStepBars({
  side = "offense",
  mode = "pve",
  statKey = "pd",
  stepSize,
  steps = 5,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
}) {
  const isOffense = side === "offense";
  const step = Number.isFinite(stepSize) && stepSize > 0 ? stepSize : DEFAULT_STEP_SIZES[statKey] || 100;
  const baseState = evalCombat({ mode, attacker, defender, pathwayMul, combatTable });
  const E0 = baseState.expected;
  const baseVal =
    !isOffense && statKey === "maxHp"
      ? Math.max(0, num(maxHp, 0))
      : Math.max(0, num(isOffense ? attacker[statKey] : defender[statKey], 0));

  const items = [];
  for (let i = 0; i <= steps; i += 1) {
    const delta = i * step;
    let expected = E0;
    let cumPct = 0;
    if (!isOffense && statKey === "maxHp") {
      cumPct = baseVal > 0 ? (delta / baseVal) * 100 : 0;
    } else if (i > 0) {
      const next = applyStatDelta({ side, statKey, delta, attacker, defender });
      expected = evalCombat({ mode, attacker: next.attacker, defender: next.defender, pathwayMul, combatTable }).expected;
      if (isOffense) {
        cumPct = E0 > 0 ? (expected / E0 - 1) * 100 : 0;
      } else {
        cumPct = expected > 0 ? (E0 / expected - 1) * 100 : 0;
      }
    }
    const prevItem = i === 0 ? null : items[i - 1];
    let marginalPct = 0;
    if (i > 0 && prevItem) {
      if (!isOffense && statKey === "maxHp") {
        marginalPct = prevItem.val > 0 ? ((baseVal + delta) / prevItem.val - 1) * 100 : 0;
      } else if (isOffense) {
        marginalPct = prevItem.expected > 0 ? (expected / prevItem.expected - 1) * 100 : 0;
      } else {
        marginalPct = expected > 0 ? (prevItem.expected / expected - 1) * 100 : 0;
      }
    }
    const dmgChangePct = !isOffense && statKey === "maxHp" ? 0 : E0 > 0 ? (expected / E0 - 1) * 100 : 0;
    items.push({
      index: i,
      delta,
      val: baseVal + delta,
      expected,
      cumPct,
      marginalPct,
      dmgChangePct,
      status: i === 0 ? "base" : marginalPct <= 1e-4 ? "flat" : "gain",
    });
  }

  for (let i = 1; i < items.length; i += 1) {
    if (items[i].status !== "flat") continue;
    let gainsLater = false;
    for (let j = i + 1; j < items.length; j += 1) {
      if (items[j].cumPct > items[i].cumPct + 1e-4) {
        gainsLater = true;
        break;
      }
    }
    items[i].status = gainsLater ? "blind" : "capped";
  }

  const maxCumPct = items.reduce((m, it) => Math.max(m, it.cumPct), 0);
  const gainItems = items.filter((it) => it.status === "gain");
  const nonPartialGainItems = gainItems.filter((it) => items[it.index + 1]?.status !== "capped");
  const trendItems = nonPartialGainItems.length >= 2 ? nonPartialGainItems : gainItems;
  let trend = "flat";
  if (gainItems.length === 1) {
    trend = "gain";
  } else if (trendItems.length >= 2) {
    let upSteps = 0;
    let downSteps = 0;
    for (let i = 1; i < trendItems.length; i += 1) {
      const diff = trendItems[i].marginalPct - trendItems[i - 1].marginalPct;
      if (diff > 1e-4) upSteps += 1;
      else if (diff < -1e-4) downSteps += 1;
    }
    if (upSteps > downSteps) trend = "increasing";
    else if (downSteps > upSteps) trend = "diminishing";
    else trend = "steady";
  }
  return {
    statKey,
    stepSize: step,
    baseVal,
    baseExpected: E0,
    maxCumPct,
    trend,
    items,
  };
}

/**
 * Pure-formula row metadata for the rate & balance-stage table (zero unofficial weights).
 */
export function analyzeStatRow({
  side = "offense",
  mode = "pve",
  statKey,
  unitDelta = 100,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
  baseState = null,
  solved = null,
}) {
  const isOffense = side === "offense";
  const st = baseState || evalCombat({ mode, attacker, defender, pathwayMul, combatTable });
  const sol =
    solved ||
    solveDeltaForOnePct({ side, mode, statKey, attacker, defender, pathwayMul, combatTable, maxHp });
  const E0 = st.expected;
  const relGainPct = (eVal) => {
    if (isOffense) return E0 > 0 ? (eVal / E0 - 1) * 100 : 0;
    return eVal > 0 ? (E0 / eVal - 1) * 100 : 0;
  };
  const evalAt = (delta) => {
    const next = applyStatDelta({ side, statKey, delta, attacker, defender });
    return evalCombat({ mode, attacker: next.attacker, defender: next.defender, pathwayMul, combatTable }).expected;
  };

  let unitGainPct = 0;
  if (!isOffense && statKey === "maxHp") {
    unitGainPct = maxHp > 0 ? (unitDelta / maxHp) * 100 : 0;
  } else if (sol.status !== "capped" && sol.status !== "unset") {
    unitGainPct = Math.max(0, relGainPct(evalAt(unitDelta)));
  }

  let maxRemainingPct = null;
  if (sol.status === "capped") {
    maxRemainingPct = 0;
  } else if (sol.status === "partial_cap") {
    maxRemainingPct = sol.maxGainPct;
  } else if (sol.deltaCap !== null && sol.deltaCap !== undefined && sol.deltaCap > 0) {
    maxRemainingPct = Math.max(0, relGainPct(evalAt(sol.deltaCap)));
  }

  let isIncreasing = false;
  if (sol.status !== "capped" && sol.status !== "wake_then_gain" && sol.status !== "unset" && !(statKey === "maxHp" && !isOffense)) {
    const probe =
      sol.deltaCap !== null && sol.deltaCap !== undefined && sol.deltaCap > 0
        ? Math.min(unitDelta, sol.deltaCap * 0.45)
        : unitDelta;
    if (probe > 1e-4) {
      const e1 = evalAt(probe);
      const e2 = evalAt(probe * 2);
      const g1 = isOffense ? (E0 > 0 ? e1 / E0 - 1 : 0) : e1 > 0 ? E0 / e1 - 1 : 0;
      const g2 = isOffense ? (e1 > 0 ? e2 / e1 - 1 : 0) : e2 > 0 ? e1 / e2 - 1 : 0;
      if (g2 > g1 + 1e-5) isIncreasing = true;
    }
  }

  let stage = "normal";
  let stageLabel = "";
  if (isOffense && statKey === "armorBreak" && num(defender.armor) > 0 && num(attacker.armorBreak) < num(defender.armor)) {
    if (num(attacker.armorBreak) <= num(defender.armor) / 4) {
      stage = "double_penalty";
      stageLabel = "双倍倒扣";
    } else {
      stage = "penalty";
      stageLabel = "倒扣区";
    }
  } else if (isOffense && mode !== "pve" && statKey === "pathAtk" && num(attacker.pathAtk) < num(defender.pathDef)) {
    stage = "penalty";
    stageLabel = "倒扣区";
  } else if (sol.status === "capped") {
    stage = "capped";
    stageLabel = "已堆满";
  } else if (sol.status === "wake_then_gain") {
    stage = "blind";
    stageLabel = "未生效";
  } else if (sol.status === "partial_cap" || (maxRemainingPct !== null && maxRemainingPct > 0 && maxRemainingPct <= 10)) {
    stage = "near_cap";
    stageLabel = "临近满线";
  }

  let mulBase = null;
  if (statKey === "up" || statKey === "reduce") mulBase = st.compMul;
  else if (statKey === "deep") mulBase = st.deepMul;
  else if (statKey === "monsterSup" || statKey === "pathSup" || statKey === "pathResist") mulBase = st.supMul;
  else if (statKey === "dmgReduce") mulBase = st.dmgRedMul;

  return {
    unitDelta,
    unitGainPct,
    maxRemainingPct,
    isIncreasing,
    stage,
    stageLabel,
    mulBase,
  };
}
