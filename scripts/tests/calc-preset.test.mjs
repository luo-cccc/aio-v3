import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { projectRoot } from "../lib/config.mjs";
import {
  encodeBase64UrlJson,
  encodeShareHash,
  decodeShareHash,
  mergePreviewIntoSavedState,
} from "../../src/js/calculator/state/codec.mjs";
import {
  LEGACY_STORE_KEY,
  STORE_KEY,
  createInitialState,
  loadStoredState,
  resolveOpponentAtk,
  resolveOpponentDef,
  saveStoredState,
} from "../../src/js/calculator/state/store.mjs";
import { sanitizeMap, ALL_HEAL_KEYS, HEAL_DIRECT_KEYS, relevantKeysForMode } from "../../src/js/calculator/state/schema.mjs";
import {
  applyPresetToState,
  captureViewSnapshot,
  parsePresetQuery,
  resolveFromSource,
  resolveStartupState,
  restoreViewSnapshot,
} from "../../src/js/calculator/state/preset-query.mjs";
import { createImporterLoader } from "../../src/js/calculator/ui/importer-loader.mjs";
import { mountCalculatorApp } from "../../src/js/calculator/ui/app.mjs";
import { buildDiagnosticSummaryText } from "../../src/js/calculator/ui/toolbar.mjs";
import { snapshotTargetKey } from "../../src/js/calculator/ui/result-ab.mjs";
import { applyUndoImport } from "../../src/js/calculator/ui/inputs.mjs";

async function loadData() {
  const raw = await readFile(join(projectRoot, "content/calculator/s2-data.json"), "utf8");
  return JSON.parse(raw);
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
  };
}

function makeUserStoredState(data) {
  const base = createInitialState(data, { withSamples: false });
  base.mode = "pve";
  base.myPathway = "singer";
  base.dungeonId = "sanctum-2-152";
  base.myOffense = {
    atk: 16200,
    pd: 7100,
    ignorePct: 24,
    armorBreak: 1080,
    pen: 4950,
    crit: 3420,
    critDmg: 176.5,
    skEnh: 2150,
    deep: 14,
    up: 6,
    monsterSpec: 6500,
    monsterSup: 9.5,
    pathAtk: 5100,
    pathSup: 15,
    lastDmg: 210,
    skillLv: 70,
    divinity: 42,
  };
  base.myDefense = {
    def: 7200,
    armor: 1620,
    skResist: 1700,
    block: 4400,
    antiCrit: 3600,
    critDmgRed: 18,
    reduce: 14,
    dmgReduce: 22,
    pathDef: 4800,
    pathResist: 15,
    lastResist: 190,
    maxHp: 64500,
    divinity: 42,
  };
  base.opponent.customDef = { def: 6800, armor: 1500, block: 4100, divinity: 38 };
  base.opponent.customDefNote = "公会队友";
  base.opponent.defSource = { kind: "custom", basedOn: "balanced" };
  base.opponent.customAtk = { atk: 14100, pd: 5200, divinity: 39 };
  base.opponent.customAtkNote = "区一魔女";
  base.opponent.atkSource = { kind: "custom", basedOn: "burst-demoness" };
  base.library.offense.push({ id: "off-1", name: "我的团本套", pathwayId: "singer", stats: { atk: 16200 } });
  return base;
}

test("startup priority iron law: #v2= and #v1= share hashes beat ?mode= preset and localStorage", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);

  const sharedSource = createInitialState(data, { withSamples: false });
  sharedSource.mode = "pvp-defense";
  sharedSource.myPathway = "warrior";
  sharedSource.myDefense = { def: 8888, armor: 2100, maxHp: 72000, divinity: 40 };
  const v2Hash = encodeShareHash(data, sharedSource);

  // #v2= overrides ?mode=pvp-offense&open=import and stored localStorage
  const resV2 = resolveStartupState({
    hash: v2Hash,
    search: "?mode=pvp-offense&pathway=demoness&target=tank&from=demoness-s2-gvg-12-20&open=import",
    storedState: stored,
    data,
  });
  assert.equal(resV2.source, "share");
  assert.equal(resV2.isPreviewBannerVisible, true);
  assert.equal(resV2.activePreset, null);
  assert.equal(resV2.openImport, false, "share preview must not auto-open import dialog");
  assert.equal(resV2.state.mode, "pvp-defense");
  assert.equal(resV2.state.myDefense.def, 8888);
  assert.deepEqual(resV2.savedBeforePreview.myOffense, stored.myOffense);

  // Legacy #v1= share hash also takes top priority
  const v1Payload = {
    m: 1,
    p: "seer",
    t: "squishy",
    v: { atk: 12345, pd: 4444, divinity: 37 },
  };
  const v1Hash = `#v1=${encodeBase64UrlJson(v1Payload)}`;
  const resV1 = resolveStartupState({
    hash: v1Hash,
    search: "?mode=pve&target=fairy-105&from=gvg&open=import",
    storedState: stored,
    data,
  });
  assert.equal(resV1.source, "share");
  assert.equal(resV1.isPreviewBannerVisible, true);
  assert.equal(resV1.state.mode, "pvp-offense");
  assert.equal(resV1.state.myPathway, "seer");
  assert.equal(resV1.state.myOffense.atk, 12345);
  assert.equal(resV1.openImport, false);

  // Corrupted share hash falls through cleanly to ?mode= preset
  const resBadHash = resolveStartupState({
    hash: "#v2=not-valid-base64!!!",
    search: "?mode=pvp-offense&pathway=demoness&target=balanced&from=demoness-s2-gvg-12-20",
    storedState: stored,
    data,
  });
  assert.equal(resBadHash.source, "preset");
  assert.equal(resBadHash.isPreviewBannerVisible, false);
  assert.equal(resBadHash.state.mode, "pvp-offense");
  assert.equal(resBadHash.state.myOffense.atk, 16200);
});

