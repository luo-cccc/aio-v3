/* engine/compare.mjs — Choice PK, Single-Stat Swap & Exact Multi-Stat Attribution. */

import {
  clamp,
  divinityToCombat,
  formatSignedUnits,
  mulberry32,
  num,
  parseDivinity,
  reconcileSignedDisplay,
} from "./math.mjs";
import { applyStatDelta, evalCombat } from "./combat.mjs";

const PANEL_SWAP_OFFENSE_PVE_KEYS = [
  "atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg",
  "skEnh", "deep", "up", "monsterSpec", "monsterSup", "lastDmg",
];
const PANEL_SWAP_OFFENSE_PVP_KEYS = [
  "atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg",
  "skEnh", "deep", "up", "pathAtk", "pathSup", "lastDmg",
];
const PANEL_SWAP_DEFENSE_KEYS = [
  "def", "armor", "skResist", "block", "antiCrit", "critDmgRed",
  "reduce", "dmgReduce", "pathDef", "pathResist", "lastResist",
];
const OFFENSE_FAST_IDX = {
  atk: 0, pd: 1, ignorePct: 2, armorBreak: 3, pen: 4, crit: 5, critDmg: 6,
  skEnh: 7, deep: 8, up: 9, monsterSpec: 10, monsterSup: 11, pathAtk: 12,
  pathSup: 13, lastDmg: 14, skillLv: 15,
};
const DEFENSE_FAST_IDX = {
  def: 0, armor: 1, skResist: 2, block: 3, antiCrit: 4, critDmgRed: 5,
  reduce: 6, dmgReduce: 7, pathDef: 8, pathResist: 9, lastResist: 10,
};

/**
 * Head-to-head affix comparison ("词条二选一").
 * Defense side supports maxHp via survivability ratio (HP/E).
 */
export function compareChoice({
  side = "offense",
  mode = "pve",
  optionA,
  optionB,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
}) {
  const isOffense = side === "offense";
  const baseState = evalCombat({ mode, attacker, defender, pathwayMul, combatTable });
  const E0 = baseState.expected;
  const hp0 = num(maxHp, 0);

  const evalOption = (opt) => {
    const key = opt?.statKey;
    const amount = Math.max(0, num(opt?.amount, 0));
    if (!key || amount <= 0) {
      return { key, amount, state: baseState, pct: 0, hpNew: hp0, expected: E0 };
    }
    if (!isOffense && key === "maxHp") {
      const hpNew = Math.max(0, hp0 + amount);
      const pct = hp0 > 0 ? (hpNew / hp0 - 1) * 100 : 0;
      return { key, amount, state: baseState, pct, hpNew, expected: E0, needsHp: hp0 <= 0 };
    }
    const next = applyStatDelta({ side, statKey: key, delta: amount, attacker, defender });
    const nextState = evalCombat({
      mode,
      attacker: next.attacker,
      defender: next.defender,
      pathwayMul,
      combatTable,
    });
    const pct = isOffense
      ? E0 > 0
        ? (nextState.expected / E0 - 1) * 100
        : 0
      : nextState.expected > 0
        ? (E0 / nextState.expected - 1) * 100
        : 0;
    return { key, amount, state: nextState, pct, hpNew: hp0, expected: nextState.expected };
  };

  const resA = evalOption(optionA);
  const resB = evalOption(optionB);
  const scoreOf = (res) =>
    isOffense
      ? res.expected
      : hp0 > 0
        ? res.expected > 0
          ? res.hpNew / res.expected
          : 0
        : res.expected > 0
          ? 1 / res.expected
          : 0;
  const scoreA = scoreOf(resA);
  const scoreB = scoreOf(resB);
  const relAB = scoreB > 0 ? (scoreA / scoreB - 1) * 100 : 0;
  const winner = Math.abs(relAB) < 1e-4 ? "tie" : relAB > 0 ? "A" : "B";
  const winDiffPct =
    winner === "tie"
      ? 0
      : winner === "A"
        ? relAB
        : scoreA > 0
          ? (scoreB / scoreA - 1) * 100
          : 0;
  return {
    winner,
    diffPct: winDiffPct,
    pctPointDiff: Math.abs(resA.pct - resB.pct),
    baseExpected: E0,
    optionA: resA,
    optionB: resB,
  };
}

/**
 * True stat replacement ("替换词条"): remove removeOpt, then add addOpt.
 * Returns exact net relative gain/loss (can be negative!) without percentage-point subtraction.
 */
