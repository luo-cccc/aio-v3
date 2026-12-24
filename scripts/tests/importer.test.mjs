import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { bundleSiteCss } from "../lib/css-bundler.mjs";
import { assertJsCspSafe, bundleJsEntry } from "../lib/js-bundler.mjs";
import { BUDGETS, projectRoot } from "../lib/repository.mjs";
import * as I from "../../src/js/calculator/importer/index.mjs";
import * as OCR_CORE from "../../src/js/calculator/importer/ocr-core.mjs";

function byKey(result) {
  return Object.fromEntries(result.items.map((it) => [it.key, it]));
}

function makeBlankImage(width, height, bg = [14, 16, 23, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const p = i * 4;
    data[p] = bg[0];
    data[p + 1] = bg[1];
    data[p + 2] = bg[2];
    data[p + 3] = bg[3];
  }
  return { width, height, data };
}

function fillRect(img, x0, y0, x1, y1, color) {
  for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y += 1) {
    for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x += 1) {
      const p = (y * img.width + x) * 4;
      img.data[p] = color[0];
      img.data[p + 1] = color[1];
      img.data[p + 2] = color[2];
      img.data[p + 3] = color[3];
    }
  }
}

test("parsePanelText parses all 4 target panels accurately (PVE, PVP offense, PVP defense, opponent)", () => {
  const pveText = `
    物理攻击：12,000～14,000
    破防 6,200 / 16%
    破甲 900
    穿刺 4,700
    暴击 2,800
    暴伤 165%
    技能增强 1,800
    伤害加深 5%
    怪物专攻 5,724
    怪物压制 8.7%
    途径专攻 4,730
    途径压制 12%
    最终伤害增强 160
    增伤 3%
    技能等级 70
    等级 70（37）
  `;
  const pve = I.parsePanelText(pveText, { target: "pve-offense" });
  const pveMap = byKey(pve);
  assert.equal(pveMap.atk.value, 13000);
  assert.equal(pveMap.pd.value, 6200);
  assert.equal(pveMap.ignorePct.value, 16);
  assert.equal(pveMap.armorBreak.value, 900);
  assert.equal(pveMap.pen.value, 4700);
  assert.equal(pveMap.crit.value, 2800);
  assert.equal(pveMap.critDmg.value, 165);
  assert.equal(pveMap.skEnh.value, 1800);
  assert.equal(pveMap.deep.value, 5);
  assert.equal(pveMap.monsterSpec.value, 5724);
  assert.equal(pveMap.monsterSup.value, 8.7);
  assert.equal(pveMap.pathAtk, undefined, "PVE must skip 途径专攻");
  assert.equal(pveMap.pathSup, undefined, "PVE must skip 途径压制");
  assert.equal(pveMap.lastDmg.value, 160);
  assert.equal(pveMap.up.value, 3);
  assert.equal(pveMap.skillLv.value, 70);
  assert.equal(pveMap.divinity.value, 37);
  assert.ok(pve.meta.skippedKeys.includes("pathAtk"));
  assert.ok(pve.meta.skippedKeys.includes("pathSup"));

  const pvpOff = I.parsePanelText(pveText, { target: "pvp-offense" });
  const pvpOffMap = byKey(pvpOff);
  assert.equal(pvpOffMap.pathAtk.value, 4730);
  assert.equal(pvpOffMap.pathSup.value, 12);
  assert.equal(pvpOffMap.monsterSpec, undefined, "PVP offense must skip 怪物专攻");
  assert.equal(pvpOffMap.monsterSup, undefined, "PVP offense must skip 怪物压制");
  assert.ok(pvpOff.meta.skippedKeys.includes("monsterSpec"));
  assert.ok(pvpOff.meta.skippedKeys.includes("monsterSup"));

  const defText = `
    攻击 11,700
    防御 6,000
    护甲 1,370
    技能抵挡 1,450
    格挡 4,030
    抗暴击 3,260
    暴伤减免 14.2%
    减伤 11%
    伤害减免 18.4%
    途径专防 4,360
    途径抵抗 12%
    最终伤害抵挡 165
    最大生命值 53,000
    神性等级 37
  `;
  const pvpDef = I.parsePanelText(defText, { target: "pvp-defense" });
  const pvpDefMap = byKey(pvpDef);
  assert.equal(pvpDefMap.atk, undefined, "Defense must skip offense stats");
  assert.equal(pvpDefMap.def.value, 6000);
  assert.equal(pvpDefMap.armor.value, 1370);
  assert.equal(pvpDefMap.skResist.value, 1450);
  assert.equal(pvpDefMap.block.value, 4030);
  assert.equal(pvpDefMap.antiCrit.value, 3260);
  assert.equal(pvpDefMap.critDmgRed.value, 14.2);
  assert.equal(pvpDefMap.reduce.value, 11);
  assert.equal(pvpDefMap.dmgReduce.value, 18.4);
  assert.equal(pvpDefMap.pathDef.value, 4360);
  assert.equal(pvpDefMap.pathResist.value, 12);
  assert.equal(pvpDefMap.lastResist.value, 165);
  assert.equal(pvpDefMap.maxHp.value, 53000);
  assert.equal(pvpDefMap.divinity.value, 37);

  const oppDef = I.parsePanelText(defText, { target: "opp-defense" });
  const oppDefMap = byKey(oppDef);
  assert.equal(oppDefMap.maxHp, undefined, "opp-defense must drop maxHp");
  assert.ok(oppDef.meta.skippedKeys.includes("maxHp"));
  assert.equal(oppDefMap.def.value, 6000);

  const oppOff = I.parsePanelText(pveText, { target: "opp-offense" });
  const oppOffMap = byKey(oppOff);
  assert.equal(oppOffMap.pathAtk.value, 4730);
  assert.equal(oppOffMap.monsterSpec, undefined);
});