test("?mode=&pathway=&target=&from= switches ONLY view perspective and NEVER overwrites localStorage panel stats", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);
  const storedSnapshot = JSON.stringify(stored);

  // 1. Guide deep-link into PVP offense
  const pvpOff = resolveStartupState({
    search: "?mode=pvp-offense&pathway=demoness&target=balanced&from=demoness-s2-gvg-12-20",
    storedState: stored,
    data,
  });
  assert.equal(pvpOff.source, "preset");
  assert.equal(pvpOff.isPreviewBannerVisible, false);
  assert.equal(pvpOff.isSampleBannerVisible, false);
  assert.equal(pvpOff.state.mode, "pvp-offense");
  assert.equal(pvpOff.state.myPathway, "demoness");
  assert.deepEqual(pvpOff.state.opponent.defSource, { kind: "builtin", id: "balanced" });
  // User's self-filled panels, library, and custom opponent drafts remain 100% untouched!
  assert.deepEqual(pvpOff.state.myOffense, stored.myOffense);
  assert.deepEqual(pvpOff.state.myDefense, stored.myDefense);
  assert.deepEqual(pvpOff.state.library, stored.library);
  assert.deepEqual(pvpOff.state.opponent.customDef, stored.opponent.customDef);
  assert.deepEqual(pvpOff.state.opponent.customAtk, stored.opponent.customAtk);
  assert.equal(pvpOff.activePreset.hasStoredStats, true);
  assert.equal(pvpOff.activePreset.query.from.href, "guide-demoness-s2-gvg-12-20.html");
  assert.equal(JSON.stringify(stored), storedSnapshot, "must not mutate original stored object");

  // 2. Guide deep-link into PVE dungeon
  const pveLink = resolveStartupState({
    search: "?mode=pve&pathway=apprentice&target=fairy-142&from=pve",
    storedState: stored,
    data,
  });
  assert.equal(pveLink.state.mode, "pve");
  assert.equal(pveLink.state.myPathway, "apprentice");
  assert.equal(pveLink.state.dungeonId, "fairy-142");
  assert.deepEqual(pveLink.state.myOffense, stored.myOffense);

  // 3. Guide deep-link into PVP defense target preset
  const pvpDef = resolveStartupState({
    search: "?mode=pvp-defense&pathway=demoness&target=high-pierce-melee&from=demoness-s2-melee-gvg",
    storedState: stored,
    data,
  });
  assert.equal(pvpDef.state.mode, "pvp-defense");
  assert.equal(pvpDef.state.myPathway, "demoness");
  assert.deepEqual(pvpDef.state.opponent.atkSource, { kind: "builtin", id: "high-pierce-melee" });
  assert.equal(pvpDef.state.opponent.atkPathwayId, "warrior");
  assert.deepEqual(pvpDef.state.myDefense, stored.myDefense);
  assert.deepEqual(pvpDef.state.opponent.customAtk, stored.opponent.customAtk);

  // 4. First-time user (no localStorage) arriving via ?mode=pvp-offense gets realistic PVP sample
  const firstTime = resolveStartupState({
    search: "?mode=pvp-offense&pathway=demoness&target=balanced",
    storedState: null,
    data,
  });
  assert.equal(firstTime.source, "preset");
  assert.equal(firstTime.isSampleBannerVisible, true);
  assert.equal(firstTime.isUsingDefaultOffenseSample, true);
  assert.equal(firstTime.activePreset.hasStoredStats, false);
  assert.equal(firstTime.state.myOffense.atk, data.pvpOffenseSample.atk);
});

test("invalid, mismatched, or malicious query parameters are safely ignored without mutating state", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);

  // Completely invalid / malicious params
  const malicious = parsePresetQuery(
    "?mode=godmode&pathway=unknown-class&target=boss-999&from=../../etc/passwd&open=shell",
    data,
    { currentMode: stored.mode },
  );
  assert.equal(malicious.active, false);
  assert.equal(malicious.hasViewPreset, false);
  assert.equal(malicious.mode, null);
  assert.equal(malicious.pathway, null);
  assert.equal(malicious.target, null);
  assert.equal(malicious.from, null);
  assert.equal(malicious.openImport, false);

  const startupBad = resolveStartupState({
    search: "?mode=godmode&pathway=unknown&target=boss-999&from=javascript:alert(1)&open=evil",
    storedState: stored,
    data,
  });
  assert.equal(startupBad.source, "stored");
  assert.equal(startupBad.activePreset, null);
  assert.equal(startupBad.openImport, false);
  assert.deepEqual(startupBad.state, stored);

  // Mode/target mismatch: valid mode applies, mismatched target is ignored
  const mismatch = parsePresetQuery("?mode=pve&target=balanced", data);
  assert.equal(mismatch.active, true);
  assert.equal(mismatch.mode, "pve");
  assert.equal(mismatch.target, null, "PVP preset id must be ignored in PVE mode");

  const mismatch2 = parsePresetQuery("?mode=pvp-offense&target=sanctum-2-150", data);
  assert.equal(mismatch2.mode, "pvp-offense");
  assert.equal(mismatch2.target, null, "PVE dungeon id must be ignored in PVP mode");

  // XSS / protocol / traversal attempts in `from` and in untrusted `guidesMap`
  for (const badFrom of ["javascript:alert(1)", "https://evil.com/x", "//evil.com", "../index.html", "a/b", "<script>"]) {
    assert.equal(resolveFromSource(badFrom), null, `Expected null for unsafe from='${badFrom}'`);
  }
  assert.equal(
    resolveFromSource("custom-id", { "custom-id": { title: "Bad", url: "javascript:alert(1)" } }),
    null,
    "guidesMap must also reject non-relative URLs",
  );
  assert.deepEqual(
    resolveFromSource("custom-guide", { "custom-guide": { title: "实测攻略", url: "guide-custom-guide.html" } }),
    { id: "custom-guide", title: "实测攻略", href: "guide-custom-guide.html", kind: "guide" },
  );
});

test("open=import triggers lazy import flag cleanly with and without view presets", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);

  // Combined mode + open=import
  const combo = resolveStartupState({
    search: "?mode=pve&open=import&from=home",
    storedState: stored,
    data,
  });
  assert.equal(combo.openImport, true);
  assert.equal(combo.importTab, "paste");
  assert.ok(combo.activePreset);
  assert.equal(combo.activePreset.query.from.href, "index.html");

  // Pure ?open=import (no view preset -> no redundant preset banner)
  const onlyImport = resolveStartupState({
    search: "?open=import",
    storedState: stored,
    data,
  });
  assert.equal(onlyImport.openImport, true);
  assert.equal(onlyImport.importTab, "paste");
  assert.equal(onlyImport.activePreset, null);
  assert.deepEqual(onlyImport.state, stored);

  // ?open=import-ocr opens directly on OCR tab
  const ocrImport = parsePresetQuery("?open=import-ocr", data);
  assert.equal(ocrImport.openImport, true);
  assert.equal(ocrImport.importTab, "ocr");
});

test("restoreViewSnapshot restores previous view perspective while preserving stat edits made during preset session", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);

  const startup = resolveStartupState({
    search: "?mode=pvp-offense&pathway=demoness&target=tank&from=demoness-s2-gvg-12-20",
    storedState: stored,
    data,
  });
  assert.equal(startup.state.mode, "pvp-offense");
  assert.equal(startup.state.myPathway, "demoness");
  assert.deepEqual(startup.state.opponent.defSource, { kind: "builtin", id: "tank" });

  // Simulate user editing their attack stat while viewing the guide preset
  startup.state.myOffense.atk = 17500;
  startup.state.myDefense.maxHp = 68000;

  // User clicks 「恢复上次视角」
  const restored = restoreViewSnapshot(startup.state, startup.activePreset.previousView, data, {
    isUsingDefaultOffenseSample: false,
  });
  assert.equal(restored.mode, "pve");
  assert.equal(restored.myPathway, "singer");
  assert.equal(restored.dungeonId, "sanctum-2-152");
  assert.deepEqual(restored.opponent.defSource, { kind: "custom", basedOn: "balanced" });
  assert.deepEqual(restored.opponent.atkSource, { kind: "custom", basedOn: "burst-demoness" });
  // Stat edits made during preset session are preserved!
  assert.equal(restored.myOffense.atk, 17500);
  assert.equal(restored.myDefense.maxHp, 68000);

  // Verify captureViewSnapshot + applyPresetToState round-trip on default first-time sample
  const firstDefault = createInitialState(data, { withSamples: true });
  const prevSnap = captureViewSnapshot(firstDefault);
  const preset = parsePresetQuery("?mode=pvp-offense&target=squishy", data);
  const applied = applyPresetToState(firstDefault, preset, data, { isUsingDefaultOffenseSample: true });
  assert.equal(applied.myOffense.atk, data.pvpOffenseSample.atk);
  const backDefault = restoreViewSnapshot(applied, prevSnap, data, { isUsingDefaultOffenseSample: true });
  assert.equal(backDefault.mode, "pve");
  assert.equal(backDefault.myOffense.atk, data.pveSample.atk);
});

