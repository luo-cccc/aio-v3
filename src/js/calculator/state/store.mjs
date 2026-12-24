/* ==========================================================================
   state/store.mjs — Local Persistence (laoluo.calc.v2 / v1 Migration),
   Data Lookups, Opponent Resolution & Sanitizers.
   ========================================================================== */

import {
  ALL_DEFENSE_KEYS,
  ALL_HEAL_KEYS,
  ALL_OFFENSE_KEYS,
  CALC_MODES,
  FIELD_MAX,
  OPP_ATK_KEYS,
  OPP_DEF_KEYS,
  clone,
  sanitizeMap,
} from "./schema.mjs";
import { scaleOpponentStatsForDivinity } from "../engine/scaling.mjs";

export const STORE_KEY = "laoluo.calc.v2";
export const LEGACY_STORE_KEY = "laoluo.calc.v1";
export const MAX_LIBRARY_ITEMS = 12;

export function getDefaultDungeonId(data) {
  return data.dungeons.find((d) => d.id === "sanctum-2-150")?.id || data.dungeons[0].id;
}

export function getDefaultOffPresetId(data) {
  return data.pvpOffensePresets[1]?.id || data.pvpOffensePresets[0].id;
}

export function getDefaultDefPresetId(data) {
  return data.pvpDefensePresets[0]?.id || data.pvpDefensePresets[0].id;
}

export function findPathway(data, id) {
  return data.pathways.find((p) => p.id === id) || data.pathways[0];
}

export function findDungeon(data, id) {
  return data.dungeons.find((d) => d.id === id) || data.dungeons[0];
}

export function findOffPreset(data, id) {
  return data.pvpOffensePresets.find((p) => p.id === id) || data.pvpOffensePresets[0];
}

export function findDefPreset(data, id) {
  return data.pvpDefensePresets.find((p) => p.id === id) || data.pvpDefensePresets[0];
}

export function sanitizeLibraryList(data, rawList, kind) {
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
      entry.pathwayId = data.pathways.some((p) => p.id === item.pathwayId) ? item.pathwayId : "demoness";
    }
    out.push(entry);
  }
  return out;
}

export function sanitizeLibrary(data, rawLib) {
  return {
    offense: sanitizeLibraryList(data, rawLib?.offense, "offense"),
    defense: sanitizeLibraryList(data, rawLib?.defense, "defense"),
  };
}

export function sanitizeSnapshot(data, raw, mode) {
  if (!raw || typeof raw !== "object") return null;
  const savedAtNum = Number(raw.savedAt);
  if (mode === "heal") {
    return {
      myPanel: sanitizeMap(raw.myPanel, ALL_HEAL_KEYS),
      healOptions: sanitizeHealOptions(raw.healOptions),
      savedAt: Number.isFinite(savedAtNum) && savedAtNum > 0 ? Math.floor(savedAtNum) : 0,
    };
  }
  const allowedKeys = mode === "pvp-defense" ? ALL_DEFENSE_KEYS : ALL_OFFENSE_KEYS;
  return {
    myPanel: sanitizeMap(raw.myPanel, allowedKeys),
    pathwayId: data.pathways.some((p) => p.id === raw.pathwayId) ? raw.pathwayId : "demoness",
    targetId: typeof raw.targetId === "string" ? raw.targetId : "",
    savedAt: Number.isFinite(savedAtNum) && savedAtNum > 0 ? Math.floor(savedAtNum) : 0,
  };
}

export function sanitizeCompareRef(rawRef, lib) {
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

export function sanitizeDivinity(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(150, Math.max(0, Math.round(n)));
}

export function sanitizeHealOptions(raw) {
  return {
    convert: raw?.convert !== false,
    talent: Boolean(raw?.talent),
  };
}

export function sanitizeImportMetaEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const filterKeys = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.filter((k) => typeof k === "string" && FIELD_MAX[k] !== undefined))]
      : [];
  const tsNum = Number(raw.importTimestamp);
  return {
    source: raw.source === "ocr" ? "ocr" : "paste",
    importMode: CALC_MODES.includes(raw.importMode) ? raw.importMode : "pve",
    importedKeys: filterKeys(raw.importedKeys),
    carryKeys: filterKeys(raw.carryKeys),
    skippedKeys: filterKeys(raw.skippedKeys),
    importTimestamp: Number.isFinite(tsNum) && tsNum >= 0 ? Math.floor(tsNum) : 0,
    reviewed: Boolean(raw.reviewed),
  };
}

