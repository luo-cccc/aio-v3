/* engine/index.mjs — Unified S2 Calculator Engine ESM Barrel (all 19 APIs). */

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
