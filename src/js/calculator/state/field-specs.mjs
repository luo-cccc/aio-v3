/* ==========================================================================
   state/field-specs.mjs — Single Authoritative Field & Target Schema
   Shared by both calculator UI and lazy importer (pure zero-DOM ESM).
   ========================================================================== */

// flags: 1=pct, 2=integer, 4=min1
const sp = (max, label, f = 0) =>
  Object.freeze({ min: f & 4 ? 1 : 0, max, integer: !!(f & 2), pct: !!(f & 1), label });

export const FIELD_SPECS = Object.freeze({
  atk: sp(9999999, "攻击"),
  pd: sp(9999999, "破防"),
  ignorePct: sp(100, "忽视防御", 1),
  armorBreak: sp(9999999, "破甲"),
  pen: sp(9999999, "穿刺"),
  crit: sp(9999999, "暴击"),
  critDmg: sp(500, "暴伤", 1),
  skEnh: sp(9999999, "技能增强"),
  deep: sp(500, "伤害加深", 1),
  monsterSpec: sp(9999999, "怪物专攻"),
  monsterSup: sp(500, "怪物压制", 1),
  pathAtk: sp(9999999, "途径专攻"),
  pathSup: sp(500, "途径压制", 1),
  lastDmg: sp(9999999, "最终伤害增强"),
  up: sp(500, "增伤", 1),
  skillLv: sp(200, "技能等级", 6),
  divinity: sp(150, "神性等级", 2),
  def: sp(9999999, "防御"),
  armor: sp(9999999, "护甲"),
  skResist: sp(9999999, "技能抵挡"),
  block: sp(9999999, "格挡"),
  antiCrit: sp(9999999, "抗暴击"),
  critDmgRed: sp(300, "暴伤减免", 1),
  reduce: sp(500, "减伤", 1),
  dmgReduce: sp(200, "伤害减免", 1),
  pathDef: sp(9999999, "途径专防"),
  pathResist: sp(500, "途径抵抗", 1),
  lastResist: sp(9999999, "最终伤害抵挡"),
  maxHp: sp(99999999, "最大生命值"),
  baseHealEnh: sp(99999, "基础治疗增强"),
  directHealEnh: sp(99999, "治疗增强"),
  healAmp: Object.freeze({ min: -95, max: 200, integer: false, pct: true, label: "治疗增幅" }),
  ctrlAcc: sp(999999, "控制精准"),
  ctrlEnh: sp(999999, "控制增强"),
  targetRecvMod: Object.freeze({ min: -100, max: 200, integer: false, pct: true, label: "目标受疗修正" }),
  sceneHealMod: Object.freeze({ min: -100, max: 300, integer: false, pct: true, label: "场景治疗修正" }),
});

export const OUTPUT_LABELS = Object.freeze(
  Object.fromEntries(Object.entries(FIELD_SPECS).map(([k, v]) => [k, v.label])),
);

export const PCT_KEYS = new Set(Object.keys(FIELD_SPECS).filter((k) => FIELD_SPECS[k].pct));

const OFF_BASE = ["atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh", "deep"];
const DEF_BASE = ["def", "armor", "skResist", "block", "antiCrit", "reduce", "dmgReduce"];

const tgt = (side, mode, isOpponent, keys) =>
  Object.freeze({ side, mode, isOpponent, keys: Object.freeze(keys) });

export const PANEL_TARGETS = Object.freeze({
  "pve-offense": tgt("offense", "pve", false, [...OFF_BASE, "monsterSpec", "monsterSup", "lastDmg", "up", "skillLv", "divinity"]),
  "pvp-offense": tgt("offense", "pvp", false, [...OFF_BASE, "pathAtk", "pathSup", "lastDmg", "up", "skillLv", "divinity"]),
  "pvp-defense": tgt("defense", "pvp", false, [...DEF_BASE, "maxHp", "critDmgRed", "pathDef", "pathResist", "lastResist", "divinity"]),
  "opp-defense": tgt("defense", "pvp", true, [...DEF_BASE, "divinity", "critDmgRed", "pathDef", "pathResist", "lastResist"]),
  "opp-offense": tgt("offense", "pvp", true, [...OFF_BASE, "up", "pathAtk", "pathSup", "lastDmg", "skillLv", "divinity"]),
  "heal-convert": tgt("heal", "heal", false, [
    "atk",
    "baseHealEnh",
    "skEnh",
    "armorBreak",
    "pd",
    "ignorePct",
    "pen",
    "crit",
    "critDmg",
    "deep",
    "monsterSpec",
    "monsterSup",
    "pathAtk",
    "pathSup",
    "lastDmg",
    "ctrlAcc",
    "ctrlEnh",
    "skillLv",
    "healAmp",
    "targetRecvMod",
    "sceneHealMod",
  ]),
  "heal-direct": tgt("heal", "heal", false, [
    "atk",
    "directHealEnh",
    "skillLv",
    "healAmp",
    "targetRecvMod",
    "sceneHealMod",
  ]),
});

export const ALL_OFFENSE_KEYS = Object.freeze([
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
]);

export const ALL_DEFENSE_KEYS = Object.freeze([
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
]);

export const HEAL_DIRECT_KEYS = PANEL_TARGETS["heal-direct"].keys;

export const ALL_HEAL_KEYS = Object.freeze([
  ...new Set([...PANEL_TARGETS["heal-convert"].keys, ...PANEL_TARGETS["heal-direct"].keys]),
]);

export function relevantKeysForMode(mode, { healDirect = false } = {}) {
  const id =
    mode === "pve"
      ? "pve-offense"
      : mode === "pvp-offense" || mode === "pvp-defense"
        ? mode
        : mode === "heal"
          ? healDirect
            ? "heal-direct"
            : "heal-convert"
          : "";
  return id ? PANEL_TARGETS[id].keys.slice() : [];
}