test("storage v2/v1 compatibility, share-hash round-trip, and graceful importer-loader degradation", async () => {
  const data = await loadData();

  // 1. localStorage v2 save + load round-trip
  const userState = makeUserStoredState(data);
  const mem = makeMemoryStorage();
  saveStoredState(userState, mem);
  const reloaded = loadStoredState(data, mem);
  assert.deepEqual(reloaded.myOffense, userState.myOffense);
  assert.deepEqual(reloaded.myDefense, userState.myDefense);
  assert.equal(reloaded.library.offense[0].name, "我的团本套");

  // 2. Legacy v1 auto-migration to v2
  const v1Mem = makeMemoryStorage({
    [LEGACY_STORE_KEY]: JSON.stringify({
      version: 1,
      mode: "pvp-offense",
      myPathway: "demoness",
      dungeonId: "sanctum-2-150",
      myOffense: { atk: 13333, pd: 5555 },
      myDefense: { def: 6100 },
      opponent: { offensePresetId: "tank", customDefOverrides: { def: 9000 } },
    }),
  });
  const migrated = loadStoredState(data, v1Mem);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.myOffense.atk, 13333);
  assert.equal(migrated.opponent.defSource.kind, "custom");
  assert.equal(migrated.opponent.customDef.def, 9000);
  assert.equal(mem.getItem(STORE_KEY) !== null, true);

  // 3. Share hash round-trip
  const hash = encodeShareHash(data, userState);
  assert.ok(hash.startsWith("#v2="));
  const decoded = decodeShareHash(data, hash);
  assert.equal(decoded.mode, userState.mode);
  assert.equal(decoded.myPathway, userState.myPathway);
  assert.equal(decoded.myOffense.atk, userState.myOffense.atk);
  assert.equal(decoded.myDefense.maxHp, userState.myDefense.maxHp);

  // 4. Graceful degradation when bootstrap.importerHref is omitted
  const loaderMissing = createImporterLoader({ importerHref: "" });
  assert.equal(loaderMissing.hasSource, false);
  await assert.rejects(() => loaderMissing.load(), /导入模块暂未配置/);

  // 5. Preloaded importer shortcut works synchronously via Promise
  const fakeImporter = { openImportDialog() {} };
  const loaderPre = createImporterLoader({ preloaded: fakeImporter });
  assert.equal(loaderPre.hasSource, true);
  assert.equal(await loaderPre.load(), fakeImporter);
});

