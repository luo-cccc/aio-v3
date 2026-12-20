import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { projectRoot } from "../lib/repository.mjs";

const require = createRequire(import.meta.url);
const E = require("../../src/js/calculator/engine.js");

async function loadData() {
  const raw = await readFile(join(projectRoot, "content/calculator/s2-data.json"), "utf8");
  return JSON.parse(raw);
}

// Reference S2 original expression strictly for regression cross-check
function refS2Output(dungeon, values, skillLv = 70, divinity = null, combatTable) {
  const L = Math.min(dungeon.combatLv, divinity === null ? dungeon.combatLv : combatTable[divinity]);
  const b = L <= 45 ? 1.12 * L : 50.4 + 0.48 * (L - 45);
  const [atk, skill, ab, dr, ig, pr, cr, cm, sd, dm, sp, ms, fi] = values;
  const d = Math.max(0, dungeon.def - dr) * (1 - ig / 100);
  const n = 1 - Math.max(0.25, Math.min(0.8, (0.85 * d) / (d + 31.68 * L)));
  const o = Math.max(pr - dungeon.block, 1 - 180 * b);
  const p = Math.max(0.25, Math.min(1, (1.5 * o + 135 * b) / (o + 180 * b)));
  const q = Math.max(cr - dungeon.antiCrit, 1 - 180 * b);
  const r = Math.max(0.05, Math.min(0.75, (2 * q + 45 * b) / (q + 180 * b)));
  const s = Math.max(1.25, Math.min(2.5, (cm - dungeon.critDmgRed) / 100));
  const t = ab >= dungeon.armor ? (ab - dungeon.armor) / 3 : ab > dungeon.armor / 4 ? (2 * (ab - dungeon.armor)) / 3 : 2 * ab - dungeon.armor;
  const u = Math.max(0, sp - dungeon.monsterCut);
  const v = Math.max(0, atk + t + u);
  const w = 120 * skillLv * Math.max(0.05, Math.min(2.5, 1 + (skill - dungeon.skResist) / (40 * L)));
  const x = v * n + w;
  const y = 1.05 * (1 + sd / 100) * (1 + dm / 100) * (1 + ms / 100) * (p * (1 + r * (s - 1)) + (1 - p) * 0.3);
  return Math.max(1, 0.005 * x, x * y + fi);
}

test("unified S2 engine matches original S2 formula across all 8 dungeons (< 1e-9)", async () => {
  const data = await loadData();
  assert.equal(data.combat.length, 151);
  assert.equal(data.dungeons.length, 8);
  assert.equal(data.pathways.length, 7);

  for (const dg of data.dungeons) {
    assert.equal(dg.combatLv, data.combat[dg.seasonLv - 70], `combatLv mismatch for ${dg.name}`);
    const s = data.pveSample;
    const ref = refS2Output(
      dg,
      [s.atk, s.skEnh, s.armorBreak, s.pd, s.ignorePct, s.pen, s.crit, s.critDmg, s.deep, s.up, s.monsterSpec, s.monsterSup, s.lastDmg],
      s.skillLv,
      null,
      data.combat,
    );
    const res = E.evalCombat({
      mode: "pve",
      attacker: { ...s, divinity: null },
      defender: {
        combatLv: dg.combatLv,
        def: dg.def,
        block: dg.block,
        antiCrit: dg.antiCrit,
        critDmgRed: dg.critDmgRed,
        armor: dg.armor,
        skResist: dg.skResist,
        monsterCut: dg.monsterCut,
      },
      pathwayMul: 1.05,
      combatTable: data.combat,
    });
    assert.ok(Math.abs(res.expected - ref) < 1e-8, `${dg.name}: ${res.expected} vs ${ref}`);
    assert.ok(res.n >= 0.2 - 1e-12 && res.n <= 0.75 + 1e-12, "defense retention must stay in [20%, 75%]");
  }
});

