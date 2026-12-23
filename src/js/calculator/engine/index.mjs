/* engine/index.mjs — Unified S2 Calculator Engine ESM Barrel. */

export {
  clamp,
  num,
  parseDivinity,
  divinityToCombat,
  levelScale,
  armorFix,
  formatProbTriplet,
  reconcileSignedDisplay,
} from "./math.mjs";
export { getSegmentShare, evalCombat } from "./combat.mjs";
export { solveDeltaForOnePct, analyzeStatRow, buildStepBars } from "./solver.mjs";
export { compareChoice, compareSwap, comparePanelSwap } from "./compare.mjs";
export { buildDiagnostics, buildHardThresholds } from "./insights.mjs";
export { buildCurveData } from "./curves.mjs";
export {
  PVP_ANCHOR_DIVINITY,
  NON_ROLLABLE_STAT_NOTES,
  getDivinityScaleRatio,
  scaleOpponentStatsForDivinity,
  computeXmatRollGains,
} from "./scaling.mjs";
export {
  HEAL_SKILLS,
  HEAL_MAIN_STATS,
  evalHeal,
  testHealDelta,
  solveHealTarget,
  computeHealConversionRows,
} from "./heal.mjs";
