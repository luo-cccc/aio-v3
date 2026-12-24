/* importer/text-parser.mjs — Text paste parser & row interpreter (zero-DOM). */

import {
  FIELD_SPECS,
  MAX_PASTE_CHARS,
  OUTPUT_LABELS,
  relevantKeysForMode,
  resolveTarget,
} from "./constants.mjs";

// Input-only aliases (never emitted).
const al = (key, family = "neutral") => Object.freeze({ key, family });
export const INPUT_ALIASES = Object.freeze({
  "攻击(平均)": al("atk"), "平均攻击": al("atk"), "基础攻击": al("atk"), "面板攻击": al("atk"), "攻击力": al("atk"),
  "物理攻击": al("atk", "phys"), "物攻": al("atk", "phys"), "魔法攻击": al("atk", "magic"), "魔攻": al("atk", "magic"), "攻击": al("atk"),
  "物理破防": al("pd", "phys"), "魔法破防": al("pd", "magic"), "破防": al("pd"),
  "忽视物理防御": al("ignorePct", "phys"), "忽视魔法防御": al("ignorePct", "magic"), "忽视防御": al("ignorePct"),
  "破甲": al("armorBreak"), "魔法穿刺": al("pen", "magic"), "魔穿": al("pen", "magic"), "物理穿刺": al("pen", "phys"), "物穿": al("pen", "phys"), "穿刺": al("pen"), "穿透": al("pen"),
  "暴击伤害减免": al("critDmgRed"), "暴伤减免": al("critDmgRed"), "抗爆伤": al("critDmgRed"),
  "暴击伤害": al("critDmg"), "暴伤": al("critDmg"), "爆伤": al("critDmg"),
  "抗暴击": al("antiCrit"), "暴击抵抗": al("antiCrit"), "抗暴": al("antiCrit"), "暴抗": al("antiCrit"),
  "魔法暴击": al("crit", "magic"), "魔爆": al("crit", "magic"), "物理暴击": al("crit", "phys"), "物爆": al("crit", "phys"), "暴击": al("crit"),
  "技能增强": al("skEnh"), "技能强化": al("skEnh"), "技强": al("skEnh"), "伤害加深": al("deep"), "全增伤": al("up"), "增伤": al("up"),
  "怪物专攻": al("monsterSpec"), "怪物压制": al("monsterSup"), "途径专攻": al("pathAtk"), "途径压制": al("pathSup"),
  "最终伤害增强": al("lastDmg"), "终伤增强": al("lastDmg"), "技能等级": al("skillLv"),
  "神性等级": al("divinity"), "神性": al("divinity"),
  "物理防御": al("def", "phys"), "物防": al("def", "phys"), "魔法防御": al("def", "magic"), "魔防": al("def", "magic"), "防御": al("def"), "护甲": al("armor"),
  "技能抵挡": al("skResist"), "技抵": al("skResist"), "格挡": al("block"),
  "伤害减免": al("dmgReduce"), "全减伤": al("reduce"), "减伤": al("reduce"), "途径专防": al("pathDef"), "途径抵抗": al("pathResist"),
  "最终伤害抵挡": al("lastResist"), "终伤抵挡": al("lastResist"),
  "最大生命值": al("maxHp"), "生命值": al("maxHp"), "生命": al("maxHp"), "气血": al("maxHp"), "血量": al("maxHp"),
  "治疗增强基础值": al("baseHealEnh"), "基础治疗增强": al("baseHealEnh"), "原始治疗增强": al("baseHealEnh"),
  "最终治疗增强": al("directHealEnh"), "治疗增强": al("directHealEnh"),
  "治疗增幅": al("healAmp"), "控制精准": al("ctrlAcc"), "控制命中": al("ctrlAcc"), "控制增强": al("ctrlEnh"),
  "目标受疗修正": al("targetRecvMod"), "场景治疗修正": al("sceneHealMod"),
});

const SHARE_LINK_RE = /#v([12])=([A-Za-z0-9\-_]+)/;
const ALIAS_PAT = Object.keys(INPUT_ALIASES)
  .sort((a, b) => b.length - a.length)
  .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");