export function sanitizeImportMeta(rawMeta) {
  return {
    myOffense: sanitizeImportMetaEntry(rawMeta?.myOffense),
    myDefense: sanitizeImportMetaEntry(rawMeta?.myDefense),
    myHeal: sanitizeImportMetaEntry(rawMeta?.myHeal),
    oppDef: sanitizeImportMetaEntry(rawMeta?.oppDef),
    oppAtk: sanitizeImportMetaEntry(rawMeta?.oppAtk),
  };
}

export function createInitialState(data, { withSamples = true } = {}) {
  const defaultDungeonId = getDefaultDungeonId(data);
  const defaultOffPresetId = getDefaultOffPresetId(data);
  const defaultDefPresetId = getDefaultDefPresetId(data);
  const defPreset = findDefPreset(data, defaultDefPresetId);
  return {
    version: 2,
    mode: "pve",
    myPathway: "demoness",
    dungeonId: defaultDungeonId,
    myOffense: withSamples ? clone(data.pveSample) : {},
    myDefense: withSamples ? clone(data.pvpDefenseSample) : {},
    myHeal: withSamples && data?.healSample ? sanitizeMap(data.healSample, ALL_HEAL_KEYS) : {},
    healOptions: {
      convert: true,
      talent: false,
    },
    opponent: {
      defSource: { kind: "builtin", id: defaultOffPresetId },
      defDivinity: null,
      customDef: null,
      customDefNote: "",
      customDefBasedOn: null,
      atkSource: { kind: "builtin", id: defaultDefPresetId },
      atkDivinity: null,
      atkPathwayId: defPreset.pathwayId || "demoness",
      customAtk: null,
      customAtkPathwayId: defPreset.pathwayId || "demoness",
      customAtkNote: "",
      customAtkBasedOn: null,
    },
    library: {
      offense: [],
      defense: [],
    },
    snapshotA: {
      pve: null,
      "pvp-offense": null,
      "pvp-defense": null,
      heal: null,
    },
    compareRef: {
      pve: null,
      "pvp-offense": null,
      "pvp-defense": null,
    },
    importMeta: {
      myOffense: null,
      myDefense: null,
      myHeal: null,
      oppDef: null,
      oppAtk: null,
    },
  };
}

export function sanitizeSource(data, rawSource, kind, libraryList, hasCustom) {
  if (rawSource && typeof rawSource === "object") {
    if (rawSource.kind === "saved" && libraryList.some((x) => x.id === rawSource.id)) {
      return { kind: "saved", id: rawSource.id };
    }
    if (rawSource.kind === "custom" && hasCustom) {
      return rawSource.basedOn ? { kind: "custom", basedOn: String(rawSource.basedOn) } : { kind: "custom" };
    }
    if (rawSource.kind === "builtin") {
      const preset = kind === "defense" ? findOffPreset(data, rawSource.id) : findDefPreset(data, rawSource.id);
      return { kind: "builtin", id: preset.id };
    }
  }
  const fallback = kind === "defense" ? getDefaultOffPresetId(data) : getDefaultDefPresetId(data);
  return { kind: "builtin", id: fallback };
}