export function compareSwap({
  side = "offense",
  mode = "pve",
  removeOpt,
  addOpt,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
}) {
  const isOffense = side === "offense";
  const baseState = evalCombat({ mode, attacker, defender, pathwayMul, combatTable });
  const E0 = baseState.expected;
  const hp0 = Math.max(0, num(maxHp, 0));
  const removeKey = removeOpt?.statKey || "";
  const removeAmt = Math.max(0, num(removeOpt?.amount, 0));
  const addKey = addOpt?.statKey || "";
  const addAmt = Math.max(0, num(addOpt?.amount, 0));

  if (!isOffense && (removeKey === "maxHp" || addKey === "maxHp") && hp0 <= 0) {
    return {
      needsHp: true,
      verdict: "tie",
      netPct: 0,
      removePct: 0,
      addPct: 0,
      shapleyRemovePct: 0,
      shapleyAddPct: 0,
      interactionPct: 0,
      dmgDeltaPct: 0,
      removeKey,
      removeAmt,
      actualRemove: 0,
      removeClamped: false,
      curRemoveVal: 0,
      addKey,
      addAmt,
      baseExpected: E0,
      afterRemoveExpected: E0,
      afterSwapExpected: E0,
      hp0,
      hpAfterSwap: hp0,
    };
  }

  let afterRemAtk = Object.assign({}, attacker);
  let afterRemDef = Object.assign({}, defender);
  let hpAfterRemove = hp0;
  let curRemoveVal = 0;
  let actualRemove = 0;
  let removeClamped = false;
  let stateAfterRemove = baseState;

  if (removeKey && removeAmt > 0) {
    if (!isOffense && removeKey === "maxHp") {
      curRemoveVal = hp0;
      actualRemove = Math.min(hp0, removeAmt);
      removeClamped = removeAmt > hp0 + 1e-9;
      hpAfterRemove = Math.max(0, hp0 - actualRemove);
    } else {
      curRemoveVal = Math.max(0, num(isOffense ? attacker[removeKey] : defender[removeKey], 0));
      actualRemove = Math.min(curRemoveVal, removeAmt);
      removeClamped = removeAmt > curRemoveVal + 1e-9;
      const nextRem = applyStatDelta({ side, statKey: removeKey, delta: -actualRemove, attacker, defender });
      afterRemAtk = nextRem.attacker;
      afterRemDef = nextRem.defender;
      stateAfterRemove = evalCombat({
        mode,
        attacker: afterRemAtk,
        defender: afterRemDef,
        pathwayMul,
        combatTable,
      });
    }
  }

  let hpAfterSwap = hpAfterRemove;
  let stateAfterSwap = stateAfterRemove;

  if (addKey && addAmt > 0) {
    if (!isOffense && addKey === "maxHp") {
      hpAfterSwap = hpAfterRemove + addAmt;
    } else {
      const nextSwap = applyStatDelta({
        side,
        statKey: addKey,
        delta: addAmt,
        attacker: afterRemAtk,
        defender: afterRemDef,
      });
      stateAfterSwap = evalCombat({
        mode,
        attacker: nextSwap.attacker,
        defender: nextSwap.defender,
        pathwayMul,
        combatTable,
      });
    }
  }

  const ehpPct = (hpNew, eNew, hpRef, eRef) => {
    if (hp0 > 0) {
      if (hpRef <= 0 || eNew <= 0 || eRef <= 0) return null;
      return ((hpNew / eNew) / (hpRef / eRef) - 1) * 100;
    }
    if (eNew <= 0) return 0;
    return (eRef / eNew - 1) * 100;
  };

  const removePct = isOffense
    ? E0 > 0
      ? (stateAfterRemove.expected / E0 - 1) * 100
      : 0
    : ehpPct(hpAfterRemove, stateAfterRemove.expected, hp0, E0) ?? 0;

  const addPct = isOffense
    ? stateAfterRemove.expected > 0
      ? (stateAfterSwap.expected / stateAfterRemove.expected - 1) * 100
      : 0
    : hp0 > 0 && hpAfterRemove <= 0
      ? null
      : ehpPct(hpAfterSwap, stateAfterSwap.expected, hpAfterRemove, stateAfterRemove.expected);

  const netPct = isOffense
    ? E0 > 0
      ? (stateAfterSwap.expected / E0 - 1) * 100
      : 0
    : ehpPct(hpAfterSwap, stateAfterSwap.expected, hp0, E0) ?? 0;

  const dmgDeltaPct = E0 > 0 ? (stateAfterSwap.expected / E0 - 1) * 100 : 0;
  const verdict = Math.abs(netPct) < 0.005 ? "tie" : netPct > 0 ? "gain" : "loss";

  const evalScore = (hpVal, expVal) => {
    if (isOffense) return expVal;
    if (expVal <= 0) return 0;
    return hp0 > 0 ? hpVal / expVal : 1 / expVal;
  };
  const v00 = evalScore(hp0, E0);
  let shapleyRemovePct = 0;
  let shapleyAddPct = 0;
  let interactionPct = 0;
  if (v00 > 0) {
    if (actualRemove <= 0) {
      shapleyRemovePct = 0;
      shapleyAddPct = netPct;
    } else if (!addKey || addAmt <= 0) {
      shapleyRemovePct = netPct;
      shapleyAddPct = 0;
    } else {
      let hpOnlyAdd = hp0;
      let stateOnlyAdd = baseState;
      if (!isOffense && addKey === "maxHp") {
        hpOnlyAdd = hp0 + addAmt;
      } else {
        const nextOnlyAdd = applyStatDelta({
          side,
          statKey: addKey,
          delta: addAmt,
          attacker,
          defender,
        });
        stateOnlyAdd = evalCombat({
          mode,
          attacker: nextOnlyAdd.attacker,
          defender: nextOnlyAdd.defender,
          pathwayMul,
          combatTable,
        });
      }
      const v10 = evalScore(hpAfterRemove, stateAfterRemove.expected);
      const v01 = evalScore(hpOnlyAdd, stateOnlyAdd.expected);
      const v11 = evalScore(hpAfterSwap, stateAfterSwap.expected);
      shapleyRemovePct = ((0.5 * ((v10 - v00) + (v11 - v01))) / v00) * 100;
      shapleyAddPct = ((0.5 * ((v01 - v00) + (v11 - v10))) / v00) * 100;
      interactionPct = (((v11 - v00) - (v10 - v00) - (v01 - v00)) / v00) * 100;
    }
  }

  return {
    needsHp: false,
    verdict,
    netPct,
    removePct,
    addPct,
    shapleyRemovePct,
    shapleyAddPct,
    interactionPct,
    dmgDeltaPct,
    removeKey,
    removeAmt,
    actualRemove,
    removeClamped,
    curRemoveVal,
    addKey,
    addAmt,
    baseExpected: E0,
    afterRemoveExpected: stateAfterRemove.expected,
    afterSwapExpected: stateAfterSwap.expected,
    hp0,
    hpAfterSwap,
  };
}