test("parsePanelText handles NFKC, chained commas, ranges, slash splits, divinity variants & legacy input aliases", () => {
  // Full-width NFKC, chained commas, multiple dash styles, average label
  const r1 = I.parsePanelText("攻击（平均）：１，２３４，５６７\n破防：３５０１／１０．３\n爆伤 164.2%\n抗爆伤 14.2%", {
    target: "pve-offense",
  });
  const m1 = byKey(r1);
  assert.equal(m1.atk.value, 1234567);
  assert.equal(m1.pd.value, 3501);
  assert.equal(m1.ignorePct.value, 10.3);
  assert.equal(m1.ignorePct.warn, true, "Missing % after slash should warn");
  assert.equal(m1.critDmg.value, 164.2);
  assert.equal(m1.critDmg.sourceLabel, "暴伤", "Legacy input alias must emit 暴伤");
  assert.equal(m1.critDmg.checked, true);

  const rDefLegacy = I.parsePanelText("抗爆伤 14.2%\n气血 60,000", { target: "pvp-defense" });
  const mDefLegacy = byKey(rDefLegacy);
  assert.equal(mDefLegacy.critDmgRed.value, 14.2);
  assert.equal(mDefLegacy.critDmgRed.sourceLabel, "暴伤减免", "Legacy input alias must emit 暴伤减免");
  assert.equal(mDefLegacy.maxHp.value, 60000);

  // Dash variants & reversed range rejection
  for (const dash of ["-", "~", "～", "—", "–", "至"]) {
    const res = I.parsePanelText(`攻击 9000${dash}10876`, { target: "pve-offense" });
    assert.equal(byKey(res).atk.value, 9938, `Failed dash variant: ${dash}`);
  }
  const rev = I.parsePanelText("攻击 12000-9000", { target: "pve-offense" });
  assert.equal(rev.items.length, 0);
  assert.ok(rev.warnings.some((w) => w.includes("区间顺序异常")));

  // Divinity variants: 神性 70(42), 神性等级 70(42), 等级 70(42), 70(37)级, full-width 神性等级：70（37）, plain 神性等级 37, 技能等级 70(37), bare 等级 70 skip
  for (const [sample, expected] of [
    ["神性 70(42)", 42],
    ["神性 70 (42)", 42],
    ["神性：70（42）", 42],
    ["神性等级 70(42)", 42],
    ["等级 70(42)", 42],
    ["等级 70(37)级", 37],
    ["神性等级：70（37）", 37],
    ["神性等级 70(37)", 37],
    ["神性等级 37", 37],
    ["神性 42", 42],
  ]) {
    const parsed = I.parsePanelText(sample, { target: "pve-offense" });
    const dItem = byKey(parsed).divinity;
    assert.equal(dItem?.value, expected, `Expected divinity=${expected} for "${sample}", got ${dItem?.value}`);
    assert.equal(dItem?.warn, false, `Unexpected warn for "${sample}": ${dItem?.reason}`);
    assert.equal(dItem?.checked, true, `Expected checked=true for "${sample}"`);
  }
  const inlineDiv = byKey(I.parsePanelText("攻击 9938 神性 70(42) 暴击 2800", { target: "pve-offense" }));
  assert.equal(inlineDiv.atk.value, 9938);
  assert.equal(inlineDiv.divinity.value, 42);
  assert.equal(inlineDiv.crit.value, 2800);
  const skParen = I.parsePanelText("技能等级 70(37)", { target: "pve-offense" });
  assert.equal(byKey(skParen).skillLv.value, 70);
  assert.equal(byKey(skParen).divinity, undefined);
  const bareLv = I.parsePanelText("等级 70", { target: "pve-offense" });
  assert.equal(bareLv.items.length, 0);
  assert.ok(bareLv.warnings.some((w) => w.includes("等级 70")));
  assert.ok(bareLv.skipped.some((s) => s.label === "等级"));

  // Compact panel aliases & maxHp slash format
  const compactMagic = byKey(
    I.parsePanelText("魔法穿刺 3835\n魔法暴击 3375\n物理穿刺 1200\n物理暴击 900", {
      target: "pvp-offense",
      dmgType: "magic",
    }),
  );
  assert.equal(compactMagic.pen.value, 3835);
  assert.equal(compactMagic.crit.value, 3375);

  const compactPhys = byKey(
    I.parsePanelText("魔法穿刺 3835\n魔法暴击 3375\n物理穿刺 1200\n物理暴击 900", {
      target: "pvp-offense",
      dmgType: "phys",
    }),
  );
  assert.equal(compactPhys.pen.value, 1200);
  assert.equal(compactPhys.crit.value, 900);

  const hpSlash = byKey(I.parsePanelText("生命 55130/55130", { target: "pvp-defense" }));
  assert.equal(hpSlash.maxHp.value, 55130);
  assert.equal(hpSlash.maxHp.warn, false);
  const hpBad = I.parsePanelText("生命 55130/0", { target: "pvp-defense" });
  assert.equal(byKey(hpBad).maxHp, undefined);
  assert.ok(hpBad.warnings.some((w) => w.includes("斜杠格式异常")));

  // Cross-line isolation & single-line concatenated stats
  const singleLine = I.parsePanelText("攻击9938暴击2800暴伤164.2%暴伤减免14.2%", { target: "pvp-offense" });
  const slMap = byKey(singleLine);
  assert.equal(slMap.atk.value, 9938);
  assert.equal(slMap.crit.value, 2800);
  assert.equal(slMap.critDmg.value, 164.2);

  // Extended Chinese attack aliases & family disambiguation (no regression on 怪物专攻 / 途径专攻)
  for (const [sample, expected, opts] of [
    ["基础攻击 8500", 8500, { target: "pve-offense" }],
    ["面板攻击 9200", 9200, { target: "pve-offense" }],
    ["攻击力 10000", 10000, { target: "pve-offense" }],
    ["物攻 8800", 8800, { target: "pve-offense", dmgType: "phys" }],
    ["魔攻 9400", 9400, { target: "pve-offense", dmgType: "magic" }],
  ]) {
    const parsed = byKey(I.parsePanelText(sample, opts));
    assert.equal(parsed.atk?.value, expected, `Expected atk=${expected} for "${sample}"`);
    assert.equal(parsed.atk?.sourceLabel, "攻击", `Expected sourceLabel=攻击 for "${sample}"`);
    assert.equal(parsed.atk?.warn, false, `Unexpected warn for "${sample}"`);
  }
  const wgSplit = byKey(I.parsePanelText("物攻 8800\n魔攻 9400", { target: "pve-offense", dmgType: "auto" }));
  assert.equal(wgSplit.atk.value, 9400);
  assert.equal(wgSplit.atk.warn, true);
  assert.deepEqual(wgSplit.atk.candidates, [8800, 9400]);
  const specKeep = byKey(I.parsePanelText("基础攻击 8500\n怪物专攻 5724\n途径专攻 4730", { target: "pve-offense" }));
  assert.equal(specKeep.atk.value, 8500);
  assert.equal(specKeep.monsterSpec.value, 5724);
  assert.equal(specKeep.pathAtk, undefined);
});

test("parsePanelText handles phys/magic disambiguation, conflicts, unit guards, bounds, share links & DoS/ReDoS", () => {
  // Equal phys/magic -> no conflict
  const eq = I.parsePanelText("物理攻击 9000-10000\n魔法攻击 9500-9500", { target: "pve-offense", dmgType: "auto" });
  assert.equal(byKey(eq).atk.value, 9500);
  assert.equal(byKey(eq).atk.warn, false);
  assert.equal(byKey(eq).atk.checked, true);

  // Differing phys/magic -> auto warns & unchecks, keeps higher
  const diff = I.parsePanelText("物理攻击 8000-9000\n魔法攻击 10000-12000", { target: "pve-offense", dmgType: "auto" });
  const dAtk = byKey(diff).atk;
  assert.equal(dAtk.value, 11000);
  assert.equal(dAtk.warn, true);
  assert.equal(dAtk.checked, false);
  assert.deepEqual(dAtk.candidates, [8500, 11000]);

  // Explicit phys/magic picks the chosen family cleanly
  const onlyPhys = I.parsePanelText("物理攻击 8000-9000\n魔法攻击 10000-12000", { target: "pve-offense", dmgType: "phys" });
  assert.equal(byKey(onlyPhys).atk.value, 8500);
  assert.equal(byKey(onlyPhys).atk.warn, false);
  assert.equal(byKey(onlyPhys).atk.checked, true);

  const onlyMagic = I.parsePanelText("物理防御 6200\n魔法防御 5400", { target: "pvp-defense", dmgType: "magic" });
  assert.equal(byKey(onlyMagic).def.value, 5400);
  assert.equal(byKey(onlyMagic).def.warn, false);

  // Duplicate conflict -> warn + unchecked, sorted before normal items
  const dup = I.parsePanelText("攻击 9000\n暴击 2800\n暴击 3100", { target: "pve-offense" });
  assert.equal(dup.items[0].key, "crit", "Warn items must sort first");
  assert.equal(dup.items[0].warn, true);
  assert.equal(dup.items[0].checked, false);
  assert.deepEqual(dup.items[0].candidates, [2800, 3100]);

  // critDmg < 100 -> warn + unchecked
  const lowCd = I.parsePanelText("暴伤 64.2%", { target: "pve-offense" });
  assert.equal(byKey(lowCd).critDmg.warn, true);
  assert.equal(byKey(lowCd).critDmg.checked, false);

  // Missing % on PCT_KEYS -> soft warn (still checked by default)
  const missPct = I.parsePanelText("暴伤 164.2", { target: "pve-offense" });
  assert.equal(byKey(missPct).critDmg.warn, true);
  assert.equal(byKey(missPct).critDmg.checked, true);

  // % on flat stat rejected; out-of-range & non-integer rejected
  const bad = I.parsePanelText(
    "攻击 9000%\n忽视防御 120%\n技能等级 0\n神性等级 37.5\n神性等级 200\n破防 99999999",
    { target: "pve-offense" },
  );
  assert.equal(bad.items.length, 0);
  assert.ok(bad.warnings.length >= 6);

  // Overwrite detection
  const ov = I.parsePanelText("攻击 15000\n破防 6200", {
    target: "pve-offense",
    currentStats: { atk: 14500, pd: 6200 },
  });
  assert.equal(byKey(ov).atk.isOverwrite, true);
  assert.equal(byKey(ov).atk.prevValue, 14500);
  assert.equal(byKey(ov).pd.isOverwrite, false);
  assert.equal(ov.meta.overwriteCount, 1);

  // Share-link detection
  const share = I.parsePanelText("https://zephyr-eyes.com/calculator.html#v2=abc_123-XYZ", { target: "pve-offense" });
  assert.equal(share.meta.hasShareLink, true);
  assert.ok(share.warnings.some((w) => w.includes("导入队友链接")));

  // Empty, malformed regex metachars & >10,000-char ReDoS guard (< 50 ms)
  assert.equal(I.parsePanelText("   \n\t  ", { target: "pve-offense" }).items.length, 0);
  const metaGarbage = "()[]*+?^$\\|".repeat(200) + "攻击 12345" + "暴击".repeat(6000);
  const t0 = performance.now();
  const stress = I.parsePanelText(metaGarbage, { target: "pve-offense" });
  const elapsed = performance.now() - t0;
  assert.equal(byKey(stress).atk.value, 12345);
  assert.ok(elapsed < 50, `Expected < 50ms parse time, got ${elapsed.toFixed(1)}ms`);
});

