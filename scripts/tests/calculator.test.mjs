import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { projectRoot } from "../lib/repository.mjs";
import * as E from "../../src/js/calculator/engine/index.mjs";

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
  return Math.max(1, 0.005 * x * 0.7, x * y + fi);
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
  const higherMeleeStats = { ...highMelee.stats, divinity: 44 }; // combatLv 51 vs 50
  const meleeState = E.evalCombat({ mode: "pvp", attacker: higherMeleeStats, defender: data.pvpDefenseSample, pathwayMul: 0.952, combatTable: data.combat });
  const meleeDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: meleeState, attacker: higherMeleeStats, defender: data.pvpDefenseSample, pathwayMul: 0.952, combatTable: data.combat });
  assert.ok(meleeDiags.some((d) => d.id === "combat-lv-gap"), "defense combat-lv-gap should trigger when 50 < 51");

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
  assert.equal(data.pvpDefaultDivinity, 41);

  // 1. 70(41) mirror: skill segment > 50%, armorBreak in (H/4, H) emits warn (NOT danger)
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

test("Track 1 safe fixes: parseDivinity guards, armorHCap 3 branches, lastResistCap, monsterResist, PVP overcaps, hygiene scan", async () => {
  const data = await loadData();
  const engineDir = join(projectRoot, "src/js/calculator/engine");
  const engineFiles = (await readdir(engineDir)).filter((f) => f.endsWith(".mjs")).sort();
  assert.ok(engineFiles.length >= 5, "Expected modular ESM files in src/js/calculator/engine/");
  const engineSrc = (
    await Promise.all(engineFiles.map((f) => readFile(join(engineDir, f), "utf8")))
  ).join("\n");
  const dataSrc = await readFile(join(projectRoot, "content/calculator/s2-data.json"), "utf8");

  // 1. parseDivinity invalid-input guards on BOTH attacker & defender
  const badValues = ["abc", NaN, Infinity, -Infinity, "", "   ", true, false, [], {}, null, undefined];
  for (const bad of badValues) {
    assert.equal(E.parseDivinity(bad), null, `parseDivinity(${String(bad)}) should be null`);
  }
  assert.equal(E.parseDivinity(0), 0);
  assert.equal(E.parseDivinity("0"), 0);
  assert.equal(E.parseDivinity(" 37 "), 37);

  const baseAtk = { ...data.pvpOffenseSample };
  const baseDef = { ...data.pvpDefenseSample };
  const refBadAtk = E.evalCombat({ mode: "pvp", attacker: { ...baseAtk, divinity: undefined }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
  const refBadDef = E.evalCombat({ mode: "pvp", attacker: baseAtk, defender: { ...baseDef, divinity: 41 }, pathwayMul: 1.05, combatTable: data.combat });
  for (const bad of ["abc", NaN, "", "   ", true, []]) {
    const rA = E.evalCombat({ mode: "pvp", attacker: { ...baseAtk, divinity: bad }, defender: baseDef, pathwayMul: 1.05, combatTable: data.combat });
    assert.equal(rA.attackerCombat, refBadAtk.attackerCombat, `attacker.divinity=${String(bad)} must fall back to defenderCombat`);
    const rD = E.evalCombat({ mode: "pvp", attacker: baseAtk, defender: { ...baseDef, divinity: bad }, pathwayMul: 1.05, combatTable: data.combat });
    assert.equal(rD.defenderCombat, refBadDef.defenderCombat, `defender.divinity=${String(bad)} must fall back to 41`);
  }
  const lowClamp = E.evalCombat({ mode: "pvp", attacker: { ...baseAtk, divinity: -5 }, defender: { ...baseDef, divinity: 200 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(lowClamp.attackerCombat, data.combat[0]);
  assert.equal(lowClamp.defenderCombat, data.combat[data.combat.length - 1]);

  // 2. All 3 armorHCap branches (verify v === 0 at H = armorHCap)
  const b1 = E.evalCombat({ mode: "pvp", attacker: { atk: 500, armorBreak: 1500, pathAtk: 0, divinity: 37 }, defender: { pathDef: 800, armor: 0, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(b1.armorHCap, 600); // au = -300 <= 0 -> P + 3*au
  assert.equal(E.evalCombat({ mode: "pvp", attacker: { atk: 500, armorBreak: 1500, pathAtk: 0, divinity: 37 }, defender: { pathDef: 800, armor: b1.armorHCap, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat }).v, 0);

  const b2 = E.evalCombat({ mode: "pvp", attacker: { atk: 1000, armorBreak: 1000, pathAtk: 0, divinity: 37 }, defender: { pathDef: 0, armor: 0, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(b2.armorHCap, 2500); // 0 < au=1000 < 2P=2000 -> P + 1.5*au
  assert.equal(E.evalCombat({ mode: "pvp", attacker: { atk: 1000, armorBreak: 1000, pathAtk: 0, divinity: 37 }, defender: { pathDef: 0, armor: b2.armorHCap, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat }).v, 0);

  const b3 = E.evalCombat({ mode: "pvp", attacker: { atk: 1000, armorBreak: 400, pathAtk: 0, divinity: 37 }, defender: { pathDef: 0, armor: 0, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(b3.armorHCap, 1800); // au=1000 >= 2P=800 -> 2P + au
  assert.equal(E.evalCombat({ mode: "pvp", attacker: { atk: 1000, armorBreak: 400, pathAtk: 0, divinity: 37 }, defender: { pathDef: 0, armor: b3.armorHCap, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat }).v, 0);

  // 3. lastResistCap when basePre === 0 and lastDmg > floorVal
  const zeroPreAtk = { atk: 1000, skEnh: 0, lastDmg: 500, skillLv: 70, divinity: 37 };
  const zeroPreDef = { def: 5000, dmgReduce: 100, lastResist: 0, divinity: 37 };
  const zeroPreState = E.evalCombat({ mode: "pvp", attacker: zeroPreAtk, defender: zeroPreDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(zeroPreState.basePre, 0);
  assert.ok(zeroPreState.lastResistCap > 0 && Math.abs(zeroPreState.lastResistCap - (500 - zeroPreState.floorVal)) < 1e-9);

  // 4. Optional defender.monsterResist in PVE supMul
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const pveDefBase = { combatLv: dg.combatLv, def: dg.def, block: dg.block, antiCrit: dg.antiCrit, critDmgRed: dg.critDmgRed, armor: dg.armor, skResist: dg.skResist, monsterCut: dg.monsterCut };
  const mr1 = E.evalCombat({ mode: "pve", attacker: { ...data.pveSample, monsterSup: 15 }, defender: { ...pveDefBase, monsterResist: 10 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(mr1.supMul - 1.05) < 1e-12);
  const mr2 = E.evalCombat({ mode: "pve", attacker: { ...data.pveSample, monsterSup: 5 }, defender: { ...pveDefBase, monsterResist: 10 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(mr2.supMul, 1);

  // 5. PVP overcap diagnostics: strict >, suppressed on defFloorMin, retained on floorVal > 1
  const exactCapAtk = { atk: 12000, armorBreak: 0, pathAtk: 0, pathSup: 10, up: 10, lastDmg: 200, skillLv: 70, divinity: 41 };
  const exactCapDef = { def: 5000, armor: 0, reduce: 105, dmgReduce: 100, pathDef: 12000, pathResist: 110, lastResist: 0, divinity: 41 };
  const exactState = E.evalCombat({ mode: "pvp", attacker: exactCapAtk, defender: exactCapDef, pathwayMul: 1.05, combatTable: data.combat });
  const exactDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: exactState, attacker: exactCapAtk, defender: exactCapDef, pathwayMul: 1.05, combatTable: data.combat });
  for (const id of ["reduce-overcap", "dmgreduce-overcap", "pathdef-overcap", "pathresist-overcap", "lastresist-overcap"]) {
    assert.ok(!exactDiags.some((d) => d.id === id), `exact cap must NOT fire ${id}`);
  }

  const overDef = { ...exactCapDef, reduce: 120, dmgReduce: 125, pathDef: 13000, pathResist: 120, lastResist: 300 };
  const overState = E.evalCombat({ mode: "pvp", attacker: exactCapAtk, defender: overDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(overState.floorVal > 1, "expected floorVal > 1 when basePre=0 and skillLv=70");
  const overDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: overState, attacker: exactCapAtk, defender: overDef, pathwayMul: 1.05, combatTable: data.combat });
  for (const id of ["reduce-overcap", "dmgreduce-overcap", "pathdef-overcap", "pathresist-overcap", "lastresist-overcap"]) {
    assert.ok(overDiags.some((d) => d.id === id), `expected ${id} when strictly over cap with floorVal > 1`);
  }

  const minFloorAtk = { atk: 100, skillLv: 1, up: 0, pathSup: 0, lastDmg: 0, divinity: 37 };
  const minFloorDef = { def: 50000, reduce: 150, dmgReduce: 150, pathDef: 50000, pathResist: 150, lastResist: 500, divinity: 37 };
  const minFloorState = E.evalCombat({ mode: "pvp", attacker: minFloorAtk, defender: minFloorDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(minFloorState.expected, 1);
  const minFloorDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: minFloorState, attacker: minFloorAtk, defender: minFloorDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(minFloorDiags.some((d) => d.id === "def-floor-min"));
  for (const id of ["reduce-overcap", "dmgreduce-overcap", "pathdef-overcap", "pathresist-overcap", "lastresist-overcap"]) {
    assert.ok(!minFloorDiags.some((d) => d.id === id), `def-floor-min must suppress ${id}`);
  }

  // 6. Legacy-term & forbidden token hygiene scan on engine.js and s2-data.json
  for (const bad of ["白沐", "baimu", "500 评分", "抖音白沐", "ocrRef"]) {
    assert.ok(!engineSrc.toLowerCase().includes(bad.toLowerCase()), `engine.js must not contain '${bad}'`);
    assert.ok(!dataSrc.toLowerCase().includes(bad.toLowerCase()), `s2-data.json must not contain '${bad}'`);
  }
  for (const oldTerm of ["压穿", "爆伤", "抗爆伤"]) {
    assert.ok(!dataSrc.includes(oldTerm), `s2-data.json must not contain '${oldTerm}'`);
    assert.ok(!overDiags.flatMap((d) => [d.title, d.detail]).join("\n").includes(oldTerm), `diagnostics must not contain '${oldTerm}'`);
  }
  for (const jargon of ["Shapley", "夏普利", "合作博弈", "Jensen", "琴生"]) {
    const diagText = overDiags.flatMap((d) => [d.title, d.detail]).join("\n");
    assert.ok(!diagText.includes(jargon), `diagnostics must not contain academic jargon '${jargon}'`);
  }
});

test("Track 3 Shapley swap attribution: axioms, floorVal, reconciliation, lockstep parity, perf & fallback", async () => {
  const data = await loadData();
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const pveDef = { combatLv: dg.combatLv, def: dg.def, block: dg.block, antiCrit: dg.antiCrit, critDmgRed: dg.critDmgRed, armor: dg.armor, skResist: dg.skResist, monsterCut: dg.monsterCut };

  // 1. Additivity / Efficiency across PVE offense (8+ stats), PVP offense (16 dims), PVP defense (ehp & equal_hp)
  const pveAfter = { ...data.pveSample, atk: 15800, pd: 7100, ignorePct: 22, armorBreak: 1050, pen: 5100, crit: 3200, critDmg: 180, skEnh: 2100, deep: 10 };
  const pveRes = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: data.pveSample, afterPanel: pveAfter, opponent: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(pveRes.valid, true);
  assert.equal(pveRes.method, "exact");
  assert.equal(pveRes.changedCount, 9);
  assert.ok(Math.abs(pveRes.parts.reduce((s, p) => s + p.contributionPct, 0) - pveRes.netPct) < 1e-9);
  assert.ok(Math.abs((pveRes.standaloneSumPct + pveRes.interactionTotalPct) - pveRes.netPct) < 1e-9);
  assert.equal(pveRes.parts.reduce((s, p) => s + p.displayUnits, 0), pveRes.netDisplayUnits);

  // 2. Symmetry: deep 0->10 and up 0->10 (PVE, reduce=0, lastDmg=0)
  const symBase = { ...data.pveSample, deep: 0, up: 0, lastDmg: 0 };
  const symAfter = { ...symBase, deep: 10, up: 10 };
  const symRes = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: symBase, afterPanel: symAfter, opponent: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  const pDeep = symRes.parts.find((p) => p.key === "deep");
  const pUp = symRes.parts.find((p) => p.key === "up");
  assert.ok(Math.abs(pDeep.contributionPct - pUp.contributionPct) < 1e-12);

  // 3. Dummy-stat = 0 (capped pd, divinity plateau 89->150, mode-irrelevant stats)
  const dummyBase = { ...data.pveSample, pd: 9000, divinity: 89, pathAtk: 100, pathSup: 5 };
  const dummyAfter = { ...dummyBase, pd: 9600, divinity: 150, pathAtk: 900, pathSup: 20 };
  const dummyRes = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: dummyBase, afterPanel: dummyAfter, opponent: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(dummyRes.isZeroImpact, true);
  assert.equal(dummyRes.verdict, "tie");
  const pdPart = dummyRes.parts.find((p) => p.key === "pd");
  assert.equal(pdPart.contributionPct, 0);
  assert.equal(pdPart.displayUnits, 0);
  assert.equal(pdPart.displayPct, "0.00%");
  assert.equal(pdPart.isZeroImpact, true);
  assert.ok(dummyRes.excludedZeroEffect.some((e) => e.key === "divinity" && e.reason === "same_combat_lv"));
  assert.ok(dummyRes.excludedZeroEffect.some((e) => e.key === "pathAtk" && e.reason === "mode_irrelevant"));
  assert.ok(dummyRes.excludedZeroEffect.some((e) => e.key === "pathSup" && e.reason === "mode_irrelevant"));

  // 4. Cap-crossing asymmetry (pd: 7500->6000, ignorePct: 10->28) & compareSwap order-independent fields
  const capBase = { ...data.pveSample, pd: 7500, ignorePct: 10 };
  const capSwapSingle = E.compareSwap({ side: "offense", mode: "pve", removeOpt: { statKey: "pd", amount: 1500 }, addOpt: { statKey: "ignorePct", amount: 18 }, attacker: capBase, defender: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs((capSwapSingle.shapleyRemovePct + capSwapSingle.shapleyAddPct) - capSwapSingle.netPct) < 1e-9);
  assert.ok(Math.abs((capSwapSingle.removePct + capSwapSingle.addPct) - capSwapSingle.netPct) > 0.1, "sequential sum must differ from exact netPct");
  assert.ok(Math.abs(capSwapSingle.interactionPct) > 0.01);

  const capPanel = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: capBase, afterPanel: { ...capBase, pd: 6000, ignorePct: 28 }, opponent: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(capPanel.parts.find((p) => p.key === "pd").contributionPct - capSwapSingle.shapleyRemovePct) < 1e-9);
  assert.ok(Math.abs(capPanel.parts.find((p) => p.key === "ignorePct").contributionPct - capSwapSingle.shapleyAddPct) < 1e-9);
  assert.ok(Math.abs((capPanel.standaloneSumPct + capPanel.interactionTotalPct) - capPanel.netPct) < 1e-9);

  // 5. Defense maxHp + def + dmgReduce across all 3 hpMode cases
  const oppBurst = data.pvpDefensePresets[0].stats;
  const defAfter = { ...data.pvpDefenseSample, maxHp: 60000, def: 7000, dmgReduce: 22 };
  const ehpRes = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: data.pvpDefenseSample, afterPanel: defAfter, opponent: oppBurst, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(ehpRes.hpMode, "ehp");
  assert.equal(ehpRes.hpMismatch, false);
  const expectedEhpNet = ((60000 / ehpRes.afterExpected) / (53000 / ehpRes.baseExpected) - 1) * 100;
  assert.ok(Math.abs(ehpRes.netPct - expectedEhpNet) < 1e-9);
  assert.ok(Math.abs(ehpRes.parts.reduce((s, p) => s + p.contributionPct, 0) - ehpRes.netPct) < 1e-9);
  assert.ok(ehpRes.parts.find((p) => p.key === "maxHp").contributionPct > 0);
  assert.ok(ehpRes.interactionTotalPct > 0, "maxHp multiplies with mitigation -> positive synergy");

  const eqRes = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: { ...data.pvpDefenseSample, maxHp: 0 }, afterPanel: { ...defAfter, maxHp: 0 }, opponent: oppBurst, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(eqRes.hpMode, "equal_hp");
  assert.ok(!eqRes.parts.some((p) => p.key === "maxHp"));
  assert.ok(Math.abs(eqRes.netPct - (eqRes.baseExpected / eqRes.afterExpected - 1) * 100) < 1e-9);
  assert.ok(Math.abs(eqRes.parts.reduce((s, p) => s + p.contributionPct, 0) - eqRes.netPct) < 1e-9);

  const partBefore = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: data.pvpDefenseSample, afterPanel: { ...defAfter, maxHp: 0 }, opponent: oppBurst, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(partBefore.hpMode, "partial_hp_fallback");
  assert.equal(partBefore.hpMismatch, true);
  assert.equal(partBefore.hpFallbackReason, "only_before");
  assert.ok(!partBefore.parts.some((p) => p.key === "maxHp"));
  assert.ok(partBefore.excludedZeroEffect.some((e) => e.key === "maxHp" && e.reason === "partial_hp"));

  const partAfter = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: { ...data.pvpDefenseSample, maxHp: 0 }, afterPanel: defAfter, opponent: oppBurst, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(partAfter.hpMode, "partial_hp_fallback");
  assert.equal(partAfter.hpMismatch, true);
  assert.equal(partAfter.hpFallbackReason, "only_after");

  // 6. floorVal clamping (offense -> floorVal; defense -> floorVal=1 and floorVal>1)
  const flAtkB = { atk: 2000, skEnh: 500, lastDmg: 20, skillLv: 1, divinity: 37 };
  const flAtkA = { atk: 2000, skEnh: 500, lastDmg: 40, skillLv: 1, divinity: 37 };
  const flDef = { def: 50000, dmgReduce: 95, lastResist: 5000, divinity: 37 };
  const flOffRes = E.comparePanelSwap({ side: "offense", mode: "pvp", beforePanel: flAtkB, afterPanel: flAtkA, opponent: flDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(flOffRes.baseExpected, flOffRes.afterExpected);
  assert.equal(flOffRes.parts.find((p) => p.key === "lastDmg").contributionPct, 0);

  const flDef1 = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: { def: 1000, lastResist: 0, maxHp: 10000, divinity: 37 }, afterPanel: { def: 1000, lastResist: 99999, maxHp: 10000, divinity: 37 }, opponent: { atk: 500, skillLv: 1, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(flDef1.afterExpected, 1);
  assert.ok(Number.isFinite(flDef1.afterValue));
  assert.ok(Math.abs(flDef1.parts.reduce((s, p) => s + p.contributionPct, 0) - flDef1.netPct) < 1e-9);

  const flDefGt1 = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: { def: 5000, armor: 1000, skResist: 1000, dmgReduce: 100, lastResist: 0, divinity: 37 }, afterPanel: { def: 8000, armor: 1500, skResist: 1500, dmgReduce: 100, lastResist: 500, divinity: 37 }, opponent: { atk: 20000, skillLv: 70, divinity: 37 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(flDefGt1.baseExpected > 1 && flDefGt1.afterExpected > 1);
  assert.ok(flDefGt1.parts.find((p) => p.key === "def").contributionPct > 0);
  assert.equal(flDefGt1.parts.find((p) => p.key === "lastResist").contributionPct, 0);

  // 7. Largest-remainder signed reconciliation (3-way split, canceling swap, all-dummy, zero "-0.00%")
  const rec3 = E.reconcileSignedDisplay([1 / 3, 1 / 3, 1 / 3], 1, 2);
  assert.equal(rec3.units.reduce((a, b) => a + b, 0), rec3.targetUnits);
  const recCancel = E.reconcileSignedDisplay([5.0, -4.996, 0], 0.004, 2);
  assert.equal(recCancel.units[2], 0, "dummy stat must stay locked at 0");
  assert.equal(recCancel.units.reduce((a, b) => a + b, 0), recCancel.targetUnits);
  assert.ok(recCancel.texts.every((t) => t !== "-0.00%"));
  const recEmpty = E.reconcileSignedDisplay([0, 0, 0], 0, 2);
  assert.deepEqual(recEmpty.units, [0, 0, 0]);
  assert.deepEqual(recEmpty.texts, ["0.00%", "0.00%", "0.00%"]);

  // 8. Lockstep parity across all 8 dungeons + 3 PVP offense + 3 PVP defense presets
  for (const d of data.dungeons) {
    const opp = { combatLv: d.combatLv, def: d.def, block: d.block, antiCrit: d.antiCrit, critDmgRed: d.critDmgRed, armor: d.armor, skResist: d.skResist, monsterCut: d.monsterCut };
    const r = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: data.pveSample, afterPanel: { ...data.pveSample, atk: 15500 }, opponent: opp, pathwayMul: 1.05, combatTable: data.combat });
    const e0 = E.evalCombat({ mode: "pve", attacker: data.pveSample, defender: opp, pathwayMul: 1.05, combatTable: data.combat }).expected;
    const e1 = E.evalCombat({ mode: "pve", attacker: { ...data.pveSample, atk: 15500 }, defender: opp, pathwayMul: 1.05, combatTable: data.combat }).expected;
    assert.ok(Math.abs(r.baseExpected - e0) < 1e-9 && Math.abs(r.afterExpected - e1) < 1e-9);
  }
  for (const pr of data.pvpOffensePresets) {
    const r = E.comparePanelSwap({ side: "offense", mode: "pvp", beforePanel: data.pvpOffenseSample, afterPanel: { ...data.pvpOffenseSample, pd: 4800 }, opponent: pr.stats, pathwayMul: 1.05, combatTable: data.combat });
    const e0 = E.evalCombat({ mode: "pvp", attacker: data.pvpOffenseSample, defender: pr.stats, pathwayMul: 1.05, combatTable: data.combat }).expected;
    const e1 = E.evalCombat({ mode: "pvp", attacker: { ...data.pvpOffenseSample, pd: 4800 }, defender: pr.stats, pathwayMul: 1.05, combatTable: data.combat }).expected;
    assert.ok(Math.abs(r.baseExpected - e0) < 1e-9 && Math.abs(r.afterExpected - e1) < 1e-9);
  }
  for (const pr of data.pvpDefensePresets) {
    const r = E.comparePanelSwap({ side: "defense", mode: "pvp", beforePanel: data.pvpDefenseSample, afterPanel: { ...data.pvpDefenseSample, def: 6800 }, opponent: pr.stats, pathwayMul: 1.05, combatTable: data.combat });
    const e0 = E.evalCombat({ mode: "pvp", attacker: pr.stats, defender: data.pvpDefenseSample, pathwayMul: 1.05, combatTable: data.combat }).expected;
    const e1 = E.evalCombat({ mode: "pvp", attacker: pr.stats, defender: { ...data.pvpDefenseSample, def: 6800 }, pathwayMul: 1.05, combatTable: data.combat }).expected;
    assert.ok(Math.abs(r.baseExpected - e0) < 1e-9 && Math.abs(r.afterExpected - e1) < 1e-9);
  }

  // 9. Performance n=13 (<50ms CI guard) & n=16 deterministic sampled fallback
  const n13After = { atk: 16200, pd: 8500, ignorePct: 24, armorBreak: 1050, pen: 5100, crit: 3250, critDmg: 178, skEnh: 2100, deep: 12, up: 8, monsterSpec: 600, monsterSup: 5, lastDmg: 240, divinity: 80 };
  const t0 = performance.now();
  const r13 = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: data.pveSample, afterPanel: n13After, opponent: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  const dt13 = performance.now() - t0;
  assert.equal(r13.method, "exact");
  assert.equal(r13.evalCount, 8192);
  assert.ok(dt13 < 50, `Expected n=13 < 50ms (target <20ms), got ${dt13.toFixed(2)}ms`);

  const n16Base = { ...data.pvpOffenseSample, divinity: 35, skillLv: 68 };
  const n16After = { atk: 13200, pd: 5100, ignorePct: 40, armorBreak: 1350, pen: 4400, crit: 3900, critDmg: 178, skEnh: 1900, deep: 26, up: 6, pathAtk: 5300, pathSup: 16, lastDmg: 210, divinity: 40, skillLv: 72 };
  const s1 = E.comparePanelSwap({ side: "offense", mode: "pvp", beforePanel: n16Base, afterPanel: n16After, opponent: data.pvpOffensePresets[1].stats, pathwayMul: 0.983, beforePathwayMul: 1.05, combatTable: data.combat });
  const s2 = E.comparePanelSwap({ side: "offense", mode: "pvp", beforePanel: n16Base, afterPanel: n16After, opponent: data.pvpOffensePresets[1].stats, pathwayMul: 0.983, beforePathwayMul: 1.05, combatTable: data.combat });
  assert.equal(s1.changedCount, 16);
  assert.equal(s1.method, "sampled");
  assert.equal(s1.samplePermutations, 1024);
  assert.deepEqual(s1.parts, s2.parts);
  assert.ok(Math.abs(s1.parts.reduce((s, p) => s + p.contributionPct, 0) - s1.netPct) < 1e-9);
  assert.equal(s1.parts.reduce((s, p) => s + p.displayUnits, 0), s1.netDisplayUnits);

  // 10. environmentMode ("include" vs "fixedAfter"), PVE unset divinity (beforeVal: null), and noop
  const envBase = { ...data.pveSample, atk: 14000, divinity: null };
  const envAfter = { ...data.pveSample, atk: 15000, divinity: 37 };
  const envInc = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: envBase, afterPanel: envAfter, opponent: pveDef, pathwayMul: 0.983, beforePathwayMul: 1.05, combatTable: data.combat, environmentMode: "include" });
  const divPart = envInc.parts.find((p) => p.key === "divinity");
  assert.ok(divPart && divPart.isMeta && divPart.beforeVal === null && divPart.afterVal === 37 && divPart.deltaVal === null);
  assert.equal(divPart.beforeCombatLv, pveDef.combatLv);
  assert.ok(envInc.parts.some((p) => p.key === "pathway" && p.isMeta));

  const envFix = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: envBase, afterPanel: envAfter, opponent: pveDef, pathwayMul: 0.983, beforePathwayMul: 1.05, combatTable: data.combat, environmentMode: "fixedAfter" });
  assert.ok(!envFix.parts.some((p) => p.key === "divinity"));
  assert.ok(!envFix.parts.some((p) => p.key === "pathway"));
  assert.equal(envFix.changedCount, 1);

  const noopRes = E.comparePanelSwap({ side: "offense", mode: "pve", beforePanel: data.pveSample, afterPanel: { ...data.pveSample }, opponent: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(noopRes.method, "noop");
  assert.equal(noopRes.changedCount, 0);
  assert.equal(noopRes.verdict, "tie");
  assert.deepEqual(noopRes.parts, []);

  // 11. Zero legacy wording / academic jargon in comparePanelSwap serialized output
  const serialized = JSON.stringify({
    netDisplayPct: envInc.netDisplayPct,
    reason: envInc.reason,
    hpFallbackReason: partBefore.hpFallbackReason,
    excluded: dummyRes.excludedZeroEffect.map((e) => e.reason),
    texts: envInc.parts.map((p) => p.displayPct),
  });
  for (const banned of ["压穿", "爆伤", "抗爆伤", "Shapley", "夏普利", "合作博弈", "Jensen", "琴生"]) {
    assert.ok(!serialized.includes(banned), `comparePanelSwap output must not contain '${banned}'`);
  }
});

test("divinity scaling curve, opponent scaling, and XMat roll rankings", async () => {
  const data = await loadData();
  assert.equal(data.pvpAnchorDivinity, 41);
  assert.equal(data.pvpGrowthFactor, 0.3219);
  assert.equal(E.PVP_ANCHOR_DIVINITY, 41);
  assert.deepEqual(data.pvpOffensePresets.map((p) => p.id), ["squishy", "balanced", "tank"]);
  assert.deepEqual(data.pvpDefensePresets.map((p) => p.id), ["burst-demoness", "balanced-dps", "high-pierce-melee"]);

  // Identity at anchor 41 and exact monotonic curve 35 -> 41 -> 50 -> 80 -> 90 == 150
  assert.equal(E.getDivinityScaleRatio(41, data), 1);
  const r0 = E.getDivinityScaleRatio(0, data);
  const r35 = E.getDivinityScaleRatio(35, data);
  const r41 = E.getDivinityScaleRatio(41, data);
  const r50 = E.getDivinityScaleRatio(50, data);
  const r51 = E.getDivinityScaleRatio(51, data);
  const r80 = E.getDivinityScaleRatio(80, data);
  const r90 = E.getDivinityScaleRatio(90, data);
  const r150 = E.getDivinityScaleRatio(150, data);
  const r200 = E.getDivinityScaleRatio(200, data);
  assert.ok(r0 < r35 && r35 < r41 && r41 < r50 && r50 === r51 && r51 < r80 && r80 < r90);
  assert.equal(r90, r150);
  assert.equal(r150, r200);
  assert.ok(Math.abs(r50 - 1.0334) < 1e-4);
  assert.ok(Math.abs(r80 - 1.1599) < 1e-4);

  // Opponent scaling keeps identity at base divinity & preserves flat fields
  const bal = data.pvpOffensePresets.find((p) => p.id === "balanced").stats;
  const same = E.scaleOpponentStatsForDivinity(bal, 41, data);
  assert.deepEqual(same, bal);
  assert.notEqual(same, bal);
  assert.deepEqual(E.scaleOpponentStatsForDivinity(bal, "", data), bal);
  assert.deepEqual(E.scaleOpponentStatsForDivinity(bal, null, data), bal);

  const s35 = E.scaleOpponentStatsForDivinity(bal, 35, data);
  const s50 = E.scaleOpponentStatsForDivinity(bal, 50, data);
  const s80 = E.scaleOpponentStatsForDivinity(bal, 80, data);
  const s90 = E.scaleOpponentStatsForDivinity(bal, 90, data);
  const s150 = E.scaleOpponentStatsForDivinity(bal, 150, data);
  assert.ok(s35.def < bal.def && bal.def < s50.def && s50.def < s80.def && s80.def < s90.def);
  assert.equal(s90.def, s150.def);
  assert.equal(s80.critDmgRed, bal.critDmgRed);
  assert.equal(s80.lastResist, bal.lastResist);
  assert.equal(s80.divinity, 80);

  // Offense attacker scaling preserves flat reference stats and clamps dmgReduce
  const oppAtk = data.pvpDefensePresets[0].stats;
  const a80 = E.scaleOpponentStatsForDivinity(oppAtk, 80, data);
  assert.ok(a80.atk > oppAtk.atk && a80.pathAtk > oppAtk.pathAtk);
  assert.equal(a80.critDmg, oppAtk.critDmg);
  assert.equal(a80.lastDmg, oppAtk.lastDmg);
  assert.equal(a80.skillLv, oppAtk.skillLv);

  // XMat roll rankings at 50% / 75% / 100%, never emitting non-rollable sup/resist stats
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const pveDef = { combatLv: dg.combatLv, def: dg.def, block: dg.block, antiCrit: dg.antiCrit, critDmgRed: dg.critDmgRed, armor: dg.armor, skResist: dg.skResist, monsterCut: dg.monsterCut };
  const forbiddenRollable = new Set(["monsterSup", "pathSup", "pathResist"]);
  for (const sat of [0.5, 0.75, 1]) {
    const pveOff = E.computeXmatRollGains({ side: "offense", mode: "pve", saturation: sat, attacker: data.pveSample, defender: pveDef, pathwayMul: 1.05, combatTable: data.combat, xmatAffixes: data.xmatAffixes });
    const pvpOff = E.computeXmatRollGains({ side: "offense", mode: "pvp", saturation: sat, attacker: data.pvpOffenseSample, defender: bal, pathwayMul: 1.05, combatTable: data.combat, xmatAffixes: data.xmatAffixes });
    const pvpDef = E.computeXmatRollGains({ side: "defense", mode: "pvp", saturation: sat, attacker: oppAtk, defender: data.pvpDefenseSample, pathwayMul: 1.05, combatTable: data.combat, maxHp: data.pvpDefenseSample.maxHp, xmatAffixes: data.xmatAffixes });

    assert.ok(pveOff.some((r) => r.statKey === "monsterSpec") && !pveOff.some((r) => r.statKey === "pathAtk"));
    assert.ok(pvpOff.some((r) => r.statKey === "pathAtk") && !pvpOff.some((r) => r.statKey === "monsterSpec"));
    assert.ok(pvpDef.some((r) => r.statKey === "pathDef"));
    for (const list of [pveOff, pvpOff, pvpDef]) {
      for (let i = 0; i < list.length; i += 1) {
        assert.ok(!forbiddenRollable.has(list[i].statKey), `XMat list must never include ${list[i].statKey}`);
        if (i > 0) assert.ok(list[i - 1].gainPct >= list[i].gainPct, "XMat list must be sorted desc");
      }
    }
    const atkRow = pveOff.find((r) => r.id === "x-atk");
    assert.equal(atkRow.amount, Math.round(712 * sat));
    const maxAtkRow = pveOff.find((r) => r.id === "x-atk-max");
    assert.equal(maxAtkRow.amount, Math.round(570 * sat));
    assert.equal(maxAtkRow.rawAmount, Math.round(1140 * sat));
  }

  // Defensive non-rollable safety guard even if caller injects sup/resist into custom pool
  const guarded = E.computeXmatRollGains({
    side: "offense",
    mode: "pvp",
    saturation: 1,
    attacker: data.pvpOffenseSample,
    defender: bal,
    pathwayMul: 1.05,
    combatTable: data.combat,
    xmatAffixes: { offense: [{ id: "bad", statKey: "pathSup", label: "x", maxVal: 10 }, { id: "ok", statKey: "atk", label: "atk", maxVal: 100 }] },
  });
  assert.deepEqual(guarded.map((r) => r.statKey), ["atk"]);
});

test("Spectator heal conversion model: exact coefficients, flat/scale crossover, direct hits, solver & XMat", async () => {
  const data = await loadData();
  const basePanel = {
    atk: 0,
    baseHealEnh: 0,
    directHealEnh: 2000,
    skEnh: 0,
    armorBreak: 0,
    pd: 0,
    ignorePct: 0,
    pen: 0,
    crit: 0,
    critDmg: 150,
    deep: 0,
    monsterSpec: 0,
    monsterSup: 0,
    pathAtk: 0,
    pathSup: 0,
    lastDmg: 0,
    ctrlAcc: 0,
    ctrlEnh: 0,
    skillLv: 53,
    healAmp: 0,
    targetRecvMod: 0,
    sceneHealMod: 0,
  };

  // Exact flat-branch conversion increments
  const expectedDeltas = [
    ["skEnh", 100, 33],
    ["pd", 100, 11],
    ["armorBreak", 100, 2],
    ["pen", 100, 6],
    ["crit", 100, 10],
    ["lastDmg", 100, 73],
    ["monsterSpec", 100, 6],
    ["pathAtk", 100, 6],
    ["ctrlAcc", 100, 98],
    ["ctrlEnh", 100, 22],
    ["ignorePct", 1, 4.05],
    ["critDmg", 1, 2.6132],
    ["deep", 1, 12.7],
    ["mainPower", 100, 39.71],
  ];
  for (const [key, delta, want] of expectedDeltas) {
    const res = E.testHealDelta(basePanel, key, delta, { convert: true, talent: false });
    assert.ok(Math.abs(res.deltaEnhanced - want) < 1e-9, `${key} +${delta}: got ${res.deltaEnhanced}, want ${want}`);
  }

  // Flat vs scale crossover
  const flatDom = E.evalHeal({ ...basePanel, baseHealEnh: 1000, deep: 10 }, { convert: true });
  assert.equal(flatDom.activeMethod, "flat");
  const scaleDom = E.evalHeal({ ...basePanel, baseHealEnh: 4000, deep: 20, pathSup: 15, ignorePct: 30, critDmg: 180 }, { convert: true });
  assert.equal(scaleDom.activeMethod, "scale");
  assert.ok(scaleDom.scale > scaleDom.flat);
  assert.equal(scaleDom.enhanced, scaleDom.scale);

  // Direct mode ignores conversion & applies talent +10% only to mind-control & psychotherapy
  const directBase = E.evalHeal(data.healSample, { convert: false, talent: false });
  const directTalent = E.evalHeal(data.healSample, { convert: false, talent: true });
  assert.equal(directBase.enhanced, data.healSample.directHealEnh);
  assert.equal(directBase.rows.length, 6);
  const mc0 = directBase.rows.find((r) => r.id === "mind-control");
  const mc1 = directTalent.rows.find((r) => r.id === "mind-control");
  const pt0 = directBase.rows.find((r) => r.id === "psychotherapy");
  const pt1 = directTalent.rows.find((r) => r.id === "psychotherapy");
  const mg0 = directBase.rows.find((r) => r.id === "mind-guide");
  const mg1 = directTalent.rows.find((r) => r.id === "mind-guide");
  assert.ok(mc1.total > mc0.total && mc1.bonus === 1.1);
  assert.ok(pt1.total > pt0.total && pt1.bonus === 1.1);
  assert.equal(mg1.total, mg0.total);
  assert.equal(mc0.hits.length, 7);
  assert.equal(directBase.rows.find((r) => r.id === "dream-analysis").hits.length, 8);
  assert.equal(directBase.rows.find((r) => r.id === "soothe").hits.length, 3);
  assert.equal(directBase.rows.find((r) => r.id === "fantasy-stance").hits.length, 4);

  // Exact binary-search solver targets
  assert.equal(E.solveHealTarget(basePanel, "skEnh", 100), 304);
  assert.equal(E.solveHealTarget(basePanel, "pd", 100), 910);
  assert.equal(E.solveHealTarget(basePanel, "deep", 100), 7.88);
  assert.equal(E.solveHealTarget(basePanel, "ignorePct", 1000), null); // exceeds cap 100%
  assert.equal(E.solveHealTarget(basePanel, "skEnh", 100, { convert: false }), null);

  // Conversion rows & XMat ranking
  const conv = E.computeHealConversionRows(data.healSample, { saturation: 1, xmatAffixes: data.xmatAffixes });
  assert.ok(conv.unitRows.find((r) => r.statKey === "monsterSup")?.nonRollable);
  assert.ok(conv.unitRows.find((r) => r.statKey === "pathSup")?.nonRollable);
  assert.ok(conv.unitRows.find((r) => r.statKey === "armorBreak")?.nonRollable);
  assert.ok(conv.unitRows.find((r) => r.statKey === "lastDmg")?.nonRollable);
  assert.ok(conv.xmatRows.length === data.xmatAffixes.heal.length);
  for (let i = 1; i < conv.xmatRows.length; i += 1) {
    assert.ok(conv.xmatRows[i - 1].actualGain >= conv.xmatRows[i].actualGain);
  }
  assert.ok(!conv.xmatRows.some((r) => ["monsterSup", "pathSup", "pathResist"].includes(r.statKey)));
});

test("Batch A live-2423112 alignment: PVP skillHurtMul, 0.30 baseline, floorVal, 0.05 compMul floor, default div 41 & heal 4/7+3/7 XMat", async () => {
  const data = await loadData();
  const atk = data.pvpOffenseSample;
  const dfd = data.pvpDefenseSample;

  // 1. PVP same-bracket skillHurtMul = max(0, 1 + (deep - dmgReduce)/100) & 0.30 baseline for demoness
  const pvpRes = E.evalCombat({ mode: "pvp", attacker: atk, defender: dfd, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(pvpRes.relMul * pvpRes.jobMul - 0.3) < 1e-12, `Expected 0.30 PVP baseline, got ${pvpRes.relMul * pvpRes.jobMul}`);
  assert.ok(Math.abs(pvpRes.skillHurtMul - (1 + (atk.deep - dfd.dmgReduce) / 100)) < 1e-12);
  assert.equal(pvpRes.dmgReduceCap, 100 + atk.deep);
  assert.ok(Math.abs(pvpRes.expected - 4439.072048) < 1e-4, `Expected live-client parity 4439.072, got ${pvpRes.expected}`);

  // Marginal gain checks: +5% deep = +4.8263% (+5 / 103.6), +5% dmgReduce = +5.0710% (103.6 / 98.6 - 1)
  const deepPlus = E.evalCombat({ mode: "pvp", attacker: { ...atk, deep: atk.deep + 5 }, defender: dfd, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs((deepPlus.expected / pvpRes.expected - 1) * 100 - (5 / 103.6) * 100) < 1e-6);
  const drPlus = E.evalCombat({ mode: "pvp", attacker: atk, defender: { ...dfd, dmgReduce: dfd.dmgReduce + 5 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs((pvpRes.expected / drPlus.expected - 1) * 100 - (103.6 / 98.6 - 1) * 100) < 1e-6);

  // analyzeStatRow shares skillHurtMul for both deep & dmgReduce
  const deepRow = E.analyzeStatRow({ side: "offense", mode: "pvp", statKey: "deep", unitDelta: 1, attacker: atk, defender: dfd, pathwayMul: 1.05, combatTable: data.combat, baseState: pvpRes });
  const drRow = E.analyzeStatRow({ side: "defense", mode: "pvp", statKey: "dmgReduce", unitDelta: 1, attacker: atk, defender: dfd, pathwayMul: 1.05, combatTable: data.combat, baseState: pvpRes });
  assert.ok(Math.abs(deepRow.mulBase - pvpRes.skillHurtMul) < 1e-12);
  assert.ok(Math.abs(drRow.mulBase - pvpRes.skillHurtMul) < 1e-12);

  // dmgReduce > 100% still lowers damage when attacker.deep > 0, caps at 100 + deep
  const dr110 = E.evalCombat({ mode: "pvp", attacker: atk, defender: { ...dfd, dmgReduce: 110 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.ok(Math.abs(dr110.skillHurtMul - 0.12) < 1e-12);
  const dr122 = E.evalCombat({ mode: "pvp", attacker: atk, defender: { ...dfd, dmgReduce: 122 }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(dr122.skillHurtMul, 0);

  // 2. floorVal uses raceDelta (0.7 PVE / 0.2 PVP) without pathwayMul
  const dg = data.dungeons.find((d) => d.id === "sanctum-2-150");
  const pveDef = { combatLv: dg.combatLv, def: dg.def, block: dg.block, antiCrit: dg.antiCrit, critDmgRed: dg.critDmgRed, armor: dg.armor, skResist: dg.skResist, monsterCut: dg.monsterCut };
  const pveD = E.evalCombat({ mode: "pve", attacker: data.pveSample, defender: pveDef, pathwayMul: 1.05, combatTable: data.combat });
  const pveM = E.evalCombat({ mode: "pve", attacker: data.pveSample, defender: pveDef, pathwayMul: 0.876, combatTable: data.combat });
  assert.ok(Math.abs(pveD.floorVal - 0.005 * pveD.x * 0.7) < 1e-9);
  assert.ok(Math.abs(pveD.floorVal - pveM.floorVal) < 1e-9, "floorVal must not depend on pathwayMul");
  assert.ok(Math.abs(pvpRes.floorVal - 0.005 * pvpRes.x * 0.2) < 1e-9);

  // 3. 12/23 hotfix compMul 0.05 floor & reduceCap = 95 + up & 5% floor diagnostic wording
  const hiRedAtk = { ...atk, up: 2, lastDmg: 165 };
  const hiRedDef = { ...dfd, reduce: 105, lastResist: 165 };
  const hiRedRes = E.evalCombat({ mode: "pvp", attacker: hiRedAtk, defender: hiRedDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(hiRedRes.compMul, 0.05);
  assert.equal(hiRedRes.reduceCap, 97);
  assert.ok(Math.abs(hiRedRes.expected - 243.905) < 0.01, `Expected hotfix 0.05 floor dmg ~243.91, got ${hiRedRes.expected}`);
  const hiRedDiags = E.buildDiagnostics({ side: "defense", mode: "pvp", state: hiRedRes, attacker: hiRedAtk, defender: hiRedDef, pathwayMul: 1.05, combatTable: data.combat });
  const redDiag = hiRedDiags.find((d) => d.id === "reduce-overcap");
  assert.ok(redDiag && redDiag.detail.includes("5% 保底"), `Expected 5% 保底 in reduce-overcap detail, got ${redDiag?.detail}`);

  // 4. Default divinity fallback = 41 (combatLv 50) in evalCombat & comparePanelSwap
  const defNull = E.evalCombat({ mode: "pvp", attacker: { ...atk, divinity: null }, defender: { ...dfd, divinity: null }, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(defNull.defenderCombat, data.combat[41]);
  assert.equal(defNull.attackerCombat, data.combat[41]);
  const swapDefNull = E.comparePanelSwap({
    side: "offense",
    mode: "pvp",
    beforePanel: { ...atk, divinity: null },
    afterPanel: { ...atk, deep: atk.deep + 5, divinity: null },
    opponent: { ...dfd, divinity: null },
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  assert.ok(Math.abs(swapDefNull.baseExpected - defNull.expected) < 1e-9);

  // 5. PVP pathAtk - pathDef / pathSup - pathResist signed behavior stays preserved
  const deficitAtk = { ...atk, pathAtk: 3500, pathSup: 8 };
  const tankDef = data.pvpOffensePresets.find((p) => p.id === "tank").stats;
  const defcRes = E.evalCombat({ mode: "pvp", attacker: deficitAtk, defender: tankDef, pathwayMul: 1.05, combatTable: data.combat });
  assert.equal(defcRes.u, 3500 - tankDef.pathDef);
  assert.ok(Math.abs(defcRes.supMul - (1 + (8 - tankDef.pathResist) / 100)) < 1e-12);

  // 6. comparePanelSwap fastEval lockstep parity with evalCombat under PVP deep/dmgReduce + 0.05 compMul floor
  const fastOffSwap = E.comparePanelSwap({
    side: "offense",
    mode: "pvp",
    beforePanel: hiRedAtk,
    afterPanel: { ...hiRedAtk, deep: hiRedAtk.deep + 10, up: 10, atk: hiRedAtk.atk + 500 },
    opponent: hiRedDef,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  const sumOff = fastOffSwap.parts.reduce((s, p) => s + p.contributionPct, 0);
  assert.ok(Math.abs(sumOff - fastOffSwap.netPct) < 1e-9);
  const fastDefSwap = E.comparePanelSwap({
    side: "defense",
    mode: "pvp",
    beforePanel: dfd,
    afterPanel: { ...dfd, dmgReduce: 110, reduce: 105, def: dfd.def + 600 },
    opponent: atk,
    pathwayMul: 1.05,
    combatTable: data.combat,
  });
  const sumDef = fastDefSwap.parts.reduce((s, p) => s + p.contributionPct, 0);
  assert.ok(Math.abs(sumDef - fastDefSwap.netPct) < 1e-9);

  // 7. Spectator heal XMat splits pathAtk into phys (4/7 = 229.1) and mag (3/7 = 171.9) with rawMax 401
  const conv100 = E.computeHealConversionRows(data.healSample, { saturation: 1, xmatAffixes: data.xmatAffixes });
  assert.ok(!conv100.xmatRows.some((r) => r.id === "xh-pathAtk"), "legacy xh-pathAtk should be replaced");
  const physRow = conv100.xmatRows.find((r) => r.id === "xh-pathAtk-phys");
  const magRow = conv100.xmatRows.find((r) => r.id === "xh-pathAtk-mag");
  const monRow = conv100.xmatRows.find((r) => r.id === "xh-monsterSpec");
  assert.ok(physRow && magRow && monRow);
  assert.equal(physRow.amount, 229.1);
  assert.equal(physRow.rawAmount, 401);
  assert.equal(magRow.amount, 171.9);
  assert.equal(magRow.rawAmount, 401);
  assert.ok(monRow.actualGain > physRow.actualGain && physRow.actualGain > magRow.actualGain);
  assert.ok(Math.abs(physRow.flatGain / monRow.flatGain - 229.1 / 401) < 1e-9);
  assert.ok(Math.abs(magRow.flatGain / monRow.flatGain - 171.9 / 401) < 1e-9);

  const conv50 = E.computeHealConversionRows(data.healSample, { saturation: 0.5, xmatAffixes: data.xmatAffixes });
  assert.equal(conv50.xmatRows.find((r) => r.id === "xh-pathAtk-phys").amount, 114.6);
  assert.equal(conv50.xmatRows.find((r) => r.id === "xh-pathAtk-phys").rawAmount, 201);
  assert.equal(conv50.xmatRows.find((r) => r.id === "xh-pathAtk-mag").amount, 85.9);
  assert.equal(conv50.xmatRows.find((r) => r.id === "xh-pathAtk-mag").rawAmount, 201);
});