function createFastEval({ side, mode, opponent, pathwayMul, combatTable, defaultDivinity }) {
  const isPve = mode === "pve";
  const raceDelta = isPve ? 0.7 : 0.2;
  const relMul = isPve ? 1 : 0.2 / 0.7;
  const oppDiv = parseDivinity(opponent.divinity);
  const oppCombat = Number.isFinite(opponent.combatLv)
    ? Math.max(1, opponent.combatLv)
    : divinityToCombat(oppDiv === null ? defaultDivinity : oppDiv, combatTable);
  const fixedJobMul = Number.isFinite(Number(pathwayMul)) && Number(pathwayMul) > 0 ? Number(pathwayMul) : 1.05;

  if (side === "offense") {
    const fDef = Math.max(0, num(opponent.def, 0));
    const fArmor = Math.max(0, num(opponent.armor, 0));
    const fBlock = Math.max(0, num(opponent.block, 0));
    const fAntiCrit = Math.max(0, num(opponent.antiCrit, 0));
    const fCritDmgRed = Math.max(0, num(opponent.critDmgRed, 0));
    const fSkResist = Math.max(0, num(opponent.skResist, 0));
    const fMonsterCut = Math.max(0, num(opponent.monsterCut, 0));
    const fMonsterResist = Math.max(0, num(opponent.monsterResist, 0));
    const fReduce = Math.max(0, num(opponent.reduce, 0));
    const fDmgReduce = Math.max(0, num(opponent.dmgReduce, 0));
    const fPathDef = Math.max(0, num(opponent.pathDef, 0));
    const fPathResist = Math.max(0, num(opponent.pathResist, 0));
    const fLastResist = Math.max(0, num(opponent.lastResist, 0));
    const fArmorQuarter = fArmor / 4;

    return {
      oppCombat,
      evalOffense(vals, atkCombat, jobMulRaw) {
        const L = atkCombat < oppCombat ? atkCombat : oppCombat;
        const b = L <= 45 ? 1.12 * L : 50.4 + 0.48 * (L - 45);
        const atk = Math.max(0, vals[0]);
        const pd = Math.max(0, vals[1]);
        const ig = clamp(vals[2], 0, 100);
        const igF = 1 - ig / 100;
        const ab = Math.max(0, vals[3]);
        const pen = Math.max(0, vals[4]);
        const crit = Math.max(0, vals[5]);
        const cd = Math.max(0, vals[6]);
        const sk = Math.max(0, vals[7]);
        const deep = Math.max(0, vals[8]);
        const up = vals[9];
        const mSpec = Math.max(0, vals[10]);
        const mSup = Math.max(0, vals[11]);
        const pAtk = Math.max(0, vals[12]);
        const pSup = Math.max(0, vals[13]);
        const lastD = Math.max(0, vals[14]);
        const skillLv = Math.max(1, vals[15]);
        const jobMul = Number.isFinite(jobMulRaw) && jobMulRaw > 0 ? jobMulRaw : 1.05;

        const t = ab >= fArmor ? (ab - fArmor) / 3 : ab > fArmorQuarter ? (2 * (ab - fArmor)) / 3 : 2 * ab - fArmor;
        const u = isPve ? (mSpec > fMonsterCut ? mSpec - fMonsterCut : 0) : pAtk - fPathDef;
        const vRaw = atk + t + u;
        const v = vRaw > 0 ? vRaw : 0;

        const dDiff = fDef - pd;
        const d = (dDiff > 0 ? dDiff : 0) * igF;
        let defRatio = (0.85 * d) / (d + 31.68 * L);
        if (defRatio < 0.25) defRatio = 0.25;
        else if (defRatio > 0.8) defRatio = 0.8;
        const n = 1 - defRatio;

        let msk = 1 + (sk - fSkResist) / (40 * L);
        if (msk < 0.05) msk = 0.05;
        else if (msk > 2.5) msk = 2.5;
        const x = v * n + 120 * skillLv * msk;

        const minO = 1 - 180 * b;
        const oRaw = pen - fBlock;
        const o = oRaw > minO ? oRaw : minO;
        let p = (1.5 * o + 135 * b) / (o + 180 * b);
        if (p < 0.25) p = 0.25;
        else if (p > 1) p = 1;

        const qRaw = crit - fAntiCrit;
        const q = qRaw > minO ? qRaw : minO;
        let r = (2 * q + 45 * b) / (q + 180 * b);
        if (r < 0.05) r = 0.05;
        else if (r > 0.75) r = 0.75;

        let s = (cd - fCritDmgRed) / 100;
        if (s < 1.25) s = 1.25;
        else if (s > 2.5) s = 2.5;

        let compMul = 1 + (up - (isPve ? 0 : fReduce)) / 100;
        if (compMul < 0.05) compMul = 0.05;
        let skillHurtMul = 1 + (deep - (isPve ? 0 : fDmgReduce)) / 100;
        if (skillHurtMul < 0) skillHurtMul = 0;
        let supMul = isPve
          ? 1 + (mSup > fMonsterResist ? mSup - fMonsterResist : 0) / 100
          : 1 + (pSup - fPathResist) / 100;
        if (supMul < 0) supMul = 0;

        const basePre = x * relMul * jobMul * compMul * skillHurtMul * supMul;
        const last = lastD - (isPve ? 0 : fLastResist);
        let fv = 0.005 * x * raceDelta;
        if (fv < 1) fv = 1;

        let dB = basePre * 0.3 + last;
        if (dB < fv) dB = fv;
        let dN = basePre + last;
        if (dN < fv) dN = fv;
        let dC = basePre * s + last;
        if (dC < fv) dC = fv;
        return (1 - p) * dB + p * (1 - r) * dN + p * r * dC;
      },
    };
  }

  const aAtk = Math.max(0, num(opponent.atk, 0));
  const aPd = Math.max(0, num(opponent.pd, 0));
  const aIgF = 1 - clamp(num(opponent.ignorePct, 0), 0, 100) / 100;
  const aAb = Math.max(0, num(opponent.armorBreak, 0));
  const aPen = Math.max(0, num(opponent.pen, 0));
  const aCrit = Math.max(0, num(opponent.crit, 0));
  const aCritDmg = Math.max(0, num(opponent.critDmg, 0));
  const aSkEnh = Math.max(0, num(opponent.skEnh, 0));
  const aDeep = Math.max(0, num(opponent.deep, 0));
  const aUp = num(opponent.up, 0);
  const aSkillLv = Math.max(1, num(opponent.skillLv, 70));
  const aLastDmg = Math.max(0, num(opponent.lastDmg, 0));
  const aMSpec = Math.max(0, num(opponent.monsterSpec, 0));
  const aMSup = Math.max(0, num(opponent.monsterSup, 0));
  const aPAtk = Math.max(0, num(opponent.pathAtk, 0));
  const aPSup = Math.max(0, num(opponent.pathSup, 0));

  return {
    oppCombat,
    evalDefense(vals, defCombat, hpVal, useHp) {
      const L = oppCombat < defCombat ? oppCombat : defCombat;
      const b = L <= 45 ? 1.12 * L : 50.4 + 0.48 * (L - 45);
      const fDef = Math.max(0, vals[0]);
      const fArmor = Math.max(0, vals[1]);
      const fSkResist = Math.max(0, vals[2]);
      const fBlock = Math.max(0, vals[3]);
      const fAntiCrit = Math.max(0, vals[4]);
      const fCritDmgRed = Math.max(0, vals[5]);
      const fReduce = Math.max(0, vals[6]);
      const fDmgReduce = Math.max(0, vals[7]);
      const fPathDef = Math.max(0, vals[8]);
      const fPathResist = Math.max(0, vals[9]);
      const fLastResist = Math.max(0, vals[10]);

      const t = aAb >= fArmor ? (aAb - fArmor) / 3 : aAb > fArmor / 4 ? (2 * (aAb - fArmor)) / 3 : 2 * aAb - fArmor;
      const u = isPve ? (aMSpec > 0 ? aMSpec : 0) : aPAtk - fPathDef;
      const vRaw = aAtk + t + u;
      const v = vRaw > 0 ? vRaw : 0;

      const dDiff = fDef - aPd;
      const d = (dDiff > 0 ? dDiff : 0) * aIgF;
      let defRatio = (0.85 * d) / (d + 31.68 * L);
      if (defRatio < 0.25) defRatio = 0.25;
      else if (defRatio > 0.8) defRatio = 0.8;
      const n = 1 - defRatio;

      let msk = 1 + (aSkEnh - fSkResist) / (40 * L);
      if (msk < 0.05) msk = 0.05;
      else if (msk > 2.5) msk = 2.5;
      const x = v * n + 120 * aSkillLv * msk;

      const minO = 1 - 180 * b;
      const oRaw = aPen - fBlock;
      const o = oRaw > minO ? oRaw : minO;
      let p = (1.5 * o + 135 * b) / (o + 180 * b);
      if (p < 0.25) p = 0.25;
      else if (p > 1) p = 1;

      const qRaw = aCrit - fAntiCrit;
      const q = qRaw > minO ? qRaw : minO;
      let r = (2 * q + 45 * b) / (q + 180 * b);
      if (r < 0.05) r = 0.05;
      else if (r > 0.75) r = 0.75;

      let s = (aCritDmg - fCritDmgRed) / 100;
      if (s < 1.25) s = 1.25;
      else if (s > 2.5) s = 2.5;

      let compMul = 1 + (aUp - (isPve ? 0 : fReduce)) / 100;
      if (compMul < 0.05) compMul = 0.05;
      let skillHurtMul = 1 + (aDeep - (isPve ? 0 : fDmgReduce)) / 100;
      if (skillHurtMul < 0) skillHurtMul = 0;
      let supMul = isPve ? 1 + aMSup / 100 : 1 + (aPSup - fPathResist) / 100;
      if (supMul < 0) supMul = 0;

      const basePre = x * relMul * fixedJobMul * compMul * skillHurtMul * supMul;
      const last = aLastDmg - (isPve ? 0 : fLastResist);
      let fv = 0.005 * x * raceDelta;
      if (fv < 1) fv = 1;

      let dB = basePre * 0.3 + last;
      if (dB < fv) dB = fv;
      let dN = basePre + last;
      if (dN < fv) dN = fv;
      let dC = basePre * s + last;
      if (dC < fv) dC = fv;
      const eVal = (1 - p) * dB + p * (1 - r) * dN + p * r * dC;
      if (eVal <= 0) return 0;
      return useHp ? hpVal / eVal : 1 / eVal;
    },
  };
}