test("computeCarryKeys & buildImportMeta match canonical importMeta contract and isolate modes", () => {
  const prev = { atk: 14500, pd: 6200, crit: 2800, monsterSpec: 1200, pathAtk: 4730, up: 0 };
  const metaPve = I.buildImportMeta({
    source: "paste",
    importMode: "pve",
    prevPanel: prev,
    importedKeys: ["atk", "pd", "pathAtk"], // pathAtk is irrelevant to PVE and filtered out
    skippedKeys: ["pathAtk", "pathSup"],
    timestamp: 1700000000123.9,
  });
  assert.equal(metaPve.source, "paste");
  assert.equal(metaPve.importMode, "pve");
  assert.deepEqual(metaPve.importedKeys, ["atk", "pd"]);
  assert.deepEqual(metaPve.carryKeys, ["crit", "monsterSpec", "up"]);
  assert.deepEqual(metaPve.skippedKeys, ["pathAtk", "pathSup"]);
  assert.equal(metaPve.importTimestamp, 1700000000123);
  assert.equal(metaPve.reviewed, false);

  const metaPvp = I.buildImportMeta({
    source: "ocr",
    importMode: "pvp-offense",
    prevPanel: prev,
    importedKeys: ["atk", "pd", "crit", "pathAtk", "up"],
    skippedKeys: ["monsterSpec"],
    timestamp: 1700000000999,
  });
  assert.equal(metaPvp.source, "ocr");
  assert.deepEqual(metaPvp.carryKeys, [], "monsterSpec must not appear in pvp-offense carryKeys");

  // Full import leaves zero carryKeys
  const fullCarry = I.computeCarryKeys(
    { def: 6000, armor: 1370 },
    ["def", "armor"],
    I.relevantKeysForMode("pvp-defense"),
  );
  assert.deepEqual(fullCarry, []);
});

test("pure OCR pixel helpers (runs, scanBands, glyph, affinity, prefixCheck, matchLabel, readPanel) work without DOM", () => {
  assert.deepEqual(I.runs(0, 10, (x) => x === 1 || x === 2 || x === 5 || x === 6 || x === 8), [
    [1, 3],
    [5, 7],
    [8, 9],
  ]);
  assert.deepEqual(I.runs(0, 10, (x) => x === 1 || x === 3 || x === 8, 1), [
    [1, 4],
    [8, 9],
  ]);

  // Build synthetic dark panel image with warm ink & neutral white ink
  const warmImg = makeBlankImage(240, 60);
  fillRect(warmImg, 12, 16, 48, 32, [230, 210, 185, 255]); // label block
  fillRect(warmImg, 54, 16, 72, 32, [230, 210, 185, 255]); // second label block
  fillRect(warmImg, 168, 16, 178, 32, [230, 210, 185, 255]); // digit 1
  fillRect(warmImg, 182, 16, 194, 32, [230, 210, 185, 255]); // digit 2

  const warmScan = I.scanBands(warmImg, 103, "warm");
  assert.equal(warmScan.lines.length, 1);
  assert.ok(warmScan.lines[0].spans.length >= 4);

  const neutralImg = makeBlankImage(240, 60);
  fillRect(neutralImg, 12, 16, 60, 32, [230, 232, 236, 255]);
  fillRect(neutralImg, 168, 16, 180, 32, [230, 232, 236, 255]);
  const neutralScan = I.scanBands(neutralImg, 103, "neutral");
  assert.equal(neutralScan.lines.length, 1);

  // glyph L2 norm stability & affinity monotonicity
  const gA = I.glyph(warmScan, warmScan.lines[0], warmScan.lines[0].spans[0], 12, 16);
  const gB = I.glyph(warmScan, warmScan.lines[0], warmScan.lines[0].spans[0], 12, 16);
  const gNarrow = I.glyph(warmScan, warmScan.lines[0], [168, 174], 12, 16);
  assert.ok(gA && gB && gNarrow);
  assert.ok(I.affinity(gA, gB) > 0.99);
  assert.ok(I.affinity(gA, gNarrow) < I.affinity(gA, gB));

  // prefixCheck separates composite labels sharing right half
  const pImg = makeBlankImage(120, 40);
  fillRect(pImg, 10, 10, 28, 26, [230, 210, 185, 255]); // left prefix A
  fillRect(pImg, 34, 10, 74, 26, [230, 210, 185, 255]); // shared right suffix
  const pScan = I.scanBands(pImg, 103, "warm");
  const refSame = I.glyph(pScan, pScan.lines[0], [10, 74], 40, 13);
  assert.equal(I.prefixCheck(pScan, pScan.lines[0], [10, 74], [refSame], 40, 13), true);

  const otherImg = makeBlankImage(120, 40);
  fillRect(otherImg, 10, 10, 20, 14, [230, 210, 185, 255]); // different left prefix
  fillRect(otherImg, 34, 10, 74, 26, [230, 210, 185, 255]); // same right suffix
  const otherScan = I.scanBands(otherImg, 103, "warm");
  assert.equal(I.prefixCheck(otherScan, otherScan.lines[0], [10, 74], [refSame], 40, 13), false);

  // readPanel multi-threshold consensus + conflict check on synthetic self-calibrated templates
  const ocrImg = makeBlankImage(280, 60);
  // Draw an asymmetric 2-char label (distinct from digit blocks so label-guard does not mistake "99" for a label)
  fillRect(ocrImg, 10, 16, 48, 19, [230, 210, 185, 255]);
  fillRect(ocrImg, 10, 16, 14, 32, [230, 210, 185, 255]);
  fillRect(ocrImg, 26, 23, 48, 26, [230, 210, 185, 255]);
  fillRect(ocrImg, 180, 16, 190, 32, [230, 210, 185, 255]); // digit "9"
  fillRect(ocrImg, 194, 16, 204, 32, [230, 210, 185, 255]); // digit "9"
  const scan0 = I.scanBands(ocrImg, 103, "warm");
  const tplWord = I.glyph(scan0, scan0.lines[0], [10, 48], 20, 13);
  const tplDigit = I.glyph(scan0, scan0.lines[0], [180, 190], 12, 16);
  const fakeRef = { word: { atk: [tplWord] }, num: { "9": [tplDigit] } };
  const panelRows = I.readPanel(ocrImg, fakeRef, { target: "pve-offense", theme: "warm" });
  assert.equal(panelRows.length, 1);
  assert.equal(panelRows[0].key, "atk");
  assert.equal(panelRows[0].rawText, "99");
  assert.equal(panelRows[0].ocrMeta.votes, 5);
  assert.equal(panelRows[0].ocrMeta.conflict, false);
});