function getDefaultStorage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredState(data, storage = getDefaultStorage()) {
  if (!storage) return null;
  const defaultDungeonId = getDefaultDungeonId(data);
  const defaultOffPresetId = getDefaultOffPresetId(data);
  const defaultDefPresetId = getDefaultDefPresetId(data);
  try {
    const rawV2 = storage.getItem(STORE_KEY);
    if (rawV2) {
      try {
        const parsed = JSON.parse(rawV2);
        if (parsed && parsed.version === 2) {
          const lib = sanitizeLibrary(data, parsed.library);
          const customDef =
            parsed.opponent?.customDef && typeof parsed.opponent.customDef === "object"
              ? sanitizeMap(parsed.opponent.customDef, OPP_DEF_KEYS)
              : null;
          const customAtk =
            parsed.opponent?.customAtk && typeof parsed.opponent.customAtk === "object"
              ? sanitizeMap(parsed.opponent.customAtk, OPP_ATK_KEYS)
              : null;
          const defSource = sanitizeSource(data, parsed.opponent?.defSource, "defense", lib.defense, customDef !== null);
          const atkSource = sanitizeSource(data, parsed.opponent?.atkSource, "offense", lib.offense, customAtk !== null);
          const defPreset = findDefPreset(data, atkSource.kind === "builtin" ? atkSource.id : defaultDefPresetId);
          const validMode = CALC_MODES.includes(parsed.mode) ? parsed.mode : "pve";
          const rawDefBasedOn = parsed.opponent?.customDefBasedOn ?? defSource?.basedOn ?? null;
          const rawAtkBasedOn = parsed.opponent?.customAtkBasedOn ?? atkSource?.basedOn ?? null;
          const customDefBasedOn =
            rawDefBasedOn && data.pvpOffensePresets.some((p) => p.id === String(rawDefBasedOn))
              ? String(rawDefBasedOn)
              : null;
          const customAtkBasedOn =
            rawAtkBasedOn && data.pvpDefensePresets.some((p) => p.id === String(rawAtkBasedOn))
              ? String(rawAtkBasedOn)
              : null;
          return {
            version: 2,
            mode: validMode,
            myPathway: data.pathways.some((p) => p.id === parsed.myPathway) ? parsed.myPathway : "demoness",
            dungeonId: data.dungeons.some((d) => d.id === parsed.dungeonId) ? parsed.dungeonId : defaultDungeonId,
            myOffense: sanitizeMap(parsed.myOffense, ALL_OFFENSE_KEYS),
            myDefense: sanitizeMap(parsed.myDefense, ALL_DEFENSE_KEYS),
            myHeal: sanitizeMap(parsed.myHeal, ALL_HEAL_KEYS),
            healOptions: sanitizeHealOptions(parsed.healOptions),
            opponent: {
              defSource,
              defDivinity: sanitizeDivinity(parsed.opponent?.defDivinity),
              customDef,
              customDefNote: String(parsed.opponent?.customDefNote || "").trim().slice(0, 18),
              customDefBasedOn,
              atkSource,
              atkDivinity: sanitizeDivinity(parsed.opponent?.atkDivinity),
              atkPathwayId: data.pathways.some((p) => p.id === parsed.opponent?.atkPathwayId)
                ? parsed.opponent.atkPathwayId
                : defPreset.pathwayId || "demoness",
              customAtk,
              customAtkPathwayId: data.pathways.some((p) => p.id === parsed.opponent?.customAtkPathwayId)
                ? parsed.opponent.customAtkPathwayId
                : defPreset.pathwayId || "demoness",
              customAtkNote: String(parsed.opponent?.customAtkNote || "").trim().slice(0, 18),
              customAtkBasedOn,
            },
            library: lib,
            snapshotA: {
              pve: sanitizeSnapshot(data, parsed.snapshotA?.pve, "pve"),
              "pvp-offense": sanitizeSnapshot(data, parsed.snapshotA?.["pvp-offense"], "pvp-offense"),
              "pvp-defense": sanitizeSnapshot(data, parsed.snapshotA?.["pvp-defense"], "pvp-defense"),
              heal: sanitizeSnapshot(data, parsed.snapshotA?.heal, "heal"),
            },
            compareRef: sanitizeCompareRef(parsed.compareRef, lib),
            importMeta: sanitizeImportMeta(parsed.importMeta),
          };
        }
      } catch {
        // Corrupted v2 payload falls through cleanly to v1 migration.
      }
    }

    // Auto-migrate legacy v1 state cleanly
    const rawV1 = storage.getItem(LEGACY_STORE_KEY);
    if (!rawV1) return null;
    const v1 = JSON.parse(rawV1);
    if (!v1 || v1.version !== 1) return null;
    const migrated = createInitialState(data, { withSamples: false });
    migrated.mode = CALC_MODES.includes(v1.mode) ? v1.mode : "pve";
    migrated.myPathway = data.pathways.some((p) => p.id === v1.myPathway) ? v1.myPathway : "demoness";
    migrated.dungeonId = data.dungeons.some((d) => d.id === v1.dungeonId) ? v1.dungeonId : defaultDungeonId;
    migrated.myOffense = sanitizeMap(v1.myOffense, ALL_OFFENSE_KEYS);
    migrated.myDefense = sanitizeMap(v1.myDefense, ALL_DEFENSE_KEYS);
    migrated.snapshotA = {
      pve: sanitizeSnapshot(data, v1.snapshotA?.pve, "pve"),
      "pvp-offense": sanitizeSnapshot(data, v1.snapshotA?.["pvp-offense"], "pvp-offense"),
      "pvp-defense": sanitizeSnapshot(data, v1.snapshotA?.["pvp-defense"], "pvp-defense"),
      heal: null,
    };

    const offPreset = findOffPreset(data, v1.opponent?.offensePresetId || defaultOffPresetId);
    const defOv = sanitizeMap(v1.opponent?.customDefOverrides, OPP_DEF_KEYS);
    if (Object.keys(defOv).length > 0) {
      migrated.opponent.customDef = sanitizeMap({ ...offPreset.stats, ...defOv }, OPP_DEF_KEYS);
      migrated.opponent.defSource = { kind: "custom", basedOn: offPreset.id };
      migrated.opponent.customDefBasedOn = offPreset.id;
      migrated.opponent.customDefNote = offPreset.label;
    } else {
      migrated.opponent.defSource = { kind: "builtin", id: offPreset.id };
    }

    const defPreset = findDefPreset(data, v1.opponent?.defensePresetId || defaultDefPresetId);
    const atkPw = data.pathways.some((p) => p.id === v1.opponent?.atkPathwayId)
      ? v1.opponent.atkPathwayId
      : defPreset.pathwayId || "demoness";
    migrated.opponent.atkPathwayId = atkPw;
    migrated.opponent.customAtkPathwayId = atkPw;
    const atkOv = sanitizeMap(v1.opponent?.customAtkOverrides, OPP_ATK_KEYS);
    if (Object.keys(atkOv).length > 0) {
      migrated.opponent.customAtk = sanitizeMap({ ...defPreset.stats, ...atkOv }, OPP_ATK_KEYS);
      migrated.opponent.atkSource = { kind: "custom", basedOn: defPreset.id };
      migrated.opponent.customAtkBasedOn = defPreset.id;
      migrated.opponent.customAtkNote = defPreset.label;
    } else {
      migrated.opponent.atkSource = { kind: "builtin", id: defPreset.id };
    }
    return migrated;
  } catch {
    return null;
  }
}