const PAIR_RE_SRC = `(?:^|[^\\u4e00-\\u9fa5])(${ALIAS_PAT})[:：=]?(-?\\d+(?:\\.\\d+)?(?:[-/]\\d+(?:\\.\\d+)?)?%?)(?![\\d./])`;
const DIV_PAREN_SRC = `(?:(技能等级|(?:角色|人物|神性)?等级|神性)[:：=]?|(?<![\\d\\u4e00-\\u9fa5-]))(\\d{1,3})\\((\\d{1,3})\\)级?(?![\\d.%])`;
const BARE_LV_SRC = `(?:^|[^\\u4e00-\\u9fa5])等级[:：=]?(\\d{1,3})(?![\\d.(])`;
const RECV_HEAL_AMP_SRC = `(受到的治疗增幅|受到治疗增幅|受治疗增幅|受疗增幅)[:：=]?(-?\\d+(?:\\.\\d+)?%?)`;
const OCR_DEC_PCT_KEYS = new Set([
  "ignorePct", "deep", "up", "reduce", "dmgReduce", "healAmp",
  "monsterSup", "pathSup", "pathResist", "critDmgRed", "targetRecvMod", "sceneHealMod",
]);

const normalizeText = (raw) =>
  String(raw ?? "")
    .slice(0, MAX_PASTE_CHARS)
    .normalize("NFKC")
    .replace(/[,，](?=\d{3}(?:\D|$))/g, "")
    .replace(/[～~—–至]/g, "-")
    .replace(/[ \t\u3000]+/g, "")
    .replace(/\(平均\)/g, "");

export function computeCarryKeys(prevPanel, importedKeys, relevantKeys) {
  const prev = prevPanel && typeof prevPanel === "object" ? prevPanel : {};
  const imp = new Set(Array.isArray(importedKeys) ? importedKeys : []);
  return (Array.isArray(relevantKeys) ? relevantKeys : []).filter(
    (k) => !imp.has(k) && prev[k] !== undefined && prev[k] !== null && prev[k] !== "",
  );
}

export function buildImportMeta({
  source = "paste",
  importMode = "pve",
  prevPanel = {},
  importedKeys = [],
  skippedKeys = [],
  healDirect = false,
  timestamp = Date.now(),
} = {}) {
  const mode =
    importMode === "pvp-offense" || importMode === "pvp-defense" || importMode === "heal"
      ? importMode
      : "pve";
  const rel = relevantKeysForMode(mode, { healDirect: mode === "heal" && Boolean(healDirect) });
  const relSet = new Set(rel);
  const imp = [...new Set((Array.isArray(importedKeys) ? importedKeys : []).filter((k) => relSet.has(k)))];
  const skip = [...new Set((Array.isArray(skippedKeys) ? skippedKeys : []).filter((k) => FIELD_SPECS[k]))];
  return {
    source: source === "ocr" ? "ocr" : "paste",
    importMode: mode,
    importedKeys: imp,
    carryKeys: computeCarryKeys(prevPanel, imp, rel),
    skippedKeys: skip,
    importTimestamp: Number.isFinite(Number(timestamp)) ? Math.floor(Number(timestamp)) : Date.now(),
    reviewed: false,
  };
}

function checkRange(key, val) {
  const fs = FIELD_SPECS[key];
  if (!fs || !Number.isFinite(val)) return `「${OUTPUT_LABELS[key] || key}」数值无效`;
  if (fs.integer && !Number.isInteger(val)) return `「${fs.label}」须为整数（${val}），已跳过`;
  if (val < fs.min || val > fs.max) return `「${fs.label}」数值 ${val} 超出范围 [${fs.min}, ${fs.max}]，已跳过`;
  return "";
}