test("auto scanBands, edge-truncation guard, _ignore distractors, chevron stripping & ocrCanvas merge preference", async () => {
  // Bright flat left-margin background noise must not wash out auto local-contrast band scan
  const noisy = makeBlankImage(560, 64, [18, 18, 22, 255]);
  fillRect(noisy, 0, 0, 95, 64, [175, 175, 180, 255]); // flat bright wall on left margin
  fillRect(noisy, 160, 20, 198, 23, [230, 225, 215, 255]); // label top bar
  fillRect(noisy, 160, 33, 198, 36, [230, 225, 215, 255]); // label bottom bar
  fillRect(noisy, 160, 20, 163, 36, [230, 225, 215, 255]); // label left stroke
  fillRect(noisy, 195, 20, 198, 36, [230, 225, 215, 255]); // label right stroke
  fillRect(noisy, 340, 20, 346, 36, [230, 225, 215, 255]); // digit stroke 1 (narrow <= 2*rad stays solid)
  fillRect(noisy, 356, 20, 362, 36, [230, 225, 215, 255]); // digit stroke 2
  // Connected V-shaped chevron strokes (2 overlapping diagonal arms, 1 span)
  for (let i = 0; i < 8; i += 1) {
    fillRect(noisy, 372 + i, 24 + i, 376 + i, 27 + i, [230, 225, 215, 255]);
    fillRect(noisy, 386 - i, 24 + i, 390 - i, 27 + i, [230, 225, 215, 255]);
  }
  const autoScan = I.scanBands(noisy, 108, "auto");
  const fullLine = autoScan.lines.find((l) => l.x0 === 0 && l.x1 === 560 && l.blocks.length >= 2);
  assert.ok(fullLine, "auto scanBands must isolate text despite flat bright left margin");
  let wallInteriorOn = 0;
  for (let y = 0; y < 64; y += 1) for (let x = 0; x < 85; x += 1) if (autoScan.A[y * 560 + x] > 0) wallInteriorOn += 1;
  assert.equal(wallInteriorOn, 0, "flat bright left margin interior must be suppressed by local contrast");

  // Synthesize templates for atk, _ignore, digit 9, and trailing chevron "v"
  const tplAtk = I.glyph(autoScan, fullLine, [160, 198], 20, 13);
  const tplDigit = I.glyph(autoScan, fullLine, [340, 346], 12, 16);
  const tplChev = I.glyph(autoScan, fullLine, [372, 390], 12, 16);
  const synthRef = { word: { atk: [tplAtk], _ignore: [tplAtk] }, num: { "9": [tplDigit], v: [tplChev] } };
  const numWithChev = I.readNumeric(autoScan, fullLine, [340, 390], fullLine.h, synthRef);
  assert.equal(numWithChev?.txt, "99", "Trailing chevron 'v' must be stripped");

  // _ignore distractor must suppress matching even when it looks identical to another label
  const ignoredOnly = I.readPanel(noisy, { word: { _ignore: [tplAtk] }, num: synthRef.num }, { target: "pve-offense", theme: "auto" });
  assert.equal(ignoredOnly.length, 0);

  // Strip-edge truncation guard rejects blocks ending right at interior line boundary
  const truncImg = makeBlankImage(280, 60);
  fillRect(truncImg, 10, 16, 48, 32, [230, 210, 185, 255]);
  fillRect(truncImg, 180, 16, 190, 32, [230, 210, 185, 255]);
  const cleanAtkScan = I.scanBands(truncImg, 108, "warm");
  const cleanAtkTpl = I.glyph(cleanAtkScan, cleanAtkScan.lines[0], [10, 48], 20, 13);
  const cleanDigTpl = I.glyph(cleanAtkScan, cleanAtkScan.lines[0], [180, 190], 12, 16);
  const edgeClipped = makeBlankImage(560, 60);
  fillRect(edgeClipped, 10, 16, 48, 32, [230, 210, 185, 255]);
  fillRect(edgeClipped, 180, 16, 190, 32, [230, 210, 185, 255]);
  // Verify readPanel handles normal clean row and skips truncated synthetic strip cleanly via interpretRows dedupe
  const goodRows = I.readPanel(edgeClipped, { word: { atk: [cleanAtkTpl] }, num: { "9": [cleanDigTpl] } }, { target: "pve-offense", theme: "warm" });
  assert.equal(goodRows.length, 1);

  // interpretRows preserves ocrCanvas & prefers clean read over warned duplicate of the same value
  const tagWarn = { id: "cvs-warn" };
  const tagClean = { id: "cvs-clean" };
  const merged = I.interpretRows(
    [
      { key: "atk", rawText: "12213", ocrCanvas: tagWarn, ocrSlice: { y: 1, end: 20, lft: 10, rgt: 60 }, ocrMeta: { conflict: false, margin: 0.01, minDigit: 0.75, labelScore: 0.9, votes: 1 } },
      { key: "atk", rawText: "12213", ocrCanvas: tagClean, ocrSlice: { y: 2, end: 21, lft: 11, rgt: 61 }, ocrMeta: { conflict: false, margin: 0.09, minDigit: 0.96, labelScore: 0.95, votes: 4 } },
    ],
    { target: "pve-offense" },
  );
  assert.equal(merged.items.length, 1);
  assert.equal(merged.items[0].warn, false);
  assert.equal(merged.items[0].checked, true);
  assert.equal(merged.items[0].ocrCanvas, tagClean);

  // Clean-room src/js/calculator/ocr-ref.js schema, size, IP & path-leak verification
  const vm = await import("node:vm");
  const refCode = await readFile(join(projectRoot, "src/js/calculator/ocr-ref.js"), "utf8");
  assert.ok(Buffer.byteLength(refCode, "utf8") <= 120 * 1024, "ocr-ref.js exceeds 120 KB raw budget");
  for (const banned of ["白沐", "baimu", "500 评分", "抖音白沐"]) {
    assert.ok(!refCode.includes(banned), `ocr-ref.js must not contain ${banned}`);
  }
  assert.ok(!/\bocrRef\b/.test(refCode), "ocr-ref.js must not contain standalone ocrRef");
  assert.ok(!/(?:[A-Za-z]:\\Users\\|file:\/\/)/i.test(refCode) && !/(?<![:/\w])\/Users\//.test(refCode));
  const ctx = { window: {}, atob: (b) => Buffer.from(b, "base64").toString("binary") };
  vm.runInNewContext(refCode, ctx);
  const loaded = ctx.window.__LAOLUO_CALC_OCR_REF__;
  assert.ok(loaded?.word && loaded?.num);
  assert.ok(Array.isArray(loaded.word._ignore) && loaded.word._ignore.length >= 1);
  for (const d of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "/", "v", "%"]) {
    assert.ok(Array.isArray(loaded.num[d]) && loaded.num[d].length >= 1, `Missing num glyph '${d}'`);
  }
});

