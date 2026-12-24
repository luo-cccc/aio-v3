/* ==========================================================================
   engine/combat.mjs — Unified S2 Combat Evaluation, Stat Deltas & Cap Helpers
   Pure zero-DOM ESM module.
   ========================================================================== */

import { armorFix, clamp, divinityToCombat, levelScale, num, parseDivinity } from "./math.mjs";

export function evalCombat({ mode = "pve", attacker = {}, defender = {}, pathwayMul = 1.05, combatTable = [] }) {
  const isPve = mode === "pve";
  const defDiv = parseDivinity(defender.divinity);
  const atkDiv = parseDivinity(attacker.divinity);
  const defenderCombat = Number.isFinite(defender.combatLv)
    ? Math.max(1, defender.combatLv)
    : divinityToCombat(defDiv === null ? 41 : defDiv, combatTable);
  const attackerCombat = Number.isFinite(attacker.combatLv)
    ? Math.max(1, attacker.combatLv)
    : atkDiv === null
      ? defenderCombat
      : divinityToCombat(atkDiv, combatTable);

  const L = Math.min(attackerCombat, defenderCombat);
  const b = levelScale(L);

  const atk = Math.max(0, num(attacker.atk, 0));
  const pd = Math.max(0, num(attacker.pd, 0));
  const ignorePct = clamp(num(attacker.ignorePct, 0), 0, 100);
  const igF = 1 - ignorePct / 100;
  const armorBreak = Math.max(0, num(attacker.armorBreak, 0));
  const pen = Math.max(0, num(attacker.pen, 0));
  const crit = Math.max(0, num(attacker.crit, 0));
  const critDmg = Math.max(0, num(attacker.critDmg, 0));
  const skEnh = Math.max(0, num(attacker.skEnh, 0));
  const deep = Math.max(0, num(attacker.deep, 0));
  const up = num(attacker.up, 0);
  const skillLv = Math.max(1, num(attacker.skillLv, 70));
  const lastDmg = Math.max(0, num(attacker.lastDmg, 0));
  const monsterSpec = Math.max(0, num(attacker.monsterSpec, 0));
  const monsterSup = Math.max(0, num(attacker.monsterSup, 0));
  const pathAtk = Math.max(0, num(attacker.pathAtk, 0));
  const pathSup = Math.max(0, num(attacker.pathSup, 0));

  const def = Math.max(0, num(defender.def, 0));
  const armor = Math.max(0, num(defender.armor, 0));
  const block = Math.max(0, num(defender.block, 0));
  const antiCrit = Math.max(0, num(defender.antiCrit, 0));
  const critDmgRed = Math.max(0, num(defender.critDmgRed, 0));
  const skResist = Math.max(0, num(defender.skResist, 0));
  const monsterCut = Math.max(0, num(defender.monsterCut, 0));
  const monsterResist = Math.max(0, num(defender.monsterResist, 0));
  const reduce = Math.max(0, num(defender.reduce, 0));
  const dmgReduce = Math.max(0, num(defender.dmgReduce, 0));
  const pathDef = Math.max(0, num(defender.pathDef, 0));
  const pathResist = Math.max(0, num(defender.pathResist, 0));
  const lastResist = Math.max(0, num(defender.lastResist, 0));

  const t = armorFix(armorBreak, armor);
  const u = isPve ? Math.max(0, monsterSpec - monsterCut) : pathAtk - pathDef;
  const v = Math.max(0, atk + t + u);

  const d = Math.max(0, def - pd) * igF;
  const defRatio = clamp((0.85 * d) / (d + 31.68 * L), 0.25, 0.8);
  const n = 1 - defRatio;

  const Msk = clamp(1 + (skEnh - skResist) / (40 * L), 0.05, 2.5);
  const w = 120 * skillLv * Msk;
  const x = v * n + w;

  const o = Math.max(pen - block, 1 - 180 * b);
  const p = clamp((1.5 * o + 135 * b) / (o + 180 * b), 0.25, 1.0);

  const q = Math.max(crit - antiCrit, 1 - 180 * b);
  const r = clamp((2 * q + 45 * b) / (q + 180 * b), 0.05, 0.75);

  const s = clamp((critDmg - critDmgRed) / 100, 1.25, 2.5);

  const raceDelta = isPve ? 0.7 : 0.2;
  const relMul = isPve ? 1 : 0.2 / 0.7;
  const jobMul = Number.isFinite(Number(pathwayMul)) && Number(pathwayMul) > 0 ? Number(pathwayMul) : 1.05;
  const compMul = Math.max(0.05, 1 + (up - (isPve ? 0 : reduce)) / 100);
  const skillHurtMul = Math.max(0, 1 + (deep - (isPve ? 0 : dmgReduce)) / 100);
  const supMul = isPve
    ? 1 + Math.max(0, monsterSup - monsterResist) / 100
    : Math.max(0, 1 + (pathSup - pathResist) / 100);

  const basePre = x * relMul * jobMul * compMul * skillHurtMul * supMul;
  const last = lastDmg - (isPve ? 0 : lastResist);
  const floorVal = Math.max(1, 0.005 * x * raceDelta);

  const dBlock = Math.max(floorVal, basePre * 0.3 + last);
  const dNorm = Math.max(floorVal, basePre + last);
  const dCrit = Math.max(floorVal, basePre * s + last);

  const pBlock = 1 - p;
  const pNorm = p * (1 - r);
  const pCrit = p * r;
  const expected = pBlock * dBlock + pNorm * dNorm + pCrit * dCrit;

  const pierceFloorD = 13.2 * L;
  const fullDefD = 506.88 * L;
  const armorHCap = (() => {
    const au = atk + u;
    if (au <= 0) return Math.max(0, armorBreak + 3 * au);
    if (au < 2 * armorBreak) return armorBreak + 1.5 * au;
    return 2 * armorBreak + au;
  })();

  return {
    mode: isPve ? "pve" : "pvp",
    attackerCombat,
    defenderCombat,
    L,
    b,
    igF,
    d,
    defRatio,
    n,
    t,
    u,
    v,
    Msk,
    w,
    x,
    o,
    p,
    q,
    r,
    s,
    raceDelta,
    relMul,
    jobMul,
    compMul,
    skillHurtMul,
    deepMul: skillHurtMul,
    dmgRedMul: skillHurtMul,
    supMul,
    basePre,
    last,
    floorVal,
    dBlock,
    dNorm,
    dCrit,
    pBlock,
    pNorm,
    pCrit,
    expected,
    pierceFloorD,
    fullDefD,
    pdCap: igF > 1e-12 ? Math.max(0, def - pierceFloorD / igF) : 0,
    ignoreCap: def - pd > 0 ? Math.min(100, Math.max(0, 100 * (1 - pierceFloorD / (def - pd)))) : 0,
    defCap: igF > 1e-12 ? pd + fullDefD / igF : null,
    armorHCap,
    pathDefCap: Math.max(0, atk + t + pathAtk),
    penCap: block + 90 * b,
    critCap: antiCrit + 72 * b,
    blockCap: pen + 72 * b,
    antiCritCap: crit + (240 / 13) * b,
    critDmgMin: 125 + critDmgRed,
    critDmgMax: 250 + critDmgRed,
    critDmgRedCap: Math.max(0, critDmg - 125),
    skEnhCap: skResist + 60 * L,
    skResistCap: skEnh + 38 * L,
    reduceCap: Math.max(0, 95 + up),
    dmgReduceCap: Math.max(0, 100 + deep),
    pathResistCap: Math.max(0, 100 + pathSup),
    lastResistCap: Math.max(0, basePre * s + lastDmg - floorVal),
  };
}