export function interpretRows(rows, options = {}) {
  const { id: targetId, spec: ts } = resolveTarget(options.target);
  const allowed = new Set(ts.keys);
  const dmgType = options.dmgType === "phys" || options.dmgType === "magic" ? options.dmgType : "auto";
  const curStats = options.currentStats && typeof options.currentStats === "object" ? options.currentStats : {};
  const skipped = Array.isArray(options.skipped) ? options.skipped.slice() : [];
  const warnings = Array.isArray(options.warnings) ? options.warnings.slice() : [];
  const skippedKeys = new Set();
  const buckets = new Map();
  const allBatchIds = new Set();

  const skip = (key, label, rawText, why) => {
    if (key && FIELD_SPECS[key]) skippedKeys.add(key);
    skipped.push({ key: key || null, label, rawText, why });
  };
  const push = (key, cand) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(cand);
  };

  for (const row of Array.isArray(rows) ? rows : []) {
    const bIdx = Number.isInteger(row?.batchIndex) ? row.batchIndex : undefined;
    const bLbl = typeof row?.batchLabel === "string" && row.batchLabel ? row.batchLabel : bIdx !== undefined ? `图 ${bIdx + 1}` : "";
    if (bIdx !== undefined) allBatchIds.add(bIdx);
    const key = row && typeof row.key === "string" ? row.key : "";
    const fs = FIELD_SPECS[key];
    if (!fs) continue;
    const rawText = String(row.rawText ?? row.txt ?? "");
    const label = OUTPUT_LABELS[key];
    const family = row.family === "phys" || row.family === "magic" ? row.family : "neutral";

    if (!allowed.has(key)) {
      const why = targetId === "heal-convert" && key === "directHealEnh"
        ? "换算模式不把最终治疗增强当作基础值，请填转化前基础值或切直填模式"
        : targetId === "heal-direct"
          ? "直填模式仅读取攻击、治疗增强、技能等级与治疗增幅"
          : ts.side === "defense" && key === "maxHp" && ts.isOpponent
            ? "对手防御面板不包含最大生命值"
            : ts.side === "defense"
              ? "防御面板已跳过进攻属性"
              : ts.mode === "pve" && (key === "pathAtk" || key === "pathSup")
                ? "PVE 仅计怪物属性，已跳过途径属性"
                : ts.mode === "pvp" && (key === "monsterSpec" || key === "monsterSup")
                  ? "PVP 仅计途径属性，已跳过怪物属性"
                  : "不适用于当前面板";
      skip(key, label, rawText, why);
      continue;
    }
    if ((dmgType === "phys" && family === "magic") || (dmgType === "magic" && family === "phys")) {
      skip(key, label, rawText, dmgType === "phys" ? "已按物理类型跳过魔法属性" : "已按魔法类型跳过物理属性");
      continue;
    }

    const om = row.ocrMeta;
    const ocrWarn = Boolean(om && (om.conflict || om.margin < 0.025 || om.minDigit < 0.8 || om.labelScore < 0.72 || om.votes < 2));
    const base = {
      family,
      isRange: false,
      softWarn: false,
      hardWarn: ocrWarn,
      ocrSlice: row.ocrSlice || null,
      ocrCanvas: row.ocrCanvas || null,
      batchIndex: bIdx,
      batchLabel: bLbl,
    };
    if (key === "pd" && rawText.includes("/")) {
      const m = rawText.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)(%)?$/);
      if (!m) { warnings.push(`「${label}」斜杠格式异常（${rawText}），已跳过`); skip(key, label, rawText, "斜杠格式异常"); continue; }
      const pdErr = checkRange("pd", Number(m[1]));
      if (pdErr) { warnings.push(pdErr); skip("pd", label, rawText, pdErr); }
      else push("pd", { ...base, value: Number(m[1]), rawText, reason: ocrWarn ? "请核对识别结果" : row.note || rawText });
      if (allowed.has("ignorePct")) {
        const igVal = Number(m[2]);
        const igErr = checkRange("ignorePct", igVal);
        if (igErr) { warnings.push(igErr); skip("ignorePct", OUTPUT_LABELS.ignorePct, rawText, igErr); }
        else push("ignorePct", { ...base, value: igVal, rawText: `${m[2]}${m[3] || ""}`, softWarn: !m[3], reason: ocrWarn ? "请核对识别结果" : !m[3] ? "忽视防御缺少百分号，请核对" : row.note || rawText });
      }
      continue;
    }
    if (key === "maxHp" && rawText.includes("/")) {
      const m = rawText.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
      const maxVal = m ? Number(m[2]) : NaN;
      if (!m || maxVal <= 0) { const msg = `「${label}」斜杠格式异常（${rawText}），已跳过`; warnings.push(msg); skip(key, label, rawText, msg); continue; }
      const err = checkRange("maxHp", maxVal);
      if (err) { warnings.push(err); skip(key, label, rawText, err); continue; }
      push("maxHp", { ...base, value: maxVal, rawText, reason: ocrWarn ? "请核对识别结果" : row.note || rawText });
      continue;
    }
    if (key === "atk" && rawText.includes("-")) {
      const m = rawText.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
      const lo = m ? Number(m[1]) : NaN;
      const hi = m ? Number(m[2]) : NaN;
      if (!m || lo > hi) { const msg = `「${label}」区间顺序异常（${rawText}），已跳过`; warnings.push(msg); skip(key, label, rawText, msg); continue; }
      const err = checkRange("atk", hi);
      if (err) { warnings.push(err); skip(key, label, rawText, err); continue; }
      push("atk", { ...base, value: Math.round(((lo + hi) / 2) * 10) / 10, rawText, isRange: true, reason: ocrWarn ? "请核对识别结果" : `区间均值（${rawText}）` });
      continue;
    }
    const m = rawText.match(/^(-?\d+(?:\.\d+)?)(%)?$/);
    if (!m) { warnings.push(`「${label}」数值格式异常（${rawText}），已跳过`); skip(key, label, rawText, "数值格式异常"); continue; }
    if (!fs.pct && m[2]) { const msg = `「${label}」不应带百分号（${rawText}），已跳过`; warnings.push(msg); skip(key, label, rawText, msg); continue; }
    const val = Number(m[1]);
    const err = checkRange(key, val);
    if (err) { warnings.push(err); skip(key, label, rawText, err); continue; }
    const missPct = Boolean(fs.pct && !m[2] && !row.suppressPctWarn);
    const critLow = key === "critDmg" && val < 100;
    const ocrDotSuspect = Boolean(
      om && !rawText.includes(".") && (
        (OCR_DEC_PCT_KEYS.has(key) && Math.abs(val) > 100) ||
        (key === "critDmg" && val > 300)
      ),
    );
    push(key, {
      ...base,
      value: val,
      rawText,
      softWarn: missPct && !ocrDotSuspect,
      hardWarn: ocrWarn || critLow || ocrDotSuspect,
      reason: ocrDotSuspect
        ? "疑似漏识别小数点，请核对"
        : critLow
          ? "暴伤应填总倍率（如 164.2），低于 100 请核对"
          : ocrWarn
            ? "请核对识别结果"
            : missPct
              ? "缺少百分号，请核对单位"
              : row.note || rawText,
    });
  }

  const items = [];
  for (const key of ts.keys) {
    const list = buckets.get(key);
    if (!list || !list.length) continue;
    let chosen = list[0];
    let candidates = null;
    let candidateChoices = null;
    let mergedBatches = null;
    let isConflict = false;
    let hardWarn = chosen.hardWarn;
    let softWarn = chosen.softWarn;
    let reason = chosen.reason;
    const pList = list.filter((c) => c.family === "phys");
    const mList = list.filter((c) => c.family === "magic");
    const batchIds = new Set();
    for (const c of list) if (c.batchIndex !== undefined) batchIds.add(c.batchIndex);
    const isCrossBatch = batchIds.size > 1;

    if (isCrossBatch) {
      const ordered = list.slice().sort((a, b) => (a.batchIndex ?? 999) - (b.batchIndex ?? 999));
      const uniq = [];
      for (const c of ordered) if (!uniq.some((v) => Math.abs(v - c.value) <= 1e-6)) uniq.push(c.value);
      const bLabels = [...new Set(ordered.filter((c) => c.batchLabel).map((c) => c.batchLabel))];
      if (uniq.length === 1) {
        const clean = ordered.find((c) => !c.hardWarn) || ordered[0];
        chosen = clean;
        hardWarn = clean.hardWarn;
        softWarn = clean.softWarn;
        mergedBatches = bLabels;
        const mergeNote = `${bLabels.join(" + ")} 一致`;
        reason = clean.reason && clean.reason !== clean.rawText ? `${clean.reason} · ${mergeNote}` : mergeNote;
      } else {
        chosen = ordered[0];
        isConflict = true;
        hardWarn = true;
        softWarn = false;
        candidates = uniq;
        candidateChoices = [];
        for (const c of ordered) {
          const lbl = c.batchLabel || "候选";
          if (!candidateChoices.some((x) => x.label === lbl && Math.abs(x.value - c.value) <= 1e-6)) {
            candidateChoices.push({ value: c.value, label: lbl });
          }
        }
        reason = "两张截图数值冲突，已取消勾选，请点选或手改";
      }
    } else if (dmgType === "auto" && pList.length && mList.length) {
      const pc = pList.find((c) => c.isRange) || pList[0];
      const mc = mList.find((c) => c.isRange) || mList[0];
      if (Math.abs(pc.value - mc.value) <= 1e-6) { chosen = pc; reason = pc.reason; }
      else { chosen = pc.value >= mc.value ? pc : mc; hardWarn = true; candidates = [pc.value, mc.value]; reason = "物理与魔法数值不同，请选定类型或手动核对"; }
    } else if (key === "atk" && list.some((c) => c.isRange) && list.some((c) => !c.isRange)) {
      const r0 = list.find((c) => c.isRange);
      const f0 = list.find((c) => !c.isRange);
      if (Math.abs(r0.value - f0.value) <= 1) { chosen = r0; reason = r0.reason; }
      else { chosen = f0; hardWarn = true; candidates = [f0.value, r0.value]; reason = "攻击面板值与上下限均值不一致，请核对"; }
    } else {
      const uniq = [];
      for (const c of list) if (!uniq.some((v) => Math.abs(v - c.value) <= 1e-6)) uniq.push(c.value);
      if (uniq.length > 1) { hardWarn = true; candidates = uniq; reason = "同项出现多个数值（保留首个）"; }
      else if (hardWarn) {
        const clean = list.find((c) => !c.hardWarn);
        if (clean) { chosen = clean; hardWarn = false; softWarn = clean.softWarn; reason = clean.reason; }
      }
    }

    const rawPrev = curStats[key];
    const hasPrev = rawPrev !== undefined && rawPrev !== null && rawPrev !== "" && Number.isFinite(Number(rawPrev));
    const prevValue = hasPrev ? Number(rawPrev) : null;
    const item = {
      key,
      value: chosen.value,
      rawText: chosen.rawText,
      sourceLabel: OUTPUT_LABELS[key],
      checked: !hardWarn,
      warn: Boolean(hardWarn || softWarn),
      isConflict,
      reason,
      isOverwrite: Boolean(hasPrev && Math.abs(prevValue - chosen.value) > 1e-9),
      prevValue,
    };
    if (candidates) item.candidates = candidates;
    if (candidateChoices) item.candidateChoices = candidateChoices;
    if (mergedBatches) item.mergedBatches = mergedBatches;
    if (chosen.ocrSlice) item.ocrSlice = chosen.ocrSlice;
    if (chosen.ocrCanvas) item.ocrCanvas = chosen.ocrCanvas;
    items.push(item);
  }

  const sortRank = (it) => (it.isConflict ? 0 : it.warn ? 1 : 2);
  items.sort((a, b) => sortRank(a) - sortRank(b));
  return {
    target: targetId,
    items,
    skipped,
    warnings,
    meta: {
      totalMatched: items.length,
      warnCount: items.filter((it) => it.warn).length,
      conflictCount: items.filter((it) => it.isConflict).length,
      mergedBatchCount: allBatchIds.size,
      overwriteCount: items.filter((it) => it.isOverwrite).length,
      skippedKeys: [...skippedKeys],
      hasShareLink: Boolean(options.hasShareLink),
      parsedAt: Number.isFinite(Number(options.parsedAt)) ? Math.floor(Number(options.parsedAt)) : Date.now(),
    },
  };
}