function createFakeDomEnv({ search = "", hash = "", initialStorage = {} } = {}) {
  const storage = makeMemoryStorage(initialStorage);
  const appendedScripts = [];
  const docListeners = new Map();
  const winListeners = new Map();

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.className = "";
      this.id = "";
      this.textContent = "";
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.dataset = {};
      this.style = {
        setProperty(k, v) {
          this[k] = v;
        },
      };
      this.listeners = new Map();
      this.hidden = false;
      this.disabled = false;
      this.open = false;
      this._value = "";
      this.classList = {
        add: (...names) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const n of names) cur.add(n);
          this.className = [...cur].join(" ");
        },
        remove: (...names) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const n of names) cur.delete(n);
          this.className = [...cur].join(" ");
        },
        toggle: (n, force) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          const shouldHave = force === undefined ? !cur.has(n) : Boolean(force);
          if (shouldHave) cur.add(n);
          else cur.delete(n);
          this.className = [...cur].join(" ");
          return shouldHave;
        },
        contains: (n) => this.className.split(/\s+/).includes(n),
      };
    }
    get isConnected() {
      return this.parentNode !== null;
    }
    get value() {
      if (this.tagName === "SELECT" && !this._value) {
        const selected = this.children.find((c) => c && c.selected);
        return selected ? selected.value : this.children[0]?.value || "";
      }
      return this._value;
    }
    set value(v) {
      this._value = String(v);
    }
    append(...nodes) {
      for (const n of nodes) this.appendChild(n);
    }
    appendChild(node) {
      if (!node) return node;
      if (node.tagName === "#FRAGMENT") {
        for (const c of [...node.children]) this.appendChild(c);
        node.children = [];
        return node;
      }
      if (typeof node === "string") {
        this.textContent += node;
        return node;
      }
      node.parentNode = this;
      this.children.push(node);
      return node;
    }
    removeChild(node) {
      const idx = this.children.indexOf(node);
      if (idx >= 0) this.children.splice(idx, 1);
      node.parentNode = null;
      return node;
    }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentNode = null;
      this.children = [];
      this.textContent = "";
      this.append(...nodes);
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === "id") this.id = String(v);
      if (k === "class") this.className = String(v);
    }
    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }
    removeAttribute(k) {
      this.attributes.delete(k);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatchEvent(type, ev = {}) {
      const fns = this.listeners.get(type) || [];
      for (const fn of fns) fn({ target: this, currentTarget: this, preventDefault() {}, ...ev });
    }
    click() {
      this.dispatchEvent("click");
    }
    focus() {}
    scrollIntoView() {}
    querySelectorAll() {
      return [];
    }
    querySelector() {
      return null;
    }
  }

  const head = new FakeElement("head");
  const origHeadAppend = head.appendChild.bind(head);
  head.appendChild = (node) => {
    origHeadAppend(node);
    if (node && node.tagName === "SCRIPT") appendedScripts.push(node);
    return node;
  };
  const body = new FakeElement("body");
  const rootEl = new FakeElement("div");
  body.appendChild(rootEl);

  const locationObj = {
    pathname: "/calculator.html",
    search,
    hash,
    href: `/calculator.html${search}${hash}`,
  };

  const fakeWindow = {
    location: locationObj,
    history: {
      replaceState(_state, _title, url) {
        const str = String(url || "");
        const hashIdx = str.indexOf("#");
        const pathAndQuery = hashIdx >= 0 ? str.slice(0, hashIdx) : str;
        const qIdx = pathAndQuery.indexOf("?");
        locationObj.pathname = qIdx >= 0 ? pathAndQuery.slice(0, qIdx) : pathAndQuery;
        locationObj.search = qIdx >= 0 ? pathAndQuery.slice(qIdx) : "";
        locationObj.hash = hashIdx >= 0 ? str.slice(hashIdx) : "";
        locationObj.href = str;
      },
    },
    localStorage: storage,
    innerWidth: 1280,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(type, ev = {}) {
      const fns = winListeners.get(type) || [];
      for (const fn of fns) fn(ev);
    },
    removeEventListener() {},
    scrollTo() {},
  };

  const fakeDocument = {
    head,
    body,
    activeElement: null,
    createElement(tag) {
      return new FakeElement(tag);
    },
    createTextNode(text) {
      return String(text);
    },
    createDocumentFragment() {
      return new FakeElement("#FRAGMENT");
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener() {},
    getElementById() {
      return null;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevStorage = globalThis.localStorage;
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  globalThis.localStorage = storage;

  return {
    rootEl,
    storage,
    window: fakeWindow,
    appendedScripts,
    cleanup() {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
      if (prevDocument === undefined) delete globalThis.document;
      else globalThis.document = prevDocument;
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    },
  };
}

test("restorePresetView persists restored perspective for returning/edited sessions without polluting untouched first-time visitors", async () => {
  const data = await loadData();

  // Case 1: Returning user arrives via preset deep-link, edits/imports stats (triggering persist),
  // then clicks 「恢复上次视角」 -> localStorage must persist restored PVE/singer view + edited atk.
  const stored = makeUserStoredState(data);
  const env1 = createFakeDomEnv({
    search: "?mode=pvp-offense&pathway=demoness&target=balanced&from=demoness-s2-gvg-12-20",
    initialStorage: { [STORE_KEY]: JSON.stringify(stored) },
  });
  try {
    const app = mountCalculatorApp(env1.rootEl, { data });
    assert.equal(app.state.mode, "pvp-offense");
    assert.equal(app.state.myPathway, "demoness");
    assert.equal(app.state.myOffense.atk, 16200);

    // Simulate user editing/importing stats during preset session (persists pvp-offense/demoness to storage)
    app.state.myOffense.atk = 18888;
    app.ui.isUsingDefaultOffenseSample = false;
    app.persist();
    const midStored = JSON.parse(env1.storage.getItem(STORE_KEY));
    assert.equal(midStored.mode, "pvp-offense");
    assert.equal(midStored.myOffense.atk, 18888);

    // User clicks 「恢复上次视角」
    app.restorePresetView();
    assert.equal(app.state.mode, "pve");
    assert.equal(app.state.myPathway, "singer");
    assert.equal(app.state.dungeonId, "sanctum-2-152");
    assert.equal(app.state.myOffense.atk, 18888);
    assert.equal(env1.window.location.search, "");

    // Regression check: localStorage must now store the restored PVE/singer view + atk=18888
    const afterRestore = JSON.parse(env1.storage.getItem(STORE_KEY));
    assert.equal(afterRestore.mode, "pve");
    assert.equal(afterRestore.myPathway, "singer");
    assert.equal(afterRestore.dungeonId, "sanctum-2-152");
    assert.equal(afterRestore.myOffense.atk, 18888);

    // Simulated reload with empty query must land on PVE/singer with atk=18888
    const reloaded = resolveStartupState({
      search: env1.window.location.search,
      hash: env1.window.location.hash,
      storedState: loadStoredState(data, env1.storage),
      data,
    });
    assert.equal(reloaded.state.mode, "pve");
    assert.equal(reloaded.state.myPathway, "singer");
    assert.equal(reloaded.state.myOffense.atk, 18888);
  } finally {
    env1.cleanup();
  }

  // Case 2: Untouched first-time visitor arriving via preset deep-link clicks 「恢复上次视角」
  // -> must NOT prematurely write default sample data to localStorage.
  const env2 = createFakeDomEnv({
    search: "?mode=pvp-offense&pathway=demoness&target=balanced",
  });
  try {
    const app = mountCalculatorApp(env2.rootEl, { data });
    assert.equal(app.state.mode, "pvp-offense");
    assert.equal(env2.storage.getItem(STORE_KEY), null);
    app.restorePresetView();
    assert.equal(app.state.mode, "pve");
    assert.equal(env2.storage.getItem(STORE_KEY), null, "untouched first-time visitor must not pollute localStorage");
  } finally {
    env2.cleanup();
  }

  // Case 3: First-time visitor edits a defense stat during ?mode=pvp-defense preset then restores
  // -> must persist restored PVE view + edited defense stat.
  const env3 = createFakeDomEnv({
    search: "?mode=pvp-defense&pathway=demoness&target=high-pierce-melee",
  });
  try {
    const app = mountCalculatorApp(env3.rootEl, { data });
    app.state.myDefense.def = 9321;
    app.persist();
    app.restorePresetView();
    const persisted = JSON.parse(env3.storage.getItem(STORE_KEY));
    assert.equal(persisted.mode, "pve");
    assert.equal(persisted.myDefense.def, 9321);
  } finally {
    env3.cleanup();
  }
});

test("open=import resolves targetKey lazily after async importer load rather than locking stale mount target", async () => {
  const data = await loadData();
  const openedCalls = [];
  const env = createFakeDomEnv({
    search: "?mode=pvp-offense&pathway=demoness&open=import",
  });
  try {
    const app = mountCalculatorApp(env.rootEl, {
      data,
      importerHref: "static/calc-importer.test.js",
    });
    assert.equal(app.ui.activePanelTargetKey, "myOffense");
    assert.equal(env.appendedScripts.length, 1, "expected lazy importer script tag appended on open=import");

    // Simulate user switching mode to PVP defense while calc-importer script is still loading
    app.state.mode = "pvp-defense";
    app.renderInputColumn();
    assert.equal(app.ui.activePanelTargetKey, "myDefense");

    // Now lazy importer script finishes loading
    env.window.__LAOLUO_CALC_IMPORTER__ = {
      openImportDialog(_host, opts) {
        openedCalls.push(opts);
      },
    };
    env.appendedScripts[0].dispatchEvent("load");
    await new Promise((r) => setImmediate(r));

    assert.equal(openedCalls.length, 1);
    assert.equal(
      openedCalls[0].targetKey,
      "myDefense",
      "open=import must target the latest activePanelTargetKey after lazy load resolves",
    );
    assert.equal(openedCalls[0].tab, "paste");
  } finally {
    env.cleanup();
  }
});

test("?mode=heal&pathway=spectator&from=combos and target=direct switch view without mutating stored stats", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);
  stored.myHeal = {
    atk: 11200,
    baseHealEnh: 480,
    directHealEnh: 960,
    skEnh: 1850,
    healAmp: -10,
    targetRecvMod: -15,
    sceneHealMod: 25,
    skillLv: 70,
  };
  stored.healOptions = { convert: true, talent: true };
  const storedSnapshot = JSON.stringify(stored);

  // 1. combos deep link switches to heal without overwriting hidden combat pathway or stored stats
  const healPreset = resolveStartupState({
    search: "?mode=heal&pathway=spectator&from=combos",
    storedState: stored,
    data,
  });
  assert.equal(healPreset.source, "preset");
  assert.equal(healPreset.state.mode, "heal");
  assert.equal(
    healPreset.state.myPathway,
    stored.myPathway,
    "heal deep-link must NOT silently overwrite hidden combat pathway",
  );
  assert.equal(healPreset.state.healOptions.convert, true);
  assert.equal(healPreset.state.healOptions.talent, true);
  assert.equal(healPreset.activePreset.query.from.id, "combos");
  assert.equal(healPreset.activePreset.query.from.href, "combos.html");
  assert.deepEqual(healPreset.state.myOffense, stored.myOffense);
  assert.deepEqual(healPreset.state.myDefense, stored.myDefense);
  assert.deepEqual(healPreset.state.myHeal, stored.myHeal);
  assert.equal(JSON.stringify(stored), storedSnapshot, "must not mutate stored object");

  // 2. ?mode=heal&target=direct toggles convert=false without overwriting myHeal
  const directPreset = resolveStartupState({
    search: "?mode=heal&target=direct",
    storedState: stored,
    data,
  });
  assert.equal(directPreset.state.mode, "heal");
  assert.equal(directPreset.state.healOptions.convert, false);
  assert.equal(directPreset.state.healOptions.talent, true);
  assert.equal(directPreset.activePreset.query.target, "direct");
  assert.equal(directPreset.activePreset.query.targetLabel, "直填治疗增强");
  assert.deepEqual(directPreset.state.myHeal, stored.myHeal);

  // 3. Mismatched targets are safely ignored
  assert.equal(parsePresetQuery("?mode=heal&target=balanced", data).target, null);
  assert.equal(parsePresetQuery("?mode=pve&target=direct", data).target, null);
  assert.equal(parsePresetQuery("?mode=heal&target=convert", data).targetLabel, "进攻属性换算");

  // 4. #v2= share hash still takes priority over ?mode=heal&pathway=spectator&from=combos
  const shared = createInitialState(data, { withSamples: false });
  shared.mode = "pvp-offense";
  shared.myOffense = { atk: 19999, pd: 8000 };
  const sharedRes = resolveStartupState({
    hash: encodeShareHash(data, shared),
    search: "?mode=heal&pathway=spectator&from=combos",
    storedState: stored,
    data,
  });
  assert.equal(sharedRes.source, "share");
  assert.equal(sharedRes.state.mode, "pvp-offense");
  assert.equal(sharedRes.state.myOffense.atk, 19999);
});