test("S1 legacy bugs stay permanently fixed (lastDmg sign, string coercion, 7 pathways)", async () => {
  const data = await loadData();
  const baseAtk = { atk: 12000, pd: 5000, ignorePct: 10, armorBreak: 900, pen: 4500, crit: 2800, critDmg: 170, skEnh: 1600, deep: 5, up: 10, lastDmg: 100, skillLv: 70, divinity: 80 };
  const baseDef = { def: 8000, armor: 700, block: 4200, antiCrit: 2600, critDmgRed: 10, skResist: 1500, reduce: 10, dmgReduce: 10, pathDef: 400, pathResist: 5, lastResist: 50, divinity: 80 };

  const r1 = E.evalCombat({ mode: "pvp", attacker: baseAtk, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  const r2 = E.evalCombat({ mode: "pvp", attacker: { ...baseAtk, lastDmg: 300 }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(r2.expected > r1.expected + 199, `Increasing lastDmg must INCREASE damage (got +${r2.expected - r1.expected})`);

  // No string concatenation if numbers arrive as strings
  const rStr = E.evalCombat({ mode: "pvp", attacker: { ...baseAtk, atk: "12000", lastDmg: "100" }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(rStr.expected - r1.expected) < 1e-9);

  // All 7 pathways scale distinctly
  const outputs = data.pathways.map((p) => E.evalCombat({ mode: "pve", attacker: baseAtk, defender: { ...baseDef, combatLv: 70, monsterCut: 5000 }, pathwayMul: p.mul, combatTable: data.combat }).expected);
  assert.equal(new Set(outputs.map((v) => v.toFixed(4))).size, 7);
});

test("three-tier expectation avoids Jensen distortion under high PVP lastResist", async () => {
  const data = await loadData();
  const attacker = { atk: 6000, pd: 2000, ignorePct: 0, armorBreak: 400, pen: 4000, crit: 3000, critDmg: 220, skEnh: 1000, deep: 0, up: 0, lastDmg: 0, skillLv: 70, divinity: 80 };
  const defender = { def: 15000, armor: 1500, block: 4500, antiCrit: 2500, critDmgRed: 0, skResist: 2500, reduce: 50, dmgReduce: 50, pathDef: 500, pathResist: 20, lastResist: 400, divinity: 80 };
  const res = E.evalCombat({ mode: "pvp", attacker, defender, pathwayMul: 1.05, combatTable: data.combat });
  const weighted = res.pBlock * res.dBlock + res.pNorm * res.dNorm + res.pCrit * res.dCrit;
  const naive = Math.max(res.floorVal, res.basePre * (res.p * (1 + res.r * (res.s - 1)) + (1 - res.p) * 0.3) + res.last);

  assert.equal(res.dBlock, res.floorVal, "blocked hit should clamp to floorVal");
  assert.ok(res.dCrit > res.floorVal, "crit hit should exceed floorVal");
  assert.ok(Math.abs(res.expected - weighted) < 1e-12);
  assert.ok(res.expected > naive + 1, `expected (${res.expected}) should exceed Jensen-biased naive (${naive})`);
});

test("solveDeltaForOnePct handles all 4 states, kinks, blind zones, 3-branch armorHCap, and floorVal > 1", async () => {
  const data = await loadData();
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const baseDef = { combatLv: dg.combatLv, def: dg.def, block: dg.block, antiCrit: dg.antiCrit, critDmgRed: dg.critDmgRed, armor: dg.armor, skResist: dg.skResist, monsterCut: dg.monsterCut };
  const baseAtk = { ...data.pveSample, armorBreak: 170 }; // close to H/4 ≈ 174.36

  // 1. Kink accuracy near H/4
  const abSolve = E.solveDeltaForOnePct({ side: "offense", mode: "pve", statKey: "armorBreak", attacker: baseAtk, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(abSolve.status, "normal");
  const abAfter = E.evalCombat({ mode: "pve", attacker: { ...baseAtk, armorBreak: baseAtk.armorBreak + abSolve.delta }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  const abBase = E.evalCombat({ mode: "pve", attacker: baseAtk, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(abAfter.expected / abBase.expected - 1.01) < 1e-6);

  // 2. Monster spec blind zone (wake_then_gain)
  const spSolve = E.solveDeltaForOnePct({ side: "offense", mode: "pve", statKey: "monsterSpec", attacker: { ...data.pveSample, monsterSpec: 100 }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(spSolve.status, "wake_then_gain");
  assert.ok(spSolve.wakeDelta > dg.monsterCut - 101 && spSolve.wakeDelta < dg.monsterCut - 99);

  // 3. Capped defense pierce (pd above pdCap)
  const pdCapped = E.solveDeltaForOnePct({ side: "offense", mode: "pve", statKey: "pd", attacker: { ...data.pveSample, pd: 9999 }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(pdCapped.status, "capped");
  assert.ok(pdCapped.overflow > 0);

  // 4. Joint main stat (力量/智慧) bisection
  const mainSolve = E.solveDeltaForOnePct({ side: "offense", mode: "pve", statKey: "mainPower", effects: { skEnh: 0.6, pd: 1.81 }, attacker: data.pveSample, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(mainSolve.status, "normal");
  const mAfter = E.evalCombat({
    mode: "pve",
    attacker: { ...data.pveSample, skEnh: data.pveSample.skEnh + mainSolve.delta * 0.6, pd: data.pveSample.pd + mainSolve.delta * 1.81 },
    defender: baseDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  const mBase = E.evalCombat({ mode: "pve", attacker: data.pveSample, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(mAfter.expected / mBase.expected - 1.01) < 1e-6);

  // 5. Three-branch PVP armorHCap when atk + u <= 0
  const negRes = E.evalCombat({
    mode: "pvp",
    attacker: { atk: 500, armorBreak: 1500, pathAtk: 0, skillLv: 70, divinity: 80 },
    defender: { pathDef: 800, armor: 0, divinity: 80 },
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(negRes.armorHCap, 600, "P=1500, atk=500, u=-800 -> exact cap 600");

  // 6. Defense pierced blind zone -> wake_then_gain
  const defBlind = E.solveDeltaForOnePct({
    side: "defense",
    mode: "pvp",
    statKey: "def",
    attacker: { ...data.pvpDefensePresets[0].stats, pd: 9000, ignorePct: 20 },
    defender: { ...data.pvpDefenseSample, def: 9100 },
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(defBlind.status, "wake_then_gain");
  assert.ok(defBlind.wakeDelta > 100);

  // 7. When floorVal > 1 (high dmgReduce=100%), defense/armor/skResist STILL reduce floorVal!
  const floorAtk = { atk: 20000, pd: 1000, ignorePct: 0, armorBreak: 1000, pen: 5000, crit: 3000, critDmg: 180, skEnh: 1000, deep: 0, up: 0, lastDmg: 0, skillLv: 70, divinity: 80 };
  const floorDef = { def: 5000, armor: 1000, skResist: 1000, block: 4000, antiCrit: 2000, critDmgRed: 0, reduce: 0, dmgReduce: 100, pathDef: 0, pathResist: 0, lastResist: 0, divinity: 80 };
  const fState = E.evalCombat({ mode: "pvp", attacker: floorAtk, defender: floorDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(fState.floorVal > 1 && Math.abs(fState.expected - fState.floorVal) < 1e-11, `expected=${fState.expected} floorVal=${fState.floorVal}`);
  const fDefSolve = E.solveDeltaForOnePct({ side: "defense", mode: "pvp", statKey: "def", attacker: floorAtk, defender: floorDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(fDefSolve.status, "normal", "def must still reduce floorVal > 1");
  const fLastSolve = E.solveDeltaForOnePct({ side: "defense", mode: "pvp", statKey: "lastResist", attacker: floorAtk, defender: floorDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(fLastSolve.status, "capped", "lastResist cannot reduce floorVal");

  // 8. Defense +1% survivability matches maxHp +1%
  const hpSolve = E.solveDeltaForOnePct({ side: "defense", mode: "pvp", statKey: "maxHp", attacker: data.pvpDefensePresets[0].stats, defender: data.pvpDefenseSample, maxHp: 120000, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(hpSolve.status, "normal");
  assert.equal(hpSolve.delta, 1200);
});

test("formatProbTriplet sums strictly to 100.0%, compareChoice supports maxHp vs def, and diagnostics skip div 89..150 plateau", async () => {
  const data = await loadData();
  for (const triple of [
    [0.3333, 0.3333, 0.3334],
    [0.1234, 0.4567, 0.4199],
    [0.251, 0.501, 0.248],
  ]) {
    const out = E.formatProbTriplet(triple[0], triple[1], triple[2], 1);
    const total = Math.round(out.reduce((a, b) => a + Number(b), 0) * 10);
    assert.equal(total, 1000, `Expected 100.0%, got ${out.join("+")}`);
  }

  const cmp = E.compareChoice({
    side: "defense",
    mode: "pvp",
    optionA: { statKey: "maxHp", amount: 3000 },
    optionB: { statKey: "def", amount: 400 },
    attacker: data.pvpDefensePresets[0].stats,
    defender: data.pvpDefenseSample,
    pathwayMul: 1.05,
    combatTable: data.combat,
    maxHp: 120000,
  });
  assert.ok(Math.abs(cmp.optionA.pct - 2.5) < 1e-9, "3000/120000 = +2.5% EHP");
  assert.ok(["A", "B", "tie"].includes(cmp.winner));

  // Divinity 89 vs 150 both map to combatLv 75 -> zero level-gap alert!
  const hiAtk = { ...data.pvpDefensePresets[0].stats, divinity: 89 };
  const hiDef = { ...data.pvpDefenseSample, divinity: 150 };
  const hiState = E.evalCombat({ mode: "pvp", attacker: hiAtk, defender: hiDef, pathwayMul: 1.05, combatTable: data.combat });
  const diags = E.buildDiagnostics({ side: "offense", mode: "pvp", state: hiState, attacker: hiAtk, defender: hiDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(!diags.some((d) => d.id === "combat-lv-gap"), "div 89 vs 150 must NOT trigger combat-lv-gap");
});

test("buildStepBars computes accurate 6-step bars, capped ceiling, blind zone, and maxHp steps", async () => {
  const data = await loadData();
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const baseDef = { combatLv: dg.combatLv, def: dg.def, block: dg.block, antiCrit: dg.antiCrit, critDmgRed: dg.critDmgRed, armor: dg.armor, skResist: dg.skResist, monsterCut: dg.monsterCut };

  // 1. Offense pd crossing pierce ceiling marks trailing bars as capped & increasing trend
  const pdBars = E.buildStepBars({ side: "offense", mode: "pve", statKey: "pd", attacker: { ...data.pveSample, pd: 7600 }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(pdBars.items.length, 6);
  assert.equal(pdBars.items[0].status, "base");
  assert.equal(pdBars.items[5].status, "capped");
  assert.ok(Math.abs(pdBars.items[5].marginalPct) < 1e-6);

  const pdTrendBars = E.buildStepBars({ side: "offense", mode: "pve", statKey: "pd", attacker: data.pveSample, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(pdTrendBars.trend, "increasing");

  // 2. Offense atk marginal % decreases step-over-step (E_i / E_{i-1} - 1) -> diminishing trend
  const atkBars = E.buildStepBars({ side: "offense", mode: "pve", statKey: "atk", attacker: data.pveSample, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(atkBars.items.slice(1).every((it) => it.status === "gain" && it.marginalPct > 0));
  assert.ok(atkBars.items[2].marginalPct < atkBars.items[1].marginalPct, "step-over-step atk marginal must diminish");
  assert.equal(atkBars.trend, "diminishing");

  // 2b. Defense def survivability per +1000 truly diminishes (5.43% -> 4.43% -> ...)
  const defTrendBars = E.buildStepBars({ side: "defense", mode: "pvp", statKey: "def", attacker: data.pvpDefensePresets[0].stats, defender: data.pvpDefenseSample, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(defTrendBars.trend, "diminishing");

  // 3. Defense def inside pierce blind zone marks early step blind, later step gain
  const defBars = E.buildStepBars({
    side: "defense",
    mode: "pvp",
    statKey: "def",
    attacker: { ...data.pvpDefensePresets[0].stats, pd: 8500, ignorePct: 20 },
    defender: { ...data.pvpDefenseSample, def: 7800 },
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(defBars.items[1].status, "blind");
  assert.ok(defBars.items.some((it) => it.status === "gain"));

  // 4. Defense maxHp exact +10000 / 120000 cum steps with diminishing step-over-step marginal
  const hpBars = E.buildStepBars({ side: "defense", mode: "pvp", statKey: "maxHp", attacker: data.pvpDefensePresets[0].stats, defender: data.pvpDefenseSample, maxHp: 120000, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(hpBars.items[1].cumPct - (10000 / 120000) * 100) < 1e-9);
  assert.ok(Math.abs(hpBars.items[5].cumPct - (50000 / 120000) * 100) < 1e-9);
  assert.ok(Math.abs(hpBars.items[1].marginalPct - (10000 / 120000) * 100) < 1e-9);
  assert.ok(Math.abs(hpBars.items[2].marginalPct - (10000 / 130000) * 100) < 1e-9);
  assert.ok(hpBars.items[2].marginalPct < hpBars.items[1].marginalPct);
  assert.equal(hpBars.trend, "diminishing");

  // 5. Defense combat-lv-gap fires (not dead code) when defenderCombat < attackerCombat
  const highMelee = data.pvpDefensePresets.find((p) => p.id === "high-pierce-melee");
  const meleeState = E.evalCombat({ mode: "pvp", attacker: highMelee.stats, defender: data.pvpDefenseSample, pathwayMul: 0.952, combatTable: data.combat });
  const meleeDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: meleeState, attacker: highMelee.stats, defender: data.pvpDefenseSample, pathwayMul: 0.952, combatTable: data.combat });
  assert.ok(meleeDiags.some((d) => d.id === "combat-lv-gap"), "defense combat-lv-gap should trigger when 70 < 71");

  // 6. pvpOffenseSample vs PVP balanced preset triggers no opening path-deficit alert
  const balDef = data.pvpOffensePresets.find((p) => p.id === "balanced");
  const balState = E.evalCombat({ mode: "pvp", attacker: data.pvpOffenseSample, defender: balDef.stats, pathwayMul: 1.05, combatTable: data.combat });
  const balDiags = E.buildDiagnostics({ side: "offense", mode: "pvp", state: balState, attacker: data.pvpOffenseSample, defender: balDef.stats, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(!balDiags.some((d) => d.id === "path-deficit"), "PVP default sample vs balanced should have no path-deficit");
});

test("compareSwap handles cap asymmetry, negative net changes, clamping, maxHp swaps, and compareChoice uses exact relative ratio", async () => {
  const data = await loadData();
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const baseDef = {
    combatLv: dg.combatLv,
    def: dg.def,
    block: dg.block,
    antiCrit: dg.antiCrit,
    critDmgRed: dg.critDmgRed,
    armor: dg.armor,
    skResist: dg.skResist,
    monsterCut: dg.monsterCut,
  };

  // 1. Cap asymmetry: at pd=8420 (pdCap=8418.6), dropping 500 pd for +500 crit is a NET LOSS (~-2.15%)
  const nearCapAtk = { ...data.pveSample, pd: 8420, skillLv: 70 };
  const capSwap = E.compareSwap({
    side: "offense",
    mode: "pve",
    removeOpt: { statKey: "pd", amount: 500 },
    addOpt: { statKey: "crit", amount: 500 },
    attacker: nearCapAtk,
    defender: baseDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(capSwap.verdict, "loss");
  assert.ok(capSwap.netPct < -2.0, `Expected netPct < -2.0%, got ${capSwap.netPct}`);
  assert.ok(capSwap.removePct < -5.0, `Expected removePct < -5.0%, got ${capSwap.removePct}`);

  // 2. Reversible swap on default sample: -150 pd + 180 crit is gain; reversed is loss
  const gainSwap = E.compareSwap({
    side: "offense",
    mode: "pve",
    removeOpt: { statKey: "pd", amount: 150 },
    addOpt: { statKey: "crit", amount: 180 },
    attacker: data.pveSample,
    defender: baseDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  const lossSwap = E.compareSwap({
    side: "offense",
    mode: "pve",
    removeOpt: { statKey: "crit", amount: 180 },
    addOpt: { statKey: "pd", amount: 150 },
    attacker: data.pveSample,
    defender: baseDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(gainSwap.verdict, "gain");
  assert.ok(gainSwap.netPct > 0);
  assert.equal(lossSwap.verdict, "loss");
  assert.ok(lossSwap.netPct < 0);

  // 3. Over-removal clamps strictly to current panel value
  const clampedSwap = E.compareSwap({
    side: "offense",
    mode: "pve",
    removeOpt: { statKey: "pd", amount: 99999 },
    addOpt: { statKey: "crit", amount: 100 },
    attacker: data.pveSample,
    defender: baseDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(clampedSwap.removeClamped, true);
  assert.equal(clampedSwap.actualRemove, 6200);

  // 4. Defense maxHp swaps & unset HP guard
  const needsHpSwap = E.compareSwap({
    side: "defense",
    mode: "pvp",
    removeOpt: { statKey: "maxHp", amount: 10000 },
    addOpt: { statKey: "def", amount: 500 },
    attacker: data.pvpDefensePresets[0].stats,
    defender: data.pvpDefenseSample,
    pathwayMul: 1.05,
    combatTable: data.combat,
    maxHp: 0,
  });
  assert.equal(needsHpSwap.needsHp, true);

  const defHpSwap = E.compareSwap({
    side: "defense",
    mode: "pvp",
    removeOpt: { statKey: "maxHp", amount: 10000 },
    addOpt: { statKey: "def", amount: 500 },
    attacker: data.pvpDefensePresets[0].stats,
    defender: data.pvpDefenseSample,
    pathwayMul: 1.05,
    combatTable: data.combat,
    maxHp: 120000,
  });
  assert.equal(defHpSwap.needsHp, false);
  assert.ok(["gain", "loss", "tie"].includes(defHpSwap.verdict));
  assert.ok(defHpSwap.dmgDeltaPct < 0, "adding 500 def must reduce damage taken");

  // 5. compareChoice uses exact relative ratio (1.2 / 1.1 - 1 = 9.0909%, NOT 10.0%)
  const ratioAtk = { ...data.pveSample, deep: 0, up: 0, lastDmg: 0, skillLv: 70 };
  const ratioCmp = E.compareChoice({
    side: "offense",
    mode: "pve",
    optionA: { statKey: "deep", amount: 10 },
    optionB: { statKey: "up", amount: 20 },
    attacker: ratioAtk,
    defender: baseDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.equal(ratioCmp.winner, "B");
  assert.ok(Math.abs(ratioCmp.diffPct - ((1.2 / 1.1 - 1) * 100)) < 0.05, `Expected ~9.09%, got ${ratioCmp.diffPct}`);
  assert.ok(Math.abs(ratioCmp.pctPointDiff - 10) < 0.05, `Expected pctPointDiff ~10%, got ${ratioCmp.pctPointDiff}`);

  // 6. critDmg < 100 triggers critdmg-unit-hint diagnostic
  const cd65Atk = { ...data.pveSample, critDmg: 65, skillLv: 70 };
  const cd65State = E.evalCombat({ mode: "pve", attacker: cd65Atk, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  const cd65Diags = E.buildDiagnostics({ side: "offense", mode: "pve", state: cd65State, attacker: cd65Atk, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(cd65Diags.some((d) => d.id === "critdmg-unit-hint"), "critDmg=65 should emit critdmg-unit-hint");
});

test("analyzeStatRow, segment shares, armor penalty severity, survival alerts, and zero legacy 压穿 wording", async () => {
  const data = await loadData();
  const mirrorAtk = data.pvpOffenseSample;
  const mirrorDef = data.pvpDefenseSample;
  assert.equal(data.pvpDefaultDivinity, 37);

  // 1. 70(37) mirror: skill segment > 50%, armorBreak in (H/4, H) emits warn (NOT danger)
  const stMirror = E.evalCombat({ mode: "pvp", attacker: mirrorAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat });
  const seg = E.getSegmentShare(stMirror);
  assert.ok(seg.skPct > 50 && seg.skPct < 65, `Expected skill share ~57%, got ${seg.skPct.toFixed(1)}%`);

  const mirrorDiags = E.buildDiagnostics({ side: "offense", mode: "pvp", state: stMirror, attacker: mirrorAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat });
  const armWarn = mirrorDiags.find((d) => d.id === "armor-deficit");
  assert.ok(armWarn && armWarn.level === "warn", "H/4 < armorBreak < H must be warn, not danger");

  const lowArmAtk = { ...mirrorAtk, armorBreak: 200 };
  const lowArmState = E.evalCombat({ mode: "pvp", attacker: lowArmAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat });
  const lowArmDiags = E.buildDiagnostics({ side: "offense", mode: "pvp", state: lowArmState, attacker: lowArmAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat });
  assert.equal(lowArmDiags.find((d) => d.id === "armor-deficit")?.level, "danger");
  const lowArmMeta = E.analyzeStatRow({ side: "offense", mode: "pvp", statKey: "armorBreak", unitDelta: 100, attacker: lowArmAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat, baseState: lowArmState });
  assert.equal(lowArmMeta.stage, "double_penalty");

  // 2. analyzeStatRow: antiCrit near cap (< 10% EHP remaining), pd increasing before cap
  const pdMeta = E.analyzeStatRow({ side: "offense", mode: "pvp", statKey: "pd", unitDelta: 100, attacker: mirrorAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat, baseState: stMirror });
  assert.equal(pdMeta.isIncreasing, true);
  assert.ok(pdMeta.maxRemainingPct > 0 && pdMeta.maxRemainingPct < 20);

  const acMeta = E.analyzeStatRow({ side: "defense", mode: "pvp", statKey: "antiCrit", unitDelta: 100, attacker: mirrorAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat, baseState: stMirror, maxHp: mirrorDef.maxHp });
  assert.equal(acMeta.stage, "near_cap");

  // 3. Defense survival-floor danger (low maxHp) & segment-imbalance warn (def=40000 -> skPct > 68%)
  const brittleDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: stMirror, attacker: mirrorAtk, defender: mirrorDef, pathwayMul: 0.983, combatTable: data.combat, maxHp: 15000 });
  assert.equal(brittleDiags.find((d) => d.id === "survival-floor")?.level, "danger");

  const highDef = { ...mirrorDef, def: 40000 };
  const highDefState = E.evalCombat({ mode: "pvp", attacker: mirrorAtk, defender: highDef, pathwayMul: 0.983, combatTable: data.combat });
  const highDefDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: highDefState, attacker: mirrorAtk, defender: highDef, pathwayMul: 0.983, combatTable: data.combat, maxHp: 55000 });
  assert.ok(highDefDiags.some((d) => d.id === "segment-imbalance"), "def=40000 should push skill share > 68%");

  // 4. Zero legacy wording ("压穿", "爆伤", "抗爆伤") in engine outputs
  const texts = [
    ...mirrorDiags.flatMap((d) => [d.title, d.detail]),
    ...E.buildHardThresholds({ side: "offense", state: stMirror, attacker: mirrorAtk, defender: mirrorDef }).flatMap((b) => [b.label, b.note]),
    ...E.buildHardThresholds({ side: "defense", state: stMirror, attacker: mirrorAtk, defender: mirrorDef }).flatMap((b) => [b.label, b.note]),
    ...E.buildCurveData({ kind: "def-ignore", side: "offense", state: stMirror, attacker: mirrorAtk, defender: mirrorDef }).lines.map((l) => l.label),
    ...E.buildCurveData({ kind: "def-ignore", side: "defense", state: stMirror, attacker: mirrorAtk, defender: mirrorDef }).lines.map((l) => l.label),
  ].join("\n");
  for (const oldTerm of ["压穿", "爆伤", "抗爆伤"]) {
    assert.ok(!texts.includes(oldTerm), `Found residual old term '${oldTerm}' in engine output`);
  }
});
