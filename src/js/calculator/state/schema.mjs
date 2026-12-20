/* state/schema.mjs — Derived Field Layout Definitions & Pure Map Helpers. */

import {
  ALL_DEFENSE_KEYS,
  ALL_OFFENSE_KEYS,
  FIELD_SPECS,
  OUTPUT_LABELS,
  PANEL_TARGETS,
  PCT_KEYS,
  relevantKeysForMode,
} from "./field-specs.mjs";

export {
  ALL_DEFENSE_KEYS,
  ALL_OFFENSE_KEYS,
  FIELD_SPECS,
  OUTPUT_LABELS,
  PANEL_TARGETS,
  PCT_KEYS,
  relevantKeysForMode,
};

export const COMPARE_MODES = Object.freeze(["pve", "pvp-offense", "pvp-defense"]);

export const MODE_LABELS = Object.freeze({
  pve: "PVE 副本",
  "pvp-offense": "PVP 测输出",
  "pvp-defense": "PVP 测坦度",
});

const mkOpt = (key) => {
  const s = FIELD_SPECS[key];
  return s.pct ? { key, label: s.label, unit: "%" } : { key, label: s.label };
};

const mkField = (key, overrides = null) => {
  const s = FIELD_SPECS[key];
  const f = { key, label: s.label, max: s.max, step: s.integer ? "1" : "any" };
  if (s.pct) f.unit = "%";
  if (s.integer) f.min = s.min;
  if (overrides) Object.assign(f, overrides);
  return f;
};

const mkOppField = (key, overrides = null) => {
  const s = FIELD_SPECS[key];
  const shortLabel =
    key === "lastDmg" ? "终伤增强" : key === "lastResist" ? "终伤抵挡" : s.label;
  return mkField(key, { label: `对手${shortLabel}`, ...(overrides || {}) });
};

const mkList = (keys, fn, ovMap = null) =>
  Object.freeze(keys.map((k) => fn(k, ovMap && ovMap[k])));

export const STEP_STATS_OFFENSE = mkList(["pd", "atk", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh", "deep"], mkOpt);
export const STEP_STATS_DEFENSE = mkList(["def", "armor", "block", "antiCrit", "skResist", "reduce", "dmgReduce", "maxHp"], mkOpt);

export const OFFENSE_CORE = mkList(
  ["atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh"],
  mkField,
  {
    atk: { placeholder: "填面板攻击" },
    pd: { placeholder: "斜杠前，如 4300" },
    ignorePct: { placeholder: "斜杠后，如 37" },
    critDmg: { placeholder: "如 164.2（总倍率）" },
  },
);

export const PVE_ADVANCED = mkList(
  ["deep", "monsterSpec", "monsterSup", "lastDmg", "up", "skillLv", "divinity"],
  mkField,
  { skillLv: { placeholder: "默认 70" }, divinity: { placeholder: "70(37)级填37，留空同副本" } },
);

export const PVP_OFFENSE_ADVANCED = mkList(
  ["deep", "pathAtk", "pathSup", "lastDmg", "up", "skillLv", "divinity"],
  mkField,
  { skillLv: { placeholder: "默认 70" }, divinity: { placeholder: "70(37)级填 37" } },
);

export const DEFENSE_CORE = mkList(
  ["def", "armor", "skResist", "block", "antiCrit", "reduce", "dmgReduce", "maxHp"],
  mkField,
  { maxHp: { label: "最大生命值（选填）" } },
);

export const DEFENSE_ADVANCED = mkList(
  ["critDmgRed", "pathDef", "pathResist", "lastResist", "divinity"],
  mkField,
  { divinity: { placeholder: "70(37)级填 37" } },
);

export const OPP_DEF_CORE = mkList(
  ["def", "armor", "skResist", "block", "antiCrit", "reduce", "dmgReduce", "divinity"],
  mkOppField,
  { divinity: { placeholder: "70(37)级填 37" } },
);
export const OPP_DEF_ADV = mkList(["critDmgRed", "pathDef", "pathResist", "lastResist"], mkOppField);
export const OPP_DEF_FIELDS = Object.freeze([...OPP_DEF_CORE, ...OPP_DEF_ADV]);

export const OPP_ATK_CORE = mkList(
  ["atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh"],
  mkOppField,
  {
    atk: { placeholder: "填对手攻击" },
    pd: { placeholder: "斜杠前，如 4300" },
    ignorePct: { placeholder: "斜杠后，如 37" },
    critDmg: { placeholder: "如 164.2" },
  },
);
export const OPP_ATK_ADV = mkList(
  ["deep", "up", "pathAtk", "pathSup", "lastDmg", "skillLv", "divinity"],
  mkOppField,
  { skillLv: { placeholder: "默认 70" }, divinity: { placeholder: "70(37)级填 37" } },
);
export const OPP_ATK_FIELDS = Object.freeze([...OPP_ATK_CORE, ...OPP_ATK_ADV]);
export const OPP_DEF_KEYS = Object.freeze(OPP_DEF_FIELDS.map((f) => f.key));
export const OPP_ATK_KEYS = Object.freeze(OPP_ATK_FIELDS.map((f) => f.key));

export const OFFENSE_SOLVE_KEYS_PVE = mkList(
  ["atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh", "deep", "up", "monsterSpec", "monsterSup", "lastDmg"],
  mkOpt,
);
export const OFFENSE_SOLVE_KEYS_PVP = mkList(
  ["atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh", "deep", "up", "pathAtk", "pathSup", "lastDmg"],
  mkOpt,
);
export const DEFENSE_SOLVE_KEYS = mkList(
  ["maxHp", "def", "armor", "skResist", "block", "antiCrit", "critDmgRed", "reduce", "dmgReduce", "pathDef", "pathResist", "lastResist"],
  mkOpt,
);

export const FIELD_LABELS = OUTPUT_LABELS;
export const FIELD_MAX = Object.freeze(
  Object.fromEntries(Object.entries(FIELD_SPECS).map(([k, v]) => [k, v.max])),
);

export function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function sanitizeMap(raw, allowedKeys) {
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