test("restoreViewSnapshot preserves healConvert and myHeal edits across mode switches", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);
  stored.mode = "pve";
  stored.myPathway = "singer";
  stored.healOptions = { convert: true, talent: false };
  stored.myHeal = { atk: 10000, baseHealEnh: 300, directHealEnh: 850 };

  const startup = resolveStartupState({
    search: "?mode=heal&pathway=spectator&target=direct&from=combos",
    storedState: stored,
    data,
  });
  assert.equal(startup.state.mode, "heal");
  assert.equal(startup.state.healOptions.convert, false);
  startup.state.myHeal.directHealEnh = 1234;

  const restored = restoreViewSnapshot(startup.state, startup.activePreset.previousView, data, {
    isUsingDefaultOffenseSample: false,
  });
  assert.equal(restored.mode, "pve");
  assert.equal(restored.myPathway, "singer");
  assert.equal(restored.healOptions.convert, true);
  assert.equal(restored.myHeal.directHealEnh, 1234);

  // Reverse direction: start from heal/direct, visit pvp-offense, restore heal/direct
  const healBase = createInitialState(data, { withSamples: false });
  healBase.mode = "heal";
  healBase.myPathway = "spectator";
  healBase.healOptions = { convert: false, talent: true };
  const prevSnap = captureViewSnapshot(healBase);
  const pvpPreset = parsePresetQuery("?mode=pvp-offense&pathway=demoness&target=balanced", data);
  const visited = applyPresetToState(healBase, pvpPreset, data);
  assert.equal(visited.mode, "pvp-offense");
  const back = restoreViewSnapshot(visited, prevSnap, data);
  assert.equal(back.mode, "heal");
  assert.equal(back.myPathway, "spectator");
  assert.equal(back.healOptions.convert, false);
});

test("#v2= share hash round-trip for heal mode and scaled builtin opponent divinity", async () => {
  const data = await loadData();

  // 1. Heal mode round-trip including negative modifiers & healOptions
  const healState = createInitialState(data, { withSamples: false });
  healState.mode = "heal";
  healState.myPathway = "spectator";
  healState.myHeal = {
    atk: 11800,
    baseHealEnh: 512,
    directHealEnh: 1024,
    skEnh: 1920,
    pd: 5400,
    ignorePct: 28,
    critDmg: 162.5,
    deep: 12,
    ctrlAcc: 420,
    ctrlEnh: 380,
    skillLv: 70,
    healAmp: -15,
    targetRecvMod: -25,
    sceneHealMod: 40,
  };
  healState.healOptions = { convert: false, talent: true };
  const healHash = encodeShareHash(data, healState);
  assert.ok(healHash.startsWith("#v2="));
  const healDecoded = decodeShareHash(data, healHash);
  assert.equal(healDecoded.mode, "heal");
  assert.equal(healDecoded.myPathway, "spectator");
  assert.deepEqual(healDecoded.myHeal, healState.myHeal);
  assert.deepEqual(healDecoded.healOptions, { convert: false, talent: true });

  // 2. Builtin PVP-offense opponent divinity scaling round-trip (50 and 0) and null identity
  const offBase = createInitialState(data, { withSamples: false });
  offBase.mode = "pvp-offense";
  offBase.opponent.defSource = { kind: "builtin", id: "balanced" };
  offBase.opponent.defDivinity = null;
  const resolvedDefault = resolveOpponentDef(data, offBase);
  assert.equal(resolvedDefault.scaledDivinity, undefined);
  assert.equal(resolvedDefault.stats, resolvedDefault.preset.stats);

  offBase.opponent.defDivinity = 50;
  const resolved50 = resolveOpponentDef(data, offBase);
  assert.equal(resolved50.scaledDivinity, 50);
  assert.match(resolved50.label, /神性 50级/);
  assert.match(resolved50.badge, /50级$/);
  const offHash = encodeShareHash(data, offBase);
  const offDecoded = decodeShareHash(data, offHash);
  assert.equal(offDecoded.mode, "pvp-offense");
  assert.equal(offDecoded.opponent.defSource.kind, "builtin");
  assert.equal(offDecoded.opponent.defDivinity, 50);

  offBase.opponent.defDivinity = 0;
  const offZeroDecoded = decodeShareHash(data, encodeShareHash(data, offBase));
  assert.equal(offZeroDecoded.opponent.defDivinity, 0);

  // 3. Builtin PVP-defense opponent divinity scaling round-trip
  const defBase = createInitialState(data, { withSamples: false });
  defBase.mode = "pvp-defense";
  defBase.opponent.atkSource = { kind: "builtin", id: data.pvpDefensePresets[0].id };
  defBase.opponent.atkDivinity = 55;
  const defResolved55 = resolveOpponentAtk(data, defBase);
  assert.equal(defResolved55.scaledDivinity, 55);
  assert.match(defResolved55.label, /神性 55级/);
  const defDecoded = decodeShareHash(data, encodeShareHash(data, defBase));
  assert.equal(defDecoded.mode, "pvp-defense");
  assert.equal(defDecoded.opponent.atkDivinity, 55);

  // 4. LocalStorage v2 round-trip clamps negative heal modifiers to [min, max] and accepts legacy v2 without heal fields
  const clamped = sanitizeMap(
    { healAmp: -120, targetRecvMod: -150, sceneHealMod: 999, baseHealEnh: -5 },
    ALL_HEAL_KEYS,
  );
  assert.deepEqual(clamped, { healAmp: -95, targetRecvMod: -100, sceneHealMod: 300, baseHealEnh: 0 });

  const mem = makeMemoryStorage();
  const fullHeal = makeUserStoredState(data);
  fullHeal.mode = "heal";
  fullHeal.myHeal = healState.myHeal;
  fullHeal.healOptions = { convert: false, talent: true };
  fullHeal.opponent.defDivinity = 48;
  fullHeal.opponent.atkDivinity = 45;
  fullHeal.importMeta.myHeal = {
    source: "ocr",
    importMode: "heal",
    importedKeys: ["atk", "directHealEnh", "healAmp"],
    carryKeys: [],
    skippedKeys: [],
    importTimestamp: 1700000000000,
    reviewed: true,
  };
  saveStoredState(fullHeal, mem);
  const reloadedHeal = loadStoredState(data, mem);
  assert.equal(reloadedHeal.mode, "heal");
  assert.deepEqual(reloadedHeal.myHeal, healState.myHeal);
  assert.deepEqual(reloadedHeal.healOptions, { convert: false, talent: true });
  assert.equal(reloadedHeal.opponent.defDivinity, 48);
  assert.equal(reloadedHeal.opponent.atkDivinity, 45);
  assert.equal(reloadedHeal.importMeta.myHeal.importMode, "heal");

  const legacyV2 = makeUserStoredState(data);
  delete legacyV2.myHeal;
  delete legacyV2.healOptions;
  delete legacyV2.opponent.defDivinity;
  delete legacyV2.opponent.atkDivinity;
  delete legacyV2.importMeta.myHeal;
  const legacyMem = makeMemoryStorage({ [STORE_KEY]: JSON.stringify(legacyV2) });
  const loadedLegacy = loadStoredState(data, legacyMem);
  assert.deepEqual(loadedLegacy.myHeal, {});
  assert.deepEqual(loadedLegacy.healOptions, { convert: true, talent: false });
  assert.equal(loadedLegacy.opponent.defDivinity, null);
  assert.equal(loadedLegacy.opponent.atkDivinity, null);
  assert.equal(loadedLegacy.importMeta.myHeal, null);
  assert.equal(loadedLegacy.snapshotA.heal, null);
});