/**
 * Exact 2^n multi-stat gear-swap attribution (Gray-code for n <= maxExactDims;
 * deterministic antithetic permutation sampling for n > maxExactDims).
 */
export function comparePanelSwap({
  side = "offense",
  mode = "pve",
  beforePanel = {},
  afterPanel = {},
  opponent = {},
  pathwayMul = 1.05,
  beforePathwayMul,
  combatTable = [],
  beforeMaxHp,
  afterMaxHp,
  defaultDivinity = 41,
  environmentMode = "include",
  decimals = 2,
  maxExactDims = 14,
}) {
  const isOffense = side === "offense";
  const isPve = mode === "pve";
  const envMode = environmentMode === "fixedAfter" ? "fixedAfter" : "include";
  const dec = Math.max(0, Math.floor(num(decimals, 2)));
  const exactLimit = Math.max(1, Math.min(14, Math.floor(num(maxExactDims, 14))));
  const aJobMul = Number.isFinite(Number(pathwayMul)) && Number(pathwayMul) > 0 ? Number(pathwayMul) : 1.05;
  const bJobMul =
    isOffense && envMode === "include" && beforePathwayMul !== undefined && Number.isFinite(Number(beforePathwayMul)) && Number(beforePathwayMul) > 0
      ? Number(beforePathwayMul)
      : aJobMul;

  const fast = createFastEval({
    side,
    mode,
    opponent,
    pathwayMul: isOffense ? aJobMul : pathwayMul,
    combatTable,
    defaultDivinity,
  });
  const oppCombat = fast.oppCombat;

  const rawBDiv = parseDivinity(beforePanel?.divinity);
  const rawADiv = parseDivinity(afterPanel?.divinity);
  const resolveSelfCombat = (rawDiv) => {
    const baseCombat =
      rawDiv === null
        ? isPve
          ? oppCombat
          : divinityToCombat(defaultDivinity, combatTable)
        : divinityToCombat(rawDiv, combatTable);
    return Math.min(baseCombat, oppCombat);
  };
  const effACombat = resolveSelfCombat(rawADiv);
  const effBCombat = envMode === "include" ? resolveSelfCombat(rawBDiv) : effACombat;

  const bSkillLv = isOffense
    ? Math.max(1, num(envMode === "include" ? beforePanel?.skillLv : afterPanel?.skillLv, 70))
    : 70;
  const aSkillLv = isOffense ? Math.max(1, num(afterPanel?.skillLv, 70)) : 70;

  let hpMode = "na";
  let hpMismatch = false;
  let hpFallbackReason = null;
  let bHp = 0;
  let aHp = 0;
  const excludedZeroEffect = [];

  if (!isOffense) {
    const rawBHp = beforeMaxHp !== undefined ? beforeMaxHp : beforePanel?.maxHp;
    const rawAHp = afterMaxHp !== undefined ? afterMaxHp : afterPanel?.maxHp;
    const rawBNum = Math.max(0, num(rawBHp, 0));
    const rawANum = Math.max(0, num(rawAHp, 0));
    if (rawBNum > 0 && rawANum > 0) {
      hpMode = "ehp";
      bHp = rawBNum;
      aHp = rawANum;
    } else if (rawBNum <= 0 && rawANum <= 0) {
      hpMode = "equal_hp";
    } else {
      hpMode = "partial_hp_fallback";
      hpMismatch = true;
      hpFallbackReason = rawBNum > 0 ? "only_before" : "only_after";
      excludedZeroEffect.push({
        key: "maxHp",
        reason: "partial_hp",
        beforeVal: rawBNum,
        afterVal: rawANum,
      });
    }
  }

  if (isOffense) {
    const irrelevantKeys = isPve ? ["pathAtk", "pathSup"] : ["monsterSpec", "monsterSup"];
    for (let i = 0; i < irrelevantKeys.length; i += 1) {
      const k = irrelevantKeys[i];
      const bv = Math.max(0, num(beforePanel?.[k], 0));
      const av = Math.max(0, num(afterPanel?.[k], 0));
      if (Math.abs(av - bv) > 1e-9) {
        excludedZeroEffect.push({ key: k, reason: "mode_irrelevant", beforeVal: bv, afterVal: av });
      }
    }
  }

  const dims = [];
  const activeKeys = isOffense
    ? isPve
      ? PANEL_SWAP_OFFENSE_PVE_KEYS
      : PANEL_SWAP_OFFENSE_PVP_KEYS
    : PANEL_SWAP_DEFENSE_KEYS;

  for (let i = 0; i < activeKeys.length; i += 1) {
    const k = activeKeys[i];
    const bv = k === "up" ? num(beforePanel?.[k], 0) : Math.max(0, num(beforePanel?.[k], 0));
    const av = k === "up" ? num(afterPanel?.[k], 0) : Math.max(0, num(afterPanel?.[k], 0));
    if (Math.abs(av - bv) > 1e-9) {
      dims.push({
        key: k,
        kind: "stat",
        isMeta: false,
        fastIdx: isOffense ? OFFENSE_FAST_IDX[k] : DEFENSE_FAST_IDX[k],
        beforeVal: bv,
        afterVal: av,
        deltaVal: av - bv,
        beforeCombatLv: null,
        afterCombatLv: null,
      });
    }
  }

  if (!isOffense && hpMode === "ehp" && Math.abs(aHp - bHp) > 1e-9) {
    dims.push({
      key: "maxHp",
      kind: "maxHp",
      isMeta: false,
      fastIdx: -1,
      beforeVal: bHp,
      afterVal: aHp,
      deltaVal: aHp - bHp,
      beforeCombatLv: null,
      afterCombatLv: null,
    });
  }

  if (envMode === "include") {
    if (isOffense && Math.abs(aSkillLv - bSkillLv) > 1e-9) {
      dims.push({
        key: "skillLv",
        kind: "stat",
        isMeta: true,
        fastIdx: OFFENSE_FAST_IDX.skillLv,
        beforeVal: bSkillLv,
        afterVal: aSkillLv,
        deltaVal: aSkillLv - bSkillLv,
        beforeCombatLv: null,
        afterCombatLv: null,
      });
    }
    if (effACombat !== effBCombat) {
      const bDisplayDiv = isPve ? rawBDiv : rawBDiv === null ? defaultDivinity : rawBDiv;
      const aDisplayDiv = isPve ? rawADiv : rawADiv === null ? defaultDivinity : rawADiv;
      dims.push({
        key: "divinity",
        kind: "divinity",
        isMeta: true,
        fastIdx: -1,
        beforeVal: bDisplayDiv,
        afterVal: aDisplayDiv,
        deltaVal: bDisplayDiv !== null && aDisplayDiv !== null ? aDisplayDiv - bDisplayDiv : null,
        beforeCombatLv: effBCombat,
        afterCombatLv: effACombat,
      });
    } else {
      const bDisplayDiv = isPve ? rawBDiv : rawBDiv === null ? defaultDivinity : rawBDiv;
      const aDisplayDiv = isPve ? rawADiv : rawADiv === null ? defaultDivinity : rawADiv;
      if (bDisplayDiv !== aDisplayDiv) {
        excludedZeroEffect.push({
          key: "divinity",
          reason: "same_combat_lv",
          beforeVal: bDisplayDiv,
          afterVal: aDisplayDiv,
          combatLv: effACombat,
        });
      }
    }
    if (isOffense && Math.abs(aJobMul - bJobMul) > 1e-9) {
      dims.push({
        key: "pathway",
        kind: "pathway",
        isMeta: true,
        fastIdx: -1,
        beforeVal: bJobMul,
        afterVal: aJobMul,
        deltaVal: aJobMul - bJobMul,
        beforeCombatLv: null,
        afterCombatLv: null,
      });
    }
  }

  const makeBoundaryArgs = (isAfter) => {
    const panel = isAfter ? afterPanel : beforePanel;
    const effDiv = isAfter ? rawADiv : envMode === "include" ? rawBDiv : rawADiv;
    const effCombat = isAfter ? effACombat : effBCombat;
    if (isOffense) {
      const atk = Object.assign({}, panel, {
        skillLv: isAfter ? aSkillLv : bSkillLv,
        divinity: effDiv === null ? (isPve ? null : defaultDivinity) : effDiv,
        combatLv: effCombat,
      });
      return {
        mode,
        attacker: atk,
        defender: opponent,
        pathwayMul: isAfter ? aJobMul : bJobMul,
        combatTable,
      };
    }
    const dfd = Object.assign({}, panel, {
      divinity: effDiv === null ? (isPve ? null : defaultDivinity) : effDiv,
      combatLv: effCombat,
    });
    return {
      mode,
      attacker: opponent,
      defender: dfd,
      pathwayMul,
      combatTable,
    };
  };

  const baseState = evalCombat(makeBoundaryArgs(false));
  const afterState = evalCombat(makeBoundaryArgs(true));
  const E0 = baseState.expected;
  const E1 = afterState.expected;
  const useHp = !isOffense && hpMode === "ehp";

  const makeEmpty = (valid, reason, baseValue, afterValue, dmgPct) => ({
    valid, reason, side, mode, method: "noop", samplePermutations: 0,
    environmentMode: envMode, hpMode, hpMismatch, hpFallbackReason,
    changedCount: 0, evalCount: 0, baseValue, afterValue,
    baseExpected: Number.isFinite(E0) ? E0 : 0, afterExpected: Number.isFinite(E1) ? E1 : 0,
    baseMaxHp: bHp, afterMaxHp: aHp, dmgDeltaPct: dmgPct, netPct: 0,
    netDisplayPct: formatSignedUnits(0, dec), netDisplayUnits: 0, verdict: "tie",
    standaloneSumPct: 0, interactionTotalPct: 0, isZeroImpact: false, parts: [], excludedZeroEffect,
  });

  if (!Number.isFinite(E0) || E0 <= 0 || !Number.isFinite(E1) || E1 <= 0) {
    return makeEmpty(false, "invalid_baseline", 0, 0, 0);
  }

  const V0 = isOffense ? E0 : useHp ? bHp / E0 : 1 / E0;
  const V1 = isOffense ? E1 : useHp ? aHp / E1 : 1 / E1;
  const dmgDeltaPct = (E1 / E0 - 1) * 100;
  const netPct = (V1 / V0 - 1) * 100;
  const verdict = Math.abs(netPct) < 0.005 ? "tie" : netPct > 0 ? "gain" : "loss";
  const n = dims.length;

  if (n === 0) {
    return makeEmpty(true, null, V0, V1, dmgDeltaPct);
  }

  const sVec = new Float64Array(isOffense ? 16 : 11);
  if (isOffense) {
    sVec[0] = Math.max(0, num(beforePanel?.atk, 0));
    sVec[1] = Math.max(0, num(beforePanel?.pd, 0));
    sVec[2] = Math.max(0, num(beforePanel?.ignorePct, 0));
    sVec[3] = Math.max(0, num(beforePanel?.armorBreak, 0));
    sVec[4] = Math.max(0, num(beforePanel?.pen, 0));
    sVec[5] = Math.max(0, num(beforePanel?.crit, 0));
    sVec[6] = Math.max(0, num(beforePanel?.critDmg, 0));
    sVec[7] = Math.max(0, num(beforePanel?.skEnh, 0));
    sVec[8] = Math.max(0, num(beforePanel?.deep, 0));
    sVec[9] = num(beforePanel?.up, 0);
    sVec[10] = Math.max(0, num(beforePanel?.monsterSpec, 0));
    sVec[11] = Math.max(0, num(beforePanel?.monsterSup, 0));
    sVec[12] = Math.max(0, num(beforePanel?.pathAtk, 0));
    sVec[13] = Math.max(0, num(beforePanel?.pathSup, 0));
    sVec[14] = Math.max(0, num(beforePanel?.lastDmg, 0));
    sVec[15] = bSkillLv;
  } else {
    sVec[0] = Math.max(0, num(beforePanel?.def, 0));
    sVec[1] = Math.max(0, num(beforePanel?.armor, 0));
    sVec[2] = Math.max(0, num(beforePanel?.skResist, 0));
    sVec[3] = Math.max(0, num(beforePanel?.block, 0));
    sVec[4] = Math.max(0, num(beforePanel?.antiCrit, 0));
    sVec[5] = Math.max(0, num(beforePanel?.critDmgRed, 0));
    sVec[6] = Math.max(0, num(beforePanel?.reduce, 0));
    sVec[7] = Math.max(0, num(beforePanel?.dmgReduce, 0));
    sVec[8] = Math.max(0, num(beforePanel?.pathDef, 0));
    sVec[9] = Math.max(0, num(beforePanel?.pathResist, 0));
    sVec[10] = Math.max(0, num(beforePanel?.lastResist, 0));
  }

  let curCombat = effBCombat;
  let curJobMul = bJobMul;
  let curHp = bHp;

  const applyDim = (bit, on) => {
    const dim = dims[bit];
    if (dim.kind === "stat") {
      sVec[dim.fastIdx] = on ? dim.afterVal : dim.beforeVal;
    } else if (dim.kind === "maxHp") {
      curHp = on ? dim.afterVal : dim.beforeVal;
    } else if (dim.kind === "divinity") {
      curCombat = on ? dim.afterCombatLv : dim.beforeCombatLv;
    } else if (dim.kind === "pathway") {
      curJobMul = on ? dim.afterVal : dim.beforeVal;
    }
  };

  const evalCur = () =>
    isOffense
      ? fast.evalOffense(sVec, curCombat, curJobMul)
      : fast.evalDefense(sVec, curCombat, curHp, useHp);

  const phi = new Float64Array(n);
  const standalonePctArr = new Float64Array(n);
  let method = "exact";
  let samplePermutations = 0;
  let evalCount = 0;

  if (n <= exactLimit) {
    const size = 1 << n;
    const values = new Float64Array(size);
    const pop = new Uint8Array(size);
    values[0] = evalCur();
    evalCount = 1;

    let prevGray = 0;
    for (let step = 1; step < size; step += 1) {
      const gray = step ^ (step >> 1);
      const diff = gray ^ prevGray;
      const bit = 31 - Math.clz32(diff);
      const on = (gray & diff) !== 0;
      applyDim(bit, on);
      pop[gray] = pop[prevGray] + (on ? 1 : -1);
      values[gray] = evalCur();
      prevGray = gray;
    }
    evalCount = size;

    const fact = [1];
    for (let i = 1; i <= n; i += 1) fact[i] = fact[i - 1] * i;
    const weights = new Float64Array(n);
    for (let s = 0; s < n; s += 1) weights[s] = (fact[s] * fact[n - s - 1]) / fact[n];

    for (let mask = 0; mask < size; mask += 1) {
      const vMask = values[mask];
      const s = pop[mask];
      const w = weights[s];
      for (let i = 0; i < n; i += 1) {
        if ((mask & (1 << i)) === 0) {
          phi[i] += w * (values[mask | (1 << i)] - vMask);
        }
      }
    }
    for (let i = 0; i < n; i += 1) {
      standalonePctArr[i] = ((values[1 << i] - V0) / V0) * 100;
    }
  } else {
    method = "sampled";
    const pairs = 512;
    samplePermutations = pairs * 2;
    const rng = mulberry32(0x5f3759df);
    const perm = new Int32Array(n);
    for (let i = 0; i < n; i += 1) perm[i] = i;

    for (let i = 0; i < n; i += 1) {
      applyDim(i, true);
      standalonePctArr[i] = ((evalCur() - V0) / V0) * 100;
      applyDim(i, false);
      evalCount += 1;
    }

    for (let pIdx = 0; pIdx < pairs; pIdx += 1) {
      for (let i = n - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = perm[i];
        perm[i] = perm[j];
        perm[j] = tmp;
      }
      let prevVal = V0;
      for (let k = 0; k < n; k += 1) {
        const dimIdx = perm[k];
        applyDim(dimIdx, true);
        const nextVal = k === n - 1 ? V1 : evalCur();
        if (k < n - 1) evalCount += 1;
        phi[dimIdx] += nextVal - prevVal;
        prevVal = nextVal;
      }
      for (let k = 0; k < n; k += 1) applyDim(k, false);
      prevVal = V0;
      for (let k = n - 1; k >= 0; k -= 1) {
        const dimIdx = perm[k];
        applyDim(dimIdx, true);
        const nextVal = k === 0 ? V1 : evalCur();
        if (k > 0) evalCount += 1;
        phi[dimIdx] += nextVal - prevVal;
        prevVal = nextVal;
      }
      for (let k = 0; k < n; k += 1) applyDim(k, false);
    }
    for (let i = 0; i < n; i += 1) {
      phi[i] /= samplePermutations;
    }
  }

  let standaloneSumPct = 0;
  const rawParts = [];
  for (let i = 0; i < n; i += 1) {
    const dim = dims[i];
    const rawContribution = phi[i];
    const contributionPct = (rawContribution / V0) * 100;
    const standalonePct = standalonePctArr[i];
    const synergyPct = contributionPct - standalonePct;
    standaloneSumPct += standalonePct;
    rawParts.push({
      key: dim.key,
      isMeta: dim.isMeta,
      beforeVal: dim.beforeVal,
      afterVal: dim.afterVal,
      deltaVal: dim.deltaVal,
      beforeCombatLv: dim.beforeCombatLv,
      afterCombatLv: dim.afterCombatLv,
      rawContribution,
      contributionPct,
      standalonePct,
      synergyPct,
      isZeroImpact: Math.abs(contributionPct) < 1e-9,
    });
  }

  rawParts.sort((a, b) => Math.abs(b.contributionPct) - Math.abs(a.contributionPct) || a.key.localeCompare(b.key));
  const reconciled = reconcileSignedDisplay(
    rawParts.map((p) => p.contributionPct),
    netPct,
    dec,
  );
  const parts = rawParts.map((p, idx) => ({
    ...p,
    displayUnits: reconciled.units[idx],
    displayPct: reconciled.texts[idx],
    isTinyNonZero: !p.isZeroImpact && reconciled.units[idx] === 0,
  }));

  return {
    valid: true,
    reason: null,
    side,
    mode,
    method,
    samplePermutations,
    environmentMode: envMode,
    hpMode,
    hpMismatch,
    hpFallbackReason,
    changedCount: n,
    evalCount,
    baseValue: V0,
    afterValue: V1,
    baseExpected: E0,
    afterExpected: E1,
    baseMaxHp: bHp,
    afterMaxHp: aHp,
    dmgDeltaPct,
    netPct,
    netDisplayPct: reconciled.targetText,
    netDisplayUnits: reconciled.targetUnits,
    verdict,
    standaloneSumPct,
    interactionTotalPct: netPct - standaloneSumPct,
    isZeroImpact: parts.every((p) => p.isZeroImpact),
    parts,
    excludedZeroEffect,
  };
}