export function applyStatDelta({ side, statKey, effects, delta, attacker, defender }) {
  const nextAtk = Object.assign({}, attacker);
  const nextDef = Object.assign({}, defender);
  const target = side === "offense" ? nextAtk : nextDef;
  if (effects && typeof effects === "object") {
    for (const [key, factor] of Object.entries(effects)) {
      target[key] = Math.max(0, num(target[key], 0) + delta * factor);
    }
  } else if (statKey) {
    target[statKey] = Math.max(0, num(target[statKey], 0) + delta);
  }
  return { attacker: nextAtk, defender: nextDef };
}

export function getSingleStatCap(side, statKey, state, attacker, defender) {
  const cur = num(side === "offense" ? attacker[statKey] : defender[statKey], 0);
  if (side === "offense") {
    switch (statKey) {
      case "pd":
        return { bounded: true, cap: state.pdCap, cur };
      case "ignorePct":
        return { bounded: true, cap: state.ignoreCap, cur };
      case "pen":
        return { bounded: true, cap: state.penCap, cur };
      case "crit":
        return { bounded: true, cap: state.critCap, cur };
      case "critDmg":
        return { bounded: true, cap: state.critDmgMax, cur };
      case "skEnh":
        return { bounded: true, cap: state.skEnhCap, cur };
      default:
        return { bounded: false, cap: Infinity, cur };
    }
  }
  switch (statKey) {
    case "def":
      return { bounded: true, cap: state.defCap, cur };
    case "armor":
      return { bounded: true, cap: state.armorHCap, cur };
    case "pathDef":
      return { bounded: true, cap: state.pathDefCap, cur };
    case "skResist":
      return { bounded: true, cap: state.skResistCap, cur };
    case "block":
      return { bounded: true, cap: state.blockCap, cur };
    case "antiCrit":
      return { bounded: true, cap: state.antiCritCap, cur };
    case "critDmgRed":
      return { bounded: true, cap: state.critDmgRedCap, cur };
    case "reduce":
      return { bounded: true, cap: state.reduceCap, cur };
    case "dmgReduce":
      return { bounded: true, cap: state.dmgReduceCap, cur };
    case "pathResist":
      return { bounded: true, cap: state.pathResistCap, cur };
    case "lastResist":
      return { bounded: true, cap: state.lastResistCap, cur };
    default:
      return { bounded: false, cap: Infinity, cur };
  }
}

export function getSegmentShare(state) {
  const atkPart = Math.max(0, num(state?.v, 0) * num(state?.n, 0));
  const skPart = Math.max(0, num(state?.w, 0));
  const total = atkPart + skPart;
  if (total <= 0) {
    return { atkPart: 0, skPart: 0, atkPct: 50, skPct: 50 };
  }
  const atkPct = (atkPart / total) * 100;
  return { atkPart, skPart, atkPct, skPct: 100 - atkPct };
}