export function saveStoredState(s, storage = getDefaultStorage()) {
  if (!storage) return;
  try {
    storage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    // Ignore quota / privacy mode errors cleanly.
  }
}

export function resolveOpponentDef(data, s) {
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
    const rawNote = String(s.opponent.customDefNote || "").trim();
    const note = rawNote && rawNote !== "自定义对手" ? rawNote : "";
    return {
      kind: "custom",
      basedOn: src.basedOn || s.opponent.customDefBasedOn || null,
      stats: s.opponent.customDef,
      label: note ? `自定义对手（${note}）` : "自定义对手",
      shortLabel: note || "自定义对手",
      note,
      badge: "自定义",
    };
  }
  const preset = findOffPreset(data, src?.id || getDefaultOffPresetId(data));
  const targetDiv = sanitizeDivinity(s.opponent?.defDivinity);
  if (targetDiv !== null) {
    return {
      kind: "builtin",
      id: preset.id,
      stats: scaleOpponentStatsForDivinity(preset.stats, targetDiv, data),
      scaledDivinity: targetDiv,
      label: `${preset.label}（神性 ${targetDiv}级）`,
      shortLabel: preset.label,
      badge: `${preset.label}·${targetDiv}级`,
      preset,
    };
  }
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

export function resolveOpponentAtk(data, s) {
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
    const rawNote = String(s.opponent.customAtkNote || "").trim();
    const note = rawNote && rawNote !== "自定义对手" ? rawNote : "";
    return {
      kind: "custom",
      basedOn: src.basedOn || s.opponent.customAtkBasedOn || null,
      stats: s.opponent.customAtk,
      pathwayId: s.opponent.customAtkPathwayId || "demoness",
      label: note ? `自定义对手（${note}）` : "自定义对手",
      shortLabel: note || "自定义对手",
      note,
      badge: "自定义",
    };
  }
  const preset = findDefPreset(data, src?.id || getDefaultDefPresetId(data));
  const targetDiv = sanitizeDivinity(s.opponent?.atkDivinity);
  if (targetDiv !== null) {
    return {
      kind: "builtin",
      id: preset.id,
      stats: scaleOpponentStatsForDivinity(preset.stats, targetDiv, data),
      scaledDivinity: targetDiv,
      pathwayId: s.opponent.atkPathwayId || preset.pathwayId || "demoness",
      label: `${preset.label}（神性 ${targetDiv}级）`,
      shortLabel: preset.label,
      badge: `${preset.label}·${targetDiv}级`,
      preset,
    };
  }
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