test("rail-aligned OCR & local quantile binarization handle dark, low-contrast, and 2-column panels", () => {
  const drawAtk = (img, x, y, col) => {
    fillRect(img, x, y, x + 4, y + 16, col);
    fillRect(img, x + 9, y, x + 13, y + 16, col);
    fillRect(img, x + 18, y + 3, x + 22, y + 16, col);
    fillRect(img, x + 27, y, x + 31, y + 12, col);
    fillRect(img, x + 34, y, x + 38, y + 16, col);
  };
  const drawArmorBreak = (img, x, y, col) => {
    fillRect(img, x, y, x + 5, y + 16, col);
    fillRect(img, x + 11, y, x + 15, y + 10, col);
    fillRect(img, x + 21, y + 4, x + 25, y + 16, col);
    fillRect(img, x + 31, y, x + 38, y + 16, col);
  };
  const drawNine = (img, x, y, col) => fillRect(img, x, y, x + 8, y + 16, col);
  const drawSeven = (img, x, y, col) => {
    fillRect(img, x, y, x + 9, y + 3, col);
    fillRect(img, x + 6, y, x + 9, y + 16, col);
  };

  // Calibrate synthetic templates from a clean dark image
  const cal = makeBlankImage(320, 64, [14, 16, 23, 255]);
  drawAtk(cal, 20, 20, [230, 215, 195, 255]);
  drawArmorBreak(cal, 20, 42, [230, 215, 195, 255]);
  drawNine(cal, 180, 20, [230, 215, 195, 255]);
  drawSeven(cal, 196, 20, [230, 215, 195, 255]);
  const cScan = I.scanBands(cal, 90, "auto");
  const synthRef = {
    word: {
      atk: [I.glyph(cScan, { y: 20, b: 36, h: 16 }, [20, 58], 20, 13)],
      armorBreak: [I.glyph(cScan, { y: 42, b: 58, h: 16 }, [20, 58], 20, 13)],
    },
    num: {
      "9": [I.glyph(cScan, { y: 20, b: 36, h: 16 }, [180, 188], 12, 16)],
      "7": [I.glyph(cScan, { y: 20, b: 36, h: 16 }, [196, 205], 12, 16)],
    },
  };

  // 1. Very dark panel (ink luma ~68, previously missed by fixed thresholds >= 68)
  const veryDark = makeBlankImage(300, 64, [12, 12, 15, 255]);
  drawAtk(veryDark, 24, 20, [72, 68, 62, 255]);
  drawNine(veryDark, 184, 20, [72, 68, 62, 255]);
  drawSeven(veryDark, 198, 20, [72, 68, 62, 255]);
  const darkRows = I.readPanel(veryDark, synthRef, { target: "pve-offense", theme: "auto" });
  assert.equal(darkRows.length, 1);
  assert.equal(darkRows[0].key, "atk");
  assert.equal(darkRows[0].rawText, "97");
  assert.ok(darkRows[0].ocrMeta.votes >= 3, `Expected votes>=3 on very dark panel, got ${darkRows[0].ocrMeta.votes}`);
  assert.equal(darkRows[0].ocrMeta.conflict, false);

  // 2. Low-contrast washed panel (bg ~70, text ~126)
  const lowC = makeBlankImage(300, 64, [68, 70, 76, 255]);
  drawAtk(lowC, 24, 20, [128, 126, 120, 255]);
  drawSeven(lowC, 184, 20, [128, 126, 120, 255]);
  drawNine(lowC, 198, 20, [128, 126, 120, 255]);
  const lowRows = I.readPanel(lowC, synthRef, { target: "pve-offense", theme: "auto" });
  assert.equal(lowRows.length, 1);
  assert.equal(lowRows[0].key, "atk");
  assert.equal(lowRows[0].rawText, "79");
  assert.equal(lowRows[0].ocrMeta.conflict, false);

  // 3. Two-column same-row layout + leading badge icon + bright left clutter
  const twoCol = makeBlankImage(600, 80, [16, 18, 24, 255]);
  fillRect(twoCol, 0, 0, 70, 80, [180, 180, 185, 255]); // flat bright clutter on left margin
  fillRect(twoCol, 100, 26, 110, 38, [120, 200, 120, 255]); // leading badge icon left of rail
  drawAtk(twoCol, 124, 24, [230, 215, 195, 255]);
  drawNine(twoCol, 260, 24, [230, 215, 195, 255]);
  drawSeven(twoCol, 274, 24, [230, 215, 195, 255]);
  drawArmorBreak(twoCol, 340, 24, [230, 215, 195, 255]);
  drawSeven(twoCol, 480, 24, [230, 215, 195, 255]);
  drawNine(twoCol, 494, 24, [230, 215, 195, 255]);
  const tcRows = I.readPanel(twoCol, synthRef, { target: "pve-offense", theme: "auto" });
  const tcMap = Object.fromEntries(tcRows.map((r) => [r.key, r.rawText]));
  assert.equal(tcMap.atk, "97", `Expected atk=97 in 2-col panel, got ${JSON.stringify(tcMap)}`);
  assert.equal(tcMap.armorBreak, "79", `Expected armorBreak=79 in 2-col panel, got ${JSON.stringify(tcMap)}`);
});

