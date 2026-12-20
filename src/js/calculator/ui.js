/* ==========================================================================
   ui.js — S2 Unified Attribute Calculator UI (Zero innerHTML, Zero inline JS)
   Reads bundled CALC_DATA & CALC_ENGINE via window.__LAOLUO_CALC_BOOTSTRAP__.
   ========================================================================== */
(function () {
  "use strict";

  const rootEl = document.getElementById("calc-app");
  if (!rootEl) return;

  const bootstrap = window.__LAOLUO_CALC_BOOTSTRAP__;
  if (!bootstrap || !bootstrap.data || !bootstrap.engine) return;
  const DATA = bootstrap.data;
  const E = bootstrap.engine;
  const IMP = bootstrap.importer || null;
  const OCR_REF_HREF = typeof bootstrap.ocrRefHref === "string" ? bootstrap.ocrRefHref : "";
  try {
    delete window.__LAOLUO_CALC_BOOTSTRAP__;
  } catch {
    window.__LAOLUO_CALC_BOOTSTRAP__ = undefined;
  }

  const STORE_KEY = "laoluo.calc.v2";
  const LEGACY_STORE_KEY = "laoluo.calc.v1";
  const MAX_LIBRARY_ITEMS = 12;
  const COMPARE_MODES = ["pve", "pvp-offense", "pvp-defense"];
  const MODE_LABELS = {
    pve: "PVE 副本",
    "pvp-offense": "PVP 测输出",
    "pvp-defense": "PVP 测坦度",
  };
  const PVP_DEFAULT_DIVINITY = Number.isFinite(Number(DATA.pvpDefaultDivinity))
    ? Number(DATA.pvpDefaultDivinity)
    : 37;

  const STEP_STATS_OFFENSE = [
    { key: "pd", label: "破防" },
    { key: "atk", label: "攻击" },
    { key: "ignorePct", label: "忽视防御", unit: "%" },
    { key: "armorBreak", label: "破甲" },
    { key: "pen", label: "穿刺" },
    { key: "crit", label: "暴击" },
    { key: "critDmg", label: "暴伤", unit: "%" },
    { key: "skEnh", label: "技能增强" },
    { key: "deep", label: "伤害加深", unit: "%" },
  ];

  const STEP_STATS_DEFENSE = [
    { key: "def", label: "防御" },
    { key: "armor", label: "护甲" },
    { key: "block", label: "格挡" },
    { key: "antiCrit", label: "抗暴击" },
    { key: "skResist", label: "技能抵挡" },
    { key: "reduce", label: "减伤", unit: "%" },
    { key: "dmgReduce", label: "伤害减免", unit: "%" },
    { key: "maxHp", label: "最大生命值" },
  ];

  // Field definitions (strictly plain Chinese, zero academic jargon)
  const OFFENSE_CORE = [
    { key: "atk", label: "攻击", max: 9999999, step: "any", placeholder: "填面板攻击" },
    { key: "pd", label: "破防", max: 9999999, step: "any", placeholder: "斜杠前，如 4300" },
    { key: "ignorePct", label: "忽视防御", unit: "%", max: 100, step: "any", placeholder: "斜杠后，如 37" },
    { key: "armorBreak", label: "破甲", max: 9999999, step: "any" },
    { key: "pen", label: "穿刺", max: 9999999, step: "any" },
    { key: "crit", label: "暴击", max: 9999999, step: "any" },
    { key: "critDmg", label: "暴伤", unit: "%", max: 500, step: "any", placeholder: "如 164.2（总倍率）" },
    { key: "skEnh", label: "技能增强", max: 9999999, step: "any" },
  ];

  const PVE_ADVANCED = [
    { key: "deep", label: "伤害加深", unit: "%", max: 500, step: "any" },
    { key: "monsterSpec", label: "怪物专攻", max: 9999999, step: "any" },
    { key: "monsterSup", label: "怪物压制", unit: "%", max: 500, step: "any" },
    { key: "lastDmg", label: "最终伤害增强", max: 9999999, step: "any" },
    { key: "up", label: "增伤", unit: "%", max: 500, step: "any" },
    { key: "skillLv", label: "技能等级", max: 200, min: 1, step: "1", placeholder: "默认 70" },
    { key: "divinity", label: "神性等级", max: 150, min: 0, step: "1", placeholder: "70(37)级填37，留空同副本" },
  ];

  const PVP_OFFENSE_ADVANCED = [
    { key: "deep", label: "伤害加深", unit: "%", max: 500, step: "any" },
    { key: "pathAtk", label: "途径专攻", max: 9999999, step: "any" },
    { key: "pathSup", label: "途径压制", unit: "%", max: 500, step: "any" },
    { key: "lastDmg", label: "最终伤害增强", max: 9999999, step: "any" },
    { key: "up", label: "增伤", unit: "%", max: 500, step: "any" },
    { key: "skillLv", label: "技能等级", max: 200, min: 1, step: "1", placeholder: "默认 70" },
    { key: "divinity", label: "神性等级", max: 150, min: 0, step: "1", placeholder: "70(37)级填 37" },
  ];

  const DEFENSE_CORE = [
    { key: "def", label: "防御", max: 9999999, step: "any" },
    { key: "armor", label: "护甲", max: 9999999, step: "any" },
    { key: "skResist", label: "技能抵挡", max: 9999999, step: "any" },
    { key: "block", label: "格挡", max: 9999999, step: "any" },
    { key: "antiCrit", label: "抗暴击", max: 9999999, step: "any" },
    { key: "reduce", label: "减伤", unit: "%", max: 500, step: "any" },
    { key: "dmgReduce", label: "伤害减免", unit: "%", max: 100, step: "any" },
    { key: "maxHp", label: "最大生命值（选填）", max: 99999999, step: "any" },
  ];

  const DEFENSE_ADVANCED = [
    { key: "critDmgRed", label: "暴伤减免", unit: "%", max: 300, step: "any" },
    { key: "pathDef", label: "途径专防", max: 9999999, step: "any" },
    { key: "pathResist", label: "途径抵抗", unit: "%", max: 500, step: "any" },
    { key: "lastResist", label: "最终伤害抵挡", max: 9999999, step: "any" },
    { key: "divinity", label: "神性等级", max: 150, min: 0, step: "1", placeholder: "70(37)级填 37" },
  ];

  const OPP_DEF_CORE = [
    { key: "def", label: "对手防御", max: 9999999, step: "any" },
    { key: "armor", label: "对手护甲", max: 9999999, step: "any" },
    { key: "skResist", label: "对手技能抵挡", max: 9999999, step: "any" },
    { key: "block", label: "对手格挡", max: 9999999, step: "any" },
    { key: "antiCrit", label: "对手抗暴击", max: 9999999, step: "any" },
    { key: "reduce", label: "对手减伤", unit: "%", max: 500, step: "any" },
    { key: "dmgReduce", label: "对手伤害减免", unit: "%", max: 100, step: "any" },
    { key: "divinity", label: "对手神性等级", max: 150, min: 0, step: "1", placeholder: "70(37)级填 37" },
  ];

  const OPP_DEF_ADV = [
    { key: "critDmgRed", label: "对手暴伤减免", unit: "%", max: 300, step: "any" },
    { key: "pathDef", label: "对手途径专防", max: 9999999, step: "any" },
    { key: "pathResist", label: "对手途径抵抗", unit: "%", max: 500, step: "any" },
    { key: "lastResist", label: "对手终伤抵挡", max: 9999999, step: "any" },
  ];

  const OPP_DEF_FIELDS = [...OPP_DEF_CORE, ...OPP_DEF_ADV];

  const OPP_ATK_CORE = [
    { key: "atk", label: "对手攻击", max: 9999999, step: "any", placeholder: "填对手攻击" },
    { key: "pd", label: "对手破防", max: 9999999, step: "any", placeholder: "斜杠前，如 4300" },
    { key: "ignorePct", label: "对手忽视防御", unit: "%", max: 100, step: "any", placeholder: "斜杠后，如 37" },
    { key: "armorBreak", label: "对手破甲", max: 9999999, step: "any" },
    { key: "pen", label: "对手穿刺", max: 9999999, step: "any" },
    { key: "crit", label: "对手暴击", max: 9999999, step: "any" },
    { key: "critDmg", label: "对手暴伤", unit: "%", max: 500, step: "any", placeholder: "如 164.2" },
    { key: "skEnh", label: "对手技能增强", max: 9999999, step: "any" },
  ];

  const OPP_ATK_ADV = [
    { key: "deep", label: "对手伤害加深", unit: "%", max: 500, step: "any" },
    { key: "up", label: "对手增伤", unit: "%", max: 500, step: "any" },
    { key: "pathAtk", label: "对手途径专攻", max: 9999999, step: "any" },
    { key: "pathSup", label: "对手途径压制", unit: "%", max: 500, step: "any" },
    { key: "lastDmg", label: "对手终伤增强", max: 9999999, step: "any" },
    { key: "skillLv", label: "对手技能等级", max: 200, min: 1, step: "1", placeholder: "默认 70" },
    { key: "divinity", label: "对手神性等级", max: 150, min: 0, step: "1", placeholder: "70(37)级填 37" },
  ];

  const OPP_ATK_FIELDS = [...OPP_ATK_CORE, ...OPP_ATK_ADV];
  const OPP_DEF_KEYS = OPP_DEF_FIELDS.map((f) => f.key);
  const OPP_ATK_KEYS = OPP_ATK_FIELDS.map((f) => f.key);

  const OFFENSE_SOLVE_KEYS_PVE = [
    { key: "atk", label: "攻击" },
    { key: "pd", label: "破防" },
    { key: "ignorePct", label: "忽视防御", unit: "%" },
    { key: "armorBreak", label: "破甲" },
    { key: "pen", label: "穿刺" },
    { key: "crit", label: "暴击" },
    { key: "critDmg", label: "暴伤", unit: "%" },
    { key: "skEnh", label: "技能增强" },
    { key: "deep", label: "伤害加深", unit: "%" },
    { key: "up", label: "增伤", unit: "%" },
    { key: "monsterSpec", label: "怪物专攻" },
    { key: "monsterSup", label: "怪物压制", unit: "%" },
    { key: "lastDmg", label: "最终伤害增强" },
  ];

  const OFFENSE_SOLVE_KEYS_PVP = [
    { key: "atk", label: "攻击" },
    { key: "pd", label: "破防" },
    { key: "ignorePct", label: "忽视防御", unit: "%" },
    { key: "armorBreak", label: "破甲" },
    { key: "pen", label: "穿刺" },
    { key: "crit", label: "暴击" },
    { key: "critDmg", label: "暴伤", unit: "%" },
    { key: "skEnh", label: "技能增强" },
    { key: "deep", label: "伤害加深", unit: "%" },
    { key: "up", label: "增伤", unit: "%" },
    { key: "pathAtk", label: "途径专攻" },
    { key: "pathSup", label: "途径压制", unit: "%" },
    { key: "lastDmg", label: "最终伤害增强" },
  ];

  const DEFENSE_SOLVE_KEYS = [
    { key: "maxHp", label: "最大生命值" },
    { key: "def", label: "防御" },
    { key: "armor", label: "护甲" },
    { key: "skResist", label: "技能抵挡" },
    { key: "block", label: "格挡" },
    { key: "antiCrit", label: "抗暴击" },
    { key: "critDmgRed", label: "暴伤减免", unit: "%" },
    { key: "reduce", label: "减伤", unit: "%" },
    { key: "dmgReduce", label: "伤害减免", unit: "%" },
    { key: "pathDef", label: "途径专防" },
    { key: "pathResist", label: "途径抵抗", unit: "%" },
    { key: "lastResist", label: "最终伤害抵挡" },
  ];

  const ALL_OFFENSE_KEYS = [
    "atk",
    "pd",
    "ignorePct",
    "armorBreak",
    "pen",
    "crit",
    "critDmg",
    "skEnh",
    "deep",
    "up",
    "monsterSpec",
    "monsterSup",
    "pathAtk",
    "pathSup",
    "lastDmg",
    "skillLv",
    "divinity",
  ];

  const ALL_DEFENSE_KEYS = [
    "def",
    "armor",
    "skResist",
    "block",
    "antiCrit",
    "critDmgRed",
    "reduce",
    "dmgReduce",
    "pathDef",
    "pathResist",
    "lastResist",
    "maxHp",
    "divinity",
  ];

  const PCT_KEYS = new Set([
    "ignorePct",
    "critDmg",
    "deep",
    "up",
    "monsterSup",
    "pathSup",
    "critDmgRed",
    "reduce",
    "dmgReduce",
    "pathResist",
  ]);

  const FIELD_LABELS = {};
  [
    ...OFFENSE_CORE,
    ...PVE_ADVANCED,
    ...PVP_OFFENSE_ADVANCED,
    ...DEFENSE_CORE,
    ...DEFENSE_ADVANCED,
  ].forEach((f) => {
    FIELD_LABELS[f.key] = f.label.replace("（选填）", "");
  });

  const DEFAULT_DUNGEON_ID =
    DATA.dungeons.find((d) => d.id === "sanctum-2-150")?.id || DATA.dungeons[0].id;
  const DEFAULT_OFF_PRESET_ID = DATA.pvpOffensePresets[1]?.id || DATA.pvpOffensePresets[0].id;
  const DEFAULT_DEF_PRESET_ID = DATA.pvpDefensePresets[0]?.id || DATA.pvpDefensePresets[0].id;

  const FIELD_MAX = {};
  [...OFFENSE_CORE, ...PVE_ADVANCED, ...PVP_OFFENSE_ADVANCED, ...DEFENSE_CORE, ...DEFENSE_ADVANCED].forEach((f) => {
    FIELD_MAX[f.key] = f.max || 9999999;
  });

  // Utilities
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function bindTablistKeys(list) {
    list.addEventListener("keydown", (ev) => {
      const tabs = [...list.querySelectorAll('[role="tab"]:not(:disabled)')];
      const cur = tabs.indexOf(ev.target);
      if (cur < 0 || !tabs.length) return;
      const len = tabs.length;
      const next =
        ev.key === "ArrowRight" ? (cur + 1) % len :
        ev.key === "ArrowLeft" ? (cur - 1 + len) % len :
        ev.key === "Home" ? 0 :
        ev.key === "End" ? len - 1 : -1;
      if (next < 0) return;
      ev.preventDefault();
      const t = tabs[next];
      const tid = t.id;
      t.click();
      (t.isConnected ? t : tid ? document.getElementById(tid) : null)?.focus();
    });
  }

  function announceStatus(msg) {
    if (!dom.liveStatus) return;
    dom.liveStatus.textContent = dom.liveStatus.textContent === msg ? `${msg}\u00A0` : msg;
  }

  function fmtStepTick(key, delta) {
    if (delta === 0) return "当前";
    if (PCT_KEYS.has(key)) return `+${delta}%`;
    if (delta >= 10000 && delta % 10000 === 0) return `+${delta / 10000}万`;
    if (delta >= 1000 && delta % 1000 === 0) return `+${delta / 1000}k`;
    return `+${delta}`;
  }

  function fmtInt(value) {
    if (!Number.isFinite(value)) return "—";
    return Math.round(value).toLocaleString("zh-CN");
  }

  function fmtNum(value, decimals = 1) {
    if (!Number.isFinite(value)) return "—";
    if (Math.abs(value) >= 100) {
      return Math.round(value).toLocaleString("zh-CN");
    }
    return Number(value.toFixed(decimals)).toLocaleString("zh-CN", {
      maximumFractionDigits: decimals,
    });
  }

  function fmtDelta(key, value) {
    if (!Number.isFinite(value)) return "—";
    if (PCT_KEYS.has(key)) {
      return `${value < 10 ? value.toFixed(2) : value.toFixed(1)}%`;
    }
    if (value < 1) return `${value.toFixed(2)} 点`;
    return `${Math.ceil(value).toLocaleString("zh-CN")} 点`;
  }

  function fmtInputVal(value) {
    if (value === null || value === undefined || value === "") return "";
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    return String(n);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function findPathway(id) {
    return DATA.pathways.find((p) => p.id === id) || DATA.pathways[0];
  }

  function findDungeon(id) {
    return DATA.dungeons.find((d) => d.id === id) || DATA.dungeons[0];
  }

  function findOffPreset(id) {
    return DATA.pvpOffensePresets.find((p) => p.id === id) || DATA.pvpOffensePresets[0];
  }

  function findDefPreset(id) {
    return DATA.pvpDefensePresets.find((p) => p.id === id) || DATA.pvpDefensePresets[0];
  }

  function sanitizeMap(raw, allowedKeys) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const key of allowedKeys) {
      const val = raw[key];
      if (val === "" || val === null || val === undefined) continue;
      const n = Number(val);
      if (!Number.isFinite(n)) continue;
      const max = FIELD_MAX[key] || 9999999;
      const min = key === "skillLv" ? 1 : 0;
      out[key] = Math.min(max, Math.max(min, n));
    }
    return out;
  }

  function sanitizeLibraryList(rawList, kind) {
    if (!Array.isArray(rawList)) return [];
    const allowedKeys = kind === "offense" ? ALL_OFFENSE_KEYS : ALL_DEFENSE_KEYS;
    const out = [];
    const seen = new Set();
    for (const item of rawList) {
      if (out.length >= MAX_LIBRARY_ITEMS) break;
      if (!item || typeof item !== "object") continue;
      const name = String(item.name || "").trim().slice(0, 18);
      if (!name) continue;
      const id = String(item.id || "").trim() || `${kind}-${Date.now()}-${out.length}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const entry = {
        id,
        name,
        stats: sanitizeMap(item.stats, allowedKeys),
      };
      if (kind === "offense") {
        entry.pathwayId = DATA.pathways.some((p) => p.id === item.pathwayId) ? item.pathwayId : "demoness";
      }
      out.push(entry);
    }
    return out;
  }

  function sanitizeLibrary(rawLib) {
    return {
      offense: sanitizeLibraryList(rawLib?.offense, "offense"),
      defense: sanitizeLibraryList(rawLib?.defense, "defense"),
    };
  }

  function sanitizeSnapshot(raw, mode) {
    if (!raw || typeof raw !== "object") return null;
    const allowedKeys = mode === "pvp-defense" ? ALL_DEFENSE_KEYS : ALL_OFFENSE_KEYS;
    const savedAtNum = Number(raw.savedAt);
    return {
      myPanel: sanitizeMap(raw.myPanel, allowedKeys),
      pathwayId: DATA.pathways.some((p) => p.id === raw.pathwayId) ? raw.pathwayId : "demoness",
      targetId: typeof raw.targetId === "string" ? raw.targetId : "",
      savedAt: Number.isFinite(savedAtNum) && savedAtNum > 0 ? Math.floor(savedAtNum) : 0,
    };
  }

  function sanitizeCompareRef(rawRef, lib) {
    const pick = (mode, id) => {
      if (typeof id !== "string" || !id) return null;
      const list = mode === "pvp-defense" ? lib.defense : lib.offense;
      return list.some((x) => x.id === id) ? id : null;
    };
    return {
      pve: pick("pve", rawRef?.pve),
      "pvp-offense": pick("pvp-offense", rawRef?.["pvp-offense"]),
      "pvp-defense": pick("pvp-defense", rawRef?.["pvp-defense"]),
    };
  }

  function sanitizeImportMetaEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const filterKeys = (arr) =>
      Array.isArray(arr)
        ? [...new Set(arr.filter((k) => typeof k === "string" && FIELD_MAX[k] !== undefined))]
        : [];
    const tsNum = Number(raw.importTimestamp);
    return {
      source: raw.source === "ocr" ? "ocr" : "paste",
      importMode: COMPARE_MODES.includes(raw.importMode) ? raw.importMode : "pve",
      importedKeys: filterKeys(raw.importedKeys),
      carryKeys: filterKeys(raw.carryKeys),
      skippedKeys: filterKeys(raw.skippedKeys),
      importTimestamp: Number.isFinite(tsNum) && tsNum >= 0 ? Math.floor(tsNum) : 0,
      reviewed: Boolean(raw.reviewed),
    };
  }

  function sanitizeImportMeta(rawMeta) {
    return {
      myOffense: sanitizeImportMetaEntry(rawMeta?.myOffense),
      myDefense: sanitizeImportMetaEntry(rawMeta?.myDefense),
    };
  }

  function getRelevantKeys(mode) {
    if (IMP && typeof IMP.relevantKeysForMode === "function") {
      return IMP.relevantKeysForMode(mode);
    }
    if (mode === "pvp-defense") return ALL_DEFENSE_KEYS.slice();
    if (mode === "pve") {
      return ALL_OFFENSE_KEYS.filter((k) => k !== "pathAtk" && k !== "pathSup");
    }
    return ALL_OFFENSE_KEYS.filter((k) => k !== "monsterSpec" && k !== "monsterSup");
  }

  function createInitialState({ withSamples = true } = {}) {
    const defPreset = findDefPreset(DEFAULT_DEF_PRESET_ID);
    return {
      version: 2,
      mode: "pve",
      myPathway: "demoness",
      dungeonId: DEFAULT_DUNGEON_ID,
      myOffense: withSamples ? clone(DATA.pveSample) : {},
      myDefense: withSamples ? clone(DATA.pvpDefenseSample) : {},
      opponent: {
        defSource: { kind: "builtin", id: DEFAULT_OFF_PRESET_ID },
        customDef: null,
        customDefNote: "",
        atkSource: { kind: "builtin", id: DEFAULT_DEF_PRESET_ID },
        atkPathwayId: defPreset.pathwayId || "demoness",
        customAtk: null,
        customAtkPathwayId: defPreset.pathwayId || "demoness",
        customAtkNote: "",
      },
      library: {
        offense: [],
        defense: [],
      },
      snapshotA: {
        pve: null,
        "pvp-offense": null,
        "pvp-defense": null,
      },
      compareRef: {
        pve: null,
        "pvp-offense": null,
        "pvp-defense": null,
      },
      importMeta: {
        myOffense: null,
        myDefense: null,
      },
    };
  }

  function sanitizeSource(rawSource, kind, libraryList, hasCustom) {
    if (rawSource && typeof rawSource === "object") {
      if (rawSource.kind === "saved" && libraryList.some((x) => x.id === rawSource.id)) {
        return { kind: "saved", id: rawSource.id };
      }
      if (rawSource.kind === "custom" && hasCustom) {
        return rawSource.basedOn ? { kind: "custom", basedOn: String(rawSource.basedOn) } : { kind: "custom" };
      }
      if (rawSource.kind === "builtin") {
        const preset = kind === "defense" ? findOffPreset(rawSource.id) : findDefPreset(rawSource.id);
        return { kind: "builtin", id: preset.id };
      }
    }
    const fallback = kind === "defense" ? DEFAULT_OFF_PRESET_ID : DEFAULT_DEF_PRESET_ID;
    return { kind: "builtin", id: fallback };
  }

  function loadStoredState() {
    try {
      const rawV2 = window.localStorage.getItem(STORE_KEY);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && parsed.version === 2) {
          const lib = sanitizeLibrary(parsed.library);
          const customDef =
            parsed.opponent?.customDef && typeof parsed.opponent.customDef === "object"
              ? sanitizeMap(parsed.opponent.customDef, OPP_DEF_KEYS)
              : null;
          const customAtk =
            parsed.opponent?.customAtk && typeof parsed.opponent.customAtk === "object"
              ? sanitizeMap(parsed.opponent.customAtk, OPP_ATK_KEYS)
              : null;
          const defSource = sanitizeSource(parsed.opponent?.defSource, "defense", lib.defense, customDef !== null);
          const atkSource = sanitizeSource(parsed.opponent?.atkSource, "offense", lib.offense, customAtk !== null);
          const defPreset = findDefPreset(atkSource.kind === "builtin" ? atkSource.id : DEFAULT_DEF_PRESET_ID);
          const validMode = ["pve", "pvp-offense", "pvp-defense"].includes(parsed.mode) ? parsed.mode : "pve";
          return {
            version: 2,
            mode: validMode,
            myPathway: DATA.pathways.some((p) => p.id === parsed.myPathway) ? parsed.myPathway : "demoness",
            dungeonId: DATA.dungeons.some((d) => d.id === parsed.dungeonId) ? parsed.dungeonId : DEFAULT_DUNGEON_ID,
            myOffense: sanitizeMap(parsed.myOffense, ALL_OFFENSE_KEYS),
            myDefense: sanitizeMap(parsed.myDefense, ALL_DEFENSE_KEYS),
            opponent: {
              defSource,
              customDef,
              customDefNote: String(parsed.opponent?.customDefNote || "").trim().slice(0, 18),
              atkSource,
              atkPathwayId: DATA.pathways.some((p) => p.id === parsed.opponent?.atkPathwayId)
                ? parsed.opponent.atkPathwayId
                : defPreset.pathwayId || "demoness",
              customAtk,
              customAtkPathwayId: DATA.pathways.some((p) => p.id === parsed.opponent?.customAtkPathwayId)
                ? parsed.opponent.customAtkPathwayId
                : defPreset.pathwayId || "demoness",
              customAtkNote: String(parsed.opponent?.customAtkNote || "").trim().slice(0, 18),
            },
            library: lib,
            snapshotA: {
              pve: sanitizeSnapshot(parsed.snapshotA?.pve, "pve"),
              "pvp-offense": sanitizeSnapshot(parsed.snapshotA?.["pvp-offense"], "pvp-offense"),
              "pvp-defense": sanitizeSnapshot(parsed.snapshotA?.["pvp-defense"], "pvp-defense"),
            },
            compareRef: sanitizeCompareRef(parsed.compareRef, lib),
            importMeta: sanitizeImportMeta(parsed.importMeta),
          };
        }
      }

      // Auto-migrate legacy v1 state cleanly
      const rawV1 = window.localStorage.getItem(LEGACY_STORE_KEY);
      if (!rawV1) return null;
      const v1 = JSON.parse(rawV1);
      if (!v1 || v1.version !== 1) return null;
      const migrated = createInitialState({ withSamples: false });
      migrated.mode = ["pve", "pvp-offense", "pvp-defense"].includes(v1.mode) ? v1.mode : "pve";
      migrated.myPathway = DATA.pathways.some((p) => p.id === v1.myPathway) ? v1.myPathway : "demoness";
      migrated.dungeonId = DATA.dungeons.some((d) => d.id === v1.dungeonId) ? v1.dungeonId : DEFAULT_DUNGEON_ID;
      migrated.myOffense = sanitizeMap(v1.myOffense, ALL_OFFENSE_KEYS);
      migrated.myDefense = sanitizeMap(v1.myDefense, ALL_DEFENSE_KEYS);
      migrated.snapshotA = {
        pve: sanitizeSnapshot(v1.snapshotA?.pve, "pve"),
        "pvp-offense": sanitizeSnapshot(v1.snapshotA?.["pvp-offense"], "pvp-offense"),
        "pvp-defense": sanitizeSnapshot(v1.snapshotA?.["pvp-defense"], "pvp-defense"),
      };

      const offPreset = findOffPreset(v1.opponent?.offensePresetId || DEFAULT_OFF_PRESET_ID);
      const defOv = sanitizeMap(v1.opponent?.customDefOverrides, OPP_DEF_KEYS);
      if (Object.keys(defOv).length > 0) {
        migrated.opponent.customDef = sanitizeMap({ ...offPreset.stats, ...defOv }, OPP_DEF_KEYS);
        migrated.opponent.defSource = { kind: "custom", basedOn: offPreset.id };
        migrated.opponent.customDefNote = offPreset.label;
      } else {
        migrated.opponent.defSource = { kind: "builtin", id: offPreset.id };
      }

      const defPreset = findDefPreset(v1.opponent?.defensePresetId || DEFAULT_DEF_PRESET_ID);
      const atkPw = DATA.pathways.some((p) => p.id === v1.opponent?.atkPathwayId)
        ? v1.opponent.atkPathwayId
        : defPreset.pathwayId || "demoness";
      migrated.opponent.atkPathwayId = atkPw;
      migrated.opponent.customAtkPathwayId = atkPw;
      const atkOv = sanitizeMap(v1.opponent?.customAtkOverrides, OPP_ATK_KEYS);
      if (Object.keys(atkOv).length > 0) {
        migrated.opponent.customAtk = sanitizeMap({ ...defPreset.stats, ...atkOv }, OPP_ATK_KEYS);
        migrated.opponent.atkSource = { kind: "custom", basedOn: defPreset.id };
        migrated.opponent.customAtkNote = defPreset.label;
      } else {
        migrated.opponent.atkSource = { kind: "builtin", id: defPreset.id };
      }
      return migrated;
    } catch {
      return null;
    }
  }

  function saveStoredState(s) {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch {
      // Ignore quota / privacy mode errors cleanly.
    }
  }

  function resolveOpponentDef(s = state) {
    const src = s.opponent.defSource;
    if (src?.kind === "saved") {
      const item = s.library.defense.find((x) => x.id === src.id);
      if (item) {
        return {
          kind: "saved",
          id: item.id,
          stats: item.stats,
          label: item.name,
          shortLabel: item.name,
          badge: "已存方案",
        };
      }
    }
    if (src?.kind === "custom" && s.opponent.customDef !== null) {
      const note = s.opponent.customDefNote;
      return {
        kind: "custom",
        basedOn: src.basedOn || null,
        stats: s.opponent.customDef,
        label: note ? `自定义对手（${note}）` : "自定义对手",
        shortLabel: "自定义对手",
        badge: "自定义",
      };
    }
    const preset = findOffPreset(src?.id || DEFAULT_OFF_PRESET_ID);
    return {
      kind: "builtin",
      id: preset.id,
      stats: preset.stats,
      label: `${preset.label}（示例）`,
      shortLabel: preset.label,
      badge: preset.label,
      preset,
    };
  }

  function resolveOpponentAtk(s = state) {
    const src = s.opponent.atkSource;
    if (src?.kind === "saved") {
      const item = s.library.offense.find((x) => x.id === src.id);
      if (item) {
        return {
          kind: "saved",
          id: item.id,
          stats: item.stats,
          pathwayId: item.pathwayId || "demoness",
          label: item.name,
          shortLabel: item.name,
          badge: "已存方案",
        };
      }
    }
    if (src?.kind === "custom" && s.opponent.customAtk !== null) {
      const note = s.opponent.customAtkNote;
      return {
        kind: "custom",
        basedOn: src.basedOn || null,
        stats: s.opponent.customAtk,
        pathwayId: s.opponent.customAtkPathwayId || "demoness",
        label: note ? `自定义对手（${note}）` : "自定义对手",
        shortLabel: "自定义对手",
        badge: "自定义",
      };
    }
    const preset = findDefPreset(src?.id || DEFAULT_DEF_PRESET_ID);
    return {
      kind: "builtin",
      id: preset.id,
      stats: preset.stats,
      pathwayId: s.opponent.atkPathwayId || preset.pathwayId || "demoness",
      label: `${preset.label}（示例）`,
      shortLabel: preset.label,
      badge: preset.label,
      preset,
    };
  }

  // URL Hash share codec (#v2= dual-side compact payload; #v1= backward compatible)
  function extractShareHash(rawText) {
    const txt = String(rawText || "").trim();
    if (!txt) return "";
    const m = txt.match(/#v([12])=([A-Za-z0-9\-_]+)/);
    if (m) return `#v${m[1]}=${m[2]}`;
    return "";
  }

  function encodeBase64UrlJson(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function encodeShareHash(s) {
    const m = s.mode === "pve" ? 0 : s.mode === "pvp-offense" ? 1 : 2;
    const payload = {
      m,
      mp: s.myPathway,
      a: sanitizeMap(s.myOffense, ALL_OFFENSE_KEYS),
      d: sanitizeMap(s.myDefense, ALL_DEFENSE_KEYS),
    };
    if (m === 0) {
      payload.t = s.dungeonId;
    } else if (m === 1) {
      const oppDef = resolveOpponentDef(s);
      payload.t = oppDef.kind === "builtin" ? oppDef.id : "custom";
      if (oppDef.kind !== "builtin") {
        payload.o = sanitizeMap(oppDef.stats, OPP_DEF_KEYS);
        payload.on = oppDef.shortLabel.slice(0, 18);
      }
    } else {
      const oppAtk = resolveOpponentAtk(s);
      payload.t = oppAtk.kind === "builtin" ? oppAtk.id : "custom";
      payload.op = oppAtk.pathwayId;
      if (oppAtk.kind !== "builtin") {
        payload.o = sanitizeMap(oppAtk.stats, OPP_ATK_KEYS);
        payload.on = oppAtk.shortLabel.slice(0, 18);
      }
    }
    return `#v2=${encodeBase64UrlJson(payload)}`;
  }

  function decodeSharePayload(rawText) {
    const hash = extractShareHash(rawText);
    if (!hash) return null;
    const isV2 = hash.startsWith("#v2=");
    const b64 = hash.slice(4);
    if (!b64 || b64.length > 3200) return null;
    try {
      const std = b64.replace(/-/g, "+").replace(/_/g, "/");
      const padded = std + "=".repeat((4 - (std.length % 4)) % 4);
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const parsed = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || typeof parsed !== "object") return null;
      const modeMap = ["pve", "pvp-offense", "pvp-defense"];
      const mode = modeMap[parsed.m] || "pve";

      if (isV2) {
        return {
          version: 2,
          mode,
          myPathway: DATA.pathways.some((p) => p.id === parsed.mp) ? parsed.mp : "demoness",
          myOffense: sanitizeMap(parsed.a, ALL_OFFENSE_KEYS),
          myDefense: sanitizeMap(parsed.d, ALL_DEFENSE_KEYS),
          targetId: parsed.t ? String(parsed.t) : "",
          oppPathwayId: DATA.pathways.some((p) => p.id === parsed.op) ? parsed.op : "demoness",
          customOppStats:
            parsed.o && typeof parsed.o === "object"
              ? sanitizeMap(parsed.o, mode === "pvp-defense" ? OPP_ATK_KEYS : OPP_DEF_KEYS)
              : null,
          customOppName: String(parsed.on || "").trim().slice(0, 18),
        };
      }

      // Legacy #v1= decode
      const isDef = mode === "pvp-defense";
      const oppPw = DATA.pathways.some((p) => p.id === parsed.p) ? parsed.p : "demoness";
      const legacyOv =
        parsed.o && typeof parsed.o === "object" && Object.keys(parsed.o).length > 0
          ? sanitizeMap(
              {
                ...(isDef ? findDefPreset(parsed.t).stats : findOffPreset(parsed.t).stats),
                ...parsed.o,
              },
              isDef ? OPP_ATK_KEYS : OPP_DEF_KEYS,
            )
          : null;
      return {
        version: 1,
        mode,
        myPathway: isDef ? "demoness" : oppPw,
        myOffense: isDef ? {} : sanitizeMap(parsed.v, ALL_OFFENSE_KEYS),
        myDefense: isDef ? sanitizeMap(parsed.v, ALL_DEFENSE_KEYS) : {},
        targetId: parsed.t ? String(parsed.t) : "",
        oppPathwayId: isDef ? oppPw : "demoness",
        customOppStats: legacyOv,
        customOppName: legacyOv ? "旧链接对手" : "",
      };
    } catch {
      return null;
    }
  }

  function decodeShareHash(hash) {
    const payload = decodeSharePayload(hash);
    if (!payload) return null;
    const next = createInitialState({ withSamples: false });
    next.mode = payload.mode;
    next.myPathway = payload.myPathway;
    next.myOffense = payload.myOffense;
    next.myDefense = payload.myDefense;
    if (payload.mode === "pve") {
      next.dungeonId = findDungeon(payload.targetId).id;
    } else if (payload.mode === "pvp-offense") {
      if (payload.customOppStats) {
        next.opponent.customDef = payload.customOppStats;
        next.opponent.customDefNote = payload.customOppName || "分享对手";
        next.opponent.defSource = { kind: "custom" };
      } else {
        next.opponent.defSource = { kind: "builtin", id: findOffPreset(payload.targetId).id };
      }
    } else {
      next.opponent.atkPathwayId = payload.oppPathwayId;
      if (payload.customOppStats) {
        next.opponent.customAtk = payload.customOppStats;
        next.opponent.customAtkPathwayId = payload.oppPathwayId;
        next.opponent.customAtkNote = payload.customOppName || "分享对手";
        next.opponent.atkSource = { kind: "custom" };
      } else {
        const preset = findDefPreset(payload.targetId);
        next.opponent.atkSource = { kind: "builtin", id: preset.id };
        next.opponent.atkPathwayId = payload.oppPathwayId || preset.pathwayId || "demoness";
      }
    }
    return next;
  }

  function importTeammateAsOpponent(rawText, expectSide) {
    const payload = decodeSharePayload(rawText);
    if (!payload) {
      return {
        ok: false,
        msg: "没识别出有效分享链接，请粘贴完整链接或 #v2= / #v1= 开头的分享码。",
      };
    }
    if (expectSide === "defense") {
      const stats = sanitizeMap(payload.myDefense, OPP_DEF_KEYS);
      if (Object.keys(stats).length === 0) {
        return {
          ok: false,
          msg: "这条链接里对方还没填防御面板（请让队友填好防御面板后再点「分享面板」）。",
        };
      }
      return { ok: true, stats, note: "队友分享" };
    }
    const stats = sanitizeMap(payload.myOffense, OPP_ATK_KEYS);
    if (Object.keys(stats).length === 0) {
      return {
        ok: false,
        msg: "这条链接里对方还没填进攻面板（请让队友填好进攻面板后再点「分享面板」）。",
      };
    }
    return { ok: true, stats, pathwayId: payload.myPathway || "demoness", note: "队友分享" };
  }

  // Application state
  const stored = loadStoredState();
  const sharedPreview = decodeShareHash(window.location.hash);

  let savedBeforePreview = null;
  let state;
  let isSampleBannerVisible = false;
  let isUsingDefaultOffenseSample = false;
  let isPreviewBannerVisible = false;

  if (sharedPreview) {
    savedBeforePreview = stored || createInitialState({ withSamples: true });
    state = sharedPreview;
    isPreviewBannerVisible = true;
  } else if (stored) {
    state = stored;
  } else {
    state = createInitialState({ withSamples: true });
    isSampleBannerVisible = true;
    isUsingDefaultOffenseSample = true;
  }

  let activeTab = "choose"; // "choose" | "probs" | "ab"
  let activeSimTab = "pair1"; // "pair1" | "pair2" | "steps"
  const activeStepStat = { offense: "pd", defense: "def" };
  let selectedStepIdx = 1;
  let showAllDiags = false;
  let leftTab = "mine"; // "mine" | "opponent" (always "mine" in pve)
  let panelDrawer = null; // null | "save" | "import"
  let panelNotice = null; // null | { tone: "ok" | "warn", text: string }
  let atkAvgOpen = false;
  let advOpen = false;
  let oppAdvOpen = false;
  let mainRefOpen = false;
  let copyStatusText = "";
  let copyTimer = null;

  let activePanelTargetKey = null;

  // Session-only undo records for panel imports (not persisted)
  const importUndoByTarget = {
    myOffense: null,
    myDefense: null,
    oppDef: null,
    oppAtk: null,
  };

  // Lazy OCR reference module state (Phase 2 only; "" in Phase 1)
  let ocrRefData = null;
  let ocrRefPromise = null;
  let ocrRefFailed = false;

  // Shared native <dialog> importer state
  const importDlg = {
    dialogEl: null,
    sessionId: 0,
    lastTriggerEl: null,
    activeTab: "paste", // "paste" | "ocr"
    activeSource: "paste", // "paste" | "ocr"
    targetAtOpen: null, // { targetKey, importerTarget, mode, isOpp, isPvpDefMode, label }
    dmgType: "auto", // "auto" | "phys" | "magic"
    rawText: "",
    parseTimer: null,
    parseRes: null,
    rowStates: new Map(), // key -> { checked, valueText }
    prefillShareText: "",
    ocrTheme: "auto", // "auto" | "warm" | "neutral"
    ocrStatus: "", // "" | "loading" | "ready" | "error"
    ocrError: "",
    ocrBatches: [], // [{ previewCanvas, cropRect, cropCanvas, rows }]
    previewCanvas: null,
    cropCanvas: null,
    cropRect: null, // { x, y, w, h } in previewCanvas coordinates
    dragStart: null,
    refs: null,
  };

  // Choice PK state per side
  let choiceMode = "swap"; // "swap" | "add"
  const choiceState = {
    offense: { aKey: "pd", aAmt: 150, bKey: "crit", bAmt: 180 },
    defense: { aKey: "maxHp", aAmt: 3000, bKey: "def", bAmt: 400 },
  };

  function persist() {
    if (!isPreviewBannerVisible) {
      saveStoredState(state);
    }
  }

  function getActiveSide() {
    return state.mode === "pvp-defense" ? "defense" : "offense";
  }

  function getEvalMode() {
    return state.mode === "pve" ? "pve" : "pvp";
  }

  function buildCombatInputs(s = state) {
    if (s.mode === "pve") {
      const dungeon = findDungeon(s.dungeonId);
      const pw = findPathway(s.myPathway);
      const attacker = { ...s.myOffense };
      if (attacker.skillLv === undefined) attacker.skillLv = 70;
      const defender = {
        combatLv: dungeon.combatLv,
        def: dungeon.def,
        block: dungeon.block,
        antiCrit: dungeon.antiCrit,
        critDmgRed: dungeon.critDmgRed,
        armor: dungeon.armor,
        skResist: dungeon.skResist,
        monsterCut: dungeon.monsterCut,
      };
      return {
        side: "offense",
        mode: "pve",
        attacker,
        defender,
        pathway: pw,
        pathwayMul: pw.mul,
        targetLabel: dungeon.name,
        maxHp: 0,
      };
    }

    if (s.mode === "pvp-offense") {
      const oppDef = resolveOpponentDef(s);
      const pw = findPathway(s.myPathway);
      const attacker = { ...s.myOffense };
      if (attacker.skillLv === undefined) attacker.skillLv = 70;
      if (attacker.divinity === undefined) attacker.divinity = PVP_DEFAULT_DIVINITY;
      const defender = { ...oppDef.stats };
      return {
        side: "offense",
        mode: "pvp",
        attacker,
        defender,
        pathway: pw,
        pathwayMul: pw.mul,
        targetLabel: oppDef.label,
        maxHp: 0,
      };
    }

    // pvp-defense
    const oppAtk = resolveOpponentAtk(s);
    const atkPw = findPathway(oppAtk.pathwayId);
    const attacker = { ...oppAtk.stats };
    if (attacker.skillLv === undefined) attacker.skillLv = 70;
    const defender = { ...s.myDefense };
    if (defender.divinity === undefined) defender.divinity = PVP_DEFAULT_DIVINITY;
    return {
      side: "defense",
      mode: "pvp",
      attacker,
      defender,
      pathway: atkPw,
      pathwayMul: atkPw.mul,
      targetLabel: oppAtk.label,
      maxHp: E.num(s.myDefense.maxHp, 0),
    };
  }

  function isReadyForDisplay(ctx) {
    if (ctx.side === "offense") {
      return E.num(ctx.attacker.atk, 0) > 0;
    }
    return E.num(ctx.defender.def, 0) > 0 || E.num(ctx.defender.armor, 0) > 0 || E.num(ctx.maxHp, 0) > 0;
  }

  // Build stable shell once; update dynamic zones smoothly without losing input focus!
  let dom = {};

  function buildShell() {
    rootEl.replaceChildren();

    const bannerHost = el("div", "calc-banner-host");
    const toolbar = el("div", "calc-toolbar");
    const grid = el("div", "calc-grid");
    grid.id = "calc-workspace-grid";
    const inputCol = el("div", "calc-input-col");
    const resultCol = el("div", "calc-result-col");
    resultCol.id = "calc-results-anchor";
    grid.append(inputCol, resultCol);

    const mobileBar = el("div", "calc-mobile-bar");
    mobileBar.hidden = true;
    const mobileText = el("div", "calc-mobile-bar__stats");
    const mobileBtn = el("button", "calc-mobile-bar__btn", "看结果 ↓");
    mobileBtn.type = "button";
    mobileBtn.addEventListener("click", () => {
      resultCol.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    mobileBar.append(mobileText, mobileBtn);

    const liveStatus = el("span", "calc-sr-only");
    liveStatus.setAttribute("role", "status");
    liveStatus.setAttribute("aria-live", "polite");

    rootEl.append(bannerHost, toolbar, grid, mobileBar, liveStatus);

    dom = { bannerHost, toolbar, inputCol, resultCol, mobileBar, mobileText, liveStatus };

    renderBanners();
    renderToolbar();
    renderInputColumn();
    renderResultColumn();
    setupMobileBarObserver();
  }

  function renderBanners() {
    dom.bannerHost.replaceChildren();
    if (isPreviewBannerVisible) {
      const b = el("div", "calc-banner calc-banner--info");
      b.appendChild(el("span", "calc-banner__text", "正在看队友分享的面板（不会改掉你自己的数据）。"));
      const actions = el("div", "calc-banner__actions");
      const saveBtn = el("button", "btn-primary btn-primary--sm", "存成我的面板");
      saveBtn.type = "button";
      saveBtn.addEventListener("click", () => {
        isPreviewBannerVisible = false;
        savedBeforePreview = null;
        try {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        } catch {}
        persist();
        renderBanners();
        renderInputColumn();
      });
      const exitBtn = el("button", "btn-outline btn-outline--sm", "退出，回到我的面板");
      exitBtn.type = "button";
      exitBtn.addEventListener("click", () => {
        if (savedBeforePreview) state = savedBeforePreview;
        savedBeforePreview = null;
        isPreviewBannerVisible = false;
        try {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        } catch {}
        renderBanners();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      });
      actions.append(saveBtn, exitBtn);
      b.appendChild(actions);
      dom.bannerHost.appendChild(b);
    } else if (isSampleBannerVisible) {
      const b = el("div", "calc-banner calc-banner--subtle");
      b.appendChild(el("span", "calc-banner__text", "已先放了一套参考面板方便上手，直接改成你自己的属性就行，或者点左侧面板里的「清空」从头填。"));
      dom.bannerHost.appendChild(b);
    }
  }

  function targetOptionValue(s = state) {
    if (s.mode === "pve") return s.dungeonId;
    const src = s.mode === "pvp-offense" ? s.opponent.defSource : s.opponent.atkSource;
    if (src?.kind === "saved") return `saved:${src.id}`;
    if (src?.kind === "custom") return "custom:draft";
    const fallback = s.mode === "pvp-offense" ? DEFAULT_OFF_PRESET_ID : DEFAULT_DEF_PRESET_ID;
    return `builtin:${src?.id || fallback}`;
  }

  function populateTargetSelect(sel) {
    sel.replaceChildren();
    if (state.mode === "pve") {
      DATA.dungeons.forEach((d) => {
        const opt = el("option", "", d.name);
        opt.value = d.id;
        if (d.id === state.dungeonId) opt.selected = true;
        sel.appendChild(opt);
      });
      return;
    }

    const isOff = state.mode === "pvp-offense";
    const presets = isOff ? DATA.pvpOffensePresets : DATA.pvpDefensePresets;
    const libList = isOff ? state.library.defense : state.library.offense;
    const hasDraft = isOff ? state.opponent.customDef !== null : state.opponent.customAtk !== null;
    const curVal = targetOptionValue(state);

    const gBuiltin = document.createElement("optgroup");
    gBuiltin.label = "内置模板";
    presets.forEach((p) => {
      const opt = el("option", "", p.label);
      opt.value = `builtin:${p.id}`;
      if (opt.value === curVal) opt.selected = true;
      gBuiltin.appendChild(opt);
    });
    sel.appendChild(gBuiltin);

    if (hasDraft || libList.length > 0) {
      const gCustom = document.createElement("optgroup");
      gCustom.label = isOff ? "自定义 / 防御面板库" : "自定义 / 攻击面板库";
      if (hasDraft) {
        const draftOpt = el("option", "", "自定义对手（草稿）");
        draftOpt.value = "custom:draft";
        if (curVal === "custom:draft") draftOpt.selected = true;
        gCustom.appendChild(draftOpt);
      }
      libList.forEach((item) => {
        const opt = el("option", "", item.name);
        opt.value = `saved:${item.id}`;
        if (opt.value === curVal) opt.selected = true;
        gCustom.appendChild(opt);
      });
      sel.appendChild(gCustom);
    }
  }

  function renderPanelNoticeInto(slot, targetKey = activePanelTargetKey) {
    if (!slot) return;
    slot.replaceChildren();
    const makeNoticeBox = (cls, text, undoKey = null) => {
      const box = el("div", cls);
      box.setAttribute("role", "status");
      box.setAttribute("aria-live", "polite");
      box.appendChild(el("span", "", text));
      if (undoKey) {
        const actions = el("span", "calc-panel-notice__actions");
        if (importUndoByTarget[undoKey]) {
          const undoBtn = el("button", "calc-link-btn", "撤销导入");
          undoBtn.type = "button";
          undoBtn.addEventListener("click", () => applyUndoImport(undoKey));
          actions.appendChild(undoBtn);
        }
        const closeBtn = el("button", "calc-notice-close", "×");
        closeBtn.type = "button";
        closeBtn.setAttribute("aria-label", "关闭提示");
        closeBtn.addEventListener("click", () => {
          panelNotice = null;
          importUndoByTarget[undoKey] = null;
          renderPanelNoticeInto(slot, targetKey);
        });
        actions.appendChild(closeBtn);
        box.appendChild(actions);
      }
      return box;
    };
    if (panelNotice) {
      const undoKey = panelNotice.undoTargetKey && importUndoByTarget[panelNotice.undoTargetKey] ? panelNotice.undoTargetKey : null;
      const box = makeNoticeBox(
        `calc-panel-notice calc-panel-notice--${panelNotice.tone === "ok" ? "ok" : "warn"}`,
        panelNotice.text,
        undoKey,
      );
      if (!undoKey) {
        const closeBtn = el("button", "calc-notice-close", "×");
        closeBtn.type = "button";
        closeBtn.setAttribute("aria-label", "关闭提示");
        closeBtn.addEventListener("click", () => {
          panelNotice = null;
          renderPanelNoticeInto(slot, targetKey);
        });
        box.appendChild(closeBtn);
      }
      slot.appendChild(box);
      return;
    }

    if (targetKey && importUndoByTarget[targetKey]) {
      slot.appendChild(makeNoticeBox("calc-panel-notice", "上次导入可撤销", targetKey));
      return;
    }

    if (state.mode !== "pve" && leftTab === "opponent") {
      const isOff = state.mode === "pvp-offense";
      const resolved = isOff ? resolveOpponentDef() : resolveOpponentAtk();
      if (!isOff && E.num(resolved.stats.atk, 0) <= 0) {
        slot.appendChild(makeNoticeBox("calc-panel-notice calc-panel-notice--warn", "对手攻击当前为 0，仅按技能段计算。"));
      } else if (resolved.kind === "custom") {
        const note = isOff ? state.opponent.customDefNote : state.opponent.customAtkNote;
        slot.appendChild(
          makeNoticeBox(
            "calc-panel-notice",
            note ? `当前：自定义对手（源自：${note}）· 空格按 0 算` : "当前：自定义对手 · 空格按 0 算",
          ),
        );
      } else if (resolved.kind === "saved") {
        slot.appendChild(
          makeNoticeBox("calc-panel-notice", `正在使用面板库：${resolved.label}（直接改数值会存为草稿，不改原方案）`),
        );
      }
    }
  }

  function syncTargetChrome() {
    if (dom.targetSel) {
      populateTargetSelect(dom.targetSel);
    }
    if (state.mode !== "pve" && dom.oppBadge) {
      const resolved = state.mode === "pvp-offense" ? resolveOpponentDef() : resolveOpponentAtk();
      dom.oppBadge.textContent = resolved.badge;
      dom.oppBadge.classList.toggle("is-custom", resolved.kind !== "builtin");
    }
    if (dom.pwSel && state.mode === "pvp-defense") {
      dom.pwSel.value = resolveOpponentAtk().pathwayId;
    }
    if (dom.panelNoticeSlot && !panelNotice) {
      renderPanelNoticeInto(dom.panelNoticeSlot);
    }
    if (dom.resetTplBtn) {
      const resolved = state.mode === "pvp-offense" ? resolveOpponentDef() : resolveOpponentAtk();
      dom.resetTplBtn.hidden = !(resolved.kind === "custom" && resolved.basedOn);
    }
  }

  function renderToolbar() {
    dom.toolbar.replaceChildren();

    const modeGroup = el("div", "calc-mode-tabs");
    modeGroup.setAttribute("role", "tablist");
    modeGroup.setAttribute("aria-label", "计算模式");
    [
      { id: "pve", label: "PVE 副本" },
      { id: "pvp-offense", label: "PVP 测输出" },
      { id: "pvp-defense", label: "PVP 测坦度" },
    ].forEach((m) => {
      const btn = el("button", "calc-mode-tab", m.label);
      btn.type = "button";
      btn.id = `calc-mode-tab-${m.id}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", "calc-workspace-grid");
      btn.setAttribute("aria-selected", state.mode === m.id ? "true" : "false");
      btn.tabIndex = state.mode === m.id ? 0 : -1;
      if (state.mode === m.id) btn.classList.add("is-active");
      btn.addEventListener("click", () => {
        if (state.mode === m.id) return;
        state.mode = m.id;
        if (isUsingDefaultOffenseSample && DATA.pvpOffenseSample) {
          if (m.id === "pve") state.myOffense = clone(DATA.pveSample);
          else if (m.id === "pvp-offense") state.myOffense = clone(DATA.pvpOffenseSample);
        }
        if (m.id === "pve") {
          leftTab = "mine";
        }
        panelDrawer = null;
        panelNotice = null;
        atkAvgOpen = false;
        showAllDiags = false;
        selectedStepIdx = 1;
        persist();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      });
      modeGroup.appendChild(btn);
    });
    bindTablistKeys(modeGroup);

    const controls = el("div", "calc-toolbar-controls");

    // Target select (PVE dungeons read-only; PVP presets + custom draft + shared library)
    const targetWrap = el("label", "calc-inline-select");
    targetWrap.appendChild(el("span", "calc-inline-select__label", state.mode === "pve" ? "副本" : "对手"));
    const targetSel = el("select", "calc-select");
    targetSel.id = "calc-target-select";
    targetWrap.htmlFor = targetSel.id;
    populateTargetSelect(targetSel);
    targetSel.addEventListener("change", () => {
      const val = targetSel.value;
      if (state.mode === "pve") {
        state.dungeonId = val;
        persist();
        renderResultColumn();
        return;
      }
      const isOff = state.mode === "pvp-offense";
      if (val === "custom:draft") {
        if (isOff) state.opponent.defSource = { kind: "custom", basedOn: state.opponent.defSource?.basedOn };
        else state.opponent.atkSource = { kind: "custom", basedOn: state.opponent.atkSource?.basedOn };
      } else if (val.startsWith("saved:")) {
        const id = val.slice(6);
        if (isOff) state.opponent.defSource = { kind: "saved", id };
        else state.opponent.atkSource = { kind: "saved", id };
      } else if (val.startsWith("builtin:")) {
        const id = val.slice(8);
        if (isOff) {
          state.opponent.defSource = { kind: "builtin", id };
        } else {
          const preset = findDefPreset(id);
          state.opponent.atkSource = { kind: "builtin", id: preset.id };
          state.opponent.atkPathwayId = preset.pathwayId || "demoness";
        }
      }
      panelNotice = null;
      persist();
      renderToolbar();
      renderInputColumn();
      renderResultColumn();
    });
    dom.targetSel = targetSel;
    targetWrap.appendChild(targetSel);

    // Pathway select (strictly scoped: attacker pathway in defense mode!)
    const pwWrap = el("label", "calc-inline-select");
    const isDefMode = state.mode === "pvp-defense";
    pwWrap.appendChild(el("span", "calc-inline-select__label", isDefMode ? "对手途径" : "我的途径"));
    const pwSel = el("select", "calc-select");
    pwSel.id = "calc-pathway-select";
    pwWrap.htmlFor = pwSel.id;
    const activePwId = isDefMode ? resolveOpponentAtk().pathwayId : state.myPathway;
    DATA.pathways.forEach((p) => {
      const opt = el("option", "", p.name);
      opt.value = p.id;
      if (p.id === activePwId) opt.selected = true;
      pwSel.appendChild(opt);
    });
    pwSel.addEventListener("change", () => {
      if (isDefMode) {
        const resolved = resolveOpponentAtk();
        if (resolved.kind === "builtin") {
          state.opponent.atkPathwayId = pwSel.value;
        } else if (resolved.kind === "custom") {
          state.opponent.customAtkPathwayId = pwSel.value;
        } else {
          state.opponent.customAtk = sanitizeMap(resolved.stats, OPP_ATK_KEYS);
          state.opponent.customAtkPathwayId = pwSel.value;
          state.opponent.customAtkNote = resolved.shortLabel;
          state.opponent.atkSource = { kind: "custom" };
        }
        syncTargetChrome();
      } else {
        state.myPathway = pwSel.value;
      }
      persist();
      renderResultColumn();
    });
    dom.pwSel = pwSel;
    pwWrap.appendChild(pwSel);

    controls.append(targetWrap, pwWrap);

    const actions = el("div", "calc-toolbar-actions");
    const shareBtn = el("button", "calc-action-btn calc-action-btn--accent", copyStatusText || "分享面板");
    shareBtn.type = "button";
    shareBtn.addEventListener("click", () => {
      const hash = encodeShareHash(state);
      const url = `${window.location.href.split("#")[0]}${hash}`;
      const done = (ok) => {
        copyStatusText = ok ? "链接已复制" : "复制失败";
        shareBtn.textContent = copyStatusText;
        announceStatus(copyStatusText);
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = setTimeout(() => {
          copyStatusText = "";
          shareBtn.textContent = "分享面板";
          if (dom.liveStatus) dom.liveStatus.textContent = "";
        }, 2400);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => done(true)).catch(() => fallbackCopy(url, done));
      } else {
        fallbackCopy(url, done);
      }
    });

    actions.appendChild(shareBtn);
    dom.toolbar.append(modeGroup, controls, actions);
  }

  function fallbackCopy(text, done) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      done(ok);
    } catch {
      done(false);
    }
  }

  function createFieldInput(def, valueObj, onChange, { fallbackValue = undefined, onToggleAvg = null } = {}) {
    const isAtkTool = Boolean(onToggleAvg);
    const wrap = el(isAtkTool ? "div" : "label", "calc-field");
    const input = document.createElement("input");
    input.type = "number";
    input.className = "calc-input tabular-nums";
    input.inputMode = def.step === "1" ? "numeric" : "decimal";
    input.min = def.min !== undefined ? String(def.min) : "0";
    if (def.max !== undefined) input.max = String(def.max);
    input.step = def.step || "any";
    const curVal = valueObj[def.key] !== undefined ? valueObj[def.key] : fallbackValue;
    input.value = fmtInputVal(curVal);
    input.placeholder = def.placeholder || "0";

    const labelText = def.unit ? `${def.label} (${def.unit})` : def.label;
    if (isAtkTool) {
      const uid = `calc-atk-input-${leftTab}-${state.mode}`;
      input.id = uid;
      const head = el("span", "calc-field__head");
      const lbl = el("label", "calc-field__label", labelText);
      lbl.htmlFor = uid;
      const toolBtn = el("button", `calc-field__tool ${atkAvgOpen ? "is-active" : ""}`, "算均值");
      toolBtn.type = "button";
      toolBtn.setAttribute("aria-expanded", atkAvgOpen ? "true" : "false");
      toolBtn.addEventListener("click", () => onToggleAvg(toolBtn));
      head.append(lbl, toolBtn);
      wrap.append(head, input);
    } else {
      const uid = `calc-field-${def.key}-${leftTab}-${state.mode}`;
      input.id = uid;
      wrap.htmlFor = uid;
      const head = el("span", "calc-field__label", labelText);
      wrap.append(head, input);
    }

    input.addEventListener("input", () => {
      if (isSampleBannerVisible) {
        isSampleBannerVisible = false;
        isUsingDefaultOffenseSample = false;
        renderBanners();
      } else if (isUsingDefaultOffenseSample) {
        isUsingDefaultOffenseSample = false;
      }
      const raw = input.value.trim();
      if (raw === "") {
        onChange(undefined);
        return;
      }
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      const min = def.min !== undefined ? def.min : 0;
      const max = def.max !== undefined ? def.max : 9999999;
      onChange(Math.min(max, Math.max(min, n)));
    });

    if (isAtkTool) return { node: wrap, input };
    return wrap;
  }

  function makeAtkAvgBar(getAtkInput, onApplyAvg) {
    const bar = el("div", "calc-atk-avg-bar");
    bar.hidden = !atkAvgOpen;
    const row = el("div", "calc-atk-avg-bar__row");
    const minIn = document.createElement("input");
    minIn.type = "number";
    minIn.className = "calc-input tabular-nums";
    minIn.min = "0";
    minIn.step = "any";
    minIn.placeholder = "最小攻击";
    minIn.setAttribute("aria-label", "最小攻击");
    const maxIn = document.createElement("input");
    maxIn.type = "number";
    maxIn.className = "calc-input tabular-nums";
    maxIn.min = "0";
    maxIn.step = "any";
    maxIn.placeholder = "最大攻击";
    maxIn.setAttribute("aria-label", "最大攻击");
    const applyBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "填入均值");
    applyBtn.type = "button";
    const hint = el("span", "calc-atk-avg-bar__hint tabular-nums", "填最小和最大攻击，自动取平均值");

    const calcAvg = () => {
      const a = Number(minIn.value);
      const b = Number(maxIn.value);
      if (minIn.value.trim() === "" || maxIn.value.trim() === "" || !Number.isFinite(a) || !Number.isFinite(b)) {
        return null;
      }
      return Math.min(FIELD_MAX.atk || 9999999, Math.max(0, Math.round(((a + b) / 2) * 10) / 10));
    };
    const updatePreview = () => {
      const avg = calcAvg();
      hint.textContent = avg === null ? "填最小和最大攻击，自动取平均值" : `平均值：${fmtNum(avg)}（点右边按钮填入）`;
    };
    minIn.addEventListener("input", updatePreview);
    maxIn.addEventListener("input", updatePreview);
    applyBtn.addEventListener("click", () => {
      const avg = calcAvg();
      if (avg === null) {
        hint.textContent = "请同时填入最小和最大攻击数值";
        return;
      }
      const atkEl = getAtkInput();
      if (atkEl) atkEl.value = String(avg);
      atkAvgOpen = false;
      bar.hidden = true;
      onApplyAvg(avg);
    });

    row.append(minIn, el("span", "calc-atk-avg-bar__sep", "至"), maxIn, applyBtn);
    bar.append(row, hint);
    return bar;
  }

  function buildPanelDrawer({ isOpp, panelKind, currentStats, currentPathwayId }) {
    const drawer = el("div", "calc-inline-drawer");
    const libList = state.library[panelKind];
    const libName = panelKind === "offense" ? "攻击面板库" : "防御面板库";

    if (panelDrawer === "save") {
      const row = el("div", "calc-inline-drawer__row");
      const nameIn = document.createElement("input");
      nameIn.type = "text";
      nameIn.maxLength = 18;
      nameIn.className = "calc-input calc-inline-drawer__input";
      nameIn.placeholder =
        panelKind === "offense" ? "起个名字，如 GVG 远程套" : "起个名字，如 区一高防战士";
      const saveBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "保存");
      saveBtn.type = "button";
      const cancelBtn = el("button", "calc-action-btn calc-action-btn--sm", "取消");
      cancelBtn.type = "button";

      const doSave = () => {
        const name = nameIn.value.trim().slice(0, 18);
        if (!name) {
          panelNotice = { tone: "warn", text: "请先给方案起个名字再保存。" };
          renderPanelNoticeInto(dom.panelNoticeSlot);
          return;
        }
        const allowedKeys = panelKind === "offense" ? ALL_OFFENSE_KEYS : ALL_DEFENSE_KEYS;
        const statsCopy = sanitizeMap(currentStats, allowedKeys);
        const existing = libList.find((x) => x.name === name);
        let savedItem;
        if (existing) {
          existing.stats = statsCopy;
          if (panelKind === "offense") existing.pathwayId = currentPathwayId || "demoness";
          savedItem = existing;
        } else {
          if (libList.length >= MAX_LIBRARY_ITEMS) {
            panelNotice = { tone: "warn", text: `${libName}最多存 ${MAX_LIBRARY_ITEMS} 套，请先删掉一套再存。` };
            renderPanelNoticeInto(dom.panelNoticeSlot);
            return;
          }
          savedItem = {
            id: `${panelKind}-${Date.now().toString(36)}`,
            name,
            stats: statsCopy,
          };
          if (panelKind === "offense") savedItem.pathwayId = currentPathwayId || "demoness";
          libList.unshift(savedItem);
        }
        if (isOpp) {
          if (panelKind === "defense") state.opponent.defSource = { kind: "saved", id: savedItem.id };
          else state.opponent.atkSource = { kind: "saved", id: savedItem.id };
        }
        panelDrawer = null;
        panelNotice = { tone: "ok", text: `已存入${libName}：「${name}」。` };
        persist();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      };
      saveBtn.addEventListener("click", doSave);
      nameIn.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          doSave();
        }
      });
      cancelBtn.addEventListener("click", () => {
        panelDrawer = null;
        renderInputColumn();
      });
      row.append(nameIn, saveBtn, cancelBtn);
      drawer.appendChild(row);

      if (libList.length > 0) {
        const listEl = el("div", "calc-lib-list");
        libList.forEach((item) => {
          const itemRow = el("div", "calc-lib-item");
          itemRow.appendChild(el("span", "calc-lib-item__name", item.name));
          const acts = el("div", "calc-lib-item__actions");
          const ovBtn = el("button", "calc-link-btn", "覆盖");
          ovBtn.type = "button";
          ovBtn.addEventListener("click", () => {
            const allowedKeys = panelKind === "offense" ? ALL_OFFENSE_KEYS : ALL_DEFENSE_KEYS;
            item.stats = sanitizeMap(currentStats, allowedKeys);
            if (panelKind === "offense") item.pathwayId = currentPathwayId || "demoness";
            panelDrawer = null;
            panelNotice = { tone: "ok", text: `已用当前数值覆盖「${item.name}」。` };
            persist();
            renderToolbar();
            renderInputColumn();
            renderResultColumn();
          });
          const delBtn = el("button", "calc-link-btn", "删除");
          delBtn.type = "button";
          delBtn.addEventListener("click", () => {
            const idx = libList.indexOf(item);
            if (idx >= 0) libList.splice(idx, 1);
            if (state.opponent.defSource?.kind === "saved" && state.opponent.defSource.id === item.id) {
              state.opponent.defSource = { kind: "builtin", id: DEFAULT_OFF_PRESET_ID };
            }
            if (state.opponent.atkSource?.kind === "saved" && state.opponent.atkSource.id === item.id) {
              state.opponent.atkSource = { kind: "builtin", id: DEFAULT_DEF_PRESET_ID };
            }
            COMPARE_MODES.forEach((m) => {
              if (state.compareRef[m] === item.id) state.compareRef[m] = null;
            });
            panelNotice = { tone: "ok", text: `已删除「${item.name}」。` };
            persist();
            renderToolbar();
            renderInputColumn();
            renderResultColumn();
          });
          acts.append(ovBtn, delBtn);
          itemRow.appendChild(acts);
          listEl.appendChild(itemRow);
        });
        drawer.appendChild(listEl);
      }
      return drawer;
    }

    // "import" drawer (PVP opponent tab only)
    const row = el("div", "calc-inline-drawer__row");
    const urlIn = document.createElement("input");
    urlIn.type = "text";
    urlIn.className = "calc-input calc-inline-drawer__input";
    urlIn.placeholder = "粘贴队友分享链接（#v2= / #v1=）";
    if (importDlg.prefillShareText) {
      urlIn.value = importDlg.prefillShareText;
      importDlg.prefillShareText = "";
    }
    const importBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "导入");
    importBtn.type = "button";
    const cancelBtn = el("button", "calc-action-btn calc-action-btn--sm", "取消");
    cancelBtn.type = "button";

    const doImport = () => {
      const expectSide = state.mode === "pvp-offense" ? "defense" : "offense";
      const parsed = importTeammateAsOpponent(urlIn.value, expectSide);
      if (!parsed.ok) {
        panelNotice = { tone: "warn", text: parsed.msg };
        renderPanelNoticeInto(dom.panelNoticeSlot);
        return;
      }
      if (expectSide === "defense") {
        state.opponent.customDef = parsed.stats;
        state.opponent.customDefNote = parsed.note;
        state.opponent.defSource = { kind: "custom" };
      } else {
        state.opponent.customAtk = parsed.stats;
        state.opponent.customAtkPathwayId = parsed.pathwayId;
        state.opponent.customAtkNote = parsed.note;
        state.opponent.atkSource = { kind: "custom" };
      }
      panelDrawer = null;
      panelNotice = { tone: "ok", text: "已导入队友面板，可直接测算或点「存方案」留存。" };
      persist();
      renderToolbar();
      renderInputColumn();
      renderResultColumn();
    };
    importBtn.addEventListener("click", doImport);
    urlIn.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        doImport();
      }
    });
    cancelBtn.addEventListener("click", () => {
      panelDrawer = null;
      renderInputColumn();
    });
    row.append(urlIn, importBtn, cancelBtn);
    drawer.appendChild(row);
    return drawer;
  }

  function renderInputColumn() {
    dom.inputCol.replaceChildren();
    dom.oppBadge = null;
    dom.panelNoticeSlot = null;
    dom.resetTplBtn = null;

    const isPve = state.mode === "pve";
    const isPvpDefMode = state.mode === "pvp-defense";
    if (isPve) leftTab = "mine";
    const isOpp = !isPve && leftTab === "opponent";
    const isOffenseForm = isOpp ? isPvpDefMode : !isPvpDefMode;
    const panelKind = isOffenseForm ? "offense" : "defense";

    const panel = el("section", "calc-panel");
    panel.id = "calc-input-panel";

    if (isPve) {
      const head = el("div", "calc-panel__head");
      head.appendChild(el("h2", "calc-panel__title", "我的进攻面板"));
      head.appendChild(el("span", "calc-panel__hint", "空格按 0 算 · 自动记住面板"));
      panel.appendChild(head);
    } else {
      panel.appendChild(
        el(
          "h2",
          "calc-sr-only",
          isPvpDefMode ? "防御与对手攻击面板" : "进攻与对手防御面板",
        ),
      );
      const tabs = el("div", "calc-panel-tabs");
      tabs.setAttribute("role", "tablist");
      tabs.setAttribute("aria-label", "编辑我的面板或对手面板");

      const mineBtn = el(
        "button",
        `calc-panel-tab ${!isOpp ? "is-active" : ""}`,
        isPvpDefMode ? "我的防御" : "我的进攻",
      );
      mineBtn.type = "button";
      mineBtn.id = "calc-panel-tab-mine";
      mineBtn.setAttribute("role", "tab");
      mineBtn.setAttribute("aria-controls", "calc-input-panel");
      mineBtn.setAttribute("aria-selected", !isOpp ? "true" : "false");
      mineBtn.tabIndex = !isOpp ? 0 : -1;
      mineBtn.addEventListener("click", () => {
        if (leftTab === "mine") return;
        leftTab = "mine";
        panelDrawer = null;
        panelNotice = null;
        atkAvgOpen = false;
        renderInputColumn();
      });

      const resolvedOpp = isPvpDefMode ? resolveOpponentAtk() : resolveOpponentDef();
      const oppBtn = el("button", `calc-panel-tab ${isOpp ? "is-active" : ""}`);
      oppBtn.type = "button";
      oppBtn.id = "calc-panel-tab-opp";
      oppBtn.setAttribute("role", "tab");
      oppBtn.setAttribute("aria-controls", "calc-input-panel");
      oppBtn.setAttribute("aria-selected", isOpp ? "true" : "false");
      oppBtn.tabIndex = isOpp ? 0 : -1;
      oppBtn.appendChild(el("span", "", isPvpDefMode ? "对手攻击" : "对手防御"));
      const badge = el(
        "span",
        `calc-panel-tab__badge ${resolvedOpp.kind !== "builtin" ? "is-custom" : ""}`,
        resolvedOpp.badge,
      );
      dom.oppBadge = badge;
      oppBtn.appendChild(badge);
      oppBtn.addEventListener("click", () => {
        if (leftTab === "opponent") return;
        leftTab = "opponent";
        panelDrawer = null;
        panelNotice = null;
        atkAvgOpen = false;
        renderInputColumn();
      });

      tabs.append(mineBtn, oppBtn);
      bindTablistKeys(tabs);
      panel.appendChild(tabs);
    }

    // Resolve active stats object & pathway for the visible form
    const resolvedOpp = !isPve ? (isPvpDefMode ? resolveOpponentAtk() : resolveOpponentDef()) : null;
    const currentStats = isOpp ? resolvedOpp.stats : isPvpDefMode ? state.myDefense : state.myOffense;
    const currentPathwayId = isOffenseForm
      ? isOpp
        ? resolvedOpp.pathwayId
        : state.myPathway
      : null;

    const targetKey = !isOpp
      ? isPvpDefMode
        ? "myDefense"
        : "myOffense"
      : isPvpDefMode
        ? "oppAtk"
        : "oppDef";
    activePanelTargetKey = targetKey;
    const previewDisabledHint = "预览分享面板中，点顶部「存成我的面板」或「退出」后可导入";
    const makeImportPanelBtn = () => {
      const btn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "导入面板");
      btn.type = "button";
      if (isPreviewBannerVisible) {
        btn.disabled = true;
        btn.title = previewDisabledHint;
        btn.setAttribute("aria-describedby", "calc-import-preview-hint");
      }
      btn.addEventListener("click", () => {
        if (isPreviewBannerVisible) return;
        openImportDialog({ targetKey, tab: "paste", triggerEl: btn });
      });
      return btn;
    };

    // Scoped 1-row action bar
    const bar = el("div", "calc-panel-bar");
    if (!isOpp) {
      const loadSel = el("select", "calc-select calc-select--sm");
      loadSel.setAttribute("aria-label", "载入面板方案");
      const ph = el("option", "", "载入方案 / 示例");
      ph.value = "";
      loadSel.appendChild(ph);

      const gSample = document.createElement("optgroup");
      gSample.label = "内置示例";
      if (isPvpDefMode) {
        const sOpt = el("option", "", "PVP 70(37)级防御示例");
        sOpt.value = "sample-def";
        gSample.appendChild(sOpt);
      } else {
        const pveOpt = el("option", "", "PVE 150级示例");
        pveOpt.value = "sample-pve";
        const pvpOpt = el("option", "", "PVP 70(37)级示例");
        pvpOpt.value = "sample-pvp";
        gSample.append(pveOpt, pvpOpt);
      }
      loadSel.appendChild(gSample);

      const libList = state.library[panelKind];
      if (libList.length > 0) {
        const gLib = document.createElement("optgroup");
        gLib.label = panelKind === "offense" ? "我的攻击面板库" : "我的防御面板库";
        libList.forEach((item) => {
          const opt = el("option", "", item.name);
          opt.value = `saved:${item.id}`;
          gLib.appendChild(opt);
        });
        loadSel.appendChild(gLib);
      }

      loadSel.addEventListener("change", () => {
        const v = loadSel.value;
        if (!v) return;
        if (v === "sample-def") {
          state.myDefense = clone(DATA.pvpDefenseSample);
          panelNotice = { tone: "ok", text: "已载入 PVP 70(37)级防御示例。" };
        } else if (v === "sample-pve") {
          state.myOffense = clone(DATA.pveSample);
          panelNotice = { tone: "ok", text: "已载入 PVE 150级示例。" };
        } else if (v === "sample-pvp") {
          state.myOffense = clone(DATA.pvpOffenseSample || DATA.pveSample);
          panelNotice = { tone: "ok", text: "已载入 PVP 70(37)级示例。" };
        } else if (v.startsWith("saved:")) {
          const item = libList.find((x) => x.id === v.slice(6));
          if (item) {
            if (isPvpDefMode) {
              state.myDefense = clone(item.stats);
            } else {
              state.myOffense = clone(item.stats);
              if (item.pathwayId) state.myPathway = item.pathwayId;
            }
            panelNotice = { tone: "ok", text: `已载入方案：「${item.name}」。` };
          }
        }
        state.importMeta[isPvpDefMode ? "myDefense" : "myOffense"] = null;
        isSampleBannerVisible = false;
        isUsingDefaultOffenseSample = false;
        persist();
        renderBanners();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      });

      const saveToggle = el(
        "button",
        `calc-action-btn calc-action-btn--sm ${panelDrawer === "save" ? "calc-action-btn--accent" : ""}`,
        "存方案",
      );
      saveToggle.type = "button";
      saveToggle.addEventListener("click", () => {
        panelDrawer = panelDrawer === "save" ? null : "save";
        renderInputColumn();
      });

      const clearBtn = el("button", "calc-action-btn calc-action-btn--sm", "清空");
      clearBtn.type = "button";
      clearBtn.addEventListener("click", () => {
        if (isPvpDefMode) {
          state.myDefense = {};
          state.importMeta.myDefense = null;
        } else {
          state.myOffense = {};
          state.importMeta.myOffense = null;
        }
        isSampleBannerVisible = false;
        isUsingDefaultOffenseSample = false;
        panelNotice = { tone: "ok", text: isPvpDefMode ? "已清空我的防御面板。" : "已清空我的进攻面板。" };
        persist();
        renderBanners();
        renderInputColumn();
        renderResultColumn();
      });

      const importPanelBtn = makeImportPanelBtn();
      bar.append(loadSel, importPanelBtn, saveToggle, clearBtn);
    } else {
      const mirrorBtn = el(
        "button",
        "calc-action-btn calc-action-btn--sm",
        isPvpDefMode ? "套用我的进攻" : "套用我的防御",
      );
      mirrorBtn.type = "button";
      mirrorBtn.addEventListener("click", () => {
        if (isPvpDefMode) {
          const copy = sanitizeMap(state.myOffense, OPP_ATK_KEYS);
          if (Object.keys(copy).length === 0) {
            panelNotice = { tone: "warn", text: "你的进攻面板还是空的，先去 PVE/PVP 测输出填一下再来套用。" };
            renderPanelNoticeInto(dom.panelNoticeSlot);
            return;
          }
          state.opponent.customAtk = copy;
          state.opponent.customAtkPathwayId = state.myPathway;
          state.opponent.customAtkNote = "我的进攻";
          state.opponent.atkSource = { kind: "custom" };
        } else {
          const copy = sanitizeMap(state.myDefense, OPP_DEF_KEYS);
          if (Object.keys(copy).length === 0) {
            panelNotice = { tone: "warn", text: "你的防御面板还是空的，先去 PVP 测坦度填一下再来套用。" };
            renderPanelNoticeInto(dom.panelNoticeSlot);
            return;
          }
          state.opponent.customDef = copy;
          state.opponent.customDefNote = "我的防御";
          state.opponent.defSource = { kind: "custom" };
        }
        panelDrawer = null;
        panelNotice = {
          tone: "ok",
          text: isPvpDefMode ? "已拷贝「我的进攻」作镜像对手（后续可各自微调）。" : "已拷贝「我的防御」作镜像对手（后续可各自微调）。",
        };
        persist();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      });

      const importToggle = el(
        "button",
        `calc-action-btn calc-action-btn--sm ${panelDrawer === "import" ? "calc-action-btn--accent" : ""}`,
        "导入队友链接",
      );
      importToggle.type = "button";
      importToggle.addEventListener("click", () => {
        panelDrawer = panelDrawer === "import" ? null : "import";
        renderInputColumn();
      });

      const saveToggle = el(
        "button",
        `calc-action-btn calc-action-btn--sm ${panelDrawer === "save" ? "calc-action-btn--accent" : ""}`,
        "存方案",
      );
      saveToggle.type = "button";
      saveToggle.addEventListener("click", () => {
        panelDrawer = panelDrawer === "save" ? null : "save";
        renderInputColumn();
      });

      const resetTplBtn = el("button", "calc-action-btn calc-action-btn--sm", "恢复模板");
      resetTplBtn.type = "button";
      resetTplBtn.hidden = !(resolvedOpp.kind === "custom" && resolvedOpp.basedOn);
      resetTplBtn.addEventListener("click", () => {
        const baseId = isPvpDefMode ? state.opponent.atkSource?.basedOn : state.opponent.defSource?.basedOn;
        if (isPvpDefMode) {
          const preset = findDefPreset(baseId);
          state.opponent.atkSource = { kind: "builtin", id: preset.id };
          state.opponent.atkPathwayId = preset.pathwayId || "demoness";
        } else {
          state.opponent.defSource = { kind: "builtin", id: findOffPreset(baseId).id };
        }
        panelNotice = { tone: "ok", text: "已切回内置模板基准。" };
        persist();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      });
      dom.resetTplBtn = resetTplBtn;

      const clearBtn = el("button", "calc-action-btn calc-action-btn--sm", "清空");
      clearBtn.type = "button";
      clearBtn.addEventListener("click", () => {
        if (isPvpDefMode) {
          state.opponent.customAtk = {};
          state.opponent.customAtkNote = "已清空";
          state.opponent.atkSource = { kind: "custom" };
        } else {
          state.opponent.customDef = {};
          state.opponent.customDefNote = "已清空";
          state.opponent.defSource = { kind: "custom" };
        }
        panelNotice = { tone: "ok", text: isPvpDefMode ? "已清空对手攻击面板（空格按 0 算）。" : "已清空对手防御面板（空格按 0 算）。" };
        persist();
        renderToolbar();
        renderInputColumn();
        renderResultColumn();
      });

      const importPanelBtn = makeImportPanelBtn();
      bar.append(mirrorBtn, importPanelBtn, importToggle, saveToggle, resetTplBtn, clearBtn);
    }
    panel.appendChild(bar);

    if (isPreviewBannerVisible) {
      const pHint = el("p", "calc-import-preview-hint", previewDisabledHint);
      pHint.id = "calc-import-preview-hint";
      panel.appendChild(pHint);
    }

    if (panelDrawer) {
      panel.appendChild(buildPanelDrawer({ isOpp, panelKind, currentStats, currentPathwayId }));
    }

    const carryBannerSlot = el("div", "calc-import-carry-slot");
    dom.carryBannerSlot = carryBannerSlot;
    if (!isOpp) {
      renderCarryBannerInto(carryBannerSlot, isPvpDefMode ? "myDefense" : "myOffense");
    }
    panel.appendChild(carryBannerSlot);

    const noticeSlot = el("div", "calc-panel-notice-slot");
    dom.panelNoticeSlot = noticeSlot;
    renderPanelNoticeInto(noticeSlot, targetKey);
    panel.appendChild(noticeSlot);

    // Copy-on-Edit writer (strictly standalone, zero patch merging!)
    const stripCarryKey = (slotName, k) => {
      const m = state.importMeta[slotName];
      if (!m || !Array.isArray(m.carryKeys)) return false;
      const idx = m.carryKeys.indexOf(k);
      if (idx < 0) return false;
      m.carryKeys.splice(idx, 1);
      if (m.carryKeys.length === 0) m.reviewed = true;
      return true;
    };
    const applyChange = (key, val) => {
      if (!isOpp) {
        const slotName = isPvpDefMode ? "myDefense" : "myOffense";
        const target = isPvpDefMode ? state.myDefense : state.myOffense;
        if (val === undefined) delete target[key];
        else target[key] = val;
        // Self divinity stays synced between myOffense and myDefense
        let carryChanged = stripCarryKey(slotName, key);
        if (key === "divinity" && val !== undefined) {
          state.myOffense.divinity = val;
          state.myDefense.divinity = val;
          if (stripCarryKey(isPvpDefMode ? "myOffense" : "myDefense", "divinity")) {
            carryChanged = true;
          }
        }
        if (carryChanged && dom.carryBannerSlot) {
          renderCarryBannerInto(dom.carryBannerSlot, slotName);
        }
        persist();
        renderResultColumn();
        return;
      }

      if (isPvpDefMode) {
        if (state.opponent.atkSource?.kind !== "custom" || state.opponent.customAtk === null) {
          const cur = resolveOpponentAtk();
          state.opponent.customAtk = sanitizeMap(cur.stats, OPP_ATK_KEYS);
          state.opponent.customAtkPathwayId = cur.pathwayId;
          state.opponent.customAtkNote = cur.kind === "builtin" ? cur.shortLabel : cur.label;
          state.opponent.atkSource = cur.kind === "builtin" ? { kind: "custom", basedOn: cur.id } : { kind: "custom" };
        }
        if (val === undefined) delete state.opponent.customAtk[key];
        else state.opponent.customAtk[key] = val;
      } else {
        if (state.opponent.defSource?.kind !== "custom" || state.opponent.customDef === null) {
          const cur = resolveOpponentDef();
          state.opponent.customDef = sanitizeMap(cur.stats, OPP_DEF_KEYS);
          state.opponent.customDefNote = cur.kind === "builtin" ? cur.shortLabel : cur.label;
          state.opponent.defSource = cur.kind === "builtin" ? { kind: "custom", basedOn: cur.id } : { kind: "custom" };
        }
        if (val === undefined) delete state.opponent.customDef[key];
        else state.opponent.customDef[key] = val;
      }
      syncTargetChrome();
      persist();
      renderResultColumn();
    };

    const coreDefs = isOpp
      ? isPvpDefMode
        ? OPP_ATK_CORE
        : OPP_DEF_CORE
      : isPvpDefMode
        ? DEFENSE_CORE
        : OFFENSE_CORE;
    const advDefs = isOpp
      ? isPvpDefMode
        ? OPP_ATK_ADV
        : OPP_DEF_ADV
      : isPve
        ? PVE_ADVANCED
        : isPvpDefMode
          ? DEFENSE_ADVANCED
          : PVP_OFFENSE_ADVANCED;

    const coreGrid = el("div", "calc-fields-grid");
    let atkInputRef = null;
    let atkToolBtnRef = null;
    let atkAvgBarRef = null;
    coreDefs.forEach((def, idx) => {
      if (def.key === "atk") {
        const resField = createFieldInput(def, currentStats, (val) => applyChange("atk", val), {
          onToggleAvg: (btn) => {
            atkToolBtnRef = btn;
            atkAvgOpen = !atkAvgOpen;
            btn.classList.toggle("is-active", atkAvgOpen);
            btn.setAttribute("aria-expanded", atkAvgOpen ? "true" : "false");
            if (atkAvgBarRef) atkAvgBarRef.hidden = !atkAvgOpen;
          },
        });
        atkInputRef = resField.input;
        atkToolBtnRef = resField.node.querySelector(".calc-field__tool");
        coreGrid.appendChild(resField.node);
        atkAvgBarRef = makeAtkAvgBar(
          () => atkInputRef,
          (avg) => {
            if (atkToolBtnRef) {
              atkToolBtnRef.classList.remove("is-active");
              atkToolBtnRef.setAttribute("aria-expanded", "false");
            }
            applyChange("atk", avg);
          },
        );
      } else {
        coreGrid.appendChild(createFieldInput(def, currentStats, (val) => applyChange(def.key, val)));
      }
      if (idx === 1 && atkAvgBarRef) {
        coreGrid.appendChild(atkAvgBarRef);
      }
    });
    panel.appendChild(coreGrid);

    const filledAdv = advDefs.filter((d) => currentStats[d.key] !== undefined).length;
    const advDetails = el("details", "calc-details calc-details--sub");
    advDetails.open = isOpp ? oppAdvOpen : advOpen;
    advDetails.addEventListener("toggle", () => {
      if (isOpp) oppAdvOpen = advDetails.open;
      else advOpen = advDetails.open;
    });
    const advSummary = el("summary", "calc-details__summary", `更多属性（已填 ${filledAdv} / ${advDefs.length}）`);
    const advGrid = el("div", "calc-fields-grid calc-fields-grid--tight");
    advDefs.forEach((def) => {
      advGrid.appendChild(
        createFieldInput(def, currentStats, (val) => {
          applyChange(def.key, val);
          const srcNow = isOpp
            ? isPvpDefMode
              ? state.opponent.customAtk
              : state.opponent.customDef
            : currentStats;
          const cnt = advDefs.filter((d) => srcNow && srcNow[d.key] !== undefined).length;
          advSummary.textContent = `更多属性（已填 ${cnt} / ${advDefs.length}）`;
        }),
      );
    });
    advDetails.append(advSummary, advGrid);
    panel.appendChild(advDetails);

    dom.inputCol.appendChild(panel);
  }

  function renderResultColumn() {
    dom.resultCol.replaceChildren();
    const ctx = buildCombatInputs();
    const ready = isReadyForDisplay(ctx);

    if (!ready) {
      const empty = el("div", "calc-empty");
      empty.appendChild(
        el(
          "h2",
          "calc-empty__title",
          ctx.side === "offense" ? "先填上你的攻击数值" : "先填上你的防御属性",
        ),
      );
      empty.appendChild(
        el(
          "p",
          "calc-empty__desc",
          ctx.side === "offense"
            ? "空格按 0 算。填好就能实时看伤害、概率和词条换算，也可以点左侧「载入方案 / 示例」先试玩。"
            : "填入防御、护甲或最大生命值即可测算承伤与生存收益，也可以点左侧「载入方案 / 示例」先试玩。",
        ),
      );
      dom.resultCol.appendChild(empty);
      updateMobileBar(null, ctx, false);
      return;
    }

    const res = E.evalCombat({
      mode: ctx.mode,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: DATA.combat,
    });

    // 1. Always-visible 3-column KPI strip (no nested cards, 1px dividers)
    dom.resultCol.appendChild(renderKpiStrip(res, ctx));

    // 2. Always-visible formula traffic lights (full 1px border, top 3 by severity)
    dom.resultCol.appendChild(renderDiagnostics(res, ctx));

    // 3. 3 single-purpose tabs
    const tabBar = el("div", "calc-tabs");
    tabBar.setAttribute("role", "tablist");
    tabBar.setAttribute("aria-label", "分析结果视图");
    const hasCompareActive = Boolean(state.snapshotA[state.mode] || getLibraryBaselineForMode(state.mode));
    [
      { id: "choose", label: "词条怎么选" },
      { id: "probs", label: "概率与上限" },
      { id: "ab", label: "换装对比", hasDot: hasCompareActive },
    ].forEach((t) => {
      const btn = el("button", "calc-tab", t.label);
      btn.type = "button";
      btn.id = `calc-result-tab-${t.id}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", "calc-result-tabpanel");
      btn.setAttribute("aria-selected", activeTab === t.id ? "true" : "false");
      btn.tabIndex = activeTab === t.id ? 0 : -1;
      if (activeTab === t.id) btn.classList.add("is-active");
      if (t.hasDot) {
        const dot = el("span", "calc-tab__dot");
        dot.setAttribute("aria-hidden", "true");
        btn.appendChild(dot);
      }
      btn.addEventListener("click", () => {
        if (activeTab === t.id) return;
        activeTab = t.id;
        renderResultColumn();
      });
      tabBar.appendChild(btn);
    });
    bindTablistKeys(tabBar);
    dom.resultCol.appendChild(tabBar);

    const tabPanel = el("div", "calc-tab-panel");
    tabPanel.id = "calc-result-tabpanel";
    tabPanel.setAttribute("role", "tabpanel");
    tabPanel.setAttribute("aria-labelledby", `calc-result-tab-${activeTab}`);
    if (activeTab === "choose") {
      tabPanel.append(renderChoicePk(res, ctx), renderOnePctTable(res, ctx));
    } else if (activeTab === "probs") {
      tabPanel.append(renderProbsAndTiers(res, ctx), renderHardBars(res, ctx), renderSimBlock(res, ctx));
    } else {
      tabPanel.appendChild(renderABCompare(res, ctx));
    }
    dom.resultCol.appendChild(tabPanel);

    updateMobileBar(res, ctx, true);
  }

  function renderKpiStrip(res, ctx) {
    const strip = el("div", "calc-kpi-strip");
    const cells =
      ctx.side === "offense"
        ? [
            {
              label: "预计单次伤害",
              value: fmtInt(res.expected),
              sub: `打 ${ctx.targetLabel} · 已含格挡暴击`,
              accent: true,
            },
            {
              label: "目标防御减伤",
              value: `${(res.defRatio * 100).toFixed(1)}%`,
              sub: "仅减攻击部分，技能伤看技抵",
            },
            {
              label: "实战暴击率",
              value: `${(res.pCrit * 100).toFixed(1)}%`,
              sub: `不被格挡 ${(res.p * 100).toFixed(1)}% · 触发暴击 ${(res.r * 100).toFixed(1)}%`,
            },
          ]
        : [
            {
              label: "预计单次承伤",
              value: fmtInt(res.expected),
              sub: `扛 ${ctx.targetLabel} · ${ctx.pathway.name}`,
              accent: true,
            },
            {
              label: "大约能扛几下",
              value: ctx.maxHp > 0 ? `${(ctx.maxHp / res.expected).toFixed(1)} 下` : "—",
              sub:
                ctx.maxHp > 0
                  ? `脸黑连吃暴击也能扛 ${(ctx.maxHp / res.dCrit).toFixed(1)} 下`
                  : "左侧填生命值自动算",
            },
            {
              label: "我的防御减伤",
              value: `${(res.defRatio * 100).toFixed(1)}%`,
              sub: "仅减攻击部分，技能伤看技抵",
            },
          ];

    cells.forEach((c) => {
      const cell = el("div", c.accent ? "calc-kpi calc-kpi--primary" : "calc-kpi");
      cell.append(
        el("span", "calc-kpi__label", c.label),
        el("strong", "calc-kpi__value tabular-nums", c.value),
        el("span", "calc-kpi__sub", c.sub),
      );
      strip.appendChild(cell);
    });
    return strip;
  }

  function renderDiagnostics(res, ctx) {
    const all = E.buildDiagnostics({
      side: ctx.side,
      mode: ctx.mode,
      state: res,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: DATA.combat,
      maxHp: ctx.maxHp,
    });
    const visible = showAllDiags ? all : all.slice(0, 3);
    const wrap = el("div", "calc-diag-wrap");
    const list = el("ul", "calc-diag-list");
    list.setAttribute("role", "list");

    visible.forEach((item) => {
      const li = el("li", `calc-diag calc-diag--${item.level}`);
      const dot = el("span", "calc-diag__dot");
      dot.setAttribute("aria-hidden", "true");
      const copy = el("div", "calc-diag__copy");
      copy.append(
        el("strong", "calc-diag__title", item.title),
        el("span", "calc-diag__detail", item.detail),
      );
      li.append(dot, copy);
      list.appendChild(li);
    });
    wrap.appendChild(list);

    if (all.length > 3) {
      const toggle = el(
        "button",
        "calc-link-btn calc-diag-toggle",
        showAllDiags ? "收起多余提醒" : `展开其余 ${all.length - 3} 条提醒`,
      );
      toggle.type = "button";
      toggle.addEventListener("click", () => {
        showAllDiags = !showAllDiags;
        renderResultColumn();
      });
      wrap.appendChild(toggle);
    }
    return wrap;
  }

  function renderChoicePk(res, ctx) {
    const isOff = ctx.side === "offense";
    const opts = isOff
      ? ctx.mode === "pve"
        ? OFFENSE_SOLVE_KEYS_PVE
        : OFFENSE_SOLVE_KEYS_PVP
      : DEFENSE_SOLVE_KEYS;
    const pk = choiceState[ctx.side];
    if (!opts.some((o) => o.key === pk.aKey)) pk.aKey = opts[0].key;
    if (!opts.some((o) => o.key === pk.bKey)) pk.bKey = opts[1].key;

    const card = el("div", "calc-block");
    const head = el("div", "calc-block__head calc-block__head--row");
    const titleWrap = el("div", "calc-sim-title-wrap");
    titleWrap.append(
      el("h3", "calc-block__title", "词条替换 / 二选一"),
      el(
        "span",
        "calc-block__sub",
        choiceMode === "swap"
          ? "把身上已有的一条词条换成另一条，直接算出换赚还是换亏（可正可负）"
          : isOff
            ? "两条新词条二选一，填进来一秒比出高低"
            : "两条防御新词条二选一，填进来直接比谁更肉",
      ),
    );
    const switcher = el("div", "calc-mini-switch");
    [
      { id: "swap", label: "替换词条" },
      { id: "add", label: "新增二选一" },
    ].forEach((m) => {
      const btn = el("button", "calc-mini-btn", m.label);
      btn.type = "button";
      if (choiceMode === m.id) btn.classList.add("is-active");
      btn.addEventListener("click", () => {
        if (choiceMode === m.id) return;
        choiceMode = m.id;
        renderResultColumn();
      });
      switcher.appendChild(btn);
    });
    head.append(titleWrap, switcher);
    card.appendChild(head);

    const row = el("div", "calc-pk-grid");
    const verdictEl = el("div", "calc-pk-verdict");
    const makePick = (tagText, keyProp, amtProp, placeholder) => {
      const box = el("div", "calc-pk-side");
      box.appendChild(el("span", "calc-pk-tag", tagText));
      const sel = el("select", "calc-select");
      sel.setAttribute("aria-label", `${tagText}属性`);
      opts.forEach((o) => {
        const opt = el("option", "", o.unit ? `${o.label} (${o.unit})` : o.label);
        opt.value = o.key;
        if (o.key === pk[keyProp]) opt.selected = true;
        sel.appendChild(opt);
      });
      const input = document.createElement("input");
      input.type = "number";
      input.className = "calc-input tabular-nums";
      input.min = "0";
      input.step = "any";
      input.value = String(pk[amtProp]);
      input.placeholder = placeholder;
      input.setAttribute("aria-label", `${tagText}数值`);

      const update = () => {
        pk[keyProp] = sel.value;
        const n = Number(input.value);
        pk[amtProp] = Number.isFinite(n) && n >= 0 ? n : 0;
        renderPkVerdict(verdictEl, ctx, opts);
      };
      sel.addEventListener("change", update);
      input.addEventListener("input", update);

      box.append(sel, input);
      return { box, sel, input };
    };

    const isSwap = choiceMode === "swap";
    const pickA = makePick(isSwap ? "去掉现有（减）" : "方案 A", "aKey", "aAmt", isSwap ? "扣掉数值" : "新增数值");
    const pickB = makePick(isSwap ? "换成新词条（加）" : "方案 B", "bKey", "bAmt", isSwap ? "换上数值" : "新增数值");
    let midEl;
    if (isSwap) {
      midEl = el("button", "calc-pk-swap-btn", "⇄");
      midEl.type = "button";
      midEl.title = "对调左右词条";
      midEl.setAttribute("aria-label", "对调左右词条");
      midEl.addEventListener("click", () => {
        const tmpKey = pk.aKey;
        const tmpAmt = pk.aAmt;
        pk.aKey = pk.bKey;
        pk.aAmt = pk.bAmt;
        pk.bKey = tmpKey;
        pk.bAmt = tmpAmt;
        pickA.sel.value = pk.aKey;
        pickA.input.value = String(pk.aAmt);
        pickB.sel.value = pk.bKey;
        pickB.input.value = String(pk.bAmt);
        renderPkVerdict(verdictEl, ctx, opts);
      });
    } else {
      midEl = el("span", "calc-pk-vs", "VS");
    }

    row.append(pickA.box, midEl, pickB.box);
    card.append(row, verdictEl);
    renderPkVerdict(verdictEl, ctx, opts);
    return card;
  }

  function renderPkVerdict(container, ctx, opts) {
    container.replaceChildren();
    const pk = choiceState[ctx.side];
    const labelOf = (key) => opts.find((o) => o.key === key)?.label || key;
    const unitOf = (key) => (PCT_KEYS.has(key) ? "%" : "");
    const fmtPct = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

    if (choiceMode === "swap") {
      const cmp = E.compareSwap({
        side: ctx.side,
        mode: ctx.mode,
        removeOpt: { statKey: pk.aKey, amount: pk.aAmt },
        addOpt: { statKey: pk.bKey, amount: pk.bAmt },
        attacker: ctx.attacker,
        defender: ctx.defender,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
        maxHp: ctx.maxHp,
      });
      if (cmp.needsHp) {
        container.appendChild(
          el("span", "calc-pk-msg", "选了「最大生命值」替换，请先在左侧填上你的最大生命值。"),
        );
        return;
      }

      const badgeCls =
        cmp.verdict === "gain" ? "calc-pk-badge--win" : cmp.verdict === "loss" ? "calc-pk-badge--loss" : "";
      const metric = ctx.side === "offense" ? "伤害" : cmp.verdict === "loss" ? "少扛" : "多扛";
      let badgeText = "基本持平（0.00%）";
      if (cmp.verdict === "gain") {
        badgeText = `换赚了：${metric} +${cmp.netPct.toFixed(2)}%`;
      } else if (cmp.verdict === "loss") {
        badgeText = `换亏了：${metric} ${cmp.netPct.toFixed(2)}%`;
      }
      const badge = el("span", `calc-pk-badge ${badgeCls}`, badgeText);

      const remStr = fmtPct(cmp.removePct);
      const addStr = cmp.addPct === null ? "—" : fmtPct(cmp.addPct);
      const baseLine = `去掉 ${fmtNum(cmp.actualRemove)}${unitOf(pk.aKey)} ${labelOf(pk.aKey)}（${remStr}）→ 换上 ${fmtNum(pk.bAmt)}${unitOf(pk.bKey)} ${labelOf(pk.bKey)}（${addStr}）`;
      const tailLine =
        ctx.side === "offense"
          ? ` · 单次伤害 ${fmtInt(cmp.baseExpected)} → ${fmtInt(cmp.afterSwapExpected)}`
          : Math.abs(cmp.afterSwapExpected - cmp.baseExpected) > 0.5
            ? ` · 单次承伤 ${fmtInt(cmp.baseExpected)} → ${fmtInt(cmp.afterSwapExpected)}（${fmtPct(cmp.dmgDeltaPct)}）`
            : ` · 血量 ${fmtInt(cmp.hp0)} → ${fmtInt(cmp.hpAfterSwap)}`;
      const clampNote = cmp.removeClamped
        ? `（当前面板仅 ${fmtNum(cmp.curRemoveVal)}${unitOf(pk.aKey)}，已按扣到 0 算）`
        : "";
      const detail = el("span", "calc-pk-detail tabular-nums", `${baseLine}${tailLine}${clampNote}`);
      container.append(badge, detail);
      if (Number.isFinite(cmp.interactionPct) && Math.abs(cmp.interactionPct) >= 0.05) {
        const rmShare = Number.isFinite(cmp.shapleyRemovePct) ? fmtPct(cmp.shapleyRemovePct) : "—";
        const addShare = Number.isFinite(cmp.shapleyAddPct) ? fmtPct(cmp.shapleyAddPct) : "—";
        const intStr = `${cmp.interactionPct >= 0 ? "+" : ""}${cmp.interactionPct.toFixed(2)}`;
        container.appendChild(
          el(
            "span",
            "calc-pk-subline tabular-nums",
            `无先后顺序拆分：去掉 ${labelOf(pk.aKey)} ${rmShare} · 换上 ${labelOf(pk.bKey)} ${addShare}（联动 ${intStr} 个百分点）`,
          ),
        );
      }
      return;
    }

    const cmp = E.compareChoice({
      side: ctx.side,
      mode: ctx.mode,
      optionA: { statKey: pk.aKey, amount: pk.aAmt },
      optionB: { statKey: pk.bKey, amount: pk.bAmt },
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: DATA.combat,
      maxHp: ctx.maxHp,
    });
    const metricWord = ctx.side === "offense" ? "伤害" : "抗揍度";

    if (cmp.optionA.needsHp || cmp.optionB.needsHp) {
      container.appendChild(
        el("span", "calc-pk-msg", "选了「最大生命值」对比，请先在左侧填上你的最大生命值。"),
      );
      return;
    }

    const other = cmp.winner === "A" ? "B" : "A";
    const winVerb = ctx.side === "offense" ? "更划算（比方案" : "更抗揍（比方案";
    const actWord = ctx.side === "offense" ? "多打" : "多扛";
    const badge = el(
      "span",
      `calc-pk-badge ${cmp.winner === "tie" ? "" : "calc-pk-badge--win"}`,
      cmp.winner === "tie"
        ? "两条收益差不多"
        : `选方案 ${cmp.winner} ${winVerb} ${other} ${actWord} ${cmp.diffPct.toFixed(2)}%）`,
    );
    const detail = el(
      "span",
      "calc-pk-detail tabular-nums",
      `A: ${labelOf(pk.aKey)} +${pk.aAmt}${unitOf(pk.aKey)} → ${metricWord} ${fmtPct(cmp.optionA.pct)}　|　B: ${labelOf(pk.bKey)} +${pk.bAmt}${unitOf(pk.bKey)} → ${metricWord} ${fmtPct(cmp.optionB.pct)}`,
    );
    container.append(badge, detail);
  }

  let driftOpen = false;

  function buildSegmentBar(res, ctx) {
    const isOff = ctx.side === "offense";
    const seg = E.getSegmentShare(res);
    const bar = el("div", "calc-seg-bar");
    const track = el("div", "calc-seg-bar__track");
    track.setAttribute("role", "img");
    track.setAttribute(
      "aria-label",
      `攻击段 ${seg.atkPct.toFixed(0)}%，技能段 ${seg.skPct.toFixed(0)}%`,
    );
    const sAtk = el("div", "calc-seg-bar__seg calc-seg-bar__seg--atk");
    sAtk.style.width = `${seg.atkPct}%`;
    const sSk = el("div", "calc-seg-bar__seg calc-seg-bar__seg--sk");
    sSk.style.width = `${seg.skPct}%`;
    track.append(sAtk, sSk);

    const legend = el("div", "calc-seg-bar__legend tabular-nums");
    const left = el("span", "");
    left.append(
      el("span", "calc-seg-dot calc-seg-dot--atk"),
      document.createTextNode(
        isOff
          ? `攻击段 ${seg.atkPct.toFixed(0)}%（攻击/破甲/破防）`
          : `攻击段 ${seg.atkPct.toFixed(0)}%（防御/护甲）`,
      ),
    );
    const right = el("span", "");
    right.append(
      el("span", "calc-seg-dot calc-seg-dot--sk"),
      document.createTextNode(
        isOff
          ? `技能段 ${seg.skPct.toFixed(0)}%（技能增强）`
          : `技能段 ${seg.skPct.toFixed(0)}%（技能抵挡，无视防御）`,
      ),
    );
    legend.append(left, right);
    bar.append(track, legend);
    return bar;
  }

  function buildPvpDriftDetails(ctx) {
    if (ctx.mode === "pve") return null;
    const isOff = ctx.side === "offense";
    const presets = isOff ? DATA.pvpOffensePresets : DATA.pvpDefensePresets;
    const statDefs = isOff
      ? [
          { key: "pd", label: "破防" },
          { key: "ignorePct", label: "忽视防御", unit: "%" },
          { key: "pen", label: "穿刺" },
          { key: "crit", label: "暴击" },
          { key: "critDmg", label: "暴伤", unit: "%" },
          { key: "skEnh", label: "技能增强" },
        ]
      : [
          { key: "def", label: "防御" },
          { key: "skResist", label: "技能抵挡" },
          { key: "block", label: "格挡" },
          { key: "antiCrit", label: "抗暴击" },
          { key: "dmgReduce", label: "伤害减免", unit: "%" },
          { key: "maxHp", label: "最大生命值" },
        ];

    const details = el("details", "calc-details calc-details--sub calc-drift-details");
    details.open = driftOpen;
    details.addEventListener("toggle", () => {
      driftOpen = details.open;
    });
    details.appendChild(
      el("summary", "calc-details__summary", "跨三档对手收益漂移快览（防单堆溢出）"),
    );

    const body = el("div", "calc-drift-body");
    const wrap = el("div", "calc-table-wrap");
    const table = el("table", "calc-table calc-table--compact calc-drift-table");
    const thead = el("thead");
    const hr = el("tr");
    hr.appendChild(el("th", "", "属性"));
    presets.forEach((p) => hr.appendChild(el("th", "is-num", p.label)));
    thead.appendChild(hr);

    const tbody = el("tbody");
    const splitNotes = [];
    statDefs.forEach((def) => {
      const tr = el("tr");
      tr.appendChild(el("td", "", def.label));
      const rowStates = presets.map((p) => {
        const atk = isOff ? ctx.attacker : { ...p.stats, skillLv: p.stats.skillLv ?? 70 };
        const dfd = isOff ? p.stats : ctx.defender;
        const pwMul = isOff
          ? ctx.pathwayMul
          : findPathway(p.pathwayId || "demoness").mul;
        return E.solveDeltaForOnePct({
          side: ctx.side,
          mode: "pvp",
          statKey: def.key,
          attacker: atk,
          defender: dfd,
          pathwayMul: pwMul,
          combatTable: DATA.combat,
          maxHp: ctx.maxHp,
        });
      });

      rowStates.forEach((sol) => {
        const td = el("td", "is-num tabular-nums");
        if (sol.status === "normal") {
          td.textContent = `+${fmtDelta(def.key, sol.delta)}`;
          td.classList.add("is-ok");
        } else if (sol.status === "wake_then_gain") {
          td.textContent = `盲区+${fmtDelta(def.key, sol.wakeDelta)}`;
          td.classList.add("is-warn");
        } else if (sol.status === "partial_cap") {
          td.textContent = `剩${fmtDelta(def.key, sol.deltaCap)}`;
          td.classList.add("is-warn");
        } else if (sol.status === "unset") {
          td.textContent = "填血后显";
          td.classList.add("is-muted");
        } else {
          td.textContent = "已满";
          td.classList.add("is-muted");
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);

      const hasCapped = rowStates.some((s) => s.status === "capped");
      const hasOpen = rowStates.some((s) => s.status === "normal" || s.status === "partial_cap");
      const hasBlind = rowStates.some((s) => s.status === "wake_then_gain");
      if (hasCapped && hasOpen) {
        splitNotes.push(`${def.label}（在部分档位已满、其余档位仍有效）`);
      } else if (hasBlind && hasOpen) {
        splitNotes.push(`${def.label}（在部分档位处盲区）`);
      }
    });

    table.append(thead, tbody);
    wrap.appendChild(table);
    body.appendChild(wrap);
    body.appendChild(
      el(
        "p",
        "calc-drift-note",
        splitNotes.length
          ? `漂移提醒：${splitNotes.join("；")}，建议兼顾主力对抗档位，别对着单一模板单堆。`
          : "当前 6 项核心属性在三档对手下均未出现“一档已满/一档仍缺”的强烈断层，按短板乘区均衡分配即可。",
      ),
    );
    details.appendChild(body);
    return details;
  }

  function renderOnePctTable(res, ctx) {
    const isOff = ctx.side === "offense";
    const rowsDef = isOff
      ? ctx.mode === "pve"
        ? OFFENSE_SOLVE_KEYS_PVE
        : OFFENSE_SOLVE_KEYS_PVP
      : DEFENSE_SOLVE_KEYS;

    const card = el("div", "calc-block");
    const head = el("div", "calc-block__head");
    head.appendChild(el("h3", "calc-block__title", isOff ? "词条收益与配比阶段" : "防线收益与配比阶段"));
    head.appendChild(
      el(
        "span",
        "calc-block__sub",
        isOff
          ? "不同词条给值档位不同，切勿跨单位直比；优先补短板乘区、避开已满与临近满线项"
          : "多扛 +1% 等价于少吃 0.99% 伤害，与生命值同口径对比；留意攻击/技能两段均衡与满线余量",
      ),
    );
    card.appendChild(head);
    card.appendChild(buildSegmentBar(res, ctx));

    const driftEl = buildPvpDriftDetails(ctx);
    if (driftEl) card.appendChild(driftEl);

    const wrap = el("div", "calc-table-wrap");
    const table = el("table", "calc-table");
    const thead = el("thead");
    const htr = el("tr");
    [
      { text: "属性与阶段", cls: "" },
      { text: "当前", cls: "is-num is-col-cur" },
      { text: "单位收益", cls: "is-num" },
      { text: isOff ? "伤害 +1% 要堆" : "多扛 +1% 要堆", cls: "is-num" },
    ].forEach((c) => {
      htr.appendChild(el("th", c.cls, c.text));
    });
    thead.appendChild(htr);

    const tbody = el("tbody");
    rowsDef.forEach((def) => {
      const unitDelta = def.key === "maxHp" ? 1000 : PCT_KEYS.has(def.key) ? 1 : 100;
      const unitTag = def.key === "maxHp" ? "/1000血" : PCT_KEYS.has(def.key) ? "/1%" : "/100点";
      const solved = E.solveDeltaForOnePct({
        side: ctx.side,
        mode: ctx.mode,
        statKey: def.key,
        attacker: ctx.attacker,
        defender: ctx.defender,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
        maxHp: ctx.maxHp,
      });
      const meta = E.analyzeStatRow({
        side: ctx.side,
        mode: ctx.mode,
        statKey: def.key,
        unitDelta,
        attacker: ctx.attacker,
        defender: ctx.defender,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
        maxHp: ctx.maxHp,
        baseState: res,
        solved,
      });
      const curRaw =
        def.key === "maxHp"
          ? ctx.maxHp > 0
            ? fmtInt(ctx.maxHp)
            : "未填"
          : `${fmtNum(E.num(isOff ? ctx.attacker[def.key] : ctx.defender[def.key], 0))}${def.unit || ""}`;

      const tr = el("tr");
      const tdName = el("td", "");
      const statCell = el("div", "calc-stat-cell");
      const statHead = el("div", "calc-stat-head");
      statHead.appendChild(el("span", "", def.label));
      if (meta.stage !== "normal" && meta.stageLabel) {
        const tone =
          meta.stage === "double_penalty"
            ? "danger"
            : meta.stage === "capped"
              ? "muted"
              : "warn";
        statHead.appendChild(el("span", `calc-stage-tag calc-stage-tag--${tone}`, meta.stageLabel));
      }
      statCell.appendChild(statHead);
      statCell.appendChild(el("span", "calc-cur-inline tabular-nums", `当前 ${curRaw}`));
      if (meta.mulBase !== null && Number.isFinite(meta.mulBase)) {
        statCell.appendChild(el("span", "calc-stat-sub tabular-nums", `当前乘区 ×${meta.mulBase.toFixed(2)}`));
      } else if (isOff && def.key === "critDmg" && res.pCrit < 0.3 && solved.status !== "capped") {
        statCell.appendChild(el("span", "calc-stat-sub", "暴击上来后会放大"));
      }
      tdName.appendChild(statCell);
      tr.appendChild(tdName);

      tr.appendChild(el("td", "is-num is-col-cur tabular-nums", curRaw));

      const tdUnit = el("td", "is-num tabular-nums");
      if (solved.status === "unset") {
        tdUnit.textContent = "—";
        tdUnit.classList.add("is-muted");
      } else if (solved.status === "capped") {
        tdUnit.textContent = "+0.00%";
        tdUnit.classList.add("is-muted");
      } else {
        tdUnit.appendChild(el("span", "", `+${meta.unitGainPct.toFixed(2)}%`));
        tdUnit.appendChild(el("span", "calc-unit-sub", unitTag));
      }
      tr.appendChild(tdUnit);

      const tdNeed = el("td", "is-num tabular-nums");
      if (solved.status === "normal") {
        tdNeed.appendChild(el("span", "", `+${fmtDelta(def.key, solved.delta)}`));
        tdNeed.classList.add("is-ok");
        if (meta.isIncreasing || (meta.maxRemainingPct !== null && meta.maxRemainingPct > 0 && meta.maxRemainingPct <= 15)) {
          const parts = [];
          if (meta.isIncreasing) parts.push("递增");
          if (solved.deltaCap !== null && solved.deltaCap > 0 && meta.maxRemainingPct !== null) {
            parts.push(`剩 ${fmtDelta(def.key, solved.deltaCap)}，最多 +${meta.maxRemainingPct.toFixed(1)}%`);
          }
          if (parts.length) tdNeed.appendChild(el("span", "calc-need-sub", parts.join(" · ")));
        }
      } else if (solved.status === "wake_then_gain") {
        tdNeed.textContent = `先补 ${fmtDelta(def.key, solved.wakeDelta)}，共 +${fmtDelta(def.key, solved.delta)}`;
        tdNeed.classList.add("is-warn");
      } else if (solved.status === "partial_cap") {
        tdNeed.textContent = isOff
          ? `剩 ${fmtDelta(def.key, solved.deltaCap)} 满线（最多 +${solved.maxGainPct.toFixed(2)}%）`
          : `剩 ${fmtDelta(def.key, solved.deltaCap)} 满线（最多多扛 +${solved.maxGainPct.toFixed(2)}%）`;
        tdNeed.classList.add("is-warn");
      } else if (solved.status === "unset") {
        tdNeed.textContent = "填生命值后自动显示";
        tdNeed.classList.add("is-muted");
      } else {
        tdNeed.textContent =
          solved.overflow >= 0.5
            ? `已满（溢出 ${fmtDelta(def.key, solved.overflow)}）`
            : "已满（再堆无收益）";
        tdNeed.classList.add("is-muted");
      }
      tr.appendChild(tdNeed);
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
    card.appendChild(
      el(
        "p",
        "calc-drift-note",
        "想验证「单堆一项」vs「多属性均衡分配」，切到「换装对比」存份换前方案后同时调多项最准。",
      ),
    );

    // Option 1: Collapsible main-stat conversion ONLY on offense side!
    if (isOff && Array.isArray(DATA.mainStatConversions) && DATA.mainStatConversions.length) {
      const refDetails = el("details", "calc-details calc-details--sub");
      refDetails.open = mainRefOpen;
      refDetails.addEventListener("toggle", () => {
        mainRefOpen = refDetails.open;
      });
      refDetails.appendChild(
        el("summary", "calc-details__summary", "主属性换算参考（力量/智慧 · 敏捷 · 意志）"),
      );
      const refNote = el("p", "calc-opp-note", "按魔女面板换算比例估算，其余途径供参考。");
      const refWrap = el("div", "calc-table-wrap");
      const rTable = el("table", "calc-table calc-table--compact");
      const rBody = el("tbody");
      DATA.mainStatConversions.forEach((m) => {
        const solved = E.solveDeltaForOnePct({
          side: "offense",
          mode: ctx.mode,
          statKey: m.id,
          effects: m.effects,
          attacker: ctx.attacker,
          defender: ctx.defender,
          pathwayMul: ctx.pathwayMul,
          combatTable: DATA.combat,
        });
        const tr = el("tr");
        const nameCell = el("td");
        nameCell.append(el("strong", "calc-ref-name", m.label), el("span", "calc-ref-note", m.note));
        const valCell = el("td", "is-num tabular-nums");
        if (solved.status === "normal") {
          valCell.textContent = `+${fmtDelta(m.id, solved.delta)}`;
          valCell.classList.add("is-ok");
        } else if (solved.status === "wake_then_gain") {
          valCell.textContent = `先补 ${fmtDelta(m.id, solved.wakeDelta)}，共需 +${fmtDelta(m.id, solved.delta)}`;
          valCell.classList.add("is-warn");
        } else if (solved.status === "partial_cap") {
          valCell.textContent = `再补 ${fmtDelta(m.id, solved.deltaCap)} 就满了（最多再提 ${solved.maxGainPct.toFixed(2)}%）`;
          valCell.classList.add("is-warn");
        } else {
          valCell.textContent = "对应副属性已堆满";
          valCell.classList.add("is-muted");
        }
        tr.append(nameCell, valCell);
        rBody.appendChild(tr);
      });
      rTable.appendChild(rBody);
      refWrap.appendChild(rTable);
      refDetails.append(refNote, refWrap);
      card.appendChild(refDetails);
    }

    return card;
  }

  function renderProbsAndTiers(res, ctx) {
    const card = el("div", "calc-block");
    const head = el("div", "calc-block__head");
    head.appendChild(el("h3", "calc-block__title", "命中概率与单次伤害"));
    head.appendChild(el("span", "calc-block__sub", "先判有没有被格挡（格挡只打 30% 且不能暴击），没被格挡再判暴击"));
    card.appendChild(head);

    const [pBlkStr, pNrmStr, pCrtStr] = E.formatProbTriplet(res.pBlock, res.pNorm, res.pCrit, 1);

    const bar = el("div", "calc-prob-bar");
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", `被格挡 ${pBlkStr}%，普通命中 ${pNrmStr}%，触发暴击 ${pCrtStr}%`);
    const segBlk = el("div", "calc-prob-bar__seg calc-prob-bar__seg--block");
    segBlk.style.width = `${res.pBlock * 100}%`;
    const segNrm = el("div", "calc-prob-bar__seg calc-prob-bar__seg--norm");
    segNrm.style.width = `${res.pNorm * 100}%`;
    const segCrt = el("div", "calc-prob-bar__seg calc-prob-bar__seg--crit");
    segCrt.style.width = `${res.pCrit * 100}%`;
    bar.append(segBlk, segNrm, segCrt);
    card.appendChild(bar);

    const hasLast = Math.abs(res.last) > 1e-6;
    const tiers = el("div", "calc-tiers");
    [
      {
        cls: "block",
        label: ctx.side === "offense" ? "被格挡" : "格挡减伤",
        prob: `${pBlkStr}%`,
        val: fmtInt(res.dBlock),
        note: hasLast ? "基础 30%（已算终伤）" : "基础伤害 × 30%",
      },
      {
        cls: "norm",
        label: ctx.side === "offense" ? "普通命中" : "普通承伤",
        prob: `${pNrmStr}%`,
        val: fmtInt(res.dNorm),
        note: "未格挡且未暴击",
      },
      {
        cls: "crit",
        label: ctx.side === "offense" ? "触发暴击" : "吃到暴击",
        prob: `${pCrtStr}%`,
        val: fmtInt(res.dCrit),
        note: hasLast
          ? `暴伤 ${Math.round(res.s * 100)}%（已算终伤）`
          : `暴伤倍率 ${Math.round(res.s * 100)}%`,
      },
    ].forEach((t) => {
      const item = el("div", `calc-tier calc-tier--${t.cls}`);
      const top = el("div", "calc-tier__top");
      top.append(el("span", "calc-tier__label", t.label), el("span", "calc-tier__prob tabular-nums", t.prob));
      item.append(top, el("strong", "calc-tier__val tabular-nums", t.val), el("span", "calc-tier__note", t.note));
      tiers.appendChild(item);
    });
    card.appendChild(tiers);
    return card;
  }

  function renderHardBars(res, ctx) {
    const bars = E.buildHardThresholds({
      side: ctx.side,
      state: res,
      attacker: ctx.attacker,
      defender: ctx.defender,
    });
    const card = el("div", "calc-block");
    const head = el("div", "calc-block__head");
    head.appendChild(el("h3", "calc-block__title", ctx.side === "offense" ? "关键达标线与上限" : "防线关键门槛与上限"));
    head.appendChild(el("span", "calc-block__sub", "一眼看出差多少达标，或者有没有堆满溢出"));
    card.appendChild(head);

    const list = el("div", "calc-bars");
    bars.forEach((b) => {
      const row = el("div", "calc-bar-row");
      const top = el("div", "calc-bar-row__top");
      top.append(el("span", "calc-bar-row__label", b.label), el("span", "calc-bar-row__val tabular-nums", b.valueText));
      const track = el("div", "calc-bar-track");
      const fill = el("div", `calc-bar-fill calc-bar-fill--${b.tone}`);
      fill.style.width = `${Math.max(2, b.pct)}%`;
      track.appendChild(fill);
      (b.markers || []).forEach((mk) => {
        const mark = el("span", "calc-bar-marker");
        mark.style.left = `${mk.pct}%`;
        mark.setAttribute("title", mk.label);
        track.appendChild(mark);
      });
      row.append(top, track, el("span", "calc-bar-row__note", b.note));
      list.appendChild(row);
    });
    card.appendChild(list);
    return card;
  }

  function renderSimBlock(res, ctx) {
    const isOff = ctx.side === "offense";
    const card = el("div", "calc-block calc-sim-block");
    const head = el("div", "calc-block__head calc-block__head--row");
    const titleWrap = el("div", "calc-sim-title-wrap");
    titleWrap.append(
      el("h3", "calc-block__title", "实时模拟推演"),
      el("span", "calc-block__sub", "拉动滑块或点柱子，实时看伤害和概率怎么变"),
    );

    const switcher = el("div", "calc-mini-switch");
    const tabDefs = isOff
      ? [
          { id: "pair1", label: "破防 ↔ 忽视" },
          { id: "pair2", label: "穿刺 ↔ 暴击" },
          { id: "steps", label: "分档走势" },
        ]
      : [
          { id: "pair1", label: "防御 ↔ 技能抵挡" },
          { id: "pair2", label: "格挡 ↔ 抗暴击" },
          { id: "steps", label: "分档走势" },
        ];
    tabDefs.forEach((c) => {
      const btn = el("button", "calc-mini-btn", c.label);
      btn.type = "button";
      if (activeSimTab === c.id) btn.classList.add("is-active");
      btn.addEventListener("click", () => {
        if (activeSimTab === c.id) return;
        activeSimTab = c.id;
        selectedStepIdx = 1;
        renderResultColumn();
      });
      switcher.appendChild(btn);
    });
    head.append(titleWrap, switcher);
    card.appendChild(head);

    if (activeSimTab === "steps") {
      card.appendChild(buildStepsView(res, ctx));
    } else {
      card.appendChild(buildDualSimView(res, ctx, activeSimTab));
    }
    return card;
  }

  function makeVBarColumn({ label, tone = "base", initVal = "—", initSub = "" }) {
    const col = el("div", "calc-vbar-col");
    const topVal = el("span", "calc-vbar-top tabular-nums", initVal);
    const track = el("div", "calc-vbar-track");
    const bar = el("div", `calc-vbar calc-vbar--${tone}`);
    bar.style.height = "6%";
    track.appendChild(bar);
    const lbl = el("span", "calc-vbar-label", label);
    col.append(topVal, track, lbl);
    let subEl = null;
    if (initSub !== null) {
      subEl = el("span", "calc-vbar-sub tabular-nums", initSub);
      col.appendChild(subEl);
    }
    return { col, topVal, track, bar, lbl, subEl };
  }

  function buildDualSimView(res, ctx, simKey) {
    const isOff = ctx.side === "offense";
    const isPair1 = simKey === "pair1";
    const wrap = el("div", "calc-sim-body");

    // Configure the 2 sliders based on offense/defense & pair1/pair2
    let cfgA;
    let cfgB;
    if (isOff && isPair1) {
      const curPd = E.num(ctx.attacker.pd, 0);
      const curIg = E.num(ctx.attacker.ignorePct, 0);
      cfgA = {
        key: "pd",
        label: "破防",
        unit: "",
        cur: curPd,
        min: 0,
        max: Math.ceil(Math.max(E.num(ctx.defender.def) * 1.1, curPd * 1.4, res.pdCap * 1.35, 3000) / 100) * 100,
        step: 1,
      };
      cfgB = {
        key: "ignorePct",
        label: "忽视防御",
        unit: "%",
        cur: curIg,
        min: 0,
        max: Math.min(100, Math.max(50, Math.ceil(curIg / 5) * 5 + 20)),
        step: 0.1,
      };
    } else if (isOff && !isPair1) {
      const curPen = E.num(ctx.attacker.pen, 0);
      const curCrit = E.num(ctx.attacker.crit, 0);
      cfgA = {
        key: "pen",
        label: "穿刺",
        unit: "",
        cur: curPen,
        min: 0,
        max: Math.ceil(Math.max(res.penCap * 1.2, curPen * 1.35, 3000) / 100) * 100,
        step: 1,
        markVal: res.penCap,
        markText: "100% 满线",
      };
      cfgB = {
        key: "crit",
        label: "暴击",
        unit: "",
        cur: curCrit,
        min: 0,
        max: Math.ceil(Math.max(res.critCap * 1.2, curCrit * 1.35, 3000) / 100) * 100,
        step: 1,
        markVal: res.critCap,
        markText: "75% 满线",
      };
    } else if (!isOff && isPair1) {
      const curDef = E.num(ctx.defender.def, 0);
      const curSkR = E.num(ctx.defender.skResist, 0);
      const foeSk = E.num(ctx.attacker.skEnh, 0);
      cfgA = {
        key: "def",
        label: "防御",
        unit: "",
        cur: curDef,
        min: 0,
        max:
          Math.ceil(
            Math.max(res.defCap ? Math.min(res.defCap * 1.1, 45000) : 25000, curDef * 1.6, 15000) / 200,
          ) * 200,
        step: 1,
      };
      cfgB = {
        key: "skResist",
        label: "技能抵挡",
        unit: "",
        cur: curSkR,
        min: 0,
        max: Math.ceil(Math.max(res.skResistCap * 1.05, curSkR * 1.5, foeSk * 1.4, 4000) / 100) * 100,
        step: 1,
        markVal: foeSk,
        markText: "持平对手技强",
      };
    } else {
      const curBlk = E.num(ctx.defender.block, 0);
      const curAnti = E.num(ctx.defender.antiCrit, 0);
      cfgA = {
        key: "block",
        label: "格挡",
        unit: "",
        cur: curBlk,
        min: 0,
        max: Math.ceil(Math.max(res.blockCap * 1.15, curBlk * 1.4, 4000) / 100) * 100,
        step: 1,
        markVal: res.blockCap,
        markText: "75% 满线",
      };
      cfgB = {
        key: "antiCrit",
        label: "抗暴击",
        unit: "",
        cur: curAnti,
        min: 0,
        max: Math.ceil(Math.max(res.antiCritCap * 1.25, curAnti * 1.4, 3000) / 100) * 100,
        step: 1,
        markVal: res.antiCritCap,
        markText: "5% 底线",
      };
    }

    let simA = cfgA.cur;
    let simB = cfgB.cur;

    // Precompute fixed scale ceiling across slider extremes so baseline bar NEVER jumps backwards!
    function evalPair(aVal, bVal) {
      const nextAtk = Object.assign({}, ctx.attacker);
      const nextDef = Object.assign({}, ctx.defender);
      if (isOff) {
        nextAtk[cfgA.key] = aVal;
        nextAtk[cfgB.key] = bVal;
      } else {
        nextDef[cfgA.key] = aVal;
        nextDef[cfgB.key] = bVal;
      }
      return E.evalCombat({
        mode: ctx.mode,
        attacker: nextAtk,
        defender: nextDef,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
      });
    }

    const cornerStates = [
      evalPair(cfgA.min, cfgB.min),
      evalPair(cfgA.max, cfgB.min),
      evalPair(cfgA.min, cfgB.max),
      evalPair(cfgA.max, cfgB.max),
    ];
    const scaleCeiling =
      Math.max(res.expected, ...cornerStates.map((st) => st.expected), 1) * 1.08;
    const partCeiling =
      !isOff && isPair1
        ? Math.max(
            res.v * res.n,
            res.w,
            ...cornerStates.map((st) => Math.max(st.v * st.n, st.w)),
            1,
          ) * 1.12
        : 1;

    // 2-pane live bar chart stage
    const stage = el("div", "calc-sim-stage");

    // Left pane: Expected Damage / Damage Taken comparison
    const leftPane = el("div", "calc-sim-pane");
    const leftHead = el("div", "calc-sim-pane__head");
    leftHead.appendChild(el("span", "calc-sim-pane__title", isOff ? "单次伤害对比" : "单次承伤对比"));
    const deltaBadge = el("span", "calc-sim-badge tabular-nums", "未改动");
    leftHead.appendChild(deltaBadge);
    const leftBars = el("div", "calc-vbar-group calc-vbar-group--2");
    const baseDmgCol = makeVBarColumn({ label: "当前", tone: "base", initVal: fmtInt(res.expected), initSub: null });
    const simDmgCol = makeVBarColumn({ label: "模拟", tone: "ok", initVal: fmtInt(res.expected), initSub: null });
    leftBars.append(baseDmgCol.col, simDmgCol.col);
    leftPane.append(leftHead, leftBars);

    // Right pane: Defense Reduction (offense pair1), Atk vs Skill breakdown (defense pair1), OR 3-tier Prob Bars (pair2)
    const rightPane = el("div", "calc-sim-pane");
    const rightHead = el("div", "calc-sim-pane__head");
    const rightTitle = el(
      "span",
      "calc-sim-pane__title",
      isPair1 ? (isOff ? "目标防御减伤" : "承伤构成对比") : isOff ? "模拟命中分布" : "模拟受击分布",
    );
    const rightBadge = el("span", "calc-sim-badge tabular-nums", "");
    rightHead.append(rightTitle, rightBadge);

    let rightRefs = {};
    if (isPair1 && isOff) {
      const rightBars = el("div", "calc-vbar-group calc-vbar-group--2 calc-vbar-group--with-ref");
      const refLayer = el("div", "calc-vbar-ref-layer");
      const ref25 = el("div", "calc-ref-line calc-ref-line--ok");
      ref25.style.bottom = "31.25%";
      ref25.appendChild(el("span", "calc-ref-line__tag", "25% 底线"));
      refLayer.appendChild(ref25);
      rightBars.appendChild(refLayer);
      const baseDefCol = makeVBarColumn({ label: "当前减伤", tone: "base", initVal: "—", initSub: null });
      const simDefCol = makeVBarColumn({ label: "模拟减伤", tone: "norm", initVal: "—", initSub: null });
      rightBars.append(baseDefCol.col, simDefCol.col);
      rightPane.append(rightHead, rightBars);
      rightRefs = { baseDefCol, simDefCol };
    } else if (isPair1 && !isOff) {
      const rightBars = el("div", "calc-vbar-group calc-vbar-group--2");
      const atkPartCol = makeVBarColumn({ label: "攻击部分", tone: "norm", initVal: "—", initSub: null });
      const skPartCol = makeVBarColumn({ label: "技能部分", tone: "crit", initVal: "—", initSub: null });
      rightBars.append(atkPartCol.col, skPartCol.col);
      rightPane.append(rightHead, rightBars);
      rightRefs = { atkPartCol, skPartCol };
    } else {
      const rightBars = el("div", "calc-vbar-group calc-vbar-group--3");
      const blkCol = makeVBarColumn({ label: isOff ? "被格挡" : "格挡减伤", tone: "block", initVal: "—", initSub: null });
      const nrmCol = makeVBarColumn({ label: isOff ? "普通" : "普通承伤", tone: "norm", initVal: "—", initSub: null });
      const crtCol = makeVBarColumn({ label: isOff ? "暴击" : "吃暴击", tone: "crit", initVal: "—", initSub: null });
      rightBars.append(blkCol.col, nrmCol.col, crtCol.col);
      rightPane.append(rightHead, rightBars);
      rightRefs = { blkCol, nrmCol, crtCol };
    }

    stage.append(leftPane, rightPane);

    // Sliders
    const slidersWrap = el("div", "calc-sliders");
    const makeSlider = (cfg, getVal, setVal) => {
      const row = el("div", "calc-slider-row");
      const top = el("div", "calc-slider-row__top");
      top.appendChild(el("span", "calc-slider-row__label", cfg.label));
      const valSpan = el("span", "calc-slider-row__val tabular-nums");
      top.appendChild(valSpan);

      const trackWrap = el("div", "calc-slider-track-wrap");
      const input = document.createElement("input");
      input.type = "range";
      input.className = "calc-range";
      input.min = String(cfg.min);
      input.max = String(cfg.max);
      input.step = String(cfg.step);
      input.value = String(E.clamp(getVal(), cfg.min, cfg.max));
      input.setAttribute("aria-label", `模拟调整${cfg.label}`);

      const onDragStart = () => stage.classList.add("is-dragging");
      const onDragEnd = () => stage.classList.remove("is-dragging");
      input.addEventListener("pointerdown", onDragStart);
      input.addEventListener("pointerup", onDragEnd);
      input.addEventListener("pointercancel", onDragEnd);
      input.addEventListener("blur", onDragEnd);
      input.addEventListener("input", () => {
        setVal(Number(input.value));
        sync();
      });

      trackWrap.appendChild(input);
      let markEl = null;
      if (cfg.markVal !== undefined && cfg.markVal > cfg.min && cfg.markVal <= cfg.max) {
        markEl = el("span", "calc-slider-mark");
        markEl.style.left = `${((cfg.markVal - cfg.min) / (cfg.max - cfg.min)) * 100}%`;
        markEl.setAttribute("title", `${cfg.markText}: ${fmtInt(cfg.markVal)}`);
        trackWrap.appendChild(markEl);
      } else if (cfg.key === "pd") {
        // Dynamic pierce mark updated in sync()
        markEl = el("span", "calc-slider-mark");
        trackWrap.appendChild(markEl);
      }

      row.append(top, trackWrap);
      return { row, input, valSpan, markEl, cfg };
    };

    const sA = makeSlider(
      cfgA,
      () => simA,
      (v) => {
        simA = v;
      },
    );
    const sB = makeSlider(
      cfgB,
      () => simB,
      (v) => {
        simB = v;
      },
    );
    slidersWrap.append(sA.row, sB.row);

    // Quick snap & apply buttons
    const actionsRow = el("div", "calc-sim-actions");
    const addSnapBtn = (text, fn) => {
      const btn = el("button", "calc-action-btn", text);
      btn.type = "button";
      btn.addEventListener("click", () => {
        fn();
        sA.input.value = String(E.clamp(simA, cfgA.min, cfgA.max));
        sB.input.value = String(E.clamp(simB, cfgB.min, cfgB.max));
        sync();
      });
      actionsRow.appendChild(btn);
    };

    if (isOff && isPair1) {
      addSnapBtn("拉满破防", () => {
        const igF = 1 - E.clamp(simB, 0, 100) / 100;
        const needPd = igF > 1e-12 ? Math.max(0, Math.ceil(E.num(ctx.defender.def) - res.pierceFloorD / igF)) : 0;
        simA = Math.min(cfgA.max, needPd);
      });
    } else if (isOff && !isPair1) {
      addSnapBtn("拉满穿刺", () => {
        simA = Math.min(cfgA.max, Math.ceil(res.penCap));
      });
      addSnapBtn("拉满暴击", () => {
        simB = Math.min(cfgB.max, Math.ceil(res.critCap));
      });
    } else if (!isOff && isPair1) {
      addSnapBtn("技抵拉齐技强", () => {
        simB = Math.min(cfgB.max, Math.ceil(E.num(ctx.attacker.skEnh)));
      });
    } else {
      addSnapBtn("压满抗暴击", () => {
        simB = Math.min(cfgB.max, Math.ceil(res.antiCritCap));
      });
    }

    const resetBtn = el("button", "calc-action-btn", "重置");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      simA = cfgA.cur;
      simB = cfgB.cur;
      sA.input.value = String(E.clamp(simA, cfgA.min, cfgA.max));
      sB.input.value = String(E.clamp(simB, cfgB.min, cfgB.max));
      sync();
    });

    const applyBtn = el("button", "calc-action-btn calc-action-btn--accent", "用到我的面板");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      const targetObj = isOff ? state.myOffense : state.myDefense;
      targetObj[cfgA.key] = simA;
      targetObj[cfgB.key] = simB;
      isSampleBannerVisible = false;
      isUsingDefaultOffenseSample = false;
      persist();
      renderBanners();
      renderInputColumn();
      renderResultColumn();
    });
    actionsRow.append(resetBtn, applyBtn);

    const readout = el("p", "calc-sim-readout tabular-nums");

    function fmtSliderLabel(cfg, v) {
      const diff = v - cfg.cur;
      const vStr = cfg.unit ? `${Number(v.toFixed(1))}${cfg.unit}` : fmtInt(v);
      if (Math.abs(diff) < 1e-6) return `${vStr}（当前）`;
      const dStr = cfg.unit ? `${diff > 0 ? "+" : ""}${Number(diff.toFixed(1))}${cfg.unit}` : `${diff > 0 ? "+" : ""}${fmtInt(diff)}`;
      return `${vStr}（${dStr}）`;
    }

    function sync() {
      const simRes = evalPair(simA, simB);

      const changed = Math.abs(simA - cfgA.cur) > 1e-6 || Math.abs(simB - cfgB.cur) > 1e-6;
      applyBtn.disabled = !changed;
      resetBtn.disabled = !changed;

      sA.valSpan.textContent = fmtSliderLabel(cfgA, simA);
      sB.valSpan.textContent = fmtSliderLabel(cfgB, simB);

      // Update dynamic pierce marker on pd slider
      if (isOff && isPair1 && sA.markEl) {
        const igF = 1 - E.clamp(simB, 0, 100) / 100;
        const pCap = igF > 1e-12 ? Math.max(0, E.num(ctx.defender.def) - simRes.pierceFloorD / igF) : 0;
        if (pCap > 0 && pCap <= cfgA.max) {
          sA.markEl.hidden = false;
          sA.markEl.style.left = `${(pCap / cfgA.max) * 100}%`;
          sA.markEl.setAttribute("title", `破防满线: ${fmtInt(pCap)}`);
        } else {
          sA.markEl.hidden = true;
        }
      }

      // Left comparison bars use fixed scaleCeiling so baseline bar stays anchored!
      baseDmgCol.bar.style.height = `${E.clamp((res.expected / scaleCeiling) * 100, 8, 96)}%`;
      simDmgCol.bar.style.height = `${E.clamp((simRes.expected / scaleCeiling) * 100, 8, 96)}%`;
      baseDmgCol.topVal.textContent = fmtInt(res.expected);
      simDmgCol.topVal.textContent = fmtInt(simRes.expected);

      const relPct = isOff
        ? res.expected > 0
          ? (simRes.expected / res.expected - 1) * 100
          : 0
        : simRes.expected > 0
          ? (res.expected / simRes.expected - 1) * 100
          : 0;
      simDmgCol.bar.className = `calc-vbar ${relPct > 0.01 ? "calc-vbar--ok" : relPct < -0.01 ? "calc-vbar--danger" : "calc-vbar--norm"}`;
      if (Math.abs(relPct) <= 0.01) {
        deltaBadge.textContent = "与当前持平";
        deltaBadge.className = "calc-sim-badge tabular-nums";
      } else if (relPct > 0) {
        deltaBadge.textContent = isOff ? `伤害 +${relPct.toFixed(2)}%` : `多扛 +${relPct.toFixed(2)}%`;
        deltaBadge.className = "calc-sim-badge calc-sim-badge--ok tabular-nums";
      } else {
        deltaBadge.textContent = isOff ? `伤害 ${relPct.toFixed(2)}%` : `少扛 ${relPct.toFixed(2)}%`;
        deltaBadge.className = "calc-sim-badge calc-sim-badge--danger tabular-nums";
      }

      // Right pane bars + readout
      if (isPair1 && isOff) {
        rightRefs.baseDefCol.bar.style.height = `${E.clamp((res.defRatio / 0.8) * 100, 10, 100)}%`;
        rightRefs.simDefCol.bar.style.height = `${E.clamp((simRes.defRatio / 0.8) * 100, 10, 100)}%`;
        rightRefs.baseDefCol.topVal.textContent = `${(res.defRatio * 100).toFixed(1)}%`;
        rightRefs.simDefCol.topVal.textContent = `${(simRes.defRatio * 100).toFixed(1)}%`;

        const pierced = simRes.defRatio <= 0.25 + 1e-9;
        const overPd = Math.max(0, simA - simRes.pdCap);
        const overIg = Math.max(0, simB - simRes.ignoreCap);
        const hasOverflow = pierced && (overPd >= 50 || overIg >= 0.5);
        rightRefs.simDefCol.bar.className = `calc-vbar ${pierced ? (hasOverflow ? "calc-vbar--warn" : "calc-vbar--ok") : "calc-vbar--norm"}`;
        if (hasOverflow) {
          rightBadge.textContent = "破防已满 · 有溢出";
          rightBadge.className = "calc-sim-badge calc-sim-badge--warn tabular-nums";
          readout.textContent = `破防已拉满（目标减伤见底 25%）：可少堆约 ${fmtInt(overPd)} 点破防，或把忽视降到 ${simRes.ignoreCap.toFixed(1)}%（省下的换成暴击或攻击更赚）。`;
        } else if (pierced) {
          rightBadge.textContent = "破防刚好满（25%）";
          rightBadge.className = "calc-sim-badge calc-sim-badge--ok tabular-nums";
          readout.textContent = `目标防御减伤已降至最低 25%，单次伤害 ${fmtInt(simRes.expected)}（${relPct >= 0 ? "+" : ""}${relPct.toFixed(2)}%），没有明显溢出。`;
        } else {
          const needMorePd = Math.ceil(Math.max(0, simRes.pdCap - simA));
          const needIg = simRes.ignoreCap;
          rightBadge.textContent = `差 ${fmtInt(needMorePd)} 破防拉满`;
          rightBadge.className = "calc-sim-badge tabular-nums";
          readout.textContent = `当前模拟减伤 ${(simRes.defRatio * 100).toFixed(1)}%，再补 ${fmtInt(needMorePd)} 点破防（或把忽视拉到 ${needIg.toFixed(1)}%）就能拉满破防（减伤见底 25%）。`;
        }
      } else if (isPair1 && !isOff) {
        const atkPart = simRes.v * simRes.n;
        const skPart = simRes.w;
        const totalBase = Math.max(simRes.x, 1);
        const atkPct = (atkPart / totalBase) * 100;
        const skPct = (skPart / totalBase) * 100;
        rightRefs.atkPartCol.bar.style.height = `${E.clamp((atkPart / partCeiling) * 100, 6, 96)}%`;
        rightRefs.skPartCol.bar.style.height = `${E.clamp((skPart / partCeiling) * 100, 6, 96)}%`;
        rightRefs.atkPartCol.topVal.textContent = `${atkPct.toFixed(0)}%`;
        rightRefs.skPartCol.topVal.textContent = `${skPct.toFixed(0)}%`;
        rightRefs.atkPartCol.lbl.textContent = `攻击段 ${fmtInt(atkPart)}`;
        rightRefs.skPartCol.lbl.textContent = `技能段 ${fmtInt(skPart)}`;

        const pierced = simRes.defRatio <= 0.25 + 1e-9;
        const dmgPct = res.expected > 0 ? (simRes.expected / res.expected - 1) * 100 : 0;
        const defDeltaNote = changed
          ? `（承伤 ${dmgPct >= 0 ? "+" : ""}${dmgPct.toFixed(2)}%，等价${relPct >= 0 ? "多扛 +" : "少扛 "}${Math.abs(relPct).toFixed(2)}%）`
          : "";
        rightRefs.atkPartCol.bar.className = `calc-vbar ${pierced ? "calc-vbar--danger" : "calc-vbar--norm"}`;
        rightBadge.textContent = pierced ? "防御见底（25%）" : `攻击段减伤 ${(simRes.defRatio * 100).toFixed(1)}%`;
        rightBadge.className = `calc-sim-badge ${pierced ? "calc-sim-badge--danger" : "calc-sim-badge--ok"} tabular-nums`;
        readout.textContent = `防御只砍攻击段（占 ${atkPct.toFixed(0)}%），技能抵挡只砍技能段（占 ${skPct.toFixed(0)}%）；当前模拟单次承伤 ${fmtInt(simRes.expected)}${defDeltaNote}。`;
      } else {
        // pair2: 3-tier probability bars (sum strictly 100.0%, no misleading 75% line)
        const [pBlkS, pNrmS, pCrtS] = E.formatProbTriplet(simRes.pBlock, simRes.pNorm, simRes.pCrit, 1);
        rightRefs.blkCol.bar.style.height = `${E.clamp(simRes.pBlock * 100, 3, 100)}%`;
        rightRefs.nrmCol.bar.style.height = `${E.clamp(simRes.pNorm * 100, 3, 100)}%`;
        rightRefs.crtCol.bar.style.height = `${E.clamp(simRes.pCrit * 100, 3, 100)}%`;
        rightRefs.blkCol.topVal.textContent = `${pBlkS}%`;
        rightRefs.nrmCol.topVal.textContent = `${pNrmS}%`;
        rightRefs.crtCol.topVal.textContent = `${pCrtS}%`;

        if (isOff) {
          const penFull = simRes.p >= 1 - 1e-9;
          const critFull = simRes.r >= 0.75 - 1e-9;
          rightBadge.textContent = `不格挡 ${(simRes.p * 100).toFixed(1)}% · 出手暴击 ${(simRes.r * 100).toFixed(1)}%`;
          rightBadge.className = `calc-sim-badge ${penFull || critFull ? "calc-sim-badge--warn" : "calc-sim-badge--ok"} tabular-nums`;
          const capNotes = [];
          if (simA > simRes.penCap + 50) capNotes.push(`穿刺溢出约 ${fmtInt(simA - simRes.penCap)}`);
          if (simB > simRes.critCap + 50) capNotes.push(`暴击溢出约 ${fmtInt(simB - simRes.critCap)}`);
          readout.textContent = capNotes.length
            ? `${capNotes.join("，")}；不被格挡 ${(simRes.p * 100).toFixed(1)}%（满 100%）× 出手暴击 ${(simRes.r * 100).toFixed(1)}%（满 75%）= 实战暴击 ${pCrtS}%。`
            : `不被格挡 ${(simRes.p * 100).toFixed(1)}%（满 100%）× 出手暴击 ${(simRes.r * 100).toFixed(1)}%（满 75%）= 实战暴击 ${pCrtS}%。`;
        } else {
          const blkRate = (1 - simRes.p) * 100;
          const dmgPct = res.expected > 0 ? (simRes.expected / res.expected - 1) * 100 : 0;
          const defDeltaNote = changed
            ? `（承伤 ${dmgPct >= 0 ? "+" : ""}${dmgPct.toFixed(2)}%，等价${relPct >= 0 ? "多扛 +" : "少扛 "}${Math.abs(relPct).toFixed(2)}%）`
            : "";
          rightBadge.textContent = `格挡 ${blkRate.toFixed(1)}%/75% · 对面暴击 ${(simRes.r * 100).toFixed(1)}%`;
          rightBadge.className = "calc-sim-badge calc-sim-badge--ok tabular-nums";
          readout.textContent = `格挡 ${fmtInt(simA)}（格挡率 ${blkRate.toFixed(1)}%）+ 抗暴击 ${fmtInt(simB)}（把对面出手暴击压到 ${(simRes.r * 100).toFixed(1)}%，最低 5%），单次承伤 ${fmtInt(simRes.expected)}${defDeltaNote}。`;
        }
      }
    }

    sync();
    wrap.append(stage, slidersWrap, actionsRow, readout);
    return wrap;
  }

  function buildStepsView(res, ctx) {
    const isOff = ctx.side === "offense";
    const opts = isOff ? STEP_STATS_OFFENSE : STEP_STATS_DEFENSE;
    let chosen = activeStepStat[ctx.side];
    if (!opts.some((o) => o.key === chosen)) {
      chosen = opts[0].key;
      activeStepStat[ctx.side] = chosen;
    }

    const wrap = el("div", "calc-sim-body");
    const ctrl = el("div", "calc-step-ctrl");
    const selWrap = el("label", "calc-inline-select");
    selWrap.appendChild(el("span", "calc-inline-select__label", "观察属性"));
    const sel = el("select", "calc-select");
    opts.forEach((o) => {
      const opt = el("option", "", o.unit ? `${o.label} (${o.unit})` : o.label);
      opt.value = o.key;
      if (o.key === chosen) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", () => {
      activeStepStat[ctx.side] = sel.value;
      selectedStepIdx = 1;
      renderResultColumn();
    });
    selWrap.appendChild(sel);

    const stepData = E.buildStepBars({
      side: ctx.side,
      mode: ctx.mode,
      statKey: chosen,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: DATA.combat,
      maxHp: ctx.maxHp,
    });
    const statLabel = opts.find((o) => o.key === chosen)?.label || chosen;
    const trendLabel =
      stepData.trend === "increasing"
        ? "走势：越堆越赚（封顶前递增）"
        : stepData.trend === "diminishing"
          ? "走势：越堆越稀释（边际递减）"
          : stepData.trend === "steady"
            ? "走势：各档收益接近"
            : stepData.trend === "flat"
              ? "走势：已封顶或未出盲区"
              : "走势：看分档净增";
    ctrl.append(
      selWrap,
      el("span", "calc-step-hint tabular-nums", `每档 +${fmtDelta(chosen, stepData.stepSize)} · ${trendLabel}`),
    );

    const chart = el("div", "calc-step-bars");
    const readout = el("p", "calc-sim-readout tabular-nums");

    if (!isOff && chosen === "maxHp" && ctx.maxHp <= 0) {
      readout.textContent = "先在左侧填上「最大生命值」，就能看每多堆 1 万血能多扛多少伤害。";
      wrap.append(ctrl, readout);
      return wrap;
    }

    const maxPct = Math.max(stepData.maxCumPct, 1);
    const colEls = [];
    const barRefs = [];

    function buildSynergyHint(delta) {
      const nextAtk = Object.assign({}, ctx.attacker);
      const nextDef = Object.assign({}, ctx.defender);
      if (isOff) nextAtk[chosen] = E.num(nextAtk[chosen], 0) + delta;
      else nextDef[chosen] = E.num(nextDef[chosen], 0) + delta;
      const nextState = E.evalCombat({
        mode: ctx.mode,
        attacker: nextAtk,
        defender: nextDef,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
      });
      const pairKey =
        isOff && (chosen === "pd" || chosen === "ignorePct")
          ? "atk"
          : isOff && (chosen === "crit" || chosen === "pen")
            ? "critDmg"
            : isOff && chosen === "critDmg"
              ? "crit"
              : !isOff && chosen === "def"
                ? "skResist"
                : !isOff && chosen === "skResist"
                  ? "def"
                  : null;
      if (!pairKey) return "";
      const bSol = E.solveDeltaForOnePct({
        side: ctx.side,
        mode: ctx.mode,
        statKey: pairKey,
        attacker: ctx.attacker,
        defender: ctx.defender,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
        maxHp: ctx.maxHp,
      });
      const nSol = E.solveDeltaForOnePct({
        side: ctx.side,
        mode: ctx.mode,
        statKey: pairKey,
        attacker: nextAtk,
        defender: nextDef,
        pathwayMul: ctx.pathwayMul,
        combatTable: DATA.combat,
        maxHp: ctx.maxHp,
      });
      if (!bSol.delta || !nSol.delta) return "";
      const dropPct = (1 - nSol.delta / bSol.delta) * 100;
      if (dropPct < 1) return "";
      const seg = E.getSegmentShare(nextState);
      if (chosen === "pd" || chosen === "ignorePct") {
        return ` 联动：此时攻击段占 ${seg.atkPct.toFixed(0)}%，「攻击」+1% 所需点数同步降低 ${dropPct.toFixed(0)}%。`;
      }
      if (chosen === "crit" || chosen === "pen") {
        return ` 联动：此时实战暴击升至 ${(nextState.pCrit * 100).toFixed(1)}%，「暴伤」+1% 所需同步降低 ${dropPct.toFixed(0)}%。`;
      }
      if (chosen === "critDmg") {
        return ` 联动：「暴击」+1% 所需点数同步降低 ${dropPct.toFixed(0)}%。`;
      }
      if (chosen === "def") {
        return ` 联动：此时技能段占 ${seg.skPct.toFixed(0)}%，「技能抵挡」+1% 所需降低 ${dropPct.toFixed(0)}%（别只堆防御）。`;
      }
      return ` 联动：此时攻击段占 ${seg.atkPct.toFixed(0)}%，「防御」+1% 所需降低 ${dropPct.toFixed(0)}%。`;
    }

    function updateStepReadout(idx) {
      const it = stepData.items[idx] || stepData.items[1];
      colEls.forEach((c, i) => c.classList.toggle("is-selected", i === idx));
      if (it.index === 0) {
        readout.textContent = `当前${statLabel} ${fmtNum(it.val)}${PCT_KEYS.has(chosen) ? "%" : ""}，${isOff ? "预计单次伤害" : "预计单次承伤"} ${fmtInt(it.expected)}（基准线）。`;
        return;
      }
      const nextIt = stepData.items[idx + 1];
      const nextCapHint = nextIt && nextIt.status === "capped" ? "；再往后堆就封顶没收益了。" : "。";
      if (it.status === "capped") {
        readout.textContent = `${statLabel}加到 ${fmtNum(it.val)}${PCT_KEYS.has(chosen) ? "%" : ""}（+${fmtDelta(chosen, it.delta)}）：已经堆满上限，这一档收益 +0%${it.cumPct > 0 ? `（前面累计已赚 +${it.cumPct.toFixed(2)}%）` : ""}。`;
      } else if (it.status === "blind") {
        readout.textContent = `${statLabel}加到 ${fmtNum(it.val)}${PCT_KEYS.has(chosen) ? "%" : ""}（+${fmtDelta(chosen, it.delta)}）：还没脱离底线/溢出盲区，本档 +0%，继续往右加才会开始生效。`;
      } else {
        const unit = PCT_KEYS.has(chosen) ? "%" : "";
        const syn = buildSynergyHint(it.delta);
        if (isOff) {
          readout.textContent = `${statLabel}再堆 +${fmtDelta(chosen, it.delta)} 到 ${fmtNum(it.val)}${unit}：伤害涨到 ${fmtInt(it.expected)}（累计 +${it.cumPct.toFixed(2)}%），较上一档再提 +${it.marginalPct.toFixed(2)}%${nextCapHint}${syn}`;
        } else if (chosen === "maxHp") {
          readout.textContent = `最大生命值再堆 +${fmtDelta(chosen, it.delta)} 到 ${fmtNum(it.val)}：累计多扛 +${it.cumPct.toFixed(2)}%，较上一档多扛 +${it.marginalPct.toFixed(2)}%。`;
        } else {
          readout.textContent = `${statLabel}再堆 +${fmtDelta(chosen, it.delta)} 到 ${fmtNum(it.val)}${unit}：承伤降到 ${fmtInt(it.expected)}（承伤 ${it.dmgChangePct.toFixed(2)}%，累计多扛 +${it.cumPct.toFixed(2)}%），较上一档多扛 +${it.marginalPct.toFixed(2)}%${nextCapHint}${syn}`;
        }
      }
    }

    stepData.items.forEach((it) => {
      const btn = el("button", "calc-step-col");
      btn.type = "button";
      const top = el(
        "span",
        `calc-vbar-top tabular-nums ${it.status === "gain" ? "is-ok" : it.status === "blind" ? "is-warn" : ""}`,
        it.index === 0
          ? "基准"
          : it.status === "capped"
            ? "已封顶"
            : it.status === "blind"
              ? "未生效"
              : `+${it.cumPct.toFixed(1)}%`,
      );
      const track = el("div", "calc-vbar-track calc-vbar-track--step");
      const toneClass =
        it.status === "base"
          ? "calc-vbar--base"
          : it.status === "capped"
            ? "calc-vbar--capped"
            : it.status === "blind"
              ? "calc-vbar--blind"
              : "calc-vbar--ok";
      const bar = el("div", `calc-vbar ${toneClass}`);
      const targetH =
        it.index === 0
          ? 16
          : it.status === "blind"
            ? 16
            : stepData.maxCumPct <= 1e-4
              ? 16
              : E.clamp(16 + (it.cumPct / maxPct) * 80, 18, 96);
      bar.style.height = "6%";
      barRefs.push({ bar, targetH });
      track.appendChild(bar);

      const xLbl = el("span", "calc-vbar-label tabular-nums", fmtStepTick(chosen, it.delta));
      const mLbl = el(
        "span",
        "calc-vbar-sub tabular-nums",
        it.index === 0 ? "当前" : it.status === "gain" ? `本档+${it.marginalPct.toFixed(1)}%` : "+0%",
      );

      btn.append(top, track, xLbl, mLbl);
      btn.addEventListener("click", () => {
        selectedStepIdx = it.index;
        updateStepReadout(it.index);
      });
      btn.addEventListener("pointerenter", () => {
        selectedStepIdx = it.index;
        updateStepReadout(it.index);
      });
      colEls.push(btn);
      chart.appendChild(btn);
    });

    updateStepReadout(E.clamp(selectedStepIdx, 0, stepData.items.length - 1));

    // Smooth bar entrance transition on next animation frame
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        barRefs.forEach(({ bar, targetH }) => {
          bar.style.height = `${targetH}%`;
        });
      });
    } else {
      barRefs.forEach(({ bar, targetH }) => {
        bar.style.height = `${targetH}%`;
      });
    }

    wrap.append(ctrl, chart, readout);
    return wrap;
  }

  function getLibraryBaselineForMode(mode) {
    const refId = state.compareRef[mode];
    if (!refId) return null;
    const list = mode === "pvp-defense" ? state.library.defense : state.library.offense;
    const item = list.find((x) => x.id === refId);
    if (!item) {
      state.compareRef[mode] = null;
      return null;
    }
    return {
      kind: "library",
      id: item.id,
      name: item.name,
      myPanel: item.stats,
      pathwayId: item.pathwayId || state.myPathway,
      targetId: "",
      savedAt: null,
    };
  }

  function formatDiffVal(key, val) {
    if (key === "divinity" && (val === null || val === undefined)) return "同副本";
    if (key === "pathway") return Number.isFinite(val) ? `×${val.toFixed(2)}` : "—";
    const unit = PCT_KEYS.has(key) ? "%" : "";
    return `${fmtNum(val)}${unit}`;
  }

  function formatSignedPctNum(v, decimals = 2) {
    if (!Number.isFinite(v)) return "0.00";
    return `${v >= 0 ? "+" : ""}${v.toFixed(decimals)}`;
  }

  function renderABCompare(res, ctx) {
    const card = el("div", "calc-block");
    const head = el("div", "calc-block__head");
    head.appendChild(el("h3", "calc-block__title", "换装前后对比"));
    head.appendChild(
      el(
        "span",
        "calc-block__sub",
        "换装备或洗宝石前先「记为换装前」，也可以直接选面板库方案做无损对比，自动拆出每项变动的影响",
      ),
    );
    card.appendChild(head);

    const isOff = ctx.side === "offense";
    const curPanel = isOff ? state.myOffense : state.myDefense;
    const slot = isOff ? "myOffense" : "myDefense";
    const snap = state.snapshotA[state.mode];
    const activeLib = getLibraryBaselineForMode(state.mode);
    const baseline = activeLib || (snap ? { ...snap, kind: "snapshot" } : null);
    const libList = isOff ? state.library.offense : state.library.defense;

    const btns = el("div", "calc-ab-actions");
    const baseSel = el("select", "calc-select calc-select--sm calc-ab-select");
    baseSel.setAttribute("aria-label", "选择对比基准");
    const snapOpt = el("option", "", snap ? "上次快照（记为换装前）" : "上次快照（未记录）");
    snapOpt.value = "snapshot";
    if (!activeLib) snapOpt.selected = true;
    baseSel.appendChild(snapOpt);
    if (libList.length > 0) {
      const grp = document.createElement("optgroup");
      grp.label = isOff ? "攻击面板库（不改原方案）" : "防御面板库（不改原方案）";
      libList.forEach((item) => {
        const opt = el("option", "", item.name);
        opt.value = `lib:${item.id}`;
        if (activeLib && activeLib.id === item.id) opt.selected = true;
        grp.appendChild(opt);
      });
      baseSel.appendChild(grp);
    }
    baseSel.addEventListener("change", () => {
      const val = baseSel.value;
      state.compareRef[state.mode] = val.startsWith("lib:") ? val.slice(4) : null;
      persist();
      renderResultColumn();
    });

    const saveBtn = el("button", "btn-primary btn-primary--sm", snap ? "用当前值重设" : "记为换装前");
    saveBtn.type = "button";
    saveBtn.addEventListener("click", () => {
      state.snapshotA[state.mode] = {
        myPanel: clone(curPanel),
        pathwayId: isOff ? state.myPathway : resolveOpponentAtk().pathwayId,
        targetId: targetOptionValue(state),
        savedAt: Date.now(),
      };
      state.compareRef[state.mode] = null;
      isUsingDefaultOffenseSample = false;
      isSampleBannerVisible = false;
      persist();
      renderBanners();
      renderResultColumn();
    });
    btns.append(baseSel, saveBtn);

    if (baseline) {
      const restoreBtn = el("button", "btn-outline btn-outline--sm", "恢复换前属性");
      restoreBtn.type = "button";
      restoreBtn.addEventListener("click", () => {
        if (isOff) state.myOffense = clone(baseline.myPanel);
        else state.myDefense = clone(baseline.myPanel);
        if (baseline.kind === "snapshot") {
          const meta = state.importMeta[slot];
          if (meta && meta.importTimestamp >= (baseline.savedAt || 0)) {
            state.importMeta[slot] = null;
          }
        }
        isUsingDefaultOffenseSample = false;
        isSampleBannerVisible = false;
        persist();
        renderBanners();
        renderInputColumn();
        renderResultColumn();
      });
      const clearBtn = el("button", "calc-link-btn", "结束对比");
      clearBtn.type = "button";
      clearBtn.addEventListener("click", () => {
        state.snapshotA[state.mode] = null;
        state.compareRef[state.mode] = null;
        persist();
        renderResultColumn();
      });
      btns.append(restoreBtn, clearBtn);
    }
    card.appendChild(btns);

    if (!baseline) {
      card.appendChild(
        el(
          "p",
          "calc-ab-empty",
          "还没选对比基准。点「记为换装前」留个底，或从下拉框选一套已存方案，再去左侧改装备数值，这里会自动算出总变化和每项词条的贡献。",
        ),
      );
      return card;
    }

    const beforeMaxHp = isOff ? 0 : E.num(baseline.myPanel.maxHp, 0);
    const afterMaxHp = isOff ? 0 : E.num(state.myDefense.maxHp, 0);
    const swap = E.comparePanelSwap({
      side: ctx.side,
      mode: ctx.mode,
      beforePanel: baseline.myPanel,
      afterPanel: curPanel,
      opponent: isOff ? ctx.defender : ctx.attacker,
      pathwayMul: ctx.pathwayMul,
      beforePathwayMul: isOff ? findPathway(baseline.pathwayId || state.myPathway).mul : ctx.pathwayMul,
      combatTable: DATA.combat,
      beforeMaxHp,
      afterMaxHp,
      defaultDivinity: PVP_DEFAULT_DIVINITY,
      environmentMode: "include",
      decimals: 2,
    });

    // Conditional caution slot: carryKeys, hpMismatch, targetId mismatch
    const cautions = [];
    const meta = state.importMeta[slot];
    const relKeys = getRelevantKeys(state.mode);
    const displayCarryKeys =
      meta && !meta.reviewed ? meta.carryKeys.filter((k) => relKeys.includes(k)) : [];
    const timeOk =
      baseline.kind === "library"
        ? true
        : Boolean(meta && meta.importTimestamp >= (baseline.savedAt || 0));
    if (displayCarryKeys.length > 0 && timeOk) {
      const box = el("div", "calc-ab-caution");
      const labels = displayCarryKeys.map((k) => FIELD_LABELS[k] || k).join("、");
      box.appendChild(
        el("span", "calc-ab-caution__text", `导入后未更新、沿用旧值：${labels}，请核对后再看换装结论。`),
      );
      const okBtn = el("button", "calc-action-btn calc-action-btn--sm", "全部核对无误");
      okBtn.type = "button";
      okBtn.addEventListener("click", () => {
        if (state.importMeta[slot]) state.importMeta[slot].reviewed = true;
        persist();
        renderInputColumn();
        renderResultColumn();
      });
      box.appendChild(okBtn);
      cautions.push(box);
    }
    if (swap.hpMismatch) {
      const box = el("div", "calc-ab-caution");
      box.appendChild(
        el(
          "span",
          "calc-ab-caution__text",
          "仅一方填了最大生命值，暂按单次承伤口径对比；两边都填后才会把血量算进整体坦度。",
        ),
      );
      cautions.push(box);
    }
    if (baseline.kind === "snapshot" && baseline.targetId && baseline.targetId !== targetOptionValue(state)) {
      const box = el("div", "calc-ab-caution calc-ab-caution--subtle");
      box.appendChild(
        el(
          "span",
          "calc-ab-caution__text",
          "当前副本或对手与「记为换装前」时不同，下面拆解已统一按当前目标重新计算。",
        ),
      );
      cautions.push(box);
    }
    if (cautions.length > 0) {
      const slotEl = el("div", "calc-ab-cautions");
      cautions.forEach((c) => slotEl.appendChild(c));
      card.appendChild(slotEl);
    }

    if (!swap.valid) {
      card.appendChild(
        el("p", "calc-ab-empty", "当前基准或面板数值无法得出有效基准伤害，请先填好核心输出或防御数值。"),
      );
      return card;
    }

    const beforeAfterLine = isOff
      ? `换前 ${fmtInt(swap.baseExpected)} → 换后 ${fmtInt(swap.afterExpected)}`
      : swap.hpMode === "ehp"
        ? `扛 ${(swap.baseMaxHp / swap.baseExpected).toFixed(1)} 下 → ${(swap.afterMaxHp / swap.afterExpected).toFixed(1)} 下 · 承伤 ${fmtInt(swap.baseExpected)} → ${fmtInt(swap.afterExpected)}（${formatSignedPctNum(swap.dmgDeltaPct, 1)}%）`
        : `承伤 ${fmtInt(swap.baseExpected)} → ${fmtInt(swap.afterExpected)}（${formatSignedPctNum(swap.dmgDeltaPct, 1)}%）`;

    const summary = el("div", "calc-ab-summary");
    const summaryHead = el("div", "calc-ab-summary__head");
    summaryHead.appendChild(
      el(
        "span",
        "calc-ab-summary__label",
        baseline.kind === "library"
          ? `${isOff ? "对比方案伤害变化" : "对比方案抗揍变化"}（基准：${baseline.name}）`
          : isOff
            ? "换装后伤害变化"
            : "换装后抗揍变化",
      ),
    );
    const deltaCls = swap.verdict === "gain" ? "is-ok" : swap.verdict === "loss" ? "is-danger" : "";
    summaryHead.appendChild(el("strong", `calc-ab-summary__delta tabular-nums ${deltaCls}`, swap.netDisplayPct));
    summary.append(summaryHead, el("span", "calc-ab-summary__sub tabular-nums", beforeAfterLine));

    if (swap.changedCount >= 2 && Math.abs(swap.interactionTotalPct) >= 0.05) {
      const synPos = swap.interactionTotalPct > 0;
      const chip = el(
        "span",
        `calc-synergy-chip tabular-nums ${synPos ? "is-ok" : "is-warn"}`,
        `${synPos ? "联动加成" : "联动抵消"} ${formatSignedPctNum(swap.interactionTotalPct, 2)} 个百分点`,
      );
      summary.appendChild(chip);
    }
    card.appendChild(summary);

    const renderExcludedFootnote = () => {
      if (!Array.isArray(swap.excludedZeroEffect) || swap.excludedZeroEffect.length === 0) return;
      const msgs = swap.excludedZeroEffect.map((ex) => {
        if (ex.reason === "same_combat_lv") {
          return `神性等级变动后战斗等级仍为 ${ex.combatLv} 级，未计入`;
        }
        if (ex.reason === "mode_irrelevant") {
          return `${FIELD_LABELS[ex.key] || ex.key}在当前模式下不生效，已排除`;
        }
        if (ex.reason === "partial_hp") {
          return "仅一方填写了最大生命值，暂不计入血量变化";
        }
        return `${FIELD_LABELS[ex.key] || ex.key}无影响，已忽略`;
      });
      card.appendChild(el("p", "calc-attr-footnote", `未计入项：${msgs.join("；")}。`));
    };

    if (swap.changedCount === 0) {
      card.appendChild(el("p", "calc-ab-empty", "当前属性与基准完全一致，去左侧改几项数值就能看到每项贡献。"));
      renderExcludedFootnote();
      return card;
    }

    const maxAbs = Math.max(0.01, ...swap.parts.map((p) => Math.abs(p.contributionPct)));
    const list = el("div", "calc-attr-list");
    swap.parts.forEach((p) => {
      const row = el("details", "calc-attr-row");
      const sum = el("summary", "calc-attr-row__summary");

      const nameWrap = el("span", "calc-attr-row__name");
      const pLabel = p.key === "pathway" ? "途径倍率" : FIELD_LABELS[p.key] || p.key;
      nameWrap.appendChild(el("span", "calc-attr-row__label", pLabel));
      if (p.isMeta) nameWrap.appendChild(el("span", "calc-attr-tag", "机制项"));
      if (p.isZeroImpact) nameWrap.appendChild(el("span", "calc-attr-tag calc-attr-tag--muted", "无影响"));

      const bar = el("span", "calc-attr-row__bar");
      bar.setAttribute("aria-hidden", "true");
      if (!p.isZeroImpact && Math.abs(p.contributionPct) > 1e-9) {
        const halfW = Math.min(100, Math.max(2, (Math.abs(p.contributionPct) / maxAbs) * 100));
        const fill = el(
          "span",
          `calc-attr-row__fill ${p.contributionPct >= 0 ? "calc-attr-row__fill--pos" : "calc-attr-row__fill--neg"}`,
        );
        fill.style.width = `${(halfW * 0.5).toFixed(2)}%`;
        bar.appendChild(fill);
      }

      const valCls = p.displayUnits > 0 ? "is-ok" : p.displayUnits < 0 ? "is-danger" : "is-muted";
      const valEl = el("span", `calc-attr-row__val tabular-nums ${valCls}`, p.displayPct);
      sum.append(nameWrap, bar, valEl);

      const body = el("div", "calc-attr-row__body tabular-nums");
      const unit = PCT_KEYS.has(p.key) ? "%" : "";
      let changeLine;
      if (p.key === "divinity" && (p.beforeVal === null || p.afterVal === null)) {
        const lvNote =
          p.beforeCombatLv !== null && p.afterCombatLv !== null
            ? `（战斗等级 ${p.beforeCombatLv} → ${p.afterCombatLv}）`
            : "";
        changeLine = `换前 ${formatDiffVal(p.key, p.beforeVal)} → 换后 ${formatDiffVal(p.key, p.afterVal)}${lvNote}`;
      } else if (p.key === "pathway") {
        changeLine = `换前 ${formatDiffVal(p.key, p.beforeVal)} → 换后 ${formatDiffVal(p.key, p.afterVal)}`;
      } else {
        const dVal = p.deltaVal !== null && Number.isFinite(p.deltaVal) ? p.deltaVal : p.afterVal - p.beforeVal;
        const dStr = `${dVal >= 0 ? "+" : ""}${fmtNum(dVal)}${unit}`;
        changeLine = `换前 ${formatDiffVal(p.key, p.beforeVal)} → 换后 ${formatDiffVal(p.key, p.afterVal)}（${dStr}）`;
      }
      body.appendChild(el("span", "calc-attr-row__line", changeLine));
      body.appendChild(
        el(
          "span",
          "calc-attr-row__line calc-attr-row__line--muted",
          `精确贡献 ${formatSignedPctNum(p.contributionPct, 3)}% · 单改 ${formatSignedPctNum(p.standalonePct, 2)}% · 联动 ${formatSignedPctNum(p.synergyPct, 2)} 个百分点`,
        ),
      );
      if (p.isZeroImpact) {
        body.appendChild(
          el(
            "span",
            "calc-attr-row__line calc-attr-row__line--warn",
            "已触及上限、底线或当前盲区，单独或叠加变动均未影响最终结果。",
          ),
        );
      } else if (p.isTinyNonZero) {
        body.appendChild(
          el("span", "calc-attr-row__line calc-attr-row__line--muted", "实际变动小于 0.01%，已四舍五入显示。"),
        );
      }

      row.append(sum, body);
      list.appendChild(row);
    });
    card.appendChild(list);

    const footer = el("div", "calc-attr-footer");
    footer.appendChild(
      el(
        "p",
        "calc-attr-sum tabular-nums",
        `以上 ${swap.parts.length} 项之和 = ${swap.netDisplayPct}（与总变化一致）${swap.method === "sampled" ? ` · 已按 ${swap.samplePermutations} 组正反配对顺序平均估算` : ""}`,
      ),
    );
    const explain = el("details", "calc-details calc-details--sub");
    explain.appendChild(el("summary", "calc-details__summary", "这组百分比怎么算的？"));
    const expBody = el("p", "calc-attr-explain");
    expBody.textContent =
      "同时改多个属性时，不同属性之间存在相乘或封顶关系，先改哪项、后改哪项得到的数字会略微不同。这里会把所有可能的改动顺序（变动超过 14 项时用正反配对顺序抽样）平均下来，给出最公平的单项贡献，并保证各项显示值相加恰好等于顶部总变化。";
    explain.appendChild(expBody);
    footer.appendChild(explain);
    card.appendChild(footer);

    renderExcludedFootnote();
    return card;
  }

  // Carry-keys amber banner (non-blocking, cross-mode filtered)
  function renderCarryBannerInto(slotEl, slotName) {
    if (!slotEl) return;
    slotEl.replaceChildren();
    const meta = state.importMeta[slotName];
    if (!meta || meta.reviewed) return;
    const relKeys = getRelevantKeys(state.mode);
    const visibleCarry = meta.carryKeys.filter((k) => relKeys.includes(k));
    const crossSkipped =
      meta.importMode !== state.mode ? meta.skippedKeys.filter((k) => relKeys.includes(k)) : [];
    if (visibleCarry.length === 0 && crossSkipped.length === 0) return;

    const box = el("div", "calc-import-carry");
    const parts = [];
    if (visibleCarry.length > 0) {
      parts.push(`以下项未在导入中找到，沿用旧值：${visibleCarry.map((k) => FIELD_LABELS[k] || k).join("、")}`);
    }
    if (crossSkipped.length > 0) {
      parts.push(
        `上次在 ${MODE_LABELS[meta.importMode] || meta.importMode} 导入时未更新：${crossSkipped.map((k) => FIELD_LABELS[k] || k).join("、")}`,
      );
    }
    box.appendChild(el("span", "calc-import-carry__text", parts.join("；")));
    const okBtn = el("button", "calc-action-btn calc-action-btn--sm", "已核对");
    okBtn.type = "button";
    okBtn.addEventListener("click", () => {
      if (state.importMeta[slotName]) state.importMeta[slotName].reviewed = true;
      persist();
      renderCarryBannerInto(slotEl, slotName);
      if (activeTab === "ab") renderResultColumn();
    });
    box.appendChild(okBtn);
    slotEl.appendChild(box);
  }

  function applyUndoImport(targetKey) {
    const undo = importUndoByTarget[targetKey];
    if (!undo) return;
    importUndoByTarget[targetKey] = null;

    if (targetKey === "myOffense" || targetKey === "myDefense") {
      state[targetKey] = clone(undo.prevPanel || {});
      state.importMeta[targetKey] = undo.prevImportMeta ? clone(undo.prevImportMeta) : null;
      if (undo.mirroredDivinityChanged) {
        const otherKey = targetKey === "myOffense" ? "myDefense" : "myOffense";
        if (undo.hadMirroredDivinity) state[otherKey].divinity = undo.prevMirroredDivinity;
        else delete state[otherKey].divinity;
      }
    } else if (targetKey === "oppDef") {
      state.opponent.defSource = undo.prevSource
        ? clone(undo.prevSource)
        : { kind: "builtin", id: DEFAULT_OFF_PRESET_ID };
      state.opponent.customDef = undo.prevCustomDef ? clone(undo.prevCustomDef) : null;
      state.opponent.customDefNote = undo.prevCustomDefNote || "";
    } else if (targetKey === "oppAtk") {
      state.opponent.atkSource = undo.prevSource
        ? clone(undo.prevSource)
        : { kind: "builtin", id: DEFAULT_DEF_PRESET_ID };
      state.opponent.customAtk = undo.prevCustomAtk ? clone(undo.prevCustomAtk) : null;
      state.opponent.customAtkNote = undo.prevCustomAtkNote || "";
      state.opponent.customAtkPathwayId = undo.prevCustomAtkPathwayId || "demoness";
    }
    panelNotice = { tone: "ok", text: "已撤销上次导入，面板属性已恢复。" };
    persist();
    renderToolbar();
    renderInputColumn();
    renderResultColumn();
  }

  function getTargetDescriptor(targetKey) {
    if (targetKey === "myOffense") {
      return {
        targetKey,
        importerTarget: state.mode === "pve" ? "pve-offense" : "pvp-offense",
        mode: state.mode,
        isOpp: false,
        isPvpDefMode: false,
        label: `我的进攻面板（${MODE_LABELS[state.mode]}）`,
        currentStats: state.myOffense,
      };
    }
    if (targetKey === "myDefense") {
      return {
        targetKey,
        importerTarget: "pvp-defense",
        mode: state.mode,
        isOpp: false,
        isPvpDefMode: true,
        label: `我的防御面板（${MODE_LABELS[state.mode]}）`,
        currentStats: state.myDefense,
      };
    }
    if (targetKey === "oppDef") {
      return {
        targetKey,
        importerTarget: "opp-defense",
        mode: state.mode,
        isOpp: true,
        isPvpDefMode: false,
        label: "对手防御面板（PVP 测输出）",
        currentStats: resolveOpponentDef().stats,
      };
    }
    return {
      targetKey: "oppAtk",
      importerTarget: "opp-offense",
      mode: state.mode,
      isOpp: true,
      isPvpDefMode: true,
      label: "对手攻击面板（PVP 测坦度）",
      currentStats: resolveOpponentAtk().stats,
    };
  }

  function loadOcrRefScript() {
    if (!OCR_REF_HREF) return Promise.resolve(null);
    if (ocrRefData) return Promise.resolve(ocrRefData);
    if (ocrRefPromise) return ocrRefPromise;
    ocrRefFailed = false;
    ocrRefPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = OCR_REF_HREF;
      s.async = true;
      s.addEventListener("load", () => {
        const payload = window.__LAOLUO_CALC_OCR_REF__ || null;
        try {
          delete window.__LAOLUO_CALC_OCR_REF__;
        } catch {
          window.__LAOLUO_CALC_OCR_REF__ = undefined;
        }
        if (!payload) {
          ocrRefPromise = null;
          ocrRefFailed = true;
          reject(new Error("识别字模加载为空"));
          return;
        }
        ocrRefData = payload;
        resolve(payload);
      });
      s.addEventListener("error", () => {
        ocrRefPromise = null;
        ocrRefFailed = true;
        reject(new Error("识别字模文件加载失败"));
      });
      document.head.appendChild(s);
    });
    return ocrRefPromise;
  }

  function drawScaledToCanvas(source, srcW, srcH, maxDim) {
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const dw = Math.max(1, Math.round(srcW * scale));
    const dh = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = dw;
    canvas.height = dh;
    const c = canvas.getContext("2d");
    c.drawImage(source, 0, 0, dw, dh);
    return canvas;
  }

  async function decodeImageFileToCanvas(file) {
    const allowed = IMP?.ALLOWED_IMAGE_MIMES || ["image/png", "image/jpeg", "image/webp", "image/bmp", "image/avif"];
    const maxBytes = IMP?.MAX_IMAGE_BYTES || 25 * 1024 * 1024;
    const maxPixels = IMP?.MAX_CANVAS_PIXELS || 16777216;
    const maxEdge = IMP?.MAX_CANVAS_EDGE || 4096;
    const maxPreview = IMP?.MAX_PREVIEW_DIM || 2560;

    if (!file || !allowed.includes(file.type)) {
      throw new Error("请选 PNG、JPG、WebP、BMP 或 AVIF 格式的截图。");
    }
    if (file.size > maxBytes) {
      throw new Error("图片超过 25 MB 上限，请先裁剪或压缩后再导入。");
    }

    if (typeof window.createImageBitmap === "function") {
      try {
        let bmp = await window.createImageBitmap(file);
        if (bmp.width * bmp.height > maxPixels || Math.max(bmp.width, bmp.height) > maxEdge) {
          const isLandscape = bmp.width >= bmp.height;
          bmp.close?.();
          try {
            bmp = await window.createImageBitmap(
              file,
              isLandscape
                ? { resizeWidth: maxPreview, resizeQuality: "high" }
                : { resizeHeight: maxPreview, resizeQuality: "high" },
            );
          } catch {
            throw new Error("图片分辨率过大，请先裁剪到游戏面板区域后再试。");
          }
          if (bmp.width * bmp.height > maxPixels || Math.max(bmp.width, bmp.height) > maxEdge) {
            bmp.close?.();
            throw new Error("图片分辨率过大，请先裁剪到游戏面板区域后再试。");
          }
        }
        const canvas = drawScaledToCanvas(bmp, bmp.width, bmp.height, maxPreview);
        bmp.close?.();
        return canvas;
      } catch (err) {
        if (err && /分辨率过大|裁剪/.test(err.message)) throw err;
      }
    }

    // CSP-safe Data URL fallback (zero object URLs / blob URLs)
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取图片失败，请重新选择。"));
      reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("无法解析该图片文件。"));
      im.src = dataUrl;
    });
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (nw * nh > maxPixels || Math.max(nw, nh) > maxEdge) {
      throw new Error("图片分辨率过大，请先裁剪到游戏面板区域后再试。");
    }
    return drawScaledToCanvas(img, nw, nh, maxPreview);
  }

  function validateImportValue(key, rawText) {
    const spec = IMP?.FIELD_SPECS?.[key];
    const trimmed = String(rawText ?? "").trim();
    if (!trimmed) return { valid: false, msg: "数值不能为空" };
    const n = Number(trimmed);
    if (!Number.isFinite(n)) return { valid: false, msg: "须为有效数字" };
    const min = spec ? spec.min : key === "skillLv" ? 1 : 0;
    const max = spec ? spec.max : FIELD_MAX[key] || 9999999;
    if (spec?.integer && !Number.isInteger(n)) return { valid: false, msg: "须为整数" };
    if (n < min || n > max) return { valid: false, msg: `范围 ${min}–${max}` };
    return { valid: true, value: n };
  }

  function setImportParseResult(res, source) {
    importDlg.activeSource = source;
    importDlg.parseRes = res;
    importDlg.rowStates = new Map();
    (res?.items || []).forEach((it) => {
      importDlg.rowStates.set(it.key, {
        checked: Boolean(it.checked),
        valueText: String(it.value),
      });
    });
    renderImportDialogReview();
  }

  function runPasteParse() {
    if (!IMP || !importDlg.targetAtOpen) return;
    const res = IMP.parsePanelText(importDlg.rawText, {
      target: importDlg.targetAtOpen.importerTarget,
      dmgType: importDlg.dmgType,
      currentStats: importDlg.targetAtOpen.currentStats,
    });
    setImportParseResult(res, "paste");
    updateImportDmgTypePill(res);
  }

  function updateImportDmgTypePill(res) {
    const refs = importDlg.refs;
    if (!refs?.dmgPillWrap) return;
    const show =
      importDlg.dmgType !== "auto" ||
      (res?.items || []).some((it) => it.candidates && it.candidates.length > 1) ||
      /(物理|魔法)(?:攻击|破防|防御|忽视)/.test(importDlg.rawText);
    refs.dmgPillWrap.hidden = !show;
    refs.dmgBtns.forEach((b) => {
      b.classList.toggle("is-active", b.dataset.dmg === importDlg.dmgType);
    });
  }

  function renderImportCropOverlay() {
    const refs = importDlg.refs;
    const src = importDlg.previewCanvas;
    if (!refs?.ocrCanvas || !src) return;
    const cvs = refs.ocrCanvas;
    cvs.width = src.width;
    cvs.height = src.height;
    const c = cvs.getContext("2d");
    c.drawImage(src, 0, 0);
    const r = importDlg.cropRect;
    if (r && r.w > 0 && r.h > 0 && (r.x > 0 || r.y > 0 || r.w < src.width || r.h < src.height)) {
      c.fillStyle = "rgba(7, 8, 12, 0.55)";
      c.fillRect(0, 0, src.width, r.y);
      c.fillRect(0, r.y + r.h, src.width, src.height - r.y - r.h);
      c.fillRect(0, r.y, r.x, r.h);
      c.fillRect(r.x + r.w, r.y, src.width - r.x - r.w, r.h);
      c.strokeStyle = "#38c996";
      c.lineWidth = Math.max(2, Math.round(Math.max(src.width, src.height) / 400));
      c.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  function rebuildOcrMergedResult() {
    if (!IMP || !importDlg.targetAtOpen) return;
    const allRows = importDlg.ocrBatches.flatMap((b) => b.rows || []);
    const res = IMP.interpretRows(allRows, {
      target: importDlg.targetAtOpen.importerTarget,
      dmgType: importDlg.dmgType,
      currentStats: importDlg.targetAtOpen.currentStats,
    });
    setImportParseResult(res, "ocr");
  }

  function scanOcrBatch(batch) {
    if (!IMP || !ocrRefData || !batch?.previewCanvas || !importDlg.targetAtOpen) return false;
    const src = batch.previewCanvas;
    const r = batch.cropRect || { x: 0, y: 0, w: src.width, h: src.height };
    const minW = IMP.MIN_CROP_WIDTH || 135;
    const minH = IMP.MIN_CROP_HEIGHT || 14;
    if (r.w < minW || r.h < minH) {
      importDlg.ocrStatus = "error";
      importDlg.ocrError = `选区太小（至少 ${minW}×${minH} 像素），请框选更完整的面板区域。`;
      return false;
    }
    const maxSW = IMP.MAX_SAMPLE_WIDTH || 1700;
    const maxSH = IMP.MAX_SAMPLE_HEIGHT || 3500;
    const scale = Math.min(1, maxSW / r.w, maxSH / r.h);
    const dw = Math.max(1, Math.round(r.w * scale));
    const dh = Math.max(1, Math.round(r.h * scale));
    const cropCvs = document.createElement("canvas");
    cropCvs.width = dw;
    cropCvs.height = dh;
    const c = cropCvs.getContext("2d");
    c.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, dw, dh);
    batch.cropCanvas = cropCvs;

    const imageData = c.getImageData(0, 0, dw, dh);
    const rows = IMP.readPanel(imageData, ocrRefData, {
      target: importDlg.targetAtOpen.importerTarget,
      theme: importDlg.ocrTheme,
    });
    batch.rows = rows.map((row) => ({ ...row, ocrCanvas: cropCvs }));
    return true;
  }

  function runOcrOnCurrentCrop() {
    if (!importDlg.ocrBatches.length) return;
    const last = importDlg.ocrBatches[importDlg.ocrBatches.length - 1];
    last.cropRect = importDlg.cropRect || last.cropRect;
    if (!scanOcrBatch(last)) {
      renderImportOcrSection();
      return;
    }
    importDlg.cropCanvas = last.cropCanvas;
    importDlg.ocrStatus = "ready";
    importDlg.ocrError = "";
    renderImportOcrSection();
    rebuildOcrMergedResult();
  }

  function reRunAllOcrBatches() {
    if (!importDlg.ocrBatches.length) return;
    let okAny = false;
    for (const batch of importDlg.ocrBatches) {
      if (scanOcrBatch(batch)) okAny = true;
    }
    const last = importDlg.ocrBatches[importDlg.ocrBatches.length - 1];
    importDlg.cropCanvas = last.cropCanvas;
    if (okAny) {
      importDlg.ocrStatus = "ready";
      importDlg.ocrError = "";
    }
    renderImportOcrSection();
    rebuildOcrMergedResult();
  }

  async function handleOcrImageFiles(fileList) {
    if (!OCR_REF_HREF) return;
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    const sid = importDlg.sessionId;
    const isStale = () => sid !== importDlg.sessionId || !importDlg.dialogEl?.open;
    importDlg.ocrStatus = "loading";
    importDlg.ocrError = "";
    renderImportOcrSection();
    try {
      await loadOcrRefScript();
      if (isStale()) return;
      for (const file of files) {
        const canvas = await decodeImageFileToCanvas(file);
        if (isStale()) return;
        const batch = {
          previewCanvas: canvas,
          cropRect: { x: 0, y: 0, w: canvas.width, h: canvas.height },
          cropCanvas: null,
          rows: [],
        };
        importDlg.ocrBatches.push(batch);
        scanOcrBatch(batch);
        importDlg.previewCanvas = batch.previewCanvas;
        importDlg.cropRect = batch.cropRect;
        importDlg.cropCanvas = batch.cropCanvas;
      }
      if (isStale()) return;
      importDlg.ocrStatus = "ready";
      importDlg.ocrError = "";
      if (importDlg.activeTab === "ocr") {
        renderImportOcrSection();
        rebuildOcrMergedResult();
      }
    } catch (err) {
      if (isStale()) return;
      importDlg.ocrStatus = "error";
      importDlg.ocrError = err?.message || "截图识别失败，请改用「粘贴文字」。";
      if (importDlg.activeTab === "ocr") renderImportOcrSection();
    }
  }

  function handleOcrImageFile(file) {
    return handleOcrImageFiles(file ? [file] : []);
  }

  function renderImportOcrSection() {
    const refs = importDlg.refs;
    if (!refs?.ocrPane) return;
    refs.ocrPane.replaceChildren();

    if (!OCR_REF_HREF) {
      const box = el("div", "calc-import-phase1");
      box.appendChild(el("strong", "calc-import-phase1__title", "截图识别字模校准中（Phase 1 暂未启用）"));
      box.appendChild(
        el(
          "p",
          "calc-import-phase1__desc",
          "所有识别均在本地浏览器完成，不上传任何截图。当前正在基于真实 S2 面板截图校准字模，请先使用「粘贴文字」导入。",
        ),
      );
      const goPaste = el("button", "btn-primary btn-primary--sm", "改用粘贴文字");
      goPaste.type = "button";
      goPaste.addEventListener("click", () => switchImportTab("paste"));
      box.appendChild(goPaste);
      refs.ocrPane.appendChild(box);
      return;
    }

    const controls = el("div", "calc-import-ocr-bar");
    const hasBatches = importDlg.ocrBatches.length > 0;
    const fileLabel = el(
      "label",
      "btn-outline btn-outline--sm calc-import-file-btn",
      hasBatches ? "+ 追加截图" : "选择截图（可多选）",
    );
    const fileIn = document.createElement("input");
    fileIn.type = "file";
    fileIn.multiple = true;
    fileIn.className = "calc-sr-only";
    fileIn.accept = "image/png,image/jpeg,image/webp,image/bmp,image/avif";
    fileIn.addEventListener("change", () => {
      if (fileIn.files?.length) handleOcrImageFiles(fileIn.files);
      fileIn.value = "";
    });
    fileLabel.appendChild(fileIn);

    const themeSwitch = el("div", "calc-mini-switch");
    [
      { id: "auto", label: "智能" },
      { id: "warm", label: "暖色" },
      { id: "neutral", label: "中性色" },
    ].forEach((m) => {
      const b = el("button", `calc-mini-btn ${importDlg.ocrTheme === m.id ? "is-active" : ""}`, m.label);
      b.type = "button";
      b.addEventListener("click", () => {
        if (importDlg.ocrTheme === m.id) return;
        importDlg.ocrTheme = m.id;
        if (importDlg.ocrBatches.length > 0 && ocrRefData) reRunAllOcrBatches();
        else renderImportOcrSection();
      });
      themeSwitch.appendChild(b);
    });

    controls.append(fileLabel, themeSwitch);
    if (hasBatches) {
      const clearBtn = el("button", "calc-action-btn calc-action-btn--sm", "清空截图");
      clearBtn.type = "button";
      clearBtn.addEventListener("click", () => {
        importDlg.sessionId += 1;
        importDlg.ocrBatches = [];
        importDlg.previewCanvas = null;
        importDlg.cropCanvas = null;
        importDlg.cropRect = null;
        importDlg.parseRes = null;
        importDlg.rowStates = new Map();
        importDlg.ocrStatus = "";
        importDlg.ocrError = "";
        renderImportOcrSection();
        renderImportDialogReview();
      });
      const resetCrop = el("button", "calc-action-btn calc-action-btn--sm", "重置选区");
      resetCrop.type = "button";
      resetCrop.addEventListener("click", () => {
        if (!importDlg.previewCanvas) return;
        importDlg.cropRect = { x: 0, y: 0, w: importDlg.previewCanvas.width, h: importDlg.previewCanvas.height };
        runOcrOnCurrentCrop();
      });
      const rescanBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "重新识别");
      rescanBtn.type = "button";
      rescanBtn.addEventListener("click", () => reRunAllOcrBatches());
      controls.append(resetCrop, rescanBtn, clearBtn);
    }
    refs.ocrPane.appendChild(controls);

    if (importDlg.ocrStatus === "loading") {
      refs.ocrPane.appendChild(el("p", "calc-import-hint", "正在本地加载字模并识别截图（不上传图片）…"));
    } else if (importDlg.ocrStatus === "error") {
      const errBox = el("div", "calc-import-warn");
      errBox.appendChild(el("span", "", importDlg.ocrError || "识别出错，请重试或改用粘贴文字。"));
      const goPaste = el("button", "calc-link-btn", "改用粘贴文字");
      goPaste.type = "button";
      goPaste.addEventListener("click", () => switchImportTab("paste"));
      errBox.appendChild(goPaste);
      refs.ocrPane.appendChild(errBox);
    }

    if (importDlg.previewCanvas) {
      const cvsWrap = el("div", "calc-import-crop-wrap");
      const cvs = document.createElement("canvas");
      cvs.className = "calc-import-crop-canvas";
      cvs.setAttribute("aria-label", "拖拽框选截图中的属性面板区域");
      refs.ocrCanvas = cvs;
      const toCanvasPt = (ev) => {
        const rect = cvs.getBoundingClientRect();
        return {
          x: E.clamp(Math.round(((ev.clientX - rect.left) / Math.max(1, rect.width)) * cvs.width), 0, cvs.width),
          y: E.clamp(Math.round(((ev.clientY - rect.top) / Math.max(1, rect.height)) * cvs.height), 0, cvs.height),
        };
      };
      cvs.addEventListener("pointerdown", (ev) => {
        importDlg.dragStart = toCanvasPt(ev);
        cvs.setPointerCapture?.(ev.pointerId);
      });
      cvs.addEventListener("pointermove", (ev) => {
        if (!importDlg.dragStart) return;
        const p = toCanvasPt(ev);
        const x = Math.min(importDlg.dragStart.x, p.x);
        const y = Math.min(importDlg.dragStart.y, p.y);
        importDlg.cropRect = { x, y, w: Math.abs(p.x - importDlg.dragStart.x), h: Math.abs(p.y - importDlg.dragStart.y) };
        renderImportCropOverlay();
      });
      const endDrag = () => {
        if (!importDlg.dragStart) return;
        importDlg.dragStart = null;
        if (importDlg.cropRect && importDlg.cropRect.w >= 16 && importDlg.cropRect.h >= 16) {
          runOcrOnCurrentCrop();
        }
      };
      cvs.addEventListener("pointerup", endDrag);
      cvs.addEventListener("pointercancel", endDrag);
      cvsWrap.appendChild(cvs);
      refs.ocrPane.appendChild(cvsWrap);
      renderImportCropOverlay();
    } else if (!ocrRefFailed) {
      const drop = el("div", "calc-import-drop");
      drop.appendChild(el("span", "", "拖拽面板截图到这里，或点上方「选择截图」，也可以在页面直接按 Ctrl+V 粘贴图片。"));
      drop.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        drop.classList.add("is-dragover");
      });
      drop.addEventListener("dragleave", () => drop.classList.remove("is-dragover"));
      drop.addEventListener("drop", (ev) => {
        ev.preventDefault();
        drop.classList.remove("is-dragover");
        if (ev.dataTransfer?.files?.length) handleOcrImageFiles(ev.dataTransfer.files);
      });
      refs.ocrPane.appendChild(drop);
    }
  }

  function updateImportCountsAndConfirm() {
    const refs = importDlg.refs;
    if (!refs) return;
    const res = importDlg.parseRes;
    const items = res?.items || [];
    let checkedValid = 0;
    let checkedInvalid = 0;
    let warnCount = 0;
    let overwriteCount = 0;

    items.forEach((it) => {
      if (it.warn) warnCount += 1;
      if (it.isOverwrite) overwriteCount += 1;
      const st = importDlg.rowStates.get(it.key);
      if (!st || !st.checked) return;
      const check = validateImportValue(it.key, st.valueText);
      if (check.valid) checkedValid += 1;
      else checkedInvalid += 1;
    });

    if (refs.statusEl) {
      const mergePrefix =
        importDlg.activeTab === "ocr" && importDlg.ocrBatches.length >= 2
          ? `已合并 ${importDlg.ocrBatches.length} 张截图 · `
          : "";
      refs.statusEl.textContent = items.length
        ? `${mergePrefix}已识别 ${items.length} 项 · 将填入 ${checkedValid} 项 · 待核对 ${warnCount} 项 · 覆盖 ${overwriteCount} 项${checkedInvalid > 0 ? ` · ${checkedInvalid} 项格式有误` : ""}`
        : importDlg.activeTab === "paste"
          ? "粘贴属性文字后会自动识别并在此列出"
          : OCR_REF_HREF
            ? "选择或粘贴面板截图后在此核对识别结果"
            : "当前请使用「粘贴文字」导入";
    }
    if (refs.confirmBtn) {
      refs.confirmBtn.textContent = `确认填入 ${checkedValid} 项`;
      refs.confirmBtn.disabled = checkedValid === 0 || checkedInvalid > 0;
    }
  }

  function renderImportDialogReview() {
    const refs = importDlg.refs;
    if (!refs?.reviewEl) return;
    refs.reviewEl.replaceChildren();
    const res = importDlg.parseRes;

    // Cross-link prompt when teammate share hash (#v1= / #v2=) is pasted
    if (res?.meta?.hasShareLink) {
      const box = el("div", "calc-import-warn");
      box.appendChild(el("span", "", "检测到队友分享链接，建议改用「导入队友链接」读取完整对手面板。"));
      const goLink = el("button", "btn-outline btn-outline--sm", "改用导入队友链接");
      goLink.type = "button";
      goLink.addEventListener("click", () => {
        const raw = importDlg.rawText;
        importDlg.dialogEl?.close();
        if (state.mode === "pve") {
          panelNotice = {
            tone: "warn",
            text: "队友分享链接用于 PVP 测输出/测坦度，请先切换到 PVP 模式再使用「导入队友链接」。",
          };
          renderPanelNoticeInto(dom.panelNoticeSlot);
        } else {
          importDlg.prefillShareText = raw;
          leftTab = "opponent";
          panelDrawer = "import";
          renderInputColumn();
        }
      });
      box.appendChild(goLink);
      refs.reviewEl.appendChild(box);
    }

    if (Array.isArray(res?.warnings) && res.warnings.length > 0) {
      const wBox = el("div", "calc-import-warn-list");
      res.warnings
        .filter((w) => !w.includes("导入队友链接"))
        .forEach((w) => wBox.appendChild(el("span", "calc-import-warn__line", w)));
      if (wBox.childNodes.length > 0) refs.reviewEl.appendChild(wBox);
    }

    const items = res?.items || [];
    if (items.length > 0) {
      const list = el("div", "calc-import-list");
      items.forEach((it) => {
        const st = importDlg.rowStates.get(it.key) || { checked: Boolean(it.checked), valueText: String(it.value) };
        importDlg.rowStates.set(it.key, st);

        const row = el("div", `calc-import-row ${it.warn ? "is-warn" : ""}`);
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "calc-import-check";
        cb.checked = st.checked;
        cb.setAttribute("aria-label", `填入${it.sourceLabel}`);

        const main = el("div", "calc-import-row__main");
        const head = el("div", "calc-import-row__head");
        const unit = PCT_KEYS.has(it.key) ? "%" : "";
        head.appendChild(el("span", "calc-import-row__label", unit ? `${it.sourceLabel} (%)` : it.sourceLabel));
        if (it.warn) head.appendChild(el("span", "calc-stage-tag calc-stage-tag--warn", "待核对"));
        if (it.isOverwrite) head.appendChild(el("span", "calc-attr-tag", "覆盖"));
        main.appendChild(head);

        const metaParts = [];
        if (it.isOverwrite && it.prevValue !== null) {
          metaParts.push(`原 ${fmtNum(it.prevValue)}${unit} →`);
        }
        if (it.reason && it.reason !== it.rawText) metaParts.push(it.reason);
        if (metaParts.length > 0) {
          main.appendChild(el("span", "calc-import-row__meta tabular-nums", metaParts.join(" ")));
        }

        const sliceSrc = it.ocrCanvas || importDlg.cropCanvas;
        if (it.ocrSlice && sliceSrc) {
          const sl = it.ocrSlice;
          const sw = Math.max(1, sl.rgt - sl.lft);
          const sh = Math.max(1, sl.end - sl.y);
          const sc = document.createElement("canvas");
          sc.className = "calc-import-slice";
          const targetH = 24;
          sc.height = targetH;
          sc.width = Math.min(180, Math.max(24, Math.round((sw / sh) * targetH)));
          const sctx = sc.getContext("2d");
          sctx.drawImage(sliceSrc, sl.lft, sl.y, sw, sh, 0, 0, sc.width, sc.height);
          main.appendChild(sc);
        }

        const errEl = el("span", "calc-import-row__err");
        errEl.hidden = true;

        const valIn = document.createElement("input");
        valIn.type = "number";
        valIn.className = "calc-input calc-import-row__input tabular-nums";
        valIn.inputMode = IMP?.FIELD_SPECS?.[it.key]?.integer ? "numeric" : "decimal";
        valIn.step = IMP?.FIELD_SPECS?.[it.key]?.integer ? "1" : "any";
        valIn.min = String(IMP?.FIELD_SPECS?.[it.key]?.min ?? 0);
        if (IMP?.FIELD_SPECS?.[it.key]?.max !== undefined) {
          valIn.max = String(IMP.FIELD_SPECS[it.key].max);
        }
        valIn.value = st.valueText;
        valIn.setAttribute("aria-label", `${it.sourceLabel}数值`);

        const syncRowValidity = () => {
          const v = validateImportValue(it.key, st.valueText);
          row.classList.toggle("is-invalid", st.checked && !v.valid);
          errEl.hidden = !st.checked || v.valid;
          if (!v.valid) errEl.textContent = v.msg;
          updateImportCountsAndConfirm();
        };

        cb.addEventListener("change", () => {
          st.checked = cb.checked;
          syncRowValidity();
        });
        valIn.addEventListener("input", () => {
          st.valueText = valIn.value;
          syncRowValidity();
        });

        if (Array.isArray(it.candidates) && it.candidates.length > 1) {
          const cands = el("div", "calc-import-cands");
          it.candidates.forEach((cv) => {
            const cBtn = el("button", "calc-link-btn tabular-nums", `用 ${fmtNum(cv)}`);
            cBtn.type = "button";
            cBtn.addEventListener("click", () => {
              st.valueText = String(cv);
              st.checked = true;
              valIn.value = st.valueText;
              cb.checked = true;
              syncRowValidity();
            });
            cands.appendChild(cBtn);
          });
          main.appendChild(cands);
        }
        main.appendChild(errEl);
        row.append(cb, main, valIn);
        list.appendChild(row);
      });
      refs.reviewEl.appendChild(list);
    }

    if (Array.isArray(res?.skipped) && res.skipped.length > 0) {
      const det = el("details", "calc-details calc-details--sub calc-import-skipped");
      det.appendChild(el("summary", "calc-details__summary", `已跳过 ${res.skipped.length} 项（不适用或格式异常）`));
      const ul = el("ul", "calc-import-skipped__list");
      res.skipped.forEach((sk) => {
        ul.appendChild(el("li", "", `${sk.label || sk.rawText}：${sk.why}`));
      });
      det.appendChild(ul);
      refs.reviewEl.appendChild(det);
    }

    updateImportCountsAndConfirm();
  }

  function switchImportTab(tab) {
    if (importDlg.parseTimer) {
      clearTimeout(importDlg.parseTimer);
      importDlg.parseTimer = null;
    }
    importDlg.activeTab = tab === "ocr" ? "ocr" : "paste";
    const refs = importDlg.refs;
    if (!refs) return;
    const isPaste = importDlg.activeTab === "paste";
    refs.tabPaste.classList.toggle("is-active", isPaste);
    refs.tabPaste.setAttribute("aria-selected", isPaste ? "true" : "false");
    refs.tabPaste.tabIndex = isPaste ? 0 : -1;
    refs.tabOcr.classList.toggle("is-active", !isPaste);
    refs.tabOcr.setAttribute("aria-selected", !isPaste ? "true" : "false");
    refs.tabOcr.tabIndex = !isPaste ? 0 : -1;
    refs.pastePane.hidden = !isPaste;
    refs.ocrPane.hidden = isPaste;
    if (isPaste) {
      refs.textarea?.focus();
      runPasteParse();
    } else {
      renderImportOcrSection();
      if (importDlg.ocrBatches.length > 0) rebuildOcrMergedResult();
      else setImportParseResult(null, "ocr");
    }
  }

  function confirmImportApply() {
    if (importDlg.activeTab === "paste" && importDlg.parseTimer) {
      clearTimeout(importDlg.parseTimer);
      importDlg.parseTimer = null;
      importDlg.rawText = importDlg.refs?.textarea?.value ?? importDlg.rawText;
      runPasteParse();
    }
    const tInfo = importDlg.targetAtOpen;
    if (!tInfo || isPreviewBannerVisible || tInfo.mode !== state.mode) {
      if (importDlg.refs?.statusEl) {
        importDlg.refs.statusEl.textContent = "场景已切换或正在预览分享面板，请关闭后重试。";
      }
      return;
    }
    const items = importDlg.parseRes?.items || [];
    const applied = [];
    for (const it of items) {
      const st = importDlg.rowStates.get(it.key);
      if (!st || !st.checked) continue;
      const check = validateImportValue(it.key, st.valueText);
      if (!check.valid) return;
      applied.push([it.key, check.value]);
    }
    if (applied.length === 0) return;

    const appliedKeys = applied.map(([k]) => k);
    let undoRecord;

    if (tInfo.targetKey === "myOffense" || tInfo.targetKey === "myDefense") {
      const targetObj = state[tInfo.targetKey];
      const otherKey = tInfo.targetKey === "myOffense" ? "myDefense" : "myOffense";
      const otherObj = state[otherKey];
      const hasDiv = appliedKeys.includes("divinity");
      const hadMirroredDivinity = Object.prototype.hasOwnProperty.call(otherObj, "divinity");
      undoRecord = {
        prevPanel: clone(targetObj),
        prevImportMeta: state.importMeta[tInfo.targetKey] ? clone(state.importMeta[tInfo.targetKey]) : null,
        mirroredDivinityChanged: hasDiv,
        hadMirroredDivinity,
        prevMirroredDivinity: otherObj.divinity,
      };
      applied.forEach(([k, v]) => {
        targetObj[k] = v;
        if (k === "divinity") otherObj.divinity = v;
      });
      if (hasDiv && state.importMeta[otherKey]?.carryKeys) {
        const idx = state.importMeta[otherKey].carryKeys.indexOf("divinity");
        if (idx >= 0) {
          state.importMeta[otherKey].carryKeys.splice(idx, 1);
          if (state.importMeta[otherKey].carryKeys.length === 0) {
            state.importMeta[otherKey].reviewed = true;
          }
        }
      }
      isSampleBannerVisible = false;
      isUsingDefaultOffenseSample = false;
      if (IMP && typeof IMP.buildImportMeta === "function") {
        state.importMeta[tInfo.targetKey] = IMP.buildImportMeta({
          source: importDlg.activeSource,
          importMode: state.mode,
          prevPanel: undoRecord.prevPanel,
          importedKeys: appliedKeys,
          skippedKeys: importDlg.parseRes?.meta?.skippedKeys || [],
          timestamp: Date.now(),
        });
      }
    } else if (tInfo.targetKey === "oppDef") {
      undoRecord = {
        prevSource: clone(state.opponent.defSource),
        prevCustomDef: state.opponent.customDef ? clone(state.opponent.customDef) : null,
        prevCustomDefNote: state.opponent.customDefNote,
      };
      const base = sanitizeMap(resolveOpponentDef().stats, OPP_DEF_KEYS);
      applied.forEach(([k, v]) => {
        if (OPP_DEF_KEYS.includes(k)) base[k] = v;
      });
      state.opponent.customDef = base;
      state.opponent.customDefNote = importDlg.activeSource === "ocr" ? "截图导入" : "粘贴导入";
      state.opponent.defSource = { kind: "custom" };
    } else {
      const curOpp = resolveOpponentAtk();
      undoRecord = {
        prevSource: clone(state.opponent.atkSource),
        prevCustomAtk: state.opponent.customAtk ? clone(state.opponent.customAtk) : null,
        prevCustomAtkNote: state.opponent.customAtkNote,
        prevCustomAtkPathwayId: state.opponent.customAtkPathwayId,
      };
      const base = sanitizeMap(curOpp.stats, OPP_ATK_KEYS);
      applied.forEach(([k, v]) => {
        if (OPP_ATK_KEYS.includes(k)) base[k] = v;
      });
      state.opponent.customAtk = base;
      state.opponent.customAtkPathwayId = curOpp.pathwayId || "demoness";
      state.opponent.customAtkNote = importDlg.activeSource === "ocr" ? "截图导入" : "粘贴导入";
      state.opponent.atkSource = { kind: "custom" };
    }

    importUndoByTarget[tInfo.targetKey] = undoRecord;
    panelNotice = { tone: "ok", text: `已填入 ${applied.length} 项属性。`, undoTargetKey: tInfo.targetKey };
    persist();
    importDlg.dialogEl?.close();
    renderBanners();
    renderToolbar();
    renderInputColumn();
    renderResultColumn();
  }

  function ensureImportDialog() {
    if (importDlg.dialogEl) return importDlg.dialogEl;

    const dialog = document.createElement("dialog");
    dialog.className = "calc-import-dialog";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "calc-import-dialog-title");

    const frame = el("div", "calc-import-frame");

    const head = el("div", "calc-import-head");
    const headCopy = el("div", "calc-import-head__copy");
    const title = el("h2", "calc-import-title", "导入面板属性");
    title.id = "calc-import-dialog-title";
    const targetBadge = el("span", "calc-import-target");
    headCopy.append(title, targetBadge);
    const closeBtn = el("button", "calc-action-btn calc-action-btn--sm", "关闭");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", () => dialog.close());
    head.append(headCopy, closeBtn);

    const tabs = el("div", "calc-import-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "导入方式");
    const tabPaste = el("button", "calc-panel-tab is-active", "粘贴文字");
    tabPaste.type = "button";
    tabPaste.id = "calc-import-tab-paste";
    tabPaste.setAttribute("role", "tab");
    tabPaste.setAttribute("aria-controls", "calc-import-pane-paste");
    tabPaste.setAttribute("aria-selected", "true");
    tabPaste.tabIndex = 0;
    tabPaste.addEventListener("click", () => switchImportTab("paste"));

    const tabOcr = el("button", "calc-panel-tab", OCR_REF_HREF ? "截图识别" : "截图识别（待校准）");
    tabOcr.type = "button";
    tabOcr.id = "calc-import-tab-ocr";
    tabOcr.setAttribute("role", "tab");
    tabOcr.setAttribute("aria-controls", "calc-import-pane-ocr");
    tabOcr.setAttribute("aria-selected", "false");
    tabOcr.tabIndex = -1;
    tabOcr.addEventListener("click", () => switchImportTab("ocr"));
    tabs.append(tabPaste, tabOcr);
    bindTablistKeys(tabs);

    const body = el("div", "calc-import-body");

    const pastePane = el("div", "calc-import-paste");
    pastePane.id = "calc-import-pane-paste";
    pastePane.setAttribute("role", "tabpanel");
    pastePane.setAttribute("aria-labelledby", "calc-import-tab-paste");
    const textarea = document.createElement("textarea");
    textarea.className = "calc-input calc-import-textarea";
    textarea.rows = 5;
    textarea.maxLength = IMP?.MAX_PASTE_CHARS || 10000;
    textarea.placeholder =
      "直接粘贴属性文字，如：\n攻击 14000-15000\n破防 4300/37%\n暴击 2800  暴伤 164.2%\n70(37)级";
    textarea.setAttribute("aria-label", "粘贴角色面板属性文字");
    const flushPasteParse = () => {
      if (importDlg.parseTimer) {
        clearTimeout(importDlg.parseTimer);
        importDlg.parseTimer = null;
      }
      importDlg.rawText = textarea.value;
      runPasteParse();
    };
    textarea.addEventListener("input", () => {
      importDlg.rawText = textarea.value;
      if (importDlg.parseTimer) clearTimeout(importDlg.parseTimer);
      importDlg.parseTimer = setTimeout(() => {
        importDlg.parseTimer = null;
        runPasteParse();
      }, 100);
    });
    textarea.addEventListener("change", flushPasteParse);
    textarea.addEventListener("paste", () => {
      setTimeout(flushPasteParse, 0);
    });

    const dmgPillWrap = el("div", "calc-import-dmg-row");
    dmgPillWrap.hidden = true;
    dmgPillWrap.appendChild(el("span", "calc-import-hint", "攻击/防御类型："));
    const dmgSwitch = el("div", "calc-mini-switch");
    const dmgBtns = [
      { id: "auto", label: "自动" },
      { id: "phys", label: "物理" },
      { id: "magic", label: "魔法" },
    ].map((d) => {
      const b = el("button", `calc-mini-btn ${d.id === "auto" ? "is-active" : ""}`, d.label);
      b.type = "button";
      b.dataset.dmg = d.id;
      b.addEventListener("click", () => {
        importDlg.dmgType = d.id;
        runPasteParse();
      });
      dmgSwitch.appendChild(b);
      return b;
    });
    dmgPillWrap.appendChild(dmgSwitch);
    pastePane.append(textarea, dmgPillWrap);

    const ocrPane = el("div", "calc-import-ocr");
    ocrPane.id = "calc-import-pane-ocr";
    ocrPane.setAttribute("role", "tabpanel");
    ocrPane.setAttribute("aria-labelledby", "calc-import-tab-ocr");
    ocrPane.hidden = true;

    const statusEl = el("p", "calc-import-status tabular-nums");
    statusEl.setAttribute("role", "status");
    statusEl.setAttribute("aria-live", "polite");

    const reviewEl = el("div", "calc-import-review");
    body.append(pastePane, ocrPane, statusEl, reviewEl);

    const footer = el("div", "calc-import-footer");
    const cancelBtn = el("button", "btn-outline btn-outline--sm", "取消");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", () => dialog.close());
    const confirmBtn = el("button", "btn-primary btn-primary--sm", "确认填入 0 项");
    confirmBtn.type = "button";
    confirmBtn.disabled = true;
    confirmBtn.addEventListener("click", confirmImportApply);
    footer.append(cancelBtn, confirmBtn);

    frame.append(head, tabs, body, footer);
    dialog.appendChild(frame);

    // Fallback backdrop click dismissal for browsers lacking closedby="any"
    dialog.addEventListener("click", (ev) => {
      if (ev.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside =
        ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      if (!inside) dialog.close();
    });
    dialog.addEventListener("close", () => {
      importDlg.sessionId += 1;
      if (importDlg.parseTimer) {
        clearTimeout(importDlg.parseTimer);
        importDlg.parseTimer = null;
      }
      importDlg.ocrBatches = [];
      importDlg.previewCanvas = null;
      importDlg.cropCanvas = null;
      importDlg.cropRect = null;
      importDlg.dragStart = null;
      syncMobileBarVisibility();
      const trig = importDlg.lastTriggerEl;
      importDlg.lastTriggerEl = null;
      if (trig && typeof trig.focus === "function" && trig.isConnected) {
        trig.focus();
      }
    });

    rootEl.appendChild(dialog);
    importDlg.dialogEl = dialog;
    importDlg.refs = {
      targetBadge,
      tabPaste,
      tabOcr,
      pastePane,
      ocrPane,
      textarea,
      dmgPillWrap,
      dmgBtns,
      statusEl,
      reviewEl,
      confirmBtn,
      ocrCanvas: null,
    };
    return dialog;
  }

  function openImportDialog({ targetKey, tab = "paste", initialImageFile = null, triggerEl = null }) {
    if (isPreviewBannerVisible || !IMP) return;
    const dialog = ensureImportDialog();
    importDlg.sessionId += 1;
    importDlg.lastTriggerEl = triggerEl || document.activeElement;
    importDlg.targetAtOpen = getTargetDescriptor(targetKey);
    importDlg.dmgType = "auto";
    importDlg.rawText = "";
    importDlg.parseRes = null;
    importDlg.rowStates = new Map();
    importDlg.ocrStatus = "";
    importDlg.ocrError = "";
    importDlg.ocrBatches = [];
    importDlg.previewCanvas = null;
    importDlg.cropCanvas = null;
    importDlg.cropRect = null;
    importDlg.refs.textarea.value = "";
    importDlg.refs.targetBadge.textContent = `目标：${importDlg.targetAtOpen.label}`;
    importDlg.refs.dmgPillWrap.hidden = true;

    if (!dialog.open) dialog.showModal();
    syncMobileBarVisibility();
    switchImportTab(tab);
    if (tab === "ocr" && initialImageFile && OCR_REF_HREF) {
      handleOcrImageFile(initialImageFile);
    }
  }

  function bindGlobalPasteListener() {
    document.addEventListener("paste", (ev) => {
      const dlgOpen = Boolean(importDlg.dialogEl && importDlg.dialogEl.open);
      if (dlgOpen && !OCR_REF_HREF) return;
      if (isPreviewBannerVisible) return;
      const active = document.activeElement;
      if (
        !dlgOpen &&
        active &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable)
      ) {
        return;
      }
      const items = ev.clipboardData?.items;
      if (!items) return;
      let imgFile = null;
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          imgFile = items[i].getAsFile();
          break;
        }
      }
      if (!imgFile) return;
      ev.preventDefault();
      if (dlgOpen) {
        if (importDlg.activeTab !== "ocr") switchImportTab("ocr");
        handleOcrImageFiles([imgFile]);
        return;
      }
      const targetKey =
        state.mode === "pve"
          ? "myOffense"
          : leftTab === "opponent"
            ? state.mode === "pvp-defense"
              ? "oppAtk"
              : "oppDef"
            : state.mode === "pvp-defense"
              ? "myDefense"
              : "myOffense";
      openImportDialog({ targetKey, tab: "ocr", initialImageFile: imgFile, triggerEl: active });
    });
  }

  // Mobile sticky bottom bar
  let resultsInView = false;
  let lastMobileReady = false;
  function syncMobileBarVisibility() {
    if (!dom.mobileBar) return;
    dom.mobileBar.hidden =
      !lastMobileReady || resultsInView || window.innerWidth > 960 || Boolean(importDlg.dialogEl && importDlg.dialogEl.open);
  }
  function updateMobileBar(res, ctx, ready) {
    lastMobileReady = ready;
    if (!ready || !res) {
      dom.mobileBar.hidden = true;
      return;
    }
    dom.mobileText.replaceChildren();
    if (ctx.side === "offense") {
      dom.mobileText.append(
        el("span", "calc-mobile-bar__item tabular-nums", `伤害 ${fmtInt(res.expected)}`),
        el("span", "calc-mobile-bar__sep", "·"),
        el("span", "calc-mobile-bar__item tabular-nums", `暴击 ${(res.pCrit * 100).toFixed(1)}%`),
      );
    } else {
      dom.mobileText.append(
        el("span", "calc-mobile-bar__item tabular-nums", `承伤 ${fmtInt(res.expected)}`),
        el("span", "calc-mobile-bar__sep", "·"),
        el(
          "span",
          "calc-mobile-bar__item tabular-nums",
          ctx.maxHp > 0 ? `扛 ${(ctx.maxHp / res.expected).toFixed(1)} 下` : `减伤 ${(res.defRatio * 100).toFixed(1)}%`,
        ),
      );
    }
    syncMobileBarVisibility();
  }

  function setupMobileBarObserver() {
    if (typeof IntersectionObserver !== "function") return;
    const obs = new IntersectionObserver(
      (entries) => {
        resultsInView = entries.some((e) => e.isIntersecting);
        syncMobileBarVisibility();
      },
      { threshold: 0.12 },
    );
    obs.observe(dom.resultCol);
    window.addEventListener("resize", syncMobileBarVisibility);
  }

  buildShell();
  bindGlobalPasteListener();
})();
