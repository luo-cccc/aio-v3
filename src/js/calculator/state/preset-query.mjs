/* state/preset-query.mjs — Guide/Combo Deep-Link Preset Protocol (?mode=...). */

import { CALC_MODES, MODE_LABELS, clone } from "./schema.mjs";
import { createInitialState } from "./store.mjs";
import { decodeShareHash } from "./codec.mjs";

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/i;
const SAFE_REL_HTML_RE = /^[a-z0-9][a-z0-9-]*\.html(?:#[a-z0-9-]+)?$/i;

// Compact [title, href, kind] fallback registry when bootstrap.guides is omitted
const KNOWN_SOURCES = Object.freeze({
  home: ["首页", "index.html", "hub"],
  gvg: ["魔女 GVG 专区", "gvg.html", "hub"],
  pve: ["魔女 PVE 专区", "pve.html", "hub"],
  combos: ["一键连招库", "combos.html", "hub"],
  mechanics: ["技能与机制速查", "mechanics.html", "hub"],
  singer: ["歌颂者往期攻略", "singer.html", "hub"],
  "demoness-s2-gvg-12-20": ["魔女 S2 GVG 远近天赋玩法攻略", "guide-demoness-s2-gvg-12-20.html", "guide"],
  "demoness-s2-melee-gvg": ["魔女近战「杀机」GVG 实战思路", "guide-demoness-s2-melee-gvg.html", "guide"],
  "singer-sequence7-gvg-10-12": ["歌颂者序列 7 GVG 搭配攻略", "guide-singer-sequence7-gvg-10-12.html", "guide"],
  "singer-pvp-gvg-0921": ["歌颂者序列 8 PVP / GVG 攻略", "guide-singer-pvp-gvg-09-21.html", "guide"],
  "strategic-server-prep": ["歌颂者序列 8 战略服备战攻略", "guide-singer-strategic-server.html", "guide"],
  "singer-pve-09-15": ["歌颂者 PVE 攻略", "guide-singer-pve-09-15.html", "guide"],
  "field-manual": ["歌颂者序列 8 PVP GVG 攻略", "guide-singer-pvp-gvg.html", "guide"],
  "pve-notes": ["歌颂者 PVE 团本配装与实战输出", "guide-singer-pve.html", "guide"],
});

export function resolveFromSource(rawFrom, guidesMap = null) {
  const id = String(rawFrom ?? "").trim();
  if (!id || !SAFE_SLUG_RE.test(id)) return null;

  if (guidesMap && typeof guidesMap === "object" && Object.hasOwn(guidesMap, id)) {
    const entry = guidesMap[id];
    const href = String(entry?.url || entry?.href || "").trim();
    if (SAFE_REL_HTML_RE.test(href)) {
      return {
        id,
        title: String(entry?.title || "来源攻略").trim().slice(0, 60),
        href,
        kind: entry?.kind || "guide",
      };
    }
  }

  if (Object.hasOwn(KNOWN_SOURCES, id)) {
    const [title, href, kind] = KNOWN_SOURCES[id];
    return { id, title, href, kind };
  }
  if (id.startsWith("combo-")) return { id, title: "来源连招", href: `combos.html#${id}`, kind: "combo" };
  if (id.startsWith("guide-")) return { id, title: "来源攻略", href: `${id}.html`, kind: "guide" };
  if (/^(?:demoness|singer)-/.test(id)) return { id, title: "来源攻略", href: `guide-${id}.html`, kind: "guide" };
  return null;
}

function resolveValidTarget(mode, rawTarget, data) {
  const id = String(rawTarget ?? "").trim();
  if (!id || !data) return null;
  if (mode === "pve") {
    const dg = (data.dungeons || []).find((d) => d.id === id);
    return dg ? { id: dg.id, label: dg.name } : null;
  }
  if (mode === "pvp-offense") {
    const pr = (data.pvpOffensePresets || []).find((p) => p.id === id);
    return pr ? { id: pr.id, label: pr.label } : null;
  }
  if (mode === "pvp-defense") {
    const pr = (data.pvpDefensePresets || []).find((p) => p.id === id);
    return pr ? { id: pr.id, label: pr.label, pathwayId: pr.pathwayId || "demoness" } : null;
  }
  if (mode === "heal") {
    if (id === "convert") return { id: "convert", label: "进攻属性换算" };
    if (id === "direct") return { id: "direct", label: "直填治疗增强" };
    return null;
  }
  return null;
}

export function parsePresetQuery(search, data, { currentMode = "pve", guides = null } = {}) {
  const empty = {
    active: false, hasViewPreset: false, mode: null, pathway: null, pathwayLabel: "",
    target: null, targetLabel: "", targetPathwayId: null, from: null,
    openImport: false, importTab: "paste", summaryLabel: "",
  };
  const raw = String(search ?? "").trim();
  if (!raw || raw === "?") return empty;

  let params;
  try {
    params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  } catch {
    return empty;
  }

  const rawMode = (params.get("mode") || "").trim();
  const mode = CALC_MODES.includes(rawMode) ? rawMode : null;
  const effectiveMode = mode || (CALC_MODES.includes(currentMode) ? currentMode : "pve");

  const rawPathway = (params.get("pathway") || "").trim();
  const pwEntry = rawPathway ? (data?.pathways || []).find((p) => p.id === rawPathway) : null;
  const pathway = pwEntry ? pwEntry.id : null;
  const pathwayLabel = pwEntry ? pwEntry.name : "";

  const tMatch = resolveValidTarget(effectiveMode, params.get("target"), data);
  const target = tMatch ? tMatch.id : null;
  const targetLabel = tMatch ? tMatch.label : "";
  const targetPathwayId = tMatch?.pathwayId || null;

  const from = resolveFromSource(params.get("from"), guides);
  const rawOpen = (params.get("open") || "").trim().toLowerCase();
  const openImport = rawOpen === "import" || rawOpen === "import-paste" || rawOpen === "import-ocr";
  const importTab = rawOpen === "import-ocr" ? "ocr" : "paste";

  const hasViewPreset = Boolean(mode || pathway || target || from);
  const parts = [];
  if (mode) parts.push(MODE_LABELS[mode] || mode);
  if (pathwayLabel) parts.push(pathwayLabel);
  if (targetLabel) parts.push(targetLabel);

  return {
    active: Boolean(hasViewPreset || openImport),
    hasViewPreset,
    mode,
    pathway,
    pathwayLabel,
    target,
    targetLabel,
    targetPathwayId,
    from,
    openImport,
    importTab,
    summaryLabel: parts.join(" · "),
  };
}

export function captureViewSnapshot(state) {
  return {
    mode: state.mode,
    myPathway: state.myPathway,
    dungeonId: state.dungeonId,
    defSource: clone(state.opponent.defSource),
    defDivinity: state.opponent.defDivinity ?? null,
    atkSource: clone(state.opponent.atkSource),
    atkDivinity: state.opponent.atkDivinity ?? null,
    atkPathwayId: state.opponent.atkPathwayId,
    healConvert: state.healOptions?.convert !== false,
  };
}

export function applyPresetToState(baseState, preset, data, { isUsingDefaultOffenseSample = false } = {}) {
  const next = clone(baseState);
  if (!preset || !preset.hasViewPreset) return next;

  const targetMode = preset.mode || next.mode;
  if (preset.mode) {
    next.mode = preset.mode;
    if (isUsingDefaultOffenseSample && data?.pvpOffenseSample) {
      if (preset.mode === "pve" && data.pveSample) next.myOffense = clone(data.pveSample);
      else if (preset.mode === "pvp-offense") next.myOffense = clone(data.pvpOffenseSample);
    }
  }
  // Heal mode hides the pathway selector; never silently overwrite the player's combat pathway.
  if (preset.pathway && targetMode !== "heal") next.myPathway = preset.pathway;
  if (preset.target) {
    if (targetMode === "pve") {
      next.dungeonId = preset.target;
    } else if (targetMode === "pvp-offense") {
      next.opponent.defSource = { kind: "builtin", id: preset.target };
      next.opponent.defDivinity = null;
    } else if (targetMode === "pvp-defense") {
      next.opponent.atkSource = { kind: "builtin", id: preset.target };
      next.opponent.atkDivinity = null;
      if (preset.targetPathwayId) next.opponent.atkPathwayId = preset.targetPathwayId;
    } else if (targetMode === "heal") {
      if (!next.healOptions || typeof next.healOptions !== "object") {
        next.healOptions = { convert: true, talent: false };
      }
      if (preset.target === "direct") next.healOptions.convert = false;
      else if (preset.target === "convert") next.healOptions.convert = true;
    }
  }
  return next;
}

export function restoreViewSnapshot(currentState, viewSnapshot, data, { isUsingDefaultOffenseSample = false } = {}) {
  if (!viewSnapshot) return clone(currentState);
  const next = clone(currentState);
  next.mode = CALC_MODES.includes(viewSnapshot.mode) ? viewSnapshot.mode : "pve";
  next.myPathway = viewSnapshot.myPathway || next.myPathway;
  next.dungeonId = viewSnapshot.dungeonId || next.dungeonId;
  if (viewSnapshot.defSource) next.opponent.defSource = clone(viewSnapshot.defSource);
  if (Object.prototype.hasOwnProperty.call(viewSnapshot, "defDivinity")) {
    next.opponent.defDivinity = viewSnapshot.defDivinity;
  }
  if (viewSnapshot.atkSource) next.opponent.atkSource = clone(viewSnapshot.atkSource);
  if (Object.prototype.hasOwnProperty.call(viewSnapshot, "atkDivinity")) {
    next.opponent.atkDivinity = viewSnapshot.atkDivinity;
  }
  if (viewSnapshot.atkPathwayId) next.opponent.atkPathwayId = viewSnapshot.atkPathwayId;
  if (typeof viewSnapshot.healConvert === "boolean") {
    if (!next.healOptions || typeof next.healOptions !== "object") {
      next.healOptions = { convert: true, talent: false };
    }
    next.healOptions.convert = viewSnapshot.healConvert;
  }
  if (isUsingDefaultOffenseSample && data) {
    if (next.mode === "pve" && data.pveSample) next.myOffense = clone(data.pveSample);
    else if (next.mode === "pvp-offense" && data.pvpOffenseSample) next.myOffense = clone(data.pvpOffenseSample);
  }
  return next;
}

function doesPresetChangeView(baseState, preset) {
  if (!preset || !preset.hasViewPreset) return false;
  const targetMode = preset.mode || baseState.mode;
  if (preset.mode && preset.mode !== baseState.mode) return true;
  if (preset.pathway && targetMode !== "heal" && preset.pathway !== baseState.myPathway) return true;
  if (preset.target) {
    if (targetMode === "pve") {
      if (preset.target !== baseState.dungeonId) return true;
    } else if (targetMode === "pvp-offense") {
      if (
        baseState.opponent.defSource?.kind !== "builtin" ||
        baseState.opponent.defSource?.id !== preset.target ||
        (baseState.opponent.defDivinity !== null && baseState.opponent.defDivinity !== undefined)
      ) {
        return true;
      }
    } else if (targetMode === "pvp-defense") {
      if (
        baseState.opponent.atkSource?.kind !== "builtin" ||
        baseState.opponent.atkSource?.id !== preset.target ||
        (preset.targetPathwayId && baseState.opponent.atkPathwayId !== preset.targetPathwayId) ||
        (baseState.opponent.atkDivinity !== null && baseState.opponent.atkDivinity !== undefined)
      ) {
        return true;
      }
    } else if (targetMode === "heal") {
      const wantConvert = preset.target !== "direct";
      if ((baseState.healOptions?.convert !== false) !== wantConvert) return true;
    }
  }
  return false;
}

export function resolveStartupState({ hash = "", search = "", storedState = null, data, guides = null }) {
  const sharedPreview = decodeShareHash(data, hash);
  if (sharedPreview) {
    return {
      source: "share",
      state: sharedPreview,
      savedBeforePreview: storedState ? clone(storedState) : createInitialState(data, { withSamples: true }),
      hadStoredBeforePreview: Boolean(storedState),
      isPreviewBannerVisible: true,
      isSampleBannerVisible: false,
      isUsingDefaultOffenseSample: false,
      activePreset: null,
      openImport: false,
      importTab: "paste",
    };
  }

  const hasStored = Boolean(storedState);
  const baseState = hasStored ? clone(storedState) : createInitialState(data, { withSamples: true });
  const isUsingDefaultOffenseSample = !hasStored;
  const isSampleBannerVisible = !hasStored;

  const preset = parsePresetQuery(search, data, { currentMode: baseState.mode, guides });
  if (preset.active) {
    const viewChanged = doesPresetChangeView(baseState, preset);
    const shouldActivateBanner = Boolean(preset.hasViewPreset && (preset.from || viewChanged));
    const previousView = captureViewSnapshot(baseState);
    const nextState = shouldActivateBanner
      ? applyPresetToState(baseState, preset, data, { isUsingDefaultOffenseSample })
      : baseState;
    return {
      source: shouldActivateBanner ? "preset" : hasStored ? "stored" : "sample",
      state: nextState,
      savedBeforePreview: null,
      hadStoredBeforePreview: hasStored,
      isPreviewBannerVisible: false,
      isSampleBannerVisible,
      isUsingDefaultOffenseSample,
      activePreset: shouldActivateBanner ? { query: preset, previousView, hasStoredStats: hasStored } : null,
      openImport: preset.openImport,
      importTab: preset.importTab,
    };
  }

  return {
    source: hasStored ? "stored" : "sample",
    state: baseState,
    savedBeforePreview: null,
    hadStoredBeforePreview: hasStored,
    isPreviewBannerVisible: false,
    isSampleBannerVisible,
    isUsingDefaultOffenseSample,
    activePreset: null,
    openImport: false,
    importTab: "paste",
  };
}