function walkFakeNodes(root, pred, out = []) {
  if (!root || typeof root !== "object") return out;
  if (pred(root)) out.push(root);
  for (const child of root.children || []) {
    walkFakeNodes(child, pred, out);
  }
  return out;
}

test("Module 1 P0/P1: share preview safe merge, save-to-library, import-as-opponent, exit cleanup & hashchange", async () => {
  const data = await loadData();
  const stored = makeUserStoredState(data);
  stored.myHeal = { atk: 12000, baseHealEnh: 600, directHealEnh: 1350 };
  stored.healOptions = { convert: false, talent: true };
  stored.library.defense.push({ id: "def-1", name: "我的肉套", stats: { def: 8500, maxHp: 70000 } });
  stored.snapshotA.pve = { myPanel: { atk: 15000 }, pathwayId: "singer", targetId: "sanctum-2-150", savedAt: 1700000000000 };
  stored.snapshotA.heal = { myPanel: { atk: 11000, baseHealEnh: 500 }, healOptions: { convert: true, talent: false }, savedAt: 1700000000000 };
  stored.compareRef.pve = "off-1";

  // Build teammate PVP-offense share hash with custom opponent note
  const mate = createInitialState(data, { withSamples: false });
  mate.mode = "pvp-offense";
  mate.myPathway = "demoness";
  mate.myOffense = { atk: 18888, pd: 5500, divinity: 41 };
  mate.myDefense = { def: 7777, armor: 1800, divinity: 41 };
  mate.opponent.customDef = { def: 6900, armor: 1400, divinity: 41 };
  mate.opponent.customDefNote = "区一肉盾";
  mate.opponent.defSource = { kind: "custom" };
  const mateHash = encodeShareHash(data, mate);

  // Verify custom opponent note round-trips cleanly without "自定义对手（自定义对手）"
  const mateDecoded = decodeShareHash(data, mateHash);
  assert.equal(mateDecoded.opponent.customDefNote, "区一肉盾");
  assert.equal(resolveOpponentDef(data, mateDecoded).label, "自定义对手（区一肉盾）");

  // Also verify empty custom note doesn't produce duplicate wording
  mate.opponent.customDefNote = "";
  const mateNoNoteDecoded = decodeShareHash(data, encodeShareHash(data, mate));
  assert.notEqual(mateNoNoteDecoded.opponent.customDefNote, "自定义对手");
  assert.ok(!resolveOpponentDef(data, mateNoNoteDecoded).label.includes("自定义对手（自定义对手）"));

  // 1. Pure mergePreviewIntoSavedState preserves 100% of library, snapshotA, compareRef, myHeal, other opponent side
  const merged = mergePreviewIntoSavedState(stored, mateDecoded, data);
  assert.equal(merged.mode, "pvp-offense");
  assert.equal(merged.myOffense.atk, 18888);
  assert.equal(merged.myPathway, "demoness");
  assert.deepEqual(merged.myDefense, stored.myDefense);
  assert.deepEqual(merged.myHeal, stored.myHeal);
  assert.deepEqual(merged.healOptions, stored.healOptions);
  assert.deepEqual(merged.library, stored.library);
  assert.deepEqual(merged.snapshotA, stored.snapshotA);
  assert.deepEqual(merged.compareRef, stored.compareRef);
  assert.deepEqual(merged.opponent.customAtk, stored.opponent.customAtk);

  // 2. UI test: preview disables "存方案", clicking "覆盖当前模式（保留方案库）" merges cleanly & clears URL search+hash
  const env1 = createFakeDomEnv({
    search: "?mode=pve",
    hash: mateHash,
    initialStorage: { [STORE_KEY]: JSON.stringify(stored) },
  });
  try {
    const app = mountCalculatorApp(env1.rootEl, { data });
    assert.equal(app.ui.isPreviewBannerVisible, true);
    const saveLibBtnInPanel = walkFakeNodes(
      app.dom.inputCol,
      (n) => n.tagName === "BUTTON" && n.textContent === "存方案",
    )[0];
    assert.ok(saveLibBtnInPanel && saveLibBtnInPanel.disabled, "存方案 button must be disabled during preview");

    const mergeBtn = walkFakeNodes(
      app.dom.bannerHost,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("覆盖当前模式"),
    )[0];
    assert.ok(mergeBtn);
    mergeBtn.click();

    assert.equal(app.ui.isPreviewBannerVisible, false);
    assert.equal(env1.window.location.hash, "");
    assert.equal(env1.window.location.search, "");
    const persisted = JSON.parse(env1.storage.getItem(STORE_KEY));
    assert.equal(persisted.myOffense.atk, 18888);
    assert.equal(persisted.library.offense.length, 1);
    assert.equal(persisted.library.defense.length, 1);
    assert.equal(persisted.myHeal.directHealEnh, 1350);
    assert.equal(persisted.snapshotA.heal.myPanel.atk, 11000);
  } finally {
    env1.cleanup();
  }

  // 3. UI test: "另存为方案库" keeps user's active panel untouched and adds shared panel to library
  const env2 = createFakeDomEnv({
    hash: mateHash,
    initialStorage: { [STORE_KEY]: JSON.stringify(stored) },
  });
  try {
    const app = mountCalculatorApp(env2.rootEl, { data });
    const toLibBtn = walkFakeNodes(
      app.dom.bannerHost,
      (n) => n.tagName === "BUTTON" && n.textContent === "另存为方案库",
    )[0];
    assert.ok(toLibBtn);
    toLibBtn.click();
    assert.equal(app.ui.isPreviewBannerVisible, false);
    assert.equal(app.state.mode, "pve");
    assert.equal(app.state.myOffense.atk, 16200, "active offense panel must remain untouched");
    assert.equal(app.state.library.offense.length, 2);
    assert.equal(app.state.library.offense[0].stats.atk, 18888);
  } finally {
    env2.cleanup();
  }

  // 4. UI test: "导入为 PVP 对手" keeps user's own panels & library untouched
  const env3 = createFakeDomEnv({
    hash: mateHash,
    initialStorage: { [STORE_KEY]: JSON.stringify(stored) },
  });
  try {
    const app = mountCalculatorApp(env3.rootEl, { data });
    const asOppBtn = walkFakeNodes(
      app.dom.bannerHost,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("导入为 PVP 对手"),
    )[0];
    assert.ok(asOppBtn);
    asOppBtn.click();
    assert.equal(app.ui.isPreviewBannerVisible, false);
    assert.equal(app.state.mode, "pvp-defense");
    assert.equal(app.state.opponent.customAtk.atk, 18888);
    assert.equal(app.state.myOffense.atk, 16200);
    assert.equal(app.state.library.offense.length, 1);
  } finally {
    env3.cleanup();
  }

  // 5. First-time visitor exiting preview recovers sample banner + isUsingDefaultOffenseSample, and clears undo/notice
  const env4 = createFakeDomEnv({ hash: mateHash });
  try {
    const app = mountCalculatorApp(env4.rootEl, { data });
    app.ui.importUndoByTarget.myHeal = { prevPanel: { atk: 1 } };
    app.ui.panelNotice = { tone: "ok", text: "stale" };
    const exitBtn = walkFakeNodes(
      app.dom.bannerHost,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("退出"),
    )[0];
    assert.ok(exitBtn);
    exitBtn.click();
    assert.equal(app.ui.isPreviewBannerVisible, false);
    assert.equal(app.ui.isSampleBannerVisible, true);
    assert.equal(app.ui.isUsingDefaultOffenseSample, true);
    assert.equal(app.ui.importUndoByTarget.myHeal, null);
    assert.equal(app.ui.panelNotice, null);
    assert.equal(env4.storage.getItem(STORE_KEY), null, "exiting preview must not write localStorage for first-time visitor");
  } finally {
    env4.cleanup();
  }

  // 6. Live in-page hashchange enters preview and exits back to pre-preview state
  const env5 = createFakeDomEnv({
    initialStorage: { [STORE_KEY]: JSON.stringify(stored) },
  });
  try {
    const app = mountCalculatorApp(env5.rootEl, { data });
    assert.equal(app.ui.isPreviewBannerVisible, false);
    assert.equal(app.state.myOffense.atk, 16200);
    env5.window.location.hash = mateHash;
    env5.window.dispatchEvent("hashchange");
    assert.equal(app.ui.isPreviewBannerVisible, true);
    assert.equal(app.state.myOffense.atk, 18888);
    const exitBtn = walkFakeNodes(
      app.dom.bannerHost,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("退出"),
    )[0];
    exitBtn.click();
    assert.equal(app.ui.isPreviewBannerVisible, false);
    assert.equal(app.state.myOffense.atk, 16200);
  } finally {
    env5.cleanup();
  }
});

