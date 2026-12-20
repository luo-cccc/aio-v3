/* importer.js — Zero-Dependency Panel Text Paste Parser & Clean-Room OCR Core (UMD, zero DOM/network). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && typeof root === "object") root.LaoluoCalcImporter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_PASTE_CHARS = 10000;
  const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
  const MAX_CANVAS_PIXELS = 16777216;
  const MAX_CANVAS_EDGE = 4096;
  const MAX_PREVIEW_DIM = 2560;
  const MAX_SAMPLE_WIDTH = 1700;
  const MAX_SAMPLE_HEIGHT = 3500;
  const MIN_CROP_WIDTH = 135;
  const MIN_CROP_HEIGHT = 14;
  const ALLOWED_IMAGE_MIMES = Object.freeze(["image/png", "image/jpeg", "image/webp", "image/bmp", "image/avif"]);

  // flags: 1=pct, 2=integer, 4=min1
  const sp = (max, label, f = 0) =>
    Object.freeze({ min: f & 4 ? 1 : 0, max, integer: !!(f & 2), pct: !!(f & 1), label });
  const FIELD_SPECS = Object.freeze({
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
    dmgReduce: sp(100, "伤害减免", 1),
    pathDef: sp(9999999, "途径专防"),
    pathResist: sp(500, "途径抵抗", 1),
    lastResist: sp(9999999, "最终伤害抵挡"),
    maxHp: sp(99999999, "最大生命值"),
  });

  const OUTPUT_LABELS = Object.freeze(
    Object.fromEntries(Object.entries(FIELD_SPECS).map(([k, v]) => [k, v.label])),
  );

  const OFF_BASE = ["atk", "pd", "ignorePct", "armorBreak", "pen", "crit", "critDmg", "skEnh", "deep"];
  const DEF_BASE = ["def", "armor", "skResist", "block", "antiCrit", "reduce", "dmgReduce"];
  const tgt = (side, mode, isOpponent, keys) =>
    Object.freeze({ side, mode, isOpponent, keys: Object.freeze(keys) });
  const PANEL_TARGETS = Object.freeze({
    "pve-offense": tgt("offense", "pve", false, [...OFF_BASE, "monsterSpec", "monsterSup", "lastDmg", "up", "skillLv", "divinity"]),
    "pvp-offense": tgt("offense", "pvp", false, [...OFF_BASE, "pathAtk", "pathSup", "lastDmg", "up", "skillLv", "divinity"]),
    "pvp-defense": tgt("defense", "pvp", false, [...DEF_BASE, "maxHp", "critDmgRed", "pathDef", "pathResist", "lastResist", "divinity"]),
    "opp-defense": tgt("defense", "pvp", true, [...DEF_BASE, "divinity", "critDmgRed", "pathDef", "pathResist", "lastResist"]),
    "opp-offense": tgt("offense", "pvp", true, [...OFF_BASE, "up", "pathAtk", "pathSup", "lastDmg", "skillLv", "divinity"]),
  });

  // Input-only alias map (legacy spellings matched strictly on input, never emitted).
  const al = (key, family = "neutral") => Object.freeze({ key, family });
  const INPUT_ALIASES = Object.freeze({
    "攻击(平均)": al("atk"), "平均攻击": al("atk"), "基础攻击": al("atk"), "面板攻击": al("atk"), "攻击力": al("atk"),
    "物理攻击": al("atk", "phys"), "物攻": al("atk", "phys"), "魔法攻击": al("atk", "magic"), "魔攻": al("atk", "magic"), "攻击": al("atk"),
    "物理破防": al("pd", "phys"), "魔法破防": al("pd", "magic"), "破防": al("pd"),
    "忽视物理防御": al("ignorePct", "phys"), "忽视魔法防御": al("ignorePct", "magic"), "忽视防御": al("ignorePct"),
    "破甲": al("armorBreak"), "魔法穿刺": al("pen", "magic"), "物理穿刺": al("pen", "phys"), "穿刺": al("pen"), "穿透": al("pen"),
    "暴击伤害减免": al("critDmgRed"), "暴伤减免": al("critDmgRed"), "抗爆伤": al("critDmgRed"),
    "暴击伤害": al("critDmg"), "暴伤": al("critDmg"), "爆伤": al("critDmg"),
    "抗暴击": al("antiCrit"), "抗暴": al("antiCrit"), "魔法暴击": al("crit", "magic"), "物理暴击": al("crit", "phys"), "暴击": al("crit"),
    "技能增强": al("skEnh"), "技能强化": al("skEnh"), "伤害加深": al("deep"), "增伤": al("up"),
    "怪物专攻": al("monsterSpec"), "怪物压制": al("monsterSup"), "途径专攻": al("pathAtk"), "途径压制": al("pathSup"),
    "最终伤害增强": al("lastDmg"), "终伤增强": al("lastDmg"), "技能等级": al("skillLv"),
    "神性等级": al("divinity"), "神性": al("divinity"),
    "物理防御": al("def", "phys"), "魔法防御": al("def", "magic"), "防御": al("def"), "护甲": al("armor"),
    "技能抵挡": al("skResist"), "技抵": al("skResist"), "格挡": al("block"),
    "伤害减免": al("dmgReduce"), "减伤": al("reduce"), "途径专防": al("pathDef"), "途径抵抗": al("pathResist"),
    "最终伤害抵挡": al("lastResist"), "终伤抵挡": al("lastResist"),
    "最大生命值": al("maxHp"), "生命值": al("maxHp"), "生命": al("maxHp"), "气血": al("maxHp"),
  });

  const COMPOSITE_KEYS = new Set(["monsterSpec", "monsterSup", "pathAtk", "pathSup", "critDmgRed", "skResist", "dmgReduce", "skEnh", "pathDef", "pathResist"]);
  const PCT_SET = new Set(Object.keys(FIELD_SPECS).filter((k) => FIELD_SPECS[k].pct));
  const SHARE_LINK_RE = /#v([12])=([A-Za-z0-9\-_]+)/;
  const ALIAS_PAT = Object.keys(INPUT_ALIASES).sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const PAIR_RE_SRC = `(?:^|[^\\u4e00-\\u9fa5])(${ALIAS_PAT})[:：=]?(\\d+(?:\\.\\d+)?(?:[-/]\\d+(?:\\.\\d+)?)?%?)(?![\\d./])`;
  const DIV_PAREN_SRC = `(技能等级|(?:角色|人物|神性)?等级|神性)[:：=]?(\\d{1,3})\\((\\d{1,3})\\)级?`;
  const BARE_LV_SRC = `(?:^|[^\\u4e00-\\u9fa5])等级[:：=]?(\\d{1,3})(?![\\d.(])`;

  const relevantKeysForMode = (mode) => {
    const id = mode === "pve" ? "pve-offense" : mode === "pvp-offense" || mode === "pvp-defense" ? mode : "";
    return id ? PANEL_TARGETS[id].keys.slice() : [];
  };

  const resolveTarget = (t) => (t && PANEL_TARGETS[t] ? { id: t, spec: PANEL_TARGETS[t] } : { id: "pve-offense", spec: PANEL_TARGETS["pve-offense"] });

  const normalizeText = (raw) =>
    String(raw ?? "")
      .slice(0, MAX_PASTE_CHARS)
      .normalize("NFKC")
      .replace(/[,，](?=\d{3}(?:\D|$))/g, "")
      .replace(/[～~—–至]/g, "-")
      .replace(/[ \t\u3000]+/g, "")
      .replace(/\(平均\)/g, "");

  function computeCarryKeys(prevPanel, importedKeys, relevantKeys) {
    const prev = prevPanel && typeof prevPanel === "object" ? prevPanel : {};
    const imp = new Set(Array.isArray(importedKeys) ? importedKeys : []);
    return (Array.isArray(relevantKeys) ? relevantKeys : []).filter(
      (k) => !imp.has(k) && prev[k] !== undefined && prev[k] !== null && prev[k] !== "",
    );
  }

  function buildImportMeta({ source = "paste", importMode = "pve", prevPanel = {}, importedKeys = [], skippedKeys = [], timestamp = Date.now() } = {}) {
    const mode = importMode === "pvp-offense" || importMode === "pvp-defense" ? importMode : "pve";
    const rel = relevantKeysForMode(mode);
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

  function interpretRows(rows, options = {}) {
    const { id: targetId, spec: ts } = resolveTarget(options.target);
    const allowed = new Set(ts.keys);
    const dmgType = options.dmgType === "phys" || options.dmgType === "magic" ? options.dmgType : "auto";
    const curStats = options.currentStats && typeof options.currentStats === "object" ? options.currentStats : {};
    const skipped = Array.isArray(options.skipped) ? options.skipped.slice() : [];
    const warnings = Array.isArray(options.warnings) ? options.warnings.slice() : [];
    const skippedKeys = new Set();
    const buckets = new Map();

    const skip = (key, label, rawText, why) => {
      if (key && FIELD_SPECS[key]) skippedKeys.add(key);
      skipped.push({ key: key || null, label, rawText, why });
    };
    const push = (key, cand) => {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(cand);
    };

    for (const row of Array.isArray(rows) ? rows : []) {
      const key = row && typeof row.key === "string" ? row.key : "";
      const fs = FIELD_SPECS[key];
      if (!fs) continue;
      const rawText = String(row.rawText ?? row.txt ?? "");
      const label = OUTPUT_LABELS[key];
      const family = row.family === "phys" || row.family === "magic" ? row.family : "neutral";

      if (!allowed.has(key)) {
        const why = ts.side === "defense" && key === "maxHp" && ts.isOpponent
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
      const base = { family, isRange: false, softWarn: false, hardWarn: ocrWarn, ocrSlice: row.ocrSlice || null, ocrCanvas: row.ocrCanvas || null };
      if (key === "pd" && rawText.includes("/")) {
        const m = rawText.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)(%)?$/);
        if (!m) { warnings.push(`「${label}」斜杠格式异常（${rawText}），已跳过`); skip(key, label, rawText, "斜杠格式异常"); continue; }
        const pdErr = checkRange("pd", Number(m[1]));
        if (pdErr) { warnings.push(pdErr); skip("pd", label, rawText, pdErr); }
        else push("pd", { ...base, value: Number(m[1]), rawText, reason: ocrWarn ? "请核对识别结果" : row.note || rawText });
        if (allowed.has("ignorePct")) {
          const igVal = Number(m[2]), igErr = checkRange("ignorePct", igVal);
          if (igErr) { warnings.push(igErr); skip("ignorePct", OUTPUT_LABELS.ignorePct, rawText, igErr); }
          else push("ignorePct", { ...base, value: igVal, rawText: `${m[2]}${m[3] || ""}`, softWarn: !m[3], reason: ocrWarn ? "请核对识别结果" : !m[3] ? "忽视防御缺少百分号，请核对" : row.note || rawText });
        }
        continue;
      }
      if (key === "maxHp" && rawText.includes("/")) {
        const m = rawText.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/), maxVal = m ? Number(m[2]) : NaN;
        if (!m || maxVal <= 0) { const msg = `「${label}」斜杠格式异常（${rawText}），已跳过`; warnings.push(msg); skip(key, label, rawText, msg); continue; }
        const err = checkRange("maxHp", maxVal);
        if (err) { warnings.push(err); skip(key, label, rawText, err); continue; }
        push("maxHp", { ...base, value: maxVal, rawText, reason: ocrWarn ? "请核对识别结果" : row.note || rawText });
        continue;
      }
      if (key === "atk" && rawText.includes("-")) {
        const m = rawText.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/), lo = m ? Number(m[1]) : NaN, hi = m ? Number(m[2]) : NaN;
        if (!m || lo > hi) { const msg = `「${label}」区间顺序异常（${rawText}），已跳过`; warnings.push(msg); skip(key, label, rawText, msg); continue; }
        const err = checkRange("atk", hi);
        if (err) { warnings.push(err); skip(key, label, rawText, err); continue; }
        push("atk", { ...base, value: Math.round(((lo + hi) / 2) * 10) / 10, rawText, isRange: true, reason: ocrWarn ? "请核对识别结果" : `区间均值（${rawText}）` });
        continue;
      }
      const m = rawText.match(/^(\d+(?:\.\d+)?)(%)?$/);
      if (!m) { warnings.push(`「${label}」数值格式异常（${rawText}），已跳过`); skip(key, label, rawText, "数值格式异常"); continue; }
      if (!fs.pct && m[2]) { const msg = `「${label}」不应带百分号（${rawText}），已跳过`; warnings.push(msg); skip(key, label, rawText, msg); continue; }
      const val = Number(m[1]), err = checkRange(key, val);
      if (err) { warnings.push(err); skip(key, label, rawText, err); continue; }
      const missPct = Boolean(fs.pct && !m[2] && !row.suppressPctWarn), critLow = key === "critDmg" && val < 100;
      push(key, { ...base, value: val, rawText, softWarn: missPct, hardWarn: ocrWarn || critLow, reason: critLow ? "暴伤应填总倍率（如 164.2），低于 100 请核对" : ocrWarn ? "请核对识别结果" : missPct ? "缺少百分号，请核对单位" : row.note || rawText });
    }

    const items = [];
    for (const key of ts.keys) {
      const list = buckets.get(key);
      if (!list || !list.length) continue;
      let chosen = list[0], candidates = null, hardWarn = chosen.hardWarn, softWarn = chosen.softWarn, reason = chosen.reason;
      const pList = list.filter((c) => c.family === "phys");
      const mList = list.filter((c) => c.family === "magic");

      if (dmgType === "auto" && pList.length && mList.length) {
        const pc = pList.find((c) => c.isRange) || pList[0];
        const mc = mList.find((c) => c.isRange) || mList[0];
        if (Math.abs(pc.value - mc.value) <= 1e-6) { chosen = pc; reason = pc.reason; }
        else { chosen = pc.value >= mc.value ? pc : mc; hardWarn = true; candidates = [pc.value, mc.value]; reason = "物理与魔法数值不同，请选定类型或手动核对"; }
      } else if (key === "atk" && list.some((c) => c.isRange) && list.some((c) => !c.isRange)) {
        const r0 = list.find((c) => c.isRange), f0 = list.find((c) => !c.isRange);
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
        reason,
        isOverwrite: Boolean(hasPrev && Math.abs(prevValue - chosen.value) > 1e-9),
        prevValue,
      };
      if (candidates) item.candidates = candidates;
      if (chosen.ocrSlice) item.ocrSlice = chosen.ocrSlice;
      if (chosen.ocrCanvas) item.ocrCanvas = chosen.ocrCanvas;
      items.push(item);
    }

    items.sort((a, b) => (a.warn === b.warn ? 0 : a.warn ? -1 : 1));
    return {
      target: targetId,
      items,
      skipped,
      warnings,
      meta: {
        totalMatched: items.length,
        warnCount: items.filter((it) => it.warn).length,
        overwriteCount: items.filter((it) => it.isOverwrite).length,
        skippedKeys: [...skippedKeys],
        hasShareLink: Boolean(options.hasShareLink),
        parsedAt: Number.isFinite(Number(options.parsedAt)) ? Math.floor(Number(options.parsedAt)) : Date.now(),
      },
    };
  }

  function parsePanelText(rawText, options = {}) {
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

  // Clean-room OCR pure pixel helpers (zero DOM references)
function runs(lo,hi,isOn,join=0){
  const out=[];let a=-1,b=0;
  for(let p=lo;p<hi;p+=1){if(!isOn(p))continue;if(a>=0&&p-b>join+1){out.push([a,b+1]);a=-1;}if(a<0)a=p;b=p;}
  if(a>=0)out.push([a,b+1]);return out;
}
function scanRegionLines(A,W,H,x0,x1,th,isAuto){
  const rW=x1-x0;if(rW<40)return[];
  const cnt=new Uint16Array(H);
  for(let y=0;y<H;y+=1){const rb=y*W;let c=0;for(let x=x0;x<x1;x+=1)if(A[rb+x]>0)c+=1;cnt[y]=c;}
  const minPx=Math.max(4,Math.round(rW*(isAuto?0.015:0.009))),maxPx=rW*(isAuto?0.72:0.58),maxH=isAuto?Math.min(90,rW*0.25):W*0.27,lines=[];
  for(const[y,b]of runs(0,H,r=>cnt[r]>=minPx&&cnt[r]<maxPx,1)){
    const h=b-y;if(h<8||h>maxH)continue;
    const spans=runs(x0,x1,x=>{for(let z=y;z<b;z+=1)if(A[z*W+x]>th)return true;return false;});
    if(spans.length<2)continue;
    const blocks=[],gap=Math.max(h*0.66,4);
    for(const[l,r]of spans){if(blocks.length&&l-blocks[blocks.length-1][1]<gap)blocks[blocks.length-1][1]=r;else blocks.push([l,r]);}
    lines.push({y,b,h,x0,x1,spans,blocks});
  }
  return lines;
}
function buildToneMap(imageData,theme="auto"){
  const{width:W,height:H,data:d}=imageData,len=W*H,raw=new Uint8Array(len),edge=new Uint8Array(len),mode=theme==="warm"||theme==="neutral"?theme:"auto";
  if(mode==="auto"){
    const luma=new Uint8Array(len);
    for(let j=0;j<len;j+=1){const p=j*4;if(d[p+3]<=100)continue;const r=d[p],g=d[p+1],b=d[p+2],L=Math.round(0.299*r+0.587*g+0.114*b);luma[j]=L;const mx=r>g?(r>b?r:b):(g>b?g:b),mn=r<g?(r<b?r:b):(g<b?g:b);if(r>=b-20&&mx-mn<95)raw[j]=L;}
    const rad=Math.max(5,Math.min(14,Math.round(W*0.008)));
    for(let y=0;y<H;y+=1){const rb=y*W;for(let x=0;x<W;x+=1){const j=rb+x,L=raw[j];if(!L)continue;const lo=x>rad?x-rad:0,hi=x+rad<W?x+rad:W-1,need=L-Math.max(12,Math.min(28,Math.round(L*0.22)));for(let k=lo;k<=hi;k+=1)if(luma[rb+k]<need){edge[j]=L;break;}}}
  }else{
    for(let j=0;j<len;j+=1){const p=j*4,r=d[p],g=d[p+1],b=d[p+2];if(d[p+3]<=100)continue;const v=mode==="neutral"?(Math.max(r,g,b)-Math.min(r,g,b)<65?Math.round(0.299*r+0.587*g+0.114*b):0):(r>=g-12&&g>b-8&&r-b>6&&b>r*0.38?r:0);if(v>0)raw[j]=edge[j]=v;}
  }
  return{W,H,raw,edge};
}
function scanBands(imageData,th=103,theme="auto"){
  const{W,H,edge}=buildToneMap(imageData,theme),A=new Uint8Array(W*H),isAuto=theme!=="warm"&&theme!=="neutral";
  for(let j=0;j<edge.length;j+=1)if(edge[j]>th)A[j]=edge[j];
  return{W,H,A,lines:scanRegionLines(A,W,H,0,W,th,isAuto)};
}
function glyph(scan,line,span,cols=12,rows=16){
  const{A,W}=scan,[l,r]=span;let y=line.y,b=line.b;
  const has=row=>{for(let x=l;x<r;x+=1)if(A[row*W+x])return true;return false;};
  while(y<b&&!has(y))y+=1;while(b>y&&!has(b-1))b-=1;
  const w=r-l,h=b-y;if(w<=0||h<=0)return null;
  const raw=new Float64Array(cols*rows);let energy=0;
  for(let j=0;j<rows;j+=1)for(let i=0;i<cols;i+=1){let s=0;for(let sy=0;sy<3;sy+=1){const rb=(y+Math.floor(((j+(sy+0.5)/3)*h)/rows))*W;for(let sx=0;sx<3;sx+=1){const v=A[rb+l+Math.floor(((i+(sx+0.5)/3)*w)/cols)];if(v)s+=0.55+v/550;}}raw[j*cols+i]=s;energy+=s*s;}
  const norm=Math.max(1,Math.sqrt(energy));return{f:Array.from(raw,v=>Math.round((v*2450)/norm)),ratio:w/h,h,w};
}
function affinity(a,b){
  if(!a||!b||!a.f||!b.f||a.f.length!==b.f.length)return 0;let dot=0;
  for(let i=0;i<a.f.length;i+=1)dot+=a.f[i]*b.f[i];
  return dot/6002500-(a.ratio>0&&b.ratio>0?0.14*Math.min(2,Math.abs(Math.log(b.ratio/a.ratio))):0);
}
function sliceCos(sv,rv,cols,c0,c1){
  let ab=0,aa=0,bb=0;for(let i=0;i<sv.length;i+=1){const c=i%cols;if(c<c0||c>=c1)continue;ab+=sv[i]*rv[i];aa+=sv[i]*sv[i];bb+=rv[i]*rv[i];}
  return aa>0&&bb>0?ab/Math.sqrt(aa*bb):0;
}
function prefixCheck(scan,line,area,refs,cols=40,rows=13){
  const s=glyph(scan,line,area,cols,rows);if(!s||!Array.isArray(refs)||!refs.length)return false;const mid=cols>>1;
  return refs.some(t=>t?.f?.length===cols*rows&&sliceCos(s.f,t.f,cols,0,mid)>=0.85&&sliceCos(s.f,t.f,cols,mid,cols)>=0.8);
}
function matchLabel(scan,line,area,ref,minScore=0.72){
  if(!ref?.word)return null;const approx=(area[1]-area[0])/line.h;if(approx<0.9||approx>8.4)return null;
  let best=0,runner=0,bestKey=null,bestG=null,bestN=0;
  for(const n of[2,3,4,5,6]){
    if(approx<0.65*n||approx>1.85*n)continue;const g=glyph(scan,line,area,n*10,13);if(!g)continue;const nl=n*130;
    for(const[k,tpls]of Object.entries(ref.word)){if(!Array.isArray(tpls))continue;for(const t of tpls){if(t?.f?.length!==nl)continue;const s=affinity(g,t);if(s>best){if(bestKey!==k)runner=best;best=s;bestKey=k;bestG=g;bestN=n;}else if(bestKey!==k&&s>runner)runner=s;}}
  }
  return best>=minScore&&bestKey&&bestG?{key:bestKey,score:best,diff:best-runner,h:bestG.h,chars:bestN}:null;
}
function readNumeric(scan,line,span,h,ref){
  if(!ref?.num)return null;const parts=line.spans.filter(s=>s[0]>=span[0]&&s[1]<=span[1]);if(!parts.length||parts.length>22)return null;
  let txt="",minS=1,minM=1;
  for(let i=0;i<parts.length;i+=1){
    const g=glyph(scan,line,parts[i],12,16);if(!g)return null;
    if(g.w>h*1.01&&i===parts.length-1&&g.h<h*0.99)break;
    if(g.w<=h*0.28&&g.h<h*0.37){txt+=".";continue;}
    if(g.h<h*0.24&&g.w>h*0.26){txt+="-";continue;}
    if(g.h<h*0.44||g.h>h*1.6){if(txt&&i===parts.length-1&&g.w>=h*0.55)break;return null;}
    const ranks=[];
    for(const[ch,tpls]of Object.entries(ref.num)){if(ch==="."||ch==="-"||!Array.isArray(tpls)||!tpls.length)continue;let mx=0;for(const t of tpls){const s=affinity(g,t);if(s>mx)mx=s;}ranks.push({ch,s:mx});}
    if(!ranks.length)return null;ranks.sort((a,b)=>b.s-a.s);
    if(ranks[0].ch==="v"){if(txt)break;return null;}
    if(txt&&i===parts.length-1&&g.w>=h*0.65&&g.h<h*0.9&&ranks[0].s<0.65)break;
    if(i===parts.length-1&&g.w>h*0.95&&ranks[0].s<0.6)break;
    txt+=ranks[0].ch;minS=Math.min(minS,ranks[0].s);minM=Math.min(minM,ranks[0].s-(ranks[1]?ranks[1].s:0));
  }
  return txt?{txt,min:minS,margin:minM}:null;
}
function pickAdaptiveCuts(edge,W,H,explicit){
  if(Array.isArray(explicit)&&explicit.length)return explicit;
  const hist=new Uint32Array(256),step=Math.max(1,Math.floor(W*H/160000));let total=0,hi=180;
  for(let j=0;j<edge.length;j+=step)if(edge[j]){hist[edge[j]]+=1;total+=1;}
  if(total>=32)for(let i=1,acc=0,t=total*0.97;i<256;i+=1)if((acc+=hist[i])>=t){hi=i;break;}
  return[...new Set([0.34,0.44,0.54,0.64,0.74].map(f=>Math.max(22,Math.min(195,Math.round(hi*f)))))];
}
function detectColumnRails(A,W,H){
  const hits=new Uint16Array(W),peaks=[];
  for(let y=0;y<H;y+=1){const rb=y*W;for(let x=0,last=-8;x<W;x+=1)if(A[rb+x]){if(x-last>4)hits[x]+=1;last=x;}}
  const minH=Math.max(4,Math.min(8,Math.round(H*0.015)));
  for(let x=0;x<W-45;x+=1){const v=hits[x]+(hits[x-1]||0)+(hits[x+1]||0);if(v>=minH)peaks.push({x,v});}
  peaks.sort((a,b)=>b.v-a.v);
  const rails=[],gap=Math.max(5,Math.min(10,Math.round(H/90))),cap=Math.min(24,6+Math.floor(W/80));
  for(const{x}of peaks){if(rails.every(p=>Math.abs(p-x)>gap))rails.push(x);if(rails.length>=cap)break;}
  return rails;
}
function passPrefix(scan,line,area,key,ref){
  if(!COMPOSITE_KEYS.has(key)&&key!=="pd"&&key!=="pen"&&key!=="antiCrit")return true;
  const byLen=new Map();
  for(const t of Array.isArray(ref.word[key])?ref.word[key]:[]){if(!t?.f||t.f.length%130)continue;if(!byLen.has(t.f.length))byLen.set(t.f.length,[]);byLen.get(t.f.length).push(t);}
  let mLen=0,bestS=0;
  for(const[len,tpls]of byLen.entries()){const g=glyph(scan,line,area,Math.round(len/13),13);if(g)for(const t of tpls){const s=affinity(g,t);if(s>bestS){bestS=s;mLen=len;}}}
  return mLen&&(COMPOSITE_KEYS.has(key)||key==="antiCrit"||mLen>=520)?prefixCheck(scan,line,area,byLen.get(mLen),Math.round(mLen/13),13):true;
}
function collectRailLabels(tone,ref,cuts){
  const{W,H,edge}=tone,rawHits=[],maxH=Math.min(96,Math.round(W*0.25));
  for(const cut of cuts){
    const A=new Uint8Array(W*H);for(let j=0;j<edge.length;j+=1)if(edge[j]>cut)A[j]=edge[j];
    const scan={W,H,A},rails=detectColumnRails(A,W,H),seen=new Set();
    for(let ri=0;ri<rails.length;ri+=1){
      const rx=rails[ri],px0=Math.max(0,rx-5),px1=Math.min(W,rx+Math.min(56,Math.max(22,Math.round(H/28))));
      for(const[y,b]of runs(0,H,r=>{for(let x=r*W+px0,c=0;x<r*W+px1;x+=1)if(A[x]&&++c>=2)return true;return false;},1)){
        const h=b-y;if(h<7||h>maxH)continue;
        const spans=runs(Math.max(0,rx-Math.max(8,Math.round(h*0.45))),Math.min(W,rx+Math.round(h*8.6)),x=>{for(let z=y;z<b;z+=1)if(A[z*W+x])return true;return false;});
        if(!spans.length)continue;
        if(spans[0][1]<rx-h*0.25&&spans.length>1&&spans[1][0]-spans[0][1]>h*0.18)spans.shift();
        let[l,r]=spans[0];if(l<rx-Math.max(7,h*0.36)||l>rx+5)continue;
        for(let i=1;i<spans.length&&spans[i][0]-r<h*0.58;i+=1)r=spans[i][1];
        const line={y:Math.max(0,y-Math.round(h*0.18)),b:Math.min(H,b+Math.round(h*0.18)),h},q=matchLabel(scan,line,[l,r],ref,0.64);
        if(!q||!passPrefix(scan,line,[l,r],q.key,ref))continue;
        const u=(r-l)/q.chars,sig=`${Math.round(y/3)}:${Math.round(l/3)}:${q.key}`;if(u<q.h*0.72||u>q.h*1.75||seen.has(sig))continue;seen.add(sig);
        if((q.key==="atk"||q.key==="pd"||q.key==="def")&&q.score>=0.76&&rails.length<32){const nx=rx+Math.round(q.h*0.55);if(nx+60<W&&rails.every(p=>Math.abs(p-nx)>4))rails.push(nx);}
        rawHits.push({key:q.key,score:q.score,diff:q.diff,l,r,y,b,h:q.h,u});
      }
    }
  }
  const clusters=[],out=[];
  for(const hit of rawHits){const grp=clusters.find(g=>Math.abs(g[0].y-hit.y)<hit.h*0.55&&Math.abs(g[0].l-hit.l)<hit.h*0.55);if(grp)grp.push(hit);else clusters.push([hit]);}
  for(const grp of clusters){
    let win=null,winW=-1,winCnt=0;
    for(const h of grp){const cnt=grp.filter(o=>o.key===h.key).length,w=h.score+Math.min(0.08,h.diff)*0.6+cnt*0.025;if(w>winW){winW=w;win=h;winCnt=cnt;}}
    if(win&&((winCnt>=2&&win.score>=0.68)||win.score>=0.78))out.push(win);
  }
  return out;
}
const isValidOcrVal=(k,t)=>k==="pd"?/^\d{1,7}(?:\/\d+(?:\.\d+)?%?)?$/.test(t):k==="maxHp"?/^\d{1,8}(?:\/\d{1,8})?$/.test(t):k==="atk"?/^\d{1,7}(?:-\d{1,7})?$/.test(t):PCT_SET.has(k)?/^\d+(?:\.\d+)?%$/.test(t):/^\d{1,8}$/.test(t);
function readValueAdaptive(tone,label,allLabels,ref){
  const{W,H,raw}=tone,lh=label.h,Y=Math.max(0,Math.floor(label.y-lh*0.28)),B=Math.min(H,Math.ceil(label.b+lh*0.28));
  const valX0=Math.min(W,label.r+Math.max(3,Math.round(lh*0.2)));let valX1=Math.min(W,Math.round(label.l+lh*22));
  for(const o of allLabels)if(o!==label&&Math.abs(o.y+o.b-(label.y+label.b))<Math.max(lh,o.h)*1.1&&o.l>label.r+lh)valX1=Math.min(valX1,o.l-Math.max(4,Math.round(lh*0.35)));
  const pW=valX1-valX0,pH=B-Y;if(pW<10||pH<6)return[];
  const gray=new Uint8Array(pW*pH),hist=new Uint32Array(256);
  for(let y=0;y<pH;y+=1)for(let x=0,s=(Y+y)*W+valX0,d=y*pW;x<pW;x+=1)hist[gray[d+x]=raw[s+x]]+=1;
  const quant=n=>{let i=0;while(i<255&&n>hist[i])n-=hist[i++];return i;},floor=quant(pW*pH*0.42),peak=quant(pW*pH-Math.max(3,Math.round(lh*lh*0.05)));
  if(peak-floor<18)return[];
  const gap=Math.max(lh*0.66,4),readings=[];
  for(const frac of[0.16,0.22,0.28,0.34,0.40]){
    const cut=Math.round(floor+frac*(peak-floor)),pA=new Uint8Array(pW*pH);
    for(let i=0;i<gray.length;i+=1)if(gray[i]>=cut)pA[i]=gray[i];
    const spans=runs(0,pW,x=>{for(let z=0;z<pH;z+=1)if(pA[z*pW+x])return true;return false;}),blocks=[];
    for(const[l,r]of spans)if(blocks.length&&l-blocks[blocks.length-1][1]<gap)blocks[blocks.length-1][1]=r;else blocks.push([l,r]);
    let picked=null,pickRank=-1;
    for(const blk of blocks){
      const ratio=(valX0+blk[1]-label.l)/lh;if(ratio<3||ratio>23)continue;
      const num=readNumeric({W:pW,H:pH,A:pA},{y:0,b:pH,spans},blk,lh,ref);if(!num||num.min<0.52||!isValidOcrVal(label.key,num.txt))continue;
      const rank=num.min+Math.min(0.18,num.txt.length*0.03)+Math.min(0.1,num.margin);if(rank>pickRank){pickRank=rank;picked={blk,num};}
    }
    if(picked){const{blk,num}=picked;readings.push({key:label.key,rawText:num.txt,ocrSlice:{y:Y,end:B,lft:valX0+blk[0],rgt:valX0+blk[1]},ocrMeta:{cut,minDigit:+num.min.toFixed(3),labelScore:+label.score.toFixed(3),margin:+num.margin.toFixed(3),votes:1,conflict:false},score:0.6*num.min+0.4*label.score+Math.min(0.1,num.margin)-Math.abs(frac-0.28)*0.08});}
  }
  return readings;
}
function readPanel(imageData,ref,options={}){
  if(!imageData?.data||!ref?.word||!ref?.num)return[];
  const allowed=new Set(resolveTarget(options.target).spec.keys),tone=buildToneMap(imageData,options.theme==="warm"||options.theme==="neutral"?options.theme:"auto");
  const labels=collectRailLabels(tone,ref,pickAdaptiveCuts(tone.edge,tone.W,tone.H,options.thresholds)),found=[];
  for(const label of labels)if(label.key!=="_ignore"&&allowed.has(label.key))for(const r of readValueAdaptive(tone,label,labels,ref))found.push(r);
  const best=[];
  for(const key of new Set(found.map(e=>e.key))){
    const grp=found.filter(e=>e.key===key);for(const c of grp)c.ocrMeta.votes=grp.filter(o=>o.rawText===c.rawText).length;
    grp.sort((a,b)=>b.score+b.ocrMeta.votes*0.045-(a.score+a.ocrMeta.votes*0.045));
    grp[0].ocrMeta.conflict=grp.some(o=>o.rawText!==grp[0].rawText&&o.ocrMeta.votes>=2);best.push(grp[0]);
  }
  return best.sort((a,b)=>a.ocrSlice.y-b.ocrSlice.y);
}

  return {
    MAX_PASTE_CHARS, MAX_IMAGE_BYTES, MAX_CANVAS_PIXELS, MAX_CANVAS_EDGE, MAX_PREVIEW_DIM,
    MAX_SAMPLE_WIDTH, MAX_SAMPLE_HEIGHT, MIN_CROP_WIDTH, MIN_CROP_HEIGHT, ALLOWED_IMAGE_MIMES,
    PANEL_TARGETS, FIELD_SPECS, INPUT_ALIASES, OUTPUT_LABELS,
    relevantKeysForMode, computeCarryKeys, buildImportMeta, parsePanelText, interpretRows,
    runs, scanBands, glyph, affinity, prefixCheck, matchLabel, readNumeric, readPanel,
  };
});