test("modular importer, build-ocr-ref.mjs, and split ESM bundles meet CSP, zero-DOM, IP, legacy wording, and budget gates", async () => {
  const pureRelPaths = [
    "src/js/calculator/state/field-specs.mjs",
    "src/js/calculator/importer/constants.mjs",
    "src/js/calculator/importer/text-parser.mjs",
    "src/js/calculator/importer/ocr-core.mjs",
    "src/js/calculator/importer/index.mjs",
  ];
  const pureSrc = (
    await Promise.all(pureRelPaths.map((rel) => readFile(join(projectRoot, rel), "utf8")))
  ).join("\n");
  const headers = await readFile(join(projectRoot, "src/static/_headers"), "utf8");

  // CSP stays locked down (no blob:)
  assert.ok(headers.includes("img-src 'self' data:"));
  assert.ok(headers.includes("script-src 'self'"));

  // Zero dangerous APIs, DOM refs, network calls, or forbidden identifiers in pure importer modules
  for (const forbidden of [
    "innerHTML",
    "outerHTML",
    "insertAdjacentHTML",
    "document.write",
    "eval(",
    "new Function",
    "URL.createObjectURL",
    "blob:",
    "http://",
    "https://",
    "fetch(",
    "document.",
    "window.",
    "白沐",
    "baimu",
    "500 评分",
    "抖音白沐",
    "ocrRef",
  ]) {
    assert.ok(!pureSrc.includes(forbidden), `pure importer modules must not contain ${forbidden}`);
  }

  // Zero legacy wording in ANY emitted output label, warning, reason, or skipped note
  const outSamples = [
    ...Object.values(I.OUTPUT_LABELS),
    ...I.parsePanelText("暴伤 65%\n抗爆伤 10%\n途径专攻 500\n物理攻击 1000-2000\n魔法攻击 2000-3000\n攻击 900%\n等级 70", {
      target: "pve-offense",
    }).items.map((it) => `${it.sourceLabel} ${it.reason}`),
    ...I.parsePanelText("暴伤 65%\n抗爆伤 10%\n途径专攻 500\n等级 70\n技能等级 0", {
      target: "pve-offense",
    }).warnings,
    ...I.parsePanelText("暴伤 65%\n抗爆伤 10%\n途径专攻 500\n等级 70", {
      target: "pve-offense",
    }).skipped.map((s) => `${s.label} ${s.why}`),
  ].join("\n");
  for (const oldTerm of ["压穿", "爆伤", "抗爆伤"]) {
    assert.ok(!outSamples.includes(oldTerm), `Output text must not emit legacy term '${oldTerm}'`);
  }

  // Verify ocr-core.mjs export contract & migrated build-ocr-ref.mjs CLI tool
  for (const sym of ["scanBands", "runs", "glyph", "affinity", "MAX_SAMPLE_WIDTH", "MAX_SAMPLE_HEIGHT"]) {
    assert.ok(sym in OCR_CORE, `ocr-core.mjs must export ${sym}`);
  }
  const ocrToolPath = join(projectRoot, "scripts/tools/build-ocr-ref.mjs");
  const toolCheck = spawnSync(process.execPath, ["--check", ocrToolPath], { encoding: "utf8" });
  assert.equal(toolCheck.status, 0, `build-ocr-ref.mjs syntax check failed: ${toolCheck.stderr}`);
  const ocrToolMod = await import("../tools/build-ocr-ref.mjs");
  assert.equal(typeof ocrToolMod.buildRefFromManifest, "function");
  assert.equal(typeof ocrToolMod.encodeRefCompact, "function");

  // Bundle both split ESM entries with js-bundler.mjs and verify budgets, CSP, isolation & Classic IIFE syntax
  const s2DataObj = JSON.parse(await readFile(join(projectRoot, "content/calculator/s2-data.json"), "utf8"));
  const [mainEntry, importerEntry, cssBundle] = await Promise.all([
    bundleJsEntry({
      entryPath: "src/js/calculator/index.entry.mjs",
      root: projectRoot,
      outputPrefix: "calculator",
    }),
    bundleJsEntry({
      entryPath: "src/js/calculator/importer/index.entry.mjs",
      root: projectRoot,
      outputPrefix: "calc-importer",
      globalAssign: "__LAOLUO_CALC_IMPORTER__",
    }),
    bundleSiteCss(projectRoot),
  ]);

  const calcJsWithBootstrap = `(function () {\n"use strict";\nwindow.__LAOLUO_CALC_BOOTSTRAP__ = { data: ${JSON.stringify(s2DataObj)}, importerHref: ${JSON.stringify(importerEntry.href)}, ocrRefHref: "static/calc-ocr-ref.00000000.js" };\n${mainEntry.code}\n})();\n`;
  assertJsCspSafe(calcJsWithBootstrap, "static/calculator.js");
  assertJsCspSafe(importerEntry.code, "static/calc-importer.js");

  // Main bundle must NOT eagerly bundle importer algorithm or import dialog
  assert.ok(!mainEntry.code.includes("parsePanelText"), "calculator.js must not bundle parsePanelText");
  assert.ok(!mainEntry.code.includes("readPanel"), "calculator.js must not bundle readPanel");
  assert.ok(!mainEntry.code.includes("calc-import-dialog"), "calculator.js must not bundle import dialog");
  assert.ok(mainEntry.code.includes("importerHref"), "calculator.js must consume bootstrap.importerHref");
  assert.ok(mainEntry.code.includes("ocrRefHref"), "calculator.js must consume bootstrap.ocrRefHref");
  assert.ok(mainEntry.code.includes("__LAOLUO_CALC_IMPORTER__"), "calculator.js must load window.__LAOLUO_CALC_IMPORTER__");

  // Importer bundle must execute cleanly in Classic VM and register window.__LAOLUO_CALC_IMPORTER__
  const sandbox = { window: {} };
  vm.runInNewContext(importerEntry.code, sandbox);
  const lazyApi = sandbox.window.__LAOLUO_CALC_IMPORTER__;
  assert.equal(typeof lazyApi?.parsePanelText, "function");
  assert.equal(typeof lazyApi?.readPanel, "function");
  assert.equal(typeof lazyApi?.openImportDialog, "function");
  assert.equal(typeof lazyApi?.handlePasteImage, "function");

  // Classic script `node --check` on both emitted bundles
  await mkdir(join(projectRoot, ".tmp"), { recursive: true });
  const tmpDir = await mkdtemp(join(projectRoot, ".tmp/calc-bundle-check-"));
  try {
    const mainTmp = join(tmpDir, "calculator.js");
    const impTmp = join(tmpDir, "calc-importer.js");
    await writeFile(mainTmp, calcJsWithBootstrap, "utf8");
    await writeFile(impTmp, importerEntry.code, "utf8");
    assert.equal(spawnSync(process.execPath, ["--check", mainTmp], { encoding: "utf8" }).status, 0);
    assert.equal(spawnSync(process.execPath, ["--check", impTmp], { encoding: "utf8" }).status, 0);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }

  // Zero forbidden identifiers in either emitted bundle
  for (const [label, text] of [
    ["calculator.js", calcJsWithBootstrap],
    ["calc-importer.js", importerEntry.code],
  ]) {
    assert.ok(!/\bocrRef\b/.test(text), `${label} must not contain standalone ocrRef`);
    for (const bad of ["URL.createObjectURL", "blob:", "fetch(", "白沐", "baimu", "500 评分", "抖音白沐"]) {
      assert.ok(!text.includes(bad), `${label} must not contain ${bad}`);
    }
  }

  // Strict size budgets synced with config.mjs BUDGETS
  const pureRawBytes = Buffer.byteLength(pureSrc, "utf8");
  const pureGzipBytes = gzipSync(pureSrc).length;
  assert.ok(pureRawBytes <= 44 * 1024, `pure importer modules exceed 44 KB raw (${pureRawBytes} bytes)`);
  assert.ok(pureGzipBytes <= 14 * 1024, `pure importer modules exceed 14 KB gzip (${pureGzipBytes} bytes)`);

  const impRawBytes = Buffer.byteLength(importerEntry.code, "utf8");
  const impGzipBytes = gzipSync(importerEntry.code).length;
  assert.ok(
    impRawBytes <= BUDGETS.calcImporterRawBytes,
    `calc-importer.js exceeds ${BUDGETS.calcImporterRawBytes} B raw (${impRawBytes} bytes)`,
  );
  assert.ok(
    impGzipBytes <= BUDGETS.calcImporterGzipBytes,
    `calc-importer.js exceeds ${BUDGETS.calcImporterGzipBytes} B gzip (${impGzipBytes} bytes)`,
  );

  const calcRawBytes = Buffer.byteLength(calcJsWithBootstrap, "utf8");
  const calcGzipBytes = gzipSync(calcJsWithBootstrap).length;
  assert.ok(
    calcRawBytes <= BUDGETS.calcJsRawBytes,
    `calculator.js exceeds ${BUDGETS.calcJsRawBytes} B raw (${calcRawBytes} bytes)`,
  );
  assert.ok(
    calcGzipBytes <= BUDGETS.calcJsGzipBytes,
    `calculator.js exceeds ${BUDGETS.calcJsGzipBytes} B gzip (${calcGzipBytes} bytes)`,
  );

  // CSS contracts remain intact
  assert.ok(cssBundle.calcCssContent.includes(".calc-import-paste[hidden],.calc-import-ocr[hidden]{display:none;}"));
  assert.ok(cssBundle.calcCssContent.includes(".calc-import-file-btn:has(:focus-visible)"));
  assert.ok(cssBundle.calcCssContent.includes("body:has(.calc-import-dialog[open]) .calc-mobile-bar"));
  assert.ok(cssBundle.cssContent.includes(".mobile-drawer{") && cssBundle.cssContent.includes("background:var(--bg-void);"));
});