export function parsePanelText(rawText, options = {}) {
  const rawStr = String(rawText ?? "");
  const hasShareLink = SHARE_LINK_RE.test(rawStr);
  const norm = normalizeText(rawStr);
  const warnings = hasShareLink ? ["检测到队友分享链接，请改用「导入队友链接」"] : [];
  const skipped = [];
  if (!norm.trim()) return interpretRows([], { ...options, skipped, warnings, hasShareLink });

  const rows = [];
  for (const orig of norm.split(/\r?\n/)) {
    if (!orig) continue;
    let line = orig.replace(new RegExp(DIV_PAREN_SRC, "g"), (_, label, mainLv, subDiv) => {
      if (label === "技能等级") rows.push({ key: "skillLv", rawText: mainLv, family: "neutral", suppressPctWarn: true, note: mainLv });
      else rows.push({ key: "divinity", rawText: subDiv, family: "neutral", suppressPctWarn: true, note: `由 ${mainLv}(${subDiv}) 提取神性 ${subDiv}` });
      return " ";
    });
    line = line.replace(new RegExp(BARE_LV_SRC, "g"), (full, lv) => {
      skipped.push({ key: null, label: "等级", rawText: `等级${lv}`, why: "未标注技能等级或括号神性，已跳过避免误填" });
      warnings.push(`检测到未标明的「等级 ${lv}」，请改为「技能等级 ${lv}」或「70(${lv})」后核对`);
      return full[0] === "等" ? " " : `${full[0]} `;
    });
    line = line.replace(new RegExp(RECV_HEAL_AMP_SRC, "g"), (_, label, val) => {
      skipped.push({ key: null, label, rawText: val, why: "已跳过自身受到治疗增幅，避免误填入治疗增幅" });
      return " ";
    });
    const rx = new RegExp(PAIR_RE_SRC, "g");
    let m;
    while ((m = rx.exec(line)) !== null) {
      const meta = INPUT_ALIASES[m[1]];
      if (meta) rows.push({ key: meta.key, rawText: m[2], family: meta.family, note: m[2] });
      const nextPos = Math.max(m.index + 1, m.index + m[0].length - 1);
      if (nextPos >= line.length) break;
      rx.lastIndex = nextPos;
    }
  }
  return interpretRows(rows, { ...options, skipped, warnings, hasShareLink });
}