test("Module 1 P0/P1: input blur clamp, atk avg sample flag, browse-only guard, A/B restore pathway, undo & summary", async () => {
  const data = await loadData();

  // 1. relevantKeysForMode supports healDirect option
  assert.deepEqual(relevantKeysForMode("heal", { healDirect: true }), [...HEAL_DIRECT_KEYS]);
  assert.ok(relevantKeysForMode("heal").includes("skEnh"));
  assert.ok(!relevantKeysForMode("heal", { healDirect: true }).includes("skEnh"));

  // 2. ?mode=pve without `from` on first-time visitor (already pve) must NOT trigger redundant preset banner
  const noopPve = resolveStartupState({ search: "?mode=pve", storedState: null, data });
  assert.equal(noopPve.activePreset, null);
  assert.equal(noopPve.source, "sample");

  // 3. First-time visitor browsing modes does not write localStorage; atk avg clears default sample flag; blur clamps DOM
  const env1 = createFakeDomEnv();
  try {
    const app = mountCalculatorApp(env1.rootEl, { data });
    // Contract checks: ui fields & choose tab order
    assert.equal(app.ui.statView, "matrix");
    assert.deepEqual(app.ui.sealedSim, { activeIds: [], lv: 70, star: 2 });
    assert.equal(app.ui.multiSwap, null);

    // Browse to PVP offense and back to PVE -> must NOT write localStorage
    const pvpOffTab = walkFakeNodes(app.dom.toolbar, (n) => n.id === "calc-mode-tab-pvp-offense")[0];
    const pveTab = walkFakeNodes(app.dom.toolbar, (n) => n.id === "calc-mode-tab-pve")[0];
    pvpOffTab.click();
    assert.equal(env1.storage.getItem(STORE_KEY), null, "browse-only mode switch must not pollute localStorage");
    const pveTab2 = walkFakeNodes(app.dom.toolbar, (n) => n.id === "calc-mode-tab-pve")[0];
    pveTab2.click();
    assert.equal(env1.storage.getItem(STORE_KEY), null);

    // Input clamp write-back on blur (ignorePct max = 100)
    const igInput = walkFakeNodes(app.dom.inputCol, (n) => n.tagName === "INPUT" && n.name === "ignorePct")[0];
    assert.ok(igInput);
    igInput.value = "999";
    igInput.dispatchEvent("input");
    assert.equal(app.state.myOffense.ignorePct, 100);
    igInput.dispatchEvent("blur");
    assert.equal(igInput.value, "100", "blur must write clamped value back to DOM input");
  } finally {
    env1.cleanup();
  }

  // 4. makeAtkAvgBar clears isUsingDefaultOffenseSample so switching PVE -> PVP keeps entered attack
  const envAvg = createFakeDomEnv();
  try {
    const app = mountCalculatorApp(envAvg.rootEl, { data });
    assert.equal(app.ui.isUsingDefaultOffenseSample, true);
    const minIn = walkFakeNodes(app.dom.inputCol, (n) => n.id === "calc-atk-min")[0];
    const maxIn = walkFakeNodes(app.dom.inputCol, (n) => n.id === "calc-atk-max")[0];
    const applyBtn = walkFakeNodes(app.dom.inputCol, (n) => n.tagName === "BUTTON" && n.textContent === "填入均值")[0];
    minIn.value = "18000";
    maxIn.value = "20000";
    applyBtn.click();
    assert.equal(app.state.myOffense.atk, 19000);
    assert.equal(app.ui.isUsingDefaultOffenseSample, false);
    assert.equal(app.ui.isSampleBannerVisible, false);
    const pvpOffTab = walkFakeNodes(app.dom.toolbar, (n) => n.id === "calc-mode-tab-pvp-offense")[0];
    pvpOffTab.click();
    assert.equal(app.state.myOffense.atk, 19000, "entered attack via avg bar must survive PVE -> PVP switch");
  } finally {
    envAvg.cleanup();
  }

  // 5. Undo on clear + closing notice × keeps undo alive + A/B restore restores myPathway + target divinity tracking
  const stored = makeUserStoredState(data);
  const env2 = createFakeDomEnv({
    search: "?mode=pvp-offense&target=balanced&from=gvg",
    initialStorage: { [STORE_KEY]: JSON.stringify(stored) },
  });
  try {
    const app = mountCalculatorApp(env2.rootEl, { data });
    assert.ok(app.ui.activePreset);

    // Manual mode switch clears activePreset and location.search
    const pveTab = walkFakeNodes(app.dom.toolbar, (n) => n.id === "calc-mode-tab-pve")[0];
    pveTab.click();
    assert.equal(app.ui.activePreset, null);
    assert.equal(env2.window.location.search, "");

    // Clear offense -> undo survives clicking × on notice
    const clearBtn = walkFakeNodes(app.dom.inputCol, (n) => n.tagName === "BUTTON" && n.textContent === "清空")[0];
    clearBtn.click();
    assert.equal(app.state.myOffense.atk, undefined);
    assert.ok(app.ui.importUndoByTarget.myOffense);
    const closeNotice = walkFakeNodes(app.dom.panelNoticeSlot, (n) => n.className.includes("calc-notice-close"))[0];
    assert.ok(closeNotice);
    closeNotice.click();
    assert.equal(app.ui.panelNotice, null);
    assert.ok(app.ui.importUndoByTarget.myOffense, "closing notice × must NOT destroy undo record");
    applyUndoImport(app, "myOffense");
    assert.equal(app.state.myOffense.atk, 16200);

    // Cross-side divinity undo restores other side's importMeta
    app.state.importMeta.myDefense = {
      source: "paste",
      importMode: "pvp-defense",
      importedKeys: ["def"],
      carryKeys: ["divinity"],
      skippedKeys: [],
      importTimestamp: 1700000000000,
      reviewed: false,
    };
    app.ui.importUndoByTarget.myOffense = {
      prevPanel: { ...app.state.myOffense },
      prevImportMeta: null,
      mirroredDivinityChanged: true,
      hadMirroredDivinity: true,
      prevMirroredDivinity: 42,
      prevOtherImportMeta: { ...app.state.importMeta.myDefense, carryKeys: ["divinity"], reviewed: false },
      label: "粘贴导入",
    };
    app.state.myDefense.divinity = 50;
    app.state.importMeta.myDefense.carryKeys = [];
    app.state.importMeta.myDefense.reviewed = true;
    applyUndoImport(app, "myOffense");
    assert.equal(app.state.myDefense.divinity, 42);
    assert.deepEqual(app.state.importMeta.myDefense.carryKeys, ["divinity"]);
    assert.equal(app.state.importMeta.myDefense.reviewed, false);

    // A/B snapshot target key changes when builtin opponent divinity changes
    app.state.mode = "pvp-offense";
    app.state.opponent.defSource = { kind: "builtin", id: "balanced" };
    app.state.opponent.defDivinity = null;
    const keyDefault = snapshotTargetKey(data, app.state);
    app.state.opponent.defDivinity = 55;
    const key55 = snapshotTargetKey(data, app.state);
    assert.notEqual(keyDefault, key55);

    // A/B restore restores myPathway
    app.state.mode = "pve";
    app.state.myPathway = "demoness";
    app.state.snapshotA.pve = {
      myPanel: { ...stored.myOffense, atk: 15555 },
      pathwayId: "singer",
      targetId: "sanctum-2-152",
      savedAt: Date.now(),
    };
    app.ui.activeTab = "ab";
    app.renderResultColumn();
    const expandBtn = walkFakeNodes(app.dom.resultCol, (n) => n.tagName === "BUTTON" && n.textContent === "展开全部")[0];
    assert.ok(expandBtn, "A/B view should expose 展开全部 button");
    expandBtn.click();
    assert.equal(app.ui.abExpandAll, true);
    const restoreAbBtn = walkFakeNodes(app.dom.resultCol, (n) => n.tagName === "BUTTON" && n.textContent === "恢复换前属性")[0];
    assert.ok(restoreAbBtn);
    restoreAbBtn.click();
    assert.equal(app.state.myOffense.atk, 15555);
    assert.equal(app.state.myPathway, "singer", "A/B restore must restore myPathway");

    // Diagnostic summary text works across combat & heal modes with zero banned words
    const pveSummary = buildDiagnosticSummaryText(app);
    assert.ok(pveSummary && pveSummary.includes("【S2 计算器体检】") && pveSummary.includes("#v2="));
    app.state.mode = "heal";
    app.state.myHeal = { atk: 12000, baseHealEnh: 600, directHealEnh: 1300 };
    const healSummary = buildDiagnosticSummaryText(app);
    assert.ok(healSummary && healSummary.includes("观众 · 治疗") && healSummary.includes("#v2="));
    for (const banned of ["白沐", "baimu", "80111", "80211", "压穿"]) {
      assert.ok(!pveSummary.includes(banned) && !healSummary.includes(banned));
    }
  } finally {
    env2.cleanup();
  }

  // 6. Corrupted v2 localStorage falls back cleanly to v1 migration
  const fallbackMem = makeMemoryStorage({
    [STORE_KEY]: "{broken-json",
    [LEGACY_STORE_KEY]: JSON.stringify({
      version: 1,
      mode: "pve",
      myPathway: "seer",
      myOffense: { atk: 14444 },
    }),
  });
  const recovered = loadStoredState(data, fallbackMem);
  assert.equal(recovered.version, 2);
  assert.equal(recovered.myPathway, "seer");
  assert.equal(recovered.myOffense.atk, 14444);
});