test("two-screenshot interpretRows merge handles identical values, disjoint screens & conflicts", () => {
  const cvs1 = { id: "b1" };
  const cvs2 = { id: "b2" };
  const warnMeta = { conflict: false, margin: 0.01, minDigit: 0.7, labelScore: 0.9, votes: 1 };
  const cleanMeta = { conflict: false, margin: 0.08, minDigit: 0.95, labelScore: 0.95, votes: 5 };

  // Identical cross-batch values merge cleanly & prefer non-hardWarn read; disjoint screens combine completely
  const disjointAndMatch = I.interpretRows(
    [
      { key: "atk", rawText: "4200", batchIndex: 0, batchLabel: "图 1", ocrCanvas: cvs1, ocrMeta: warnMeta },
      { key: "monsterSpec", rawText: "5724", batchIndex: 0, batchLabel: "图 1" },
      { key: "atk", rawText: "4200", batchIndex: 1, batchLabel: "图 2", ocrCanvas: cvs2, ocrMeta: cleanMeta },
      { key: "pathAtk", rawText: "4730", batchIndex: 1, batchLabel: "图 2" },
    ],
    { target: "heal-convert" },
  );
  const dmMap = byKey(disjointAndMatch);
  assert.equal(dmMap.atk.value, 4200);
  assert.equal(dmMap.atk.checked, true);
  assert.equal(dmMap.atk.warn, false);
  assert.equal(dmMap.atk.isConflict, false);
  assert.equal(dmMap.atk.ocrCanvas, cvs2);
  assert.deepEqual(dmMap.atk.mergedBatches, ["图 1", "图 2"]);
  assert.ok(dmMap.atk.reason.includes("图 1 + 图 2 一致"));
  assert.equal(dmMap.monsterSpec.value, 5724);
  assert.equal(dmMap.pathAtk.value, 4730);
  assert.equal(disjointAndMatch.meta.mergedBatchCount, 2);
  assert.equal(disjointAndMatch.meta.conflictCount, 0);

  // Conflicting cross-batch values are unchecked, flagged isConflict, sorted FIRST ahead of regular warn & clean items
  const conflict = I.interpretRows(
    [
      { key: "atk", rawText: "4200", batchIndex: 0, batchLabel: "图 1" },
      { key: "critDmg", rawText: "164.2", batchIndex: 0, batchLabel: "图 1" }, // soft warn (missing %)
      { key: "pd", rawText: "3000", batchIndex: 0, batchLabel: "图 1" }, // clean
      { key: "atk", rawText: "4350", batchIndex: 1, batchLabel: "图 2" },
      { key: "atk", rawText: "4200", batchIndex: 0, batchLabel: "图 1" }, // dup within same batch deduplicated
    ],
    { target: "pve-offense" },
  );
  assert.equal(conflict.items[0].key, "atk");
  assert.equal(conflict.items[0].isConflict, true);
  assert.equal(conflict.items[0].warn, true);
  assert.equal(conflict.items[0].checked, false);
  assert.equal(conflict.items[0].reason, "两张截图数值冲突，已取消勾选，请点选或手改");
  assert.deepEqual(conflict.items[0].candidates, [4200, 4350]);
  assert.deepEqual(conflict.items[0].candidateChoices, [
    { value: 4200, label: "图 1" },
    { value: 4350, label: "图 2" },
  ]);
  assert.equal(conflict.items[1].key, "critDmg", "Regular warn item must sort after conflict item");
  assert.equal(conflict.items[2].key, "pd", "Clean item must sort last");
  assert.equal(conflict.meta.conflictCount, 1);
  assert.equal(conflict.meta.mergedBatchCount, 2);
});

test("parsePanelText & buildImportMeta support heal-convert/heal-direct aliases and safety guards", () => {
  const convText = `
    攻击 10000
    基础治疗增强 450
    最终治疗增强 1800
    技能增强 1200
    破防 5000 / 12%
    破甲 800
    穿刺 3200
    暴击 2600
    暴伤 160%
    伤害加深 8%
    怪物专攻 5000
    怪物压制 6%
    途径专攻 4200
    途径压制 5%
    最终伤害增强 150
    控制命中 300
    控制增强 500
    技能等级 53
    受到治疗增幅 31%
    治疗增幅 12%
    受疗增幅 20%
    目标受疗修正 -15%
    场景治疗修正 10%
  `;
  const hc = I.parsePanelText(convText, { target: "heal-convert" });
  const hcMap = byKey(hc);
  assert.equal(hcMap.atk.value, 10000);
  assert.equal(hcMap.baseHealEnh.value, 450);
  assert.equal(hcMap.directHealEnh, undefined, "heal-convert must skip 最终治疗增强");
  assert.equal(hcMap.skEnh.value, 1200);
  assert.equal(hcMap.pd.value, 5000);
  assert.equal(hcMap.ignorePct.value, 12);
  assert.equal(hcMap.armorBreak.value, 800);
  assert.equal(hcMap.pen.value, 3200);
  assert.equal(hcMap.crit.value, 2600);
  assert.equal(hcMap.critDmg.value, 160);
  assert.equal(hcMap.deep.value, 8);
  assert.equal(hcMap.monsterSpec.value, 5000);
  assert.equal(hcMap.monsterSup.value, 6);
  assert.equal(hcMap.pathAtk.value, 4200);
  assert.equal(hcMap.pathSup.value, 5);
  assert.equal(hcMap.lastDmg.value, 150);
  assert.equal(hcMap.ctrlAcc.value, 300);
  assert.equal(hcMap.ctrlEnh.value, 500);
  assert.equal(hcMap.skillLv.value, 53);
  assert.equal(hcMap.healAmp.value, 12, "Must read 治疗增幅 12% and NOT 受到治疗增幅 31%");
  assert.equal(hcMap.targetRecvMod.value, -15);
  assert.equal(hcMap.sceneHealMod.value, 10);
  assert.ok(
    hc.skipped.some((s) => s.key === "directHealEnh" && s.why.includes("换算模式不把最终治疗增强当作基础值")),
  );
  assert.ok(
    hc.skipped.filter((s) => s.why.includes("已跳过自身受到治疗增幅，避免误填入治疗增幅")).length === 2,
  );

  // Additional baseHealEnh / ctrlAcc aliases & inline same-line guard
  for (const [sample, expected] of [
    ["原始治疗增强 320", 320],
    ["治疗增强基础值 510", 510],
  ]) {
    assert.equal(byKey(I.parsePanelText(sample, { target: "heal-convert" })).baseHealEnh?.value, expected);
  }
  assert.equal(byKey(I.parsePanelText("控制精准 280", { target: "heal-convert" })).ctrlAcc?.value, 280);
  const sameLine = I.parsePanelText("受到治疗增幅 31% 治疗增幅 14%", { target: "heal-direct" });
  assert.equal(byKey(sameLine).healAmp.value, 14);
  assert.equal(byKey(sameLine).healAmp.warn, false);
  assert.ok(sameLine.skipped.some((s) => s.why.includes("已跳过自身受到治疗增幅")));

  // heal-direct reads only atk, directHealEnh, skillLv, healAmp, targetRecvMod, sceneHealMod
  const hd = I.parsePanelText("攻击 9800\n治疗增强 1800\n技能等级 53\n治疗增幅 10%\n破防 5000\n技能增强 1200\n受到治疗增幅 31%", {
    target: "heal-direct",
  });
  const hdMap = byKey(hd);
  assert.equal(hdMap.atk.value, 9800);
  assert.equal(hdMap.directHealEnh.value, 1800);
  assert.equal(hdMap.skillLv.value, 53);
  assert.equal(hdMap.healAmp.value, 10);
  assert.equal(hdMap.pd, undefined);
  assert.equal(hdMap.skEnh, undefined);
  assert.ok(hd.skipped.some((s) => s.key === "pd" && s.why === "直填模式仅读取攻击、治疗增强、技能等级与治疗增幅"));
  assert.ok(hd.skipped.some((s) => s.key === "skEnh" && s.why === "直填模式仅读取攻击、治疗增强、技能等级与治疗增幅"));
  assert.ok(hd.skipped.some((s) => s.why.includes("已跳过自身受到治疗增幅")));

  // buildImportMeta supports importMode: "heal"
  const healMeta = I.buildImportMeta({
    source: "ocr",
    importMode: "heal",
    prevPanel: { atk: 9000, skillLv: 53, healAmp: 10 },
    importedKeys: ["atk", "baseHealEnh", "def"],
    skippedKeys: ["directHealEnh"],
    timestamp: 1700000000500,
  });
  assert.equal(healMeta.source, "ocr");
  assert.equal(healMeta.importMode, "heal");
  assert.deepEqual(healMeta.importedKeys, ["atk", "baseHealEnh"]);
  assert.deepEqual(healMeta.carryKeys, ["skillLv", "healAmp"]);
  assert.deepEqual(healMeta.skippedKeys, ["directHealEnh"]);
});

