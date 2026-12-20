/* ==========================================================================
   engine.js — Unified S2 Damage, Defense, Probability & Bisection Solver
   Zero-dependency UMD module (Node CJS/ESM + browser global / IIFE).
   Single S2 official formula covering PVE, PVP Offense, PVP Defense & 7 pathways.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.LaoluoCalcEngine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const EPS_REL = 1e-9;
  const WAKE_REL = 1e-11;
  const TARGET_REL = 0.01;
  const MAX_UNBOUNDED_DELTA = 1e12;

  function clamp(value, lo, hi) {
    const n = Number(value);
    if (!Number.isFinite(n)) return lo;
    return n < lo ? lo : n > hi ? hi : n;
  }

  function num(value, fallback = 0) {
    if (value === null || value === undefined || value === "") return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function parseDivinity(value) {
    if (typeof value !== "number" && typeof value !== "string") return null;
    if (typeof value === "string" && value.trim() === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function divinityToCombat(divinity, combatTable) {
    const table = Array.isArray(combatTable) && combatTable.length ? combatTable : [19];
    const idx = clamp(Math.floor(num(divinity, 0)), 0, table.length - 1);
    return table[idx];
  }

  function levelScale(combatLv) {
    const L = Math.max(1, num(combatLv, 1));
    return L <= 45 ? 1.12 * L : 50.4 + 0.48 * (L - 45);
  }

  function armorFix(armorBreak, armor) {
    const P = Math.max(0, num(armorBreak, 0));
    const H = Math.max(0, num(armor, 0));
    if (P >= H) return (P - H) / 3;
    if (P > H / 4) return (2 * (P - H)) / 3;
    return 2 * P - H;
  }

  /**
   * Format three mutually exclusive probabilities so displayed percentages sum strictly to 100.0%.
   */
  function formatProbTriplet(pBlock, pNorm, pCrit, decimals = 1) {
    const scale = Math.pow(10, decimals);
    const totalUnits = 100 * scale;
    const raw = [pBlock, pNorm, pCrit].map((v) => Math.max(0, num(v, 0)));
    const sum = raw[0] + raw[1] + raw[2] || 1;
    const scaled = raw.map((v) => (v / sum) * totalUnits);
    const floored = scaled.map((v) => Math.floor(v));
    let remainder = totalUnits - (floored[0] + floored[1] + floored[2]);
    const order = [0, 1, 2].sort((a, b) => (scaled[b] - floored[b]) - (scaled[a] - floored[a]) || a - b);
    for (let i = 0; i < remainder; i += 1) {
      floored[order[i % 3]] += 1;
    }
    return floored.map((u) => (u / scale).toFixed(decimals));
  }

  function evalCombat({ mode = "pve", attacker = {}, defender = {}, pathwayMul = 1.05, combatTable = [] }) {
    const isPve = mode === "pve";
    const defDiv = parseDivinity(defender.divinity);
    const atkDiv = parseDivinity(attacker.divinity);
    const defenderCombat = Number.isFinite(defender.combatLv)
      ? Math.max(1, defender.combatLv)
      : divinityToCombat(defDiv === null ? 37 : defDiv, combatTable);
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
    const dmgReduce = clamp(num(defender.dmgReduce, 0), 0, 100);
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

    const relMul = isPve ? 1 : 0.2;
    const jobMul = Number.isFinite(Number(pathwayMul)) && Number(pathwayMul) > 0 ? Number(pathwayMul) : 1.05;
    const compMul = Math.max(0, 1 + (up - (isPve ? 0 : reduce)) / 100);
    const deepMul = 1 + deep / 100;
    const dmgRedMul = isPve ? 1 : Math.max(0, 1 - dmgReduce / 100);
    const supMul = isPve
      ? 1 + Math.max(0, monsterSup - monsterResist) / 100
      : Math.max(0, 1 + (pathSup - pathResist) / 100);

    const basePre = x * relMul * jobMul * compMul * deepMul * dmgRedMul * supMul;
    const last = lastDmg - (isPve ? 0 : lastResist);
    const floorVal = Math.max(1, 0.005 * x * relMul * jobMul);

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
      relMul,
      jobMul,
      compMul,
      deepMul,
      dmgRedMul,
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
      reduceCap: Math.max(0, 100 + up),
      dmgReduceCap: 100,
      pathResistCap: Math.max(0, 100 + pathSup),
      lastResistCap: Math.max(0, basePre * s + lastDmg - floorVal),
    };
  }

  function applyStatDelta({ side, statKey, effects, delta, attacker, defender }) {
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

  function getSingleStatCap(side, statKey, state, attacker, defender) {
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
  function solveDeltaForOnePct({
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
   * Head-to-head affix comparison ("词条二选一").
   * Defense side supports maxHp via survivability ratio (HP/E).
   */
  function compareChoice({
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
  function compareSwap({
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

    // Step A: apply removal (-actualRemove)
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

    // Step B: apply addition (+addAmt) on top of post-removal state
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

    // Step C: exact relative percentages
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

    // Order-independent 2-factor attribution (exact sum === netPct)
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

  function formatSignedUnits(units, decimals = 2) {
    const scale = Math.pow(10, Math.max(0, Math.floor(decimals)));
    if (units === 0) return `${(0).toFixed(decimals)}%`;
    return `${units > 0 ? "+" : "-"}${(Math.abs(units) / scale).toFixed(decimals)}%`;
  }

  /**
   * Signed largest-remainder display reconciliation (e.g. basis points for decimals = 2).
   * Locks exact zero entries to 0 so no inert stat receives a phantom +/-0.01%.
   */
  function reconcileSignedDisplay(values, targetTotal, decimals = 2) {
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

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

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

  function createFastEval({ side, mode, opponent, pathwayMul, combatTable, defaultDivinity }) {
    const isPve = mode === "pve";
    const relMul = isPve ? 1 : 0.2;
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
      const fDmgReduce = clamp(num(opponent.dmgReduce, 0), 0, 100);
      const fDmgRedMul = isPve ? 1 : Math.max(0, 1 - fDmgReduce / 100);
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
          if (compMul < 0) compMul = 0;
          const deepMul = 1 + deep / 100;
          let supMul = isPve
            ? 1 + (mSup > fMonsterResist ? mSup - fMonsterResist : 0) / 100
            : 1 + (pSup - fPathResist) / 100;
          if (supMul < 0) supMul = 0;

          const basePre = x * relMul * jobMul * compMul * deepMul * fDmgRedMul * supMul;
          const last = lastD - (isPve ? 0 : fLastResist);
          let fv = 0.005 * x * relMul * jobMul;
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

    // Defense side: opponent is attacker
    const aAtk = Math.max(0, num(opponent.atk, 0));
    const aPd = Math.max(0, num(opponent.pd, 0));
    const aIgF = 1 - clamp(num(opponent.ignorePct, 0), 0, 100) / 100;
    const aAb = Math.max(0, num(opponent.armorBreak, 0));
    const aPen = Math.max(0, num(opponent.pen, 0));
    const aCrit = Math.max(0, num(opponent.crit, 0));
    const aCritDmg = Math.max(0, num(opponent.critDmg, 0));
    const aSkEnh = Math.max(0, num(opponent.skEnh, 0));
    const aDeepMul = 1 + Math.max(0, num(opponent.deep, 0)) / 100;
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
        const fDmgReduce = clamp(vals[7], 0, 100);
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
        if (compMul < 0) compMul = 0;
        const dmgRedMul = isPve ? 1 : Math.max(0, 1 - fDmgReduce / 100);
        let supMul = isPve ? 1 + aMSup / 100 : 1 + (aPSup - fPathResist) / 100;
        if (supMul < 0) supMul = 0;

        const basePre = x * relMul * fixedJobMul * compMul * aDeepMul * dmgRedMul * supMul;
        const last = aLastDmg - (isPve ? 0 : fLastResist);
        let fv = 0.005 * x * relMul * fixedJobMul;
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
  function comparePanelSwap({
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
    defaultDivinity = 37,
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

    // Defense maxHp mode (ehp | equal_hp | partial_hp_fallback)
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

    // Track mode-irrelevant changed stats for transparency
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

    // Collect active changed dimensions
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

    // Boundary evalCombat calls guarantee exact baseline / after Expected & E0 validation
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

    if (!Number.isFinite(E0) || E0 <= 0 || !Number.isFinite(E1) || E1 <= 0) {
      return {
        valid: false,
        reason: "invalid_baseline",
        side,
        mode,
        method: "noop",
        samplePermutations: 0,
        environmentMode: envMode,
        hpMode,
        hpMismatch,
        hpFallbackReason,
        changedCount: 0,
        evalCount: 0,
        baseValue: 0,
        afterValue: 0,
        baseExpected: Number.isFinite(E0) ? E0 : 0,
        afterExpected: Number.isFinite(E1) ? E1 : 0,
        baseMaxHp: bHp,
        afterMaxHp: aHp,
        dmgDeltaPct: 0,
        netPct: 0,
        netDisplayPct: formatSignedUnits(0, dec),
        netDisplayUnits: 0,
        verdict: "tie",
        standaloneSumPct: 0,
        interactionTotalPct: 0,
        isZeroImpact: false,
        parts: [],
        excludedZeroEffect,
      };
    }

    const V0 = isOffense ? E0 : useHp ? bHp / E0 : 1 / E0;
    const V1 = isOffense ? E1 : useHp ? aHp / E1 : 1 / E1;
    const dmgDeltaPct = (E1 / E0 - 1) * 100;
    const netPct = (V1 / V0 - 1) * 100;
    const verdict = Math.abs(netPct) < 0.005 ? "tie" : netPct > 0 ? "gain" : "loss";
    const n = dims.length;

    if (n === 0) {
      const zeroText = formatSignedUnits(0, dec);
      return {
        valid: true,
        reason: null,
        side,
        mode,
        method: "noop",
        samplePermutations: 0,
        environmentMode: envMode,
        hpMode,
        hpMismatch,
        hpFallbackReason,
        changedCount: 0,
        evalCount: 0,
        baseValue: V0,
        afterValue: V1,
        baseExpected: E0,
        afterExpected: E1,
        baseMaxHp: bHp,
        afterMaxHp: aHp,
        dmgDeltaPct,
        netPct: 0,
        netDisplayPct: zeroText,
        netDisplayUnits: 0,
        verdict: "tie",
        standaloneSumPct: 0,
        interactionTotalPct: 0,
        isZeroImpact: false,
        parts: [],
        excludedZeroEffect,
      };
    }

    // Build reusable scalar state vectors for zero-allocation coalition evals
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
      // Deterministic antithetic permutation sampling (exact efficiency guaranteed per perm)
      method = "sampled";
      const pairs = 512;
      samplePermutations = pairs * 2;
      const rng = mulberry32(0x5f3759df);
      const perm = new Int32Array(n);
      for (let i = 0; i < n; i += 1) perm[i] = i;

      // Exact standalone single-stat changes first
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
        // Forward permutation (all off -> all on)
        let prevVal = V0;
        for (let k = 0; k < n; k += 1) {
          const dimIdx = perm[k];
          applyDim(dimIdx, true);
          const nextVal = k === n - 1 ? V1 : evalCur();
          if (k < n - 1) evalCount += 1;
          phi[dimIdx] += nextVal - prevVal;
          prevVal = nextVal;
        }
        // Antithetic reversed permutation (all off -> all on in reverse order)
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

  /**
   * Plain-language formula traffic lights sorted by severity (danger > warn > ok).
   */
  function getSegmentShare(state) {
    const atkPart = Math.max(0, num(state?.v, 0) * num(state?.n, 0));
    const skPart = Math.max(0, num(state?.w, 0));
    const total = atkPart + skPart;
    if (total <= 0) {
      return { atkPart: 0, skPart: 0, atkPct: 50, skPct: 50 };
    }
    const atkPct = (atkPart / total) * 100;
    return { atkPart, skPart, atkPct, skPct: 100 - atkPct };
  }

  function buildDiagnostics({ side = "offense", mode = "pve", state, attacker = {}, defender = {}, pathwayMul = 1.05, combatTable = [], maxHp = 0 }) {
    const isPve = mode === "pve";
    const items = [];
    const push = (level, id, title, detail) => items.push({ level, id, title, detail });

    // Real combat-level differential check (NEVER compare raw divinity directly!)
    if (state.attackerCombat !== state.defenderCombat) {
      const equalCombat = side === "offense" ? state.defenderCombat : state.attackerCombat;
      const equalState = evalCombat({
        mode,
        attacker: Object.assign({}, attacker, { combatLv: equalCombat }),
        defender: Object.assign({}, defender, { combatLv: equalCombat }),
        pathwayMul,
        combatTable,
      });
      const rel = equalState.expected > 0 ? (state.expected / equalState.expected - 1) * 100 : 0;
      if (Math.abs(rel) >= 0.05) {
        if (side === "offense" && state.attackerCombat < state.defenderCombat) {
          push(
            rel < -1 ? "warn" : "ok",
            "combat-lv-gap",
            `神性等级偏低，吃等级压制`,
            `打这个目标比同级${rel >= 0 ? "多打" : "少打"} ${Math.abs(rel).toFixed(1)}% 伤害，提升神性等级很直接。`,
          );
        } else if (side === "defense" && state.defenderCombat < state.attackerCombat) {
          push(
            "ok",
            "combat-lv-gap",
            `你的战斗等级比对手低（${state.defenderCombat} vs ${state.attackerCombat}）`,
            `按当前面板固定值实算，受击比同级${rel <= 0 ? "少" : "多"} ${Math.abs(rel).toFixed(1)}%（公式里等级差会同时缩放防御与概率）。`,
          );
        }
      }
    }

    if (side === "offense") {
      if (state.dCrit <= state.floorVal + 1e-6) {
        push("danger", "floor-hit", "伤害被压到底线了", "当前输出几乎全被减伤或抵挡吃光，优先补破防、破甲或攻击。");
      }
      if (num(attacker.armorBreak) < num(defender.armor)) {
        const gap = Math.ceil(num(defender.armor) - num(attacker.armorBreak));
        const severe = num(attacker.armorBreak) <= num(defender.armor) / 4;
        push(
          severe ? "danger" : "warn",
          "armor-deficit",
          severe ? "破甲差太多，正在双倍倒扣伤害" : "破甲低于目标护甲，处于倒扣区",
          severe
            ? `现在双倍倒扣了 ${Math.round(Math.abs(state.t))} 点攻击，再补 ${gap} 点破甲就能回到常规线。`
            : `现在倒扣了 ${Math.round(Math.abs(state.t))} 点攻击（差 ${gap} 点过线，过线后效率减半）；是否优先补请看下方换算表。`,
        );
      }
      if (!isPve && num(attacker.pathAtk) < num(defender.pathDef)) {
        push(
          "warn",
          "path-deficit",
          "途径专攻打不过对面专防",
          `差了 ${Math.round(num(defender.pathDef) - num(attacker.pathAtk))} 点，会直接扣减攻击，打同类对手建议补点专攻。`,
        );
      }
      if (isPve && num(attacker.monsterSpec) > 0 && num(attacker.monsterSpec) <= num(defender.monsterCut)) {
        const gap = Math.ceil(num(defender.monsterCut) - num(attacker.monsterSpec) + 1);
        push(
          "warn",
          "monster-spec-gate",
          "怪物专攻还没过门槛，现在没收益",
          `要先补 ${gap} 点超过目标门槛（${Math.round(num(defender.monsterCut))}），之后才会开始加攻击。`,
        );
      }
      if (state.defRatio <= 0.25 + 1e-9) {
        const overPd = Math.max(0, num(attacker.pd) - state.pdCap);
        push(
          "warn",
          "def-pierced",
          "破防已经堆满，再堆没收益",
          overPd >= 1
            ? `已多出约 ${Math.round(overPd)} 点破防，多余词条换成暴击、暴伤或攻击更赚。`
            : "目标防御减伤已经降到最低 25%，建议换堆其他输出属性。",
        );
      }
      if (state.p >= 1 - 1e-9) {
        const over = Math.max(0, num(attacker.pen) - state.penCap);
        push(
          "warn",
          "pen-cap",
          "穿刺已经堆满 100%，再堆没收益",
          over >= 1 ? `多出约 ${Math.round(over)} 点穿刺，可以把多余词条腾给暴击或暴伤。` : "已经完全不会被格挡了。",
        );
      }
      if (state.r >= 0.75 - 1e-9) {
        const over = Math.max(0, num(attacker.crit) - state.critCap);
        push(
          "warn",
          "crit-cap",
          "暴击已经堆满 75% 上限",
          over >= 1 ? `多出约 ${Math.round(over)} 点暴击，建议把多余词条换成暴伤或攻击。` : "不触发格挡时暴击已经拉满 75%。",
        );
      }
      if (state.s >= 2.5 - 1e-9) {
        const over = Math.max(0, num(attacker.critDmg) - state.critDmgMax);
        push(
          "warn",
          "critdmg-cap",
          "暴伤已经堆满 250% 上限",
          over >= 0.5 ? `多出约 ${over.toFixed(1)}% 暴伤，超出部分不会再加暴击伤害。` : "抵掉目标暴伤减免后已经拉满 250%。",
        );
      } else if (num(attacker.critDmg) > 0 && num(attacker.critDmg) - num(defender.critDmgRed) <= 125 + 1e-9) {
        if (num(attacker.critDmg) < 100) {
          push(
            "warn",
            "critdmg-unit-hint",
            "暴伤请填总倍率（如 165%）",
            "这里填的是含基础 100% 的总暴伤（比如面板 165% 填 165，不要填 65），目前低于下限按最低 125% 算。",
          );
        } else {
          push(
            "warn",
            "critdmg-floor",
            "暴伤被压到最低 125%",
            `面板暴伤要堆过 ${(125 + num(defender.critDmgRed)).toFixed(1)}% 之后，再加暴伤才开始涨伤害。`,
          );
        }
      }
      if (state.Msk >= 2.5 - 1e-9) {
        const over = Math.max(0, num(attacker.skEnh) - state.skEnhCap);
        push(
          "warn",
          "skenh-cap",
          "技能增强已堆满上限",
          over >= 1 ? `多出约 ${Math.round(over)} 点技强，建议换堆攻击或暴击。` : "技能段倍率已经拉满。",
        );
      }
    } else {
      // Defense diagnostics
      const defFloorMin =
        state.expected <= 1 + 1e-9 || (state.dCrit <= state.floorVal + 1e-6 && state.floorVal <= 1 + 1e-9);
      if (defFloorMin) {
        push("ok", "def-floor-min", "承伤已经压到最低 1 点", "再堆防御或减伤也不会更低了，想更肉直接堆最大生命值。");
      }
      if (side === "defense" && num(maxHp, 0) > 0 && state.expected > 0) {
        const avgHits = num(maxHp, 0) / state.expected;
        const critHits = state.dCrit > 0 ? num(maxHp, 0) / state.dCrit : Infinity;
        if (critHits < 6) {
          push(
            "danger",
            "survival-floor",
            "生存线偏脆，连吃暴击扛不住 6 下",
            `当前预计能扛 ${avgHits.toFixed(1)} 下，连吃暴击仅扛 ${critHits.toFixed(1)} 下，优先补血量、伤害减免或技能抵挡。`,
          );
        } else if (avgHits < 10) {
          push(
            "warn",
            "survival-floor",
            "生存线偏紧，预计扛不住 10 下",
            `当前预计能扛 ${avgHits.toFixed(1)} 下（连暴 ${critHits.toFixed(1)} 下），建议均衡补血量、减伤和技抵。`,
          );
        }
      }
      if (state.igF <= 1e-12) {
        push("danger", "def-ignored-all", "对面忽视防御拉满 100%，堆防御没用", "改堆护甲、格挡、技能抵挡或百分比减伤更实在。");
      } else if (state.defRatio <= 0.25 + 1e-9) {
        const wakeDef = Math.max(0, Math.ceil(num(attacker.pd) + state.pierceFloorD / state.igF - num(defender.def)));
        push(
          "danger",
          "def-pierced-blind",
          "防御已经见底，小补防御没用",
          `防御已被削到 25% 保底线下，得先补约 ${wakeDef} 点防御脱离底线，之后堆防御才开始加减伤。`,
        );
      } else if (state.defRatio >= 0.8 - 1e-9) {
        const overDef = state.defCap !== null ? Math.max(0, num(defender.def) - state.defCap) : 0;
        push(
          "warn",
          "def-full-cap",
          "防御减伤已堆满 80% 上限",
          overDef >= 1 ? `多出约 ${Math.round(overDef)} 点防御，可换堆护甲、技能抵挡或减伤；技能伤害还得靠技抵扛。` : "注意：技能固定段仍需靠技能抵挡扛。",
        );
      }
      if (num(defender.armor) < num(attacker.armorBreak)) {
        const gap = Math.ceil(num(attacker.armorBreak) - num(defender.armor));
        push(
          "warn",
          "armor-below-break",
          "护甲低于对手破甲，过线后效率翻倍",
          `再补 ${gap} 点护甲超过对面破甲（${Math.round(num(attacker.armorBreak))}）后每点护甲效率翻倍，不过整体占比通常不如防御和技能抵挡。`,
        );
      }
      if (state.p <= 0.25 + 1e-9) {
        push("warn", "block-cap", "格挡率已堆满 75% 上限", "再堆格挡没收益了，建议改堆抗暴击或百分比减伤。");
      } else if (state.p >= 1 - 1e-9 && num(defender.block) < num(attacker.pen) - 90 * state.b) {
        const gap = Math.ceil(num(attacker.pen) - 90 * state.b - num(defender.block));
        push("warn", "block-blind", "对面穿刺溢出太多，小补格挡挡不住", `需要先补 ${gap} 点格挡抵掉对面溢出的穿刺，再堆才开始出格挡。`);
      }
      if (state.r <= 0.05 + 1e-9) {
        push("warn", "anticrit-cap", "已经把对面暴击压到最低 5%", "再堆抗暴击没收益了（抗暴击生效区间较窄，多余的换成减伤或生命）。");
      } else if (state.r >= 0.75 - 1e-9 && num(defender.antiCrit) < num(attacker.crit) - 72 * state.b) {
        const gap = Math.ceil(num(attacker.crit) - 72 * state.b - num(defender.antiCrit));
        push("warn", "anticrit-blind", "对面暴击溢出太多，小补抗暴击压不住", `需要先补 ${gap} 点抗暴击抵掉对面溢出的暴击，再堆才开始降暴击率。`);
      }
      if (state.s <= 1.25 + 1e-9 && num(defender.critDmgRed) > Math.max(0, num(attacker.critDmg) - 125)) {
        push("warn", "critdmgred-cap", "已经把对面暴伤压到最低 125%", "再堆暴伤减免没收益了。");
      }
      if (state.Msk <= 0.05 + 1e-9) {
        push("warn", "skresist-cap", "技能抵挡已压到极限", "再堆技能抵挡没收益了。");
      }
      if (!isPve && !defFloorMin) {
        const rawReduce = num(defender.reduce, 0);
        const rawDmgReduce = num(defender.dmgReduce, 0);
        const rawPathDef = num(defender.pathDef, 0);
        const rawPathResist = num(defender.pathResist, 0);
        const rawLastResist = num(defender.lastResist, 0);
        if (rawReduce > state.reduceCap + 1e-6) {
          push(
            "warn",
            "reduce-overcap",
            "减伤已超出对手增伤上限",
            `多出约 ${(rawReduce - state.reduceCap).toFixed(1)}% 减伤，已将对手增伤乘区压到 0，多余词条可换生命、防御或技能抵挡。`,
          );
        }
        if (rawDmgReduce > state.dmgReduceCap + 1e-6) {
          push(
            "warn",
            "dmgreduce-overcap",
            "伤害减免超过 100% 上限",
            `多出约 ${(rawDmgReduce - state.dmgReduceCap).toFixed(1)}% 伤害减免，超过 100% 的部分不会再降伤。`,
          );
        }
        if (rawPathDef > state.pathDefCap + 1e-6) {
          push(
            "warn",
            "pathdef-overcap",
            "途径专防已把对手攻击压到 0",
            `多出约 ${Math.round(rawPathDef - state.pathDefCap)} 点途径专防，继续堆不会再降低攻击段伤害。`,
          );
        }
        if (rawPathResist > state.pathResistCap + 1e-6) {
          push(
            "warn",
            "pathresist-overcap",
            "途径抵抗已把对手压制区压到 0",
            `多出约 ${(rawPathResist - state.pathResistCap).toFixed(1)}% 途径抵抗，超出部分不会再生效。`,
          );
        }
        if (rawLastResist > state.lastResistCap + 1e-6) {
          push(
            "warn",
            "lastresist-overcap",
            "最终伤害抵挡已溢出",
            `多出约 ${Math.round(rawLastResist - state.lastResistCap)} 点终伤抵挡，伤害已被压到底线，多余词条换生命或防御更划算。`,
          );
        }
      }
    }

    const seg = getSegmentShare(state);
    if (seg.atkPct > 68) {
      push(
        "warn",
        "segment-imbalance",
        side === "offense" ? "输出偏向攻击段，技能段占比偏低" : "受击偏向攻击段，防御压力偏高",
        `当前攻击段占 ${seg.atkPct.toFixed(0)}% / 技能段占 ${seg.skPct.toFixed(0)}%，${side === "offense" ? "别只堆攻击破防，补技能增强效率更高。" : "别忽略防御与护甲，同时留意百分比减伤。"}`,
      );
    } else if (seg.skPct > 68) {
      push(
        "warn",
        "segment-imbalance",
        side === "offense" ? "输出偏向技能段，攻击段占比偏低" : "受击偏向技能段，光堆防御扛不住",
        `当前技能段占 ${seg.skPct.toFixed(0)}% / 攻击段占 ${seg.atkPct.toFixed(0)}%，${side === "offense" ? "别只堆技能增强，攻击和破防也得跟上。" : "技能段无视防御，优先补技能抵挡和百分比减伤。"}`,
      );
    }

    if (items.length === 0) {
      push(
        "ok",
        "healthy",
        side === "offense" ? "面板无硬伤，没溢出也没倒扣" : "防线无硬伤，没白堆也没盲区",
        side === "offense"
          ? "优先补短板乘区并留意满线余量，别单堆一项堆溢出。"
          : "注意攻技两段均衡和上限余量，别只堆防御或抗暴击。",
      );
    }

    const rank = { danger: 0, warn: 1, ok: 2 };
    items.sort((a, b) => rank[a.level] - rank[b.level]);
    return items;
  }

  /**
   * 5 pure official hard-mechanism progress bars (zero unofficial scores).
   */
  function buildHardThresholds({ side = "offense", state, attacker = {}, defender = {} }) {
    if (side === "offense") {
      const defProgress = clamp(((0.8 - state.defRatio) / (0.8 - 0.25)) * 100, 0, 100);
      const armor = Math.max(0, num(defender.armor, 0));
      const armorBreak = Math.max(0, num(attacker.armorBreak, 0));
      const armorPct = armor > 0 ? clamp((armorBreak / armor) * 100, 0, 100) : 100;
      const penPct = clamp(((state.p - 0.25) / (1 - 0.25)) * 100, 0, 100);
      const critPct = clamp(((state.r - 0.05) / (0.75 - 0.05)) * 100, 0, 100);
      const critDmgPct = clamp(((state.s - 1.25) / (2.5 - 1.25)) * 100, 0, 100);

      return [
        {
          id: "def-pierce",
          label: "破防 / 忽视（25% 底线）",
          valueText: `目标防御减伤 ${(state.defRatio * 100).toFixed(1)}%`,
          note:
            state.defRatio <= 0.25 + 1e-9
              ? `破防已满，目标减伤见底（剩余防御 ${Math.round(state.d)} ≤ ${Math.round(state.pierceFloorD)}）`
              : `破防满线：剩余防御 ≤ ${Math.round(state.pierceFloorD)}（当前 ${Math.round(state.d)}）`,
          pct: defProgress,
          tone: state.defRatio <= 0.25 + 1e-9 ? "ok" : "normal",
          markers: [],
        },
        {
          id: "armor-break",
          label: "破甲达标线",
          valueText: `${Math.round(armorBreak)} / ${Math.round(armor)}`,
          note:
            armorBreak >= armor
              ? `已过满护甲，额外多出 +${Math.round(state.t)} 攻击`
              : armorBreak <= armor / 4
                ? `低于 1/4 护甲（${Math.round(armor / 4)}），正在双倍倒扣`
                : `还差 ${Math.ceil(armor - armorBreak)} 点破甲不倒扣`,
          pct: armorPct,
          tone: armorBreak >= armor ? "ok" : armorBreak <= armor / 4 ? "danger" : "warn",
          markers: [{ pct: 25, label: "1/4线" }],
        },
        {
          id: "pen-cap",
          label: "穿刺（防格挡）",
          valueText: `${(state.p * 100).toFixed(1)}% / 100%`,
          note:
            state.p >= 1 - 1e-9
              ? "已堆满，不会再被格挡"
              : `拉满需穿刺 ${Math.ceil(state.penCap)}（还差 ${Math.ceil(Math.max(0, state.penCap - num(attacker.pen)))}）`,
          pct: penPct,
          tone: state.p >= 1 - 1e-9 ? "ok" : "normal",
          markers: [],
        },
        {
          id: "crit-cap",
          label: "暴击（满值 75%）",
          valueText: `${(state.r * 100).toFixed(1)}% / 75%`,
          note:
            state.r >= 0.75 - 1e-9
              ? "已拉满 75% 上限"
              : `拉满需暴击 ${Math.ceil(state.critCap)}（还差 ${Math.ceil(Math.max(0, state.critCap - num(attacker.crit)))}）`,
          pct: critPct,
          tone: state.r >= 0.75 - 1e-9 ? "ok" : "normal",
          markers: [],
        },
        {
          id: "critdmg-cap",
          label: "暴伤（满值 250%）",
          valueText: `${Math.round(state.s * 100)}% / 250%`,
          note:
            state.s >= 2.5 - 1e-9
              ? "已拉满 250% 上限"
              : `区间 125%~250%，拉满需面板暴伤 ${Math.ceil(state.critDmgMax)}%`,
          pct: critDmgPct,
          tone: state.s >= 2.5 - 1e-9 ? "ok" : state.s <= 1.25 + 1e-9 ? "warn" : "normal",
          markers: [],
        },
      ];
    }

    // Defense view (PVP)
    const defPct = clamp(((state.defRatio - 0.25) / (0.8 - 0.25)) * 100, 0, 100);
    const P = Math.max(1, num(attacker.armorBreak, 0));
    const H = Math.max(0, num(defender.armor, 0));
    const armorPct = clamp((H / (4 * P)) * 100, 0, 100);
    const blockRate = 1 - state.p;
    const blockPct = clamp((blockRate / 0.75) * 100, 0, 100);
    const antiCritPct = clamp(((0.75 - state.r) / (0.75 - 0.05)) * 100, 0, 100);
    const critDmgRedPct = clamp(((2.5 - state.s) / (2.5 - 1.25)) * 100, 0, 100);

    return [
      {
        id: "def-band",
        label: "我的防御减伤",
        valueText: `${(state.defRatio * 100).toFixed(1)}% / 80%`,
        note:
          state.defRatio <= 0.25 + 1e-9
            ? "防御已见底（25% 保底），得先补出底线"
            : state.defRatio >= 0.8 - 1e-9
              ? "已到 80% 上限（技能伤看技抵）"
              : `堆满 80% 减伤约需防御 ${state.defCap !== null ? Math.ceil(state.defCap) : "—"}`,
        pct: defPct,
        tone: state.defRatio <= 0.25 + 1e-9 ? "danger" : state.defRatio >= 0.8 - 1e-9 ? "ok" : "normal",
        markers: [],
      },
      {
        id: "armor-tier",
        label: "护甲档位",
        valueText: `${Math.round(H)}（对手破甲 ${Math.round(P)}）`,
        note:
          H < P
            ? "低于对面破甲（1× 效率，过线翻倍）"
            : H < 4 * P
              ? "处于 2× 高效区（1×~4× 破甲）"
              : "已到最高 3× 效率区",
        pct: armorPct,
        tone: H < P ? "warn" : "ok",
        markers: [{ pct: 25, label: "1×破甲" }],
      },
      {
        id: "block-rate",
        label: "格挡率（满值 75%）",
        valueText: `${(blockRate * 100).toFixed(1)}% / 75%`,
        note:
          blockRate >= 0.75 - 1e-9
            ? "已堆满 75% 格挡上限"
            : `拉满需格挡 ${Math.ceil(state.blockCap)}（格挡只吃 30% 且免暴）`,
        pct: blockPct,
        tone: blockRate >= 0.75 - 1e-9 ? "ok" : "normal",
        markers: [],
      },
      {
        id: "anti-crit",
        label: "压低对手暴击",
        valueText: `对手暴击 ${(state.r * 100).toFixed(1)}%`,
        note:
          state.r <= 0.05 + 1e-9
            ? "已压到最低 5%"
            : `压到底只需抗暴击 ${Math.ceil(state.antiCritCap)}（窗口较窄）`,
        pct: antiCritPct,
        tone: state.r <= 0.05 + 1e-9 ? "ok" : state.r >= 0.75 - 1e-9 ? "warn" : "normal",
        markers: [],
      },
      {
        id: "critdmg-red",
        label: "压低对手暴伤",
        valueText: `对手暴伤 ${Math.round(state.s * 100)}%`,
        note:
          state.s <= 1.25 + 1e-9
            ? "已压到最低 125%"
            : `压到底需暴伤减免 ${Math.ceil(state.critDmgRedCap)}%`,
        pct: critDmgRedPct,
        tone: state.s <= 1.25 + 1e-9 ? "ok" : "normal",
        markers: [],
      },
    ];
  }

  /**
   * Two pure-formula synergy charts only:
   * - "def-ignore": 破防 ↔ 忽视防御 (hard pierce/full-def lines)
   * - "pen-crit": 穿刺 ↔ 暴击 (actual crit iso-contours + hard caps)
   */
  function buildCurveData({ kind = "def-ignore", side = "offense", state, attacker = {}, defender = {} }) {
    if (kind === "def-ignore") {
      const defVal = Math.max(1, num(defender.def, 1));
      const xMax = Math.max(defVal * 1.05, num(attacker.pd) * 1.25, 1000);
      const yMax = Math.min(100, Math.max(50, Math.ceil(num(attacker.ignorePct) / 10) * 10 + 10));
      const curvePoints = (targetD) => {
        const pts = [];
        const steps = 40;
        for (let i = 0; i <= steps; i += 1) {
          const pd = (xMax * i) / steps;
          const rem = defVal - pd;
          if (rem <= 0) {
            pts.push({ x: pd, y: 0 });
          } else {
            const ig = (1 - targetD / rem) * 100;
            if (ig >= 0 && ig <= yMax) pts.push({ x: pd, y: ig });
            else if (ig < 0) pts.push({ x: pd, y: 0 });
          }
        }
        return pts;
      };
      return {
        kind,
        xLabel: side === "offense" ? "破防" : "对手破防",
        yLabel: side === "offense" ? "忽视防御 %" : "对手忽视 %",
        xMax,
        yMax,
        current: { x: clamp(num(attacker.pd), 0, xMax), y: clamp(num(attacker.ignorePct), 0, yMax) },
        lines:
          side === "offense"
            ? [{ id: "pierce", label: `破防满线（减伤 25%）`, tone: "ok", points: curvePoints(state.pierceFloorD) }]
            : [
                { id: "pierce", label: "防御底线（减伤 25%）", tone: "danger", points: curvePoints(state.pierceFloorD) },
                { id: "full", label: "满减伤线（减伤 80%）", tone: "ok", points: curvePoints(state.fullDefD) },
              ],
        pierceFloorD: state.pierceFloorD,
        fullDefD: state.fullDefD,
        targetDef: defVal,
      };
    }

    // pen-crit
    const b = state.b;
    const xMax = Math.max(state.penCap * 1.12, num(attacker.pen) * 1.15, 1000);
    const yMax = Math.max(state.critCap * 1.12, num(attacker.crit) * 1.15, 1000);
    const isoLevels = [0.15, 0.25, 0.4, 0.6];
    const lines = isoLevels.map((targetActual) => {
      const pts = [];
      const steps = 48;
      for (let i = 0; i <= steps; i += 1) {
        const pen = (xMax * i) / steps;
        const o = Math.max(pen - num(defender.block), 1 - 180 * b);
        const p = clamp((1.5 * o + 135 * b) / (o + 180 * b), 0.25, 1.0);
        const needR = targetActual / p;
        if (needR > 0.75 || needR <= 0.05) continue;
        const q = (b * (180 * needR - 45)) / (2 - needR);
        const crit = num(defender.antiCrit) + q;
        if (crit >= 0 && crit <= yMax) pts.push({ x: pen, y: crit });
      }
      return {
        id: `iso-${Math.round(targetActual * 100)}`,
        label: `实战暴击 ${Math.round(targetActual * 100)}%`,
        tone: targetActual >= 0.4 ? "ok" : "normal",
        points: pts,
      };
    });
    return {
      kind: "pen-crit",
      xLabel: side === "offense" ? "穿刺" : "对手穿刺",
      yLabel: side === "offense" ? "暴击" : "对手暴击",
      xMax,
      yMax,
      current: { x: clamp(num(attacker.pen), 0, xMax), y: clamp(num(attacker.crit), 0, yMax) },
      capX: state.penCap,
      capY: state.critCap,
      lines: lines.filter((l) => l.points.length >= 2),
      block: num(defender.block),
      antiCrit: num(defender.antiCrit),
      b,
    };
  }

  const DEFAULT_STEP_SIZES = {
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
  };

  /**
   * 6-step diminishing-return bar data (current + 5 clean integer steps).
   * Distinguishes "base" | "gain" | "blind" (not yet effective) | "capped" (hit ceiling).
   */
  function buildStepBars({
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

    // Refine flat steps: "blind" if a later step gains, otherwise "capped".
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
  function analyzeStatRow({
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

    // 5 clean inflection stage states (normal rows emit NO badge pill)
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

  return {
    clamp,
    num,
    parseDivinity,
    divinityToCombat,
    levelScale,
    armorFix,
    formatProbTriplet,
    reconcileSignedDisplay,
    getSegmentShare,
    evalCombat,
    solveDeltaForOnePct,
    analyzeStatRow,
    compareChoice,
    compareSwap,
    comparePanelSwap,
    buildDiagnostics,
    buildHardThresholds,
    buildCurveData,
    buildStepBars,
  };
});