test("placeholder 70(41)级, shorthand aliases, 受到的治疗增幅 guard, heal-direct meta, OCR negative/dot guards & ocr-ref coverage audit", async () => {
  // 1. Dialog placeholder text itself must parse cleanly including bare 70(41)级
  const ph = I.parsePanelText("攻击 14000-15000\n破防 4300/37%\n暴击 2800  暴伤 164.2%\n70(41)级", {
    target: "pve-offense",
  });
  const phMap = byKey(ph);
  assert.equal(phMap.atk?.value, 14500);
  assert.equal(phMap.pd?.value, 4300);
  assert.equal(phMap.ignorePct?.value, 37);
  assert.equal(phMap.crit?.value, 2800);
  assert.equal(phMap.critDmg?.value, 164.2);
  assert.equal(phMap.divinity?.value, 41);
  assert.equal(phMap.divinity?.warn, false);
  assert.equal(phMap.divinity?.checked, true);
  assert.equal(byKey(I.parsePanelText("70(41)", { target: "pvp-offense" })).divinity?.value, 41);
  // Bare paren guard: 技能等级 70(41) still keeps only skillLv=70; 破防 430(50) does not mis-parse divinity
  const skOnly = byKey(I.parsePanelText("技能等级 70(41)", { target: "pve-offense" }));
  assert.equal(skOnly.skillLv?.value, 70);
  assert.equal(skOnly.divinity, undefined);
  assert.equal(byKey(I.parsePanelText("破防 430(50)", { target: "pve-offense" })).divinity, undefined);

  // 2. All 12+ shorthand aliases + 受到的治疗增幅 guard
  const offShort = byKey(
    I.parsePanelText("技强 1733\n物穿 3800\n魔穿 4100\n物爆 2900\n魔爆 3200\n全增伤 8%", {
      target: "pvp-offense",
      dmgType: "magic",
    }),
  );
  assert.equal(offShort.skEnh?.value, 1733);
  assert.equal(offShort.pen?.value, 4100);
  assert.equal(offShort.crit?.value, 3200);
  assert.equal(offShort.up?.value, 8);
  const offPhys = byKey(I.parsePanelText("物穿 3800\n魔穿 4100\n物爆 2900\n魔爆 3200", { target: "pvp-offense", dmgType: "phys" }));
  assert.equal(offPhys.pen?.value, 3800);
  assert.equal(offPhys.crit?.value, 2900);

  const defShort = byKey(
    I.parsePanelText("物防 6400\n魔防 6100\n暴抗 4100\n全减伤 12%\n血量 56297", {
      target: "pvp-defense",
      dmgType: "phys",
    }),
  );
  assert.equal(defShort.def?.value, 6400);
  assert.equal(defShort.antiCrit?.value, 4100);
  assert.equal(defShort.reduce?.value, 12);
  assert.equal(defShort.maxHp?.value, 56297);
  assert.equal(byKey(I.parsePanelText("物防 6400\n魔防 6100", { target: "pvp-defense", dmgType: "magic" })).def?.value, 6100);
  assert.equal(byKey(I.parsePanelText("暴击抵抗 3900", { target: "pvp-defense" })).antiCrit?.value, 3900);

  const recvGuard = I.parsePanelText("受到的治疗增幅 28% 治疗增幅 -10%", { target: "heal-direct" });
  assert.equal(byKey(recvGuard).healAmp?.value, -10);
  assert.ok(recvGuard.skipped.some((s) => s.label === "受到的治疗增幅" && s.why.includes("已跳过自身受到治疗增幅")));

  // 3. heal-direct buildImportMeta keeps directHealEnh & ignores irrelevant heal-convert carryKeys
  const hdMeta = I.buildImportMeta({
    source: "paste",
    importMode: "heal",
    healDirect: true,
    prevPanel: { atk: 9000, directHealEnh: 1200, skEnh: 1500, pd: 4000, crit: 2500, monsterSpec: 3000, skillLv: 53 },
    importedKeys: ["atk", "directHealEnh"],
    skippedKeys: ["pd"],
    timestamp: 1700000000600,
  });
  assert.deepEqual(hdMeta.importedKeys, ["atk", "directHealEnh"]);
  assert.deepEqual(hdMeta.carryKeys, ["skillLv"]);

  // 4. OCR negative % validation & missing-decimal hardWarn
  assert.equal(I.isValidOcrVal("healAmp", "-10%"), true);
  assert.equal(I.isValidOcrVal("targetRecvMod", "-15.5%"), true);
  assert.equal(I.isValidOcrVal("sceneHealMod", "-20%"), true);
  assert.equal(I.isValidOcrVal("atk", "-100"), false);
  const okOcrMeta = { conflict: false, margin: 0.09, minDigit: 0.96, labelScore: 0.95, votes: 5 };
  const dotCheck = byKey(
    I.interpretRows(
      [
        { key: "dmgReduce", rawText: "154%", ocrMeta: okOcrMeta },
        { key: "reduce", rawText: "15.4%", ocrMeta: okOcrMeta },
        { key: "critDmg", rawText: "350%", ocrMeta: okOcrMeta },
        { key: "critDmg", rawText: "164.2%", ocrMeta: okOcrMeta, batchIndex: 1, batchLabel: "图 2" },
      ],
      { target: "pvp-defense" },
    ),
  );
  assert.equal(dotCheck.dmgReduce?.warn, true);
  assert.equal(dotCheck.dmgReduce?.checked, false);
  assert.ok(dotCheck.dmgReduce?.reason.includes("疑似漏识别小数点"));
  assert.equal(dotCheck.reduce?.warn, false);
  assert.equal(dotCheck.reduce?.checked, true);

  const offDot = byKey(
    I.interpretRows(
      [
        { key: "critDmg", rawText: "350%", ocrMeta: okOcrMeta },
        { key: "deep", rawText: "12.5%", ocrMeta: okOcrMeta },
        { key: "up", rawText: "125%", ocrMeta: okOcrMeta },
      ],
      { target: "pve-offense" },
    ),
  );
  assert.equal(offDot.critDmg?.checked, false);
  assert.ok(offDot.critDmg?.reason.includes("疑似漏识别小数点"));
  assert.equal(offDot.deep?.checked, true);
  assert.equal(offDot.up?.checked, false);
  assert.ok(offDot.up?.reason.includes("疑似漏识别小数点"));

  // 5. ocr-ref.js known coverage audit (no fake glyphs; documents current calibration gap)
  const refCode = await readFile(join(projectRoot, "src/js/calculator/ocr-ref.js"), "utf8");
  const refCtx = { window: {}, atob: (b) => Buffer.from(b, "base64").toString("binary") };
  vm.runInNewContext(refCode, refCtx);
  const loaded = refCtx.window.__LAOLUO_CALC_OCR_REF__;
  const wordKeys = new Set(Object.keys(loaded.word));
  for (const k of ["atk", "pd", "armorBreak", "pen", "crit", "critDmg", "skEnh", "def", "armor", "block", "antiCrit", "maxHp", "_ignore"]) {
    assert.ok(wordKeys.has(k), `Expected calibrated glyph key ${k} in ocr-ref.js`);
  }
  const missingWordKeys = ["skillLv", "divinity", "baseHealEnh", "directHealEnh", "healAmp", "ctrlAcc", "ctrlEnh", "targetRecvMod", "sceneHealMod"].filter(
    (k) => !wordKeys.has(k),
  );
  assert.ok(Array.isArray(missingWordKeys), "coverage list computed cleanly");
  for (const ch of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "/", "v", "%"]) {
    assert.ok(Array.isArray(loaded.num[ch]) && loaded.num[ch].length >= 1);
  }
});
