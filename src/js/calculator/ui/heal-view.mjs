/* ui/heal-view.mjs — Spectator Healing Mode Input & Output Views (zero innerHTML). */

import { num } from "../engine/math.mjs";
import { HEAL_MAIN_STATS, compareHealPanels, computeHealConversionRows, computeHealReverseGroups, evalHeal } from "../engine/heal.mjs";
import { NON_ROLLABLE_STAT_NOTES } from "../engine/scaling.mjs";
import { HEAL_ADV_CONVERT, HEAL_CORE_CONVERT, HEAL_CORE_DIRECT, HEAL_MOD_FIELDS, clone, relevantKeysForMode } from "../state/schema.mjs";
import { bindTablistKeys, el, fmtInputVal, fmtInt, fmtNum, formatSignedPctNum, mkBtn } from "./dom.mjs";
import { renderCarryBannerInto, renderPanelNoticeInto } from "./inputs.mjs";
import { makeSatBar } from "./result-table.mjs";

const OFF_COPY_KEYS = ["atk", "skEnh", "armorBreak", "pd", "ignorePct", "pen", "crit", "critDmg", "deep", "monsterSpec", "monsterSup", "pathAtk", "pathSup", "lastDmg"];
const REV_SPECS = [
  { key: "skEnh", label: "技能增强" }, { key: "pd", label: "破防" }, { key: "pen", label: "穿刺" }, { key: "crit", label: "暴击" },
  { key: "monsterSpec", label: "怪物专攻" }, { key: "pathAtk", label: "途径专攻" }, { key: "ctrlAcc", label: "控制精准" }, { key: "ctrlEnh", label: "控制增强" },
  { key: "ignorePct", label: "忽视防御", isPct: true }, { key: "critDmg", label: "暴击伤害", isPct: true }, { key: "deep", label: "伤害加深", isPct: true },
  { key: "mainPower", label: "力量 / 智慧" }, { key: "agility", label: "敏捷" }, { key: "will", label: "意志" },
  { key: "armorBreak", label: "破甲", nonRollable: true }, { key: "lastDmg", label: "最终增伤", nonRollable: true },
  { key: "monsterSup", label: "怪物压制", isPct: true, nonRollable: true }, { key: "pathSup", label: "途径压制", isPct: true, nonRollable: true },
];
const HEAL_CAPS = { ignorePct: 100, monsterSup: 100, pathSup: 100, critDmg: 300, deep: 200 };
const tagM = (txt) => el("span", "calc-stage-tag calc-stage-tag--muted", txt);

function mkTabs(pfx, aria, items, activeId, onPick) {
  const sw = el("div", "calc-mini-switch");
  sw.setAttribute("role", "tablist");
  sw.setAttribute("aria-label", aria);
  items.forEach((m) => {
    const on = activeId === m.id;
    const b = el("button", `calc-mini-btn ${on ? "is-active" : ""}`, m.label);
    b.type = "button";
    b.id = `${pfx}-${m.id}`;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", on ? "true" : "false");
    b.tabIndex = on ? 0 : -1;
    b.addEventListener("click", () => { if (!on) onPick(m.id); });
    sw.appendChild(b);
  });
  bindTablistKeys(sw);
  return sw;
}

function applyHealPkDelta(panel, key, delta) {
  const next = { ...panel };
  const one = (k, d) => {
    const raw = next[k];
    const v = Math.max(0, (k === "critDmg" && (raw === undefined || raw === "" || raw === null) ? 150 : num(raw, 0)) + d);
    next[k] = Object.prototype.hasOwnProperty.call(HEAL_CAPS, k) ? Math.min(HEAL_CAPS[k], v) : v;
  };
  if (Object.prototype.hasOwnProperty.call(HEAL_MAIN_STATS, key)) Object.entries(HEAL_MAIN_STATS[key]).forEach(([k, f]) => one(k, delta * f));
  else one(key, delta);
  return next;
}

function makeHealField(def, valueObj, onChange) {
  const wrap = el("label", "calc-field");
  const uid = `calc-heal-field-${def.key}`;
  wrap.htmlFor = uid;
  wrap.appendChild(el("span", "calc-field__label", def.unit ? `${def.label} (${def.unit})` : def.label));
  const inp = document.createElement("input");
  inp.type = "number";
  inp.id = uid;
  inp.name = `heal_${def.key}`;
  inp.className = "calc-input tabular-nums";
  inp.inputMode = def.step === "1" ? "numeric" : "decimal";
  const min = def.min ?? 0;
  const max = def.max ?? 9999999;
  inp.min = String(min); inp.max = String(max); inp.step = def.step || "any";
  inp.value = fmtInputVal(valueObj[def.key]);
  inp.placeholder = def.placeholder || (def.key === "critDmg" ? "150" : "0");
  inp.addEventListener("input", () => {
    const raw = inp.value.trim();
    if (raw === "") { onChange(undefined); return; }
    const n = Number(raw);
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
  });
  const clampBack = () => {
    const raw = inp.value.trim();
    if (!raw) return;
    const n = Number(raw);
    if (Number.isFinite(n)) { const cl = Math.min(max, Math.max(min, n)); if (cl !== n) inp.value = String(cl); }
  };
  inp.addEventListener("change", clampBack);
  inp.addEventListener("blur", clampBack);
  wrap.appendChild(inp);
  return wrap;
}

function stripCarryKey(state, k, isDirect) {
  const m = state.importMeta?.myHeal;
  if (!m || !Array.isArray(m.carryKeys)) return false;
  const i = m.carryKeys.indexOf(k);
  if (i < 0) return false;
  m.carryKeys.splice(i, 1);
  if (!m.carryKeys.some((ck) => relevantKeysForMode("heal", { healDirect: isDirect }).includes(ck))) m.reviewed = true;
  return true;
}

function clearSampleFlags(app) {
  if (app.ui.isSampleBannerVisible || app.ui.isUsingDefaultOffenseSample) {
    app.ui.isSampleBannerVisible = false;
    app.ui.isUsingDefaultOffenseSample = false;
    app.renderBanners();
  }
}

function saveUndo(app) {
  app.ui.importUndoByTarget.myHeal = {
    prevPanel: clone(app.state.myHeal),
    prevImportMeta: app.state.importMeta?.myHeal ? clone(app.state.importMeta.myHeal) : null,
  };
}

export function renderHealInputColumn(app) {
  const { data, state, dom, ui } = app;
  if (!state.myHeal || typeof state.myHeal !== "object") state.myHeal = {};
  if (!state.healOptions || typeof state.healOptions !== "object") state.healOptions = { convert: true, talent: false };
  const isConvert = state.healOptions.convert !== false;
  const isPreview = Boolean(ui.isPreviewBannerVisible);
  const pHint = "预览分享面板中，点顶部保存或退出后可修改或导入";
  const guard = (b) => { if (isPreview) { b.disabled = true; b.title = pHint; b.setAttribute("aria-describedby", "calc-import-preview-hint"); } return b; };

  const panel = el("section", "calc-panel");
  panel.id = "calc-input-panel";
  const head = el("div", "calc-panel__head");
  head.append(el("h2", "calc-panel__title", "观众 · 治疗面板"), el("span", "calc-panel__hint", "纯本地计算 · 自动记住面板"));
  panel.appendChild(head);

  const subWrap = el("div", "calc-heal-subswitch");
  subWrap.append(
    mkTabs("calc-heal-mode", "治疗计算口径", [{ id: "convert", label: "进攻属性换算" }, { id: "direct", label: "直填治疗增强" }], isConvert ? "convert" : "direct", (id) => {
      state.healOptions.convert = id === "convert";
      ui.panelNotice = null;
      app.persist(); app.renderInputColumn(); app.renderResultColumn();
    }),
    el("p", "calc-heal-subdesc", isConvert ? "选装 / 洗词条口径：自动比较固定值与百分比公式取较高者。" : "空想姿态直填口径：直接填写面板「最终治疗增强」，不叠加进攻属性换算。"),
  );
  panel.appendChild(subWrap);

  const bar = el("div", "calc-panel-bar");
  const importBtn = guard(mkBtn("calc-action-btn calc-action-btn--sm calc-action-btn--accent", "导入面板", () => { if (!isPreview) app.openImportDialog({ targetKey: "myHeal", tab: "paste", triggerEl: importBtn }); }));
  const bringBtn = guard(mkBtn("calc-action-btn calc-action-btn--sm", "从我的进攻面板带入", () => {
    if (isPreview) return;
    const src = state.myOffense || {};
    const valid = (isConvert ? OFF_COPY_KEYS : ["atk"]).filter((k) => src[k] !== undefined && src[k] !== "" && Number.isFinite(Number(src[k])));
    if (!valid.length) {
      ui.panelNotice = { tone: "warn", text: isConvert ? "我的进攻面板为空，请先填写或导入。" : "我的进攻面板未填攻击力，请先填写。" };
      renderPanelNoticeInto(app, dom.panelNoticeSlot, "myHeal");
      return;
    }
    saveUndo(app);
    valid.forEach((k) => { state.myHeal[k] = Number(src[k]); });
    const curLv = Math.round(Math.max(1, num(state.myHeal.skillLv, 53)));
    const srcLv = src.skillLv !== undefined && src.skillLv !== "" && Number.isFinite(Number(src.skillLv)) ? Math.round(Number(src.skillLv)) : null;
    const lvNote = srcLv !== null && srcLv !== curLv ? `；已保留治疗技能等级 ${curLv}（进攻面板为 ${srcLv}）` : "；已保留治疗技能等级";
    clearSampleFlags(app);
    ui.panelNotice = { tone: "ok", text: `已带入 ${valid.length} 项属性${isConvert ? "" : "（直填模式仅带入攻击）"}${lvNote}。`, undoTargetKey: "myHeal" };
    app.persist(); app.renderInputColumn(); app.renderResultColumn();
  }));
  const sampleBtn = guard(mkBtn("calc-action-btn calc-action-btn--sm", "载入观众示例", () => {
    if (isPreview || !data.healSample) return;
    saveUndo(app); state.myHeal = clone(data.healSample); state.importMeta.myHeal = null; clearSampleFlags(app);
    ui.panelNotice = { tone: "ok", text: "已载入观众治疗示例面板。", undoTargetKey: "myHeal" };
    app.persist(); app.renderInputColumn(); app.renderResultColumn();
  }));
  const clearBtn = guard(mkBtn("calc-action-btn calc-action-btn--sm", "清空", () => {
    if (isPreview) return;
    saveUndo(app); state.myHeal = {}; state.importMeta.myHeal = null; clearSampleFlags(app);
    ui.panelNotice = { tone: "ok", text: "已清空观众治疗面板。", undoTargetKey: "myHeal" };
    app.persist(); app.renderInputColumn(); app.renderResultColumn();
  }));
  bar.append(importBtn, bringBtn, sampleBtn, clearBtn);
  panel.appendChild(bar);
  if (isPreview) { const h = el("p", "calc-import-preview-hint", pHint); h.id = "calc-import-preview-hint"; panel.appendChild(h); }

  const carrySlot = el("div", "calc-import-carry-slot"); dom.carryBannerSlot = carrySlot; renderCarryBannerInto(app, carrySlot, "myHeal");
  const noticeSlot = el("div", "calc-panel-notice-slot"); dom.panelNoticeSlot = noticeSlot; renderPanelNoticeInto(app, noticeSlot, "myHeal");
  panel.append(carrySlot, noticeSlot);

  const applyChange = (key, val) => {
    clearSampleFlags(app);
    if (val === undefined) delete state.myHeal[key]; else state.myHeal[key] = val;
    if (stripCarryKey(state, key, !isConvert) && dom.carryBannerSlot) renderCarryBannerInto(app, dom.carryBannerSlot, "myHeal");
    app.persist(); app.renderResultColumn();
  };

  const coreGrid = el("div", "calc-fields-grid");
  (isConvert ? HEAL_CORE_CONVERT : HEAL_CORE_DIRECT).forEach((d) => coreGrid.appendChild(makeHealField(d, state.myHeal, (v) => applyChange(d.key, v))));
  panel.appendChild(coreGrid);

  if (isConvert) {
    const cntFn = () => HEAL_ADV_CONVERT.filter((d) => state.myHeal[d.key] !== undefined).length;
    const det = el("details", "calc-details calc-details--sub");
    det.open = Boolean(ui.advOpen);
    det.addEventListener("toggle", () => { ui.advOpen = det.open; });
    const sum = el("summary", "calc-details__summary", `更多转化属性（已填 ${cntFn()} / ${HEAL_ADV_CONVERT.length}）`);
    const advGrid = el("div", "calc-fields-grid calc-fields-grid--tight");
    HEAL_ADV_CONVERT.forEach((d) => advGrid.appendChild(makeHealField(d, state.myHeal, (v) => { applyChange(d.key, v); sum.textContent = `更多转化属性（已填 ${cntFn()} / ${HEAL_ADV_CONVERT.length}）`; })));
    det.append(sum, advGrid);
    panel.appendChild(det);
  }

  panel.appendChild(el("div", "calc-heal-section-title", "治疗修正系数"));
  const modGrid = el("div", "calc-fields-grid");
  HEAL_MOD_FIELDS.forEach((d) => modGrid.appendChild(makeHealField(d, state.myHeal, (v) => applyChange(d.key, v))));
  panel.appendChild(modGrid);

  const tLbl = el("label", "calc-heal-check");
  const cb = document.createElement("input");
  cb.type = "checkbox"; cb.id = "calc-heal-talent"; cb.name = "healTalent"; cb.checked = Boolean(state.healOptions.talent);
  cb.addEventListener("change", () => { state.healOptions.talent = cb.checked; app.persist(); app.renderResultColumn(); });
  tLbl.htmlFor = cb.id;
  tLbl.append(cb, el("span", "", "疗愈天赋 +10%（意识操纵 / 心理治疗）"));
  panel.appendChild(tLbl);
  dom.inputCol.appendChild(panel);
}

function makeDiagCard(tone, title, detail) {
  const row = el("div", `calc-diag calc-diag--${tone}`);
  const dot = el("span", "calc-diag__dot"); dot.setAttribute("aria-hidden", "true");
  const copy = el("div", "calc-diag__copy"); copy.append(el("span", "calc-diag__title", title), el("span", "calc-diag__detail", detail));
  row.append(dot, copy);
  return row;
}

function makeDirectNotice(app, text) {
  const box = el("div", "calc-panel-notice calc-panel-notice--warn");
  box.append(el("span", "", text), mkBtn("calc-link-btn", "切到换算模式", () => { app.state.healOptions.convert = true; app.persist(); app.renderInputColumn(); app.renderResultColumn(); }));
  return box;
}

function renderHealConversionTab(app, res, panel, isConvert) {
  const { data, state, ui } = app;
  const view = ui.healXmatView === "xmat" ? "xmat" : "unit";
  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head calc-block__head--row");
  const tw = el("div", "calc-sim-title-wrap");
  tw.append(el("h3", "calc-block__title", "词条转化与收益"), el("span", "calc-block__sub", view === "xmat" ? "按单条非凡物质档位横评实际治疗增强（已排非普通词条）" : "展示固定折算增量与 max(固定值, 百分比) 实际增量"));
  head.append(tw, mkTabs("calc-heal-xmat-tab", "治疗词条收益视图", [{ id: "unit", label: "标准单位（+100 / +1%）" }, { id: "xmat", label: "单条非凡物质词条" }], view, (id) => { ui.healXmatView = id; app.renderResultColumn(); }));
  card.appendChild(head);
  if (!isConvert) card.appendChild(makeDirectNotice(app, "当前为「直填治疗增强」模式，进攻属性不参与计算；以下按换算模型作选装参考。"));
  if (view === "xmat") card.appendChild(makeSatBar(ui, () => app.renderResultColumn()));

  const { unitRows, xmatRows } = computeHealConversionRows(panel, { saturation: ui.xmatSat || 1, xmatAffixes: data.xmatAffixes || null, talent: Boolean(state.healOptions?.talent) });
  const baseCore = Math.max(1e-6, isConvert ? res.core : evalHeal(panel, { convert: true, talent: Boolean(state.healOptions?.talent) }).core);
  const tbl = el("table", "calc-table");
  const hr = el("tr");
  [[view === "xmat" ? "词条（单条数值）" : "属性（标准单位）", ""], ["固定折算增量", "is-num"], ["实际最终增量", "is-num"], ["基准治疗提升", "is-num"]].forEach(([t, c]) => hr.appendChild(el("th", c, t)));
  const th = el("thead"); th.appendChild(hr);
  const tb = el("tbody");
  (view === "xmat" ? xmatRows : unitRows).forEach((r) => {
    const tr = el("tr");
    const cell = el("div", "calc-stat-cell");
    const sh = el("div", "calc-stat-head");
    sh.appendChild(el("span", "", `${r.label} ${view === "xmat" ? (r.rawAmount && Math.abs(r.rawAmount - r.amount) > 0.5 ? `+${r.amount.toFixed(1)}（词条+${fmtInt(r.rawAmount)}）` : `+${fmtInt(r.amount)}`) : r.unitLabel}`));
    if (r.nonRollable) sh.appendChild(tagM("非普通词条"));
    else if (r.isMainStat) sh.appendChild(tagM("主属性折算"));
    cell.appendChild(sh);
    if (r.nonRollable || r.note) cell.appendChild(el("span", "calc-stat-sub", r.note || NON_ROLLABLE_STAT_NOTES[r.statKey] || "不可普通洗出"));
    const tdN = el("td"); tdN.appendChild(cell);
    const tdA = el("td", `is-num tabular-nums ${r.actualGain > 0 ? "is-ok" : "is-muted"}`, `+${fmtNum(r.actualGain, 2)}`);
    if (r.methodChanged) tdA.appendChild(el("span", "calc-unit-sub", "触发公式切换"));
    const lift = (r.actualGain / baseCore) * 100;
    tr.append(tdN, el("td", "is-num tabular-nums", `+${fmtNum(r.flatGain, 2)}`), tdA, el("td", `is-num tabular-nums ${lift > 0 ? "is-strong" : "is-muted"}`, `+${lift.toFixed(2)}%`));
    tb.appendChild(tr);
  });
  tbl.append(th, tb);
  const wrap = el("div", "calc-table-wrap calc-heal-table-wrap"); wrap.appendChild(tbl);
  card.append(wrap, el("p", "calc-drift-note", "说明：怪物压制、途径压制、破甲与最终增伤不在普通非凡物质词条池内。"));
  return card;
}

function renderHealPkCard(app, panel) {
  const { state, ui } = app;
  const talent = Boolean(state.healOptions?.talent);
  if (!ui.healPk) ui.healPk = { mode: "swap", aKey: "pd", aAmt: 300, bKey: "skEnh", bAmt: 148 };
  const pk = ui.healPk;
  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head calc-block__head--row");
  const tw = el("div", "calc-sim-title-wrap");
  tw.append(el("h3", "calc-block__title", "治疗单件词条对比 PK"), el("span", "calc-block__sub", "不改原面板，按换算模型快速对比单条替换或二选一"));
  head.append(tw, mkTabs("calc-heal-pk-tab", "治疗词条对比模式", [{ id: "swap", label: "替换词条" }, { id: "add", label: "新增二选一" }], pk.mode, (id) => { pk.mode = id; app.renderResultColumn(); }));
  card.appendChild(head);

  const verdict = el("div", "calc-pk-verdict");
  const sync = () => {
    verdict.replaceChildren();
    const b = evalHeal(panel, { convert: true, talent });
    if (pk.mode === "swap") {
      const a = evalHeal(applyHealPkDelta(applyHealPkDelta(panel, pk.aKey, -pk.aAmt), pk.bKey, pk.bAmt), { convert: true, talent });
      const dE = a.enhanced - b.enhanced; const dS = a.rows[0].total - b.rows[0].total;
      verdict.append(
        el("span", `calc-pk-badge ${dE > 0.05 ? "calc-pk-badge--win" : dE < -0.05 ? "calc-pk-badge--loss" : ""}`, dE > 0.05 ? `换赚了：治疗增强 +${fmtNum(dE, 1)}` : dE < -0.05 ? `换亏了：治疗增强 ${fmtNum(dE, 1)}` : "基本持平"),
        el("span", "calc-pk-detail tabular-nums", `意识操纵 7 跳 ${fmtInt(b.rows[0].total)} → ${fmtInt(a.rows[0].total)}（${dS >= 0 ? "+" : ""}${fmtInt(dS)}）`),
      );
    } else {
      const rA = evalHeal(applyHealPkDelta(panel, pk.aKey, pk.aAmt), { convert: true, talent });
      const rB = evalHeal(applyHealPkDelta(panel, pk.bKey, pk.bAmt), { convert: true, talent });
      const gA = rA.enhanced - b.enhanced; const gB = rB.enhanced - b.enhanced;
      const win = Math.abs(gA - gB) < 0.05 ? "tie" : gA > gB ? "A" : "B";
      verdict.append(
        el("span", `calc-pk-badge ${win === "tie" ? "" : "calc-pk-badge--win"}`, win === "tie" ? "两条收益接近" : `选方案 ${win}（多 +${fmtNum(Math.abs(gA - gB), 1)}）`),
        el("span", "calc-pk-detail tabular-nums", `A: +${fmtNum(gA, 1)}（${fmtInt(rA.rows[0].total)}） | B: +${fmtNum(gB, 1)}（${fmtInt(rB.rows[0].total)}）`),
      );
    }
  };
  const mkPick = (lbl, kp, ap) => {
    const box = el("div", "calc-pk-side");
    box.appendChild(el("span", "calc-pk-tag", lbl));
    const sel = el("select", "calc-select");
    sel.id = `calc-heal-pk-${kp}`; sel.name = `heal-pk-${kp}`; sel.setAttribute("aria-label", `${lbl}属性`);
    REV_SPECS.forEach((o) => { const opt = el("option", "", o.isPct ? `${o.label}(%)` : o.label); opt.value = o.key; if (o.key === pk[kp]) opt.selected = true; sel.appendChild(opt); });
    const inp = document.createElement("input");
    inp.type = "number"; inp.id = `calc-heal-pk-${ap}`; inp.name = `heal-pk-${ap}`; inp.className = "calc-input tabular-nums"; inp.min = "0"; inp.step = "any"; inp.value = String(pk[ap]); inp.setAttribute("aria-label", `${lbl}数值`);
    sel.addEventListener("change", () => { pk[kp] = sel.value; sync(); });
    inp.addEventListener("input", () => { const n = Number(inp.value); pk[ap] = Number.isFinite(n) && n >= 0 ? n : 0; sync(); });
    box.append(sel, inp);
    return box;
  };
  const grid = el("div", "calc-pk-grid");
  const isSwap = pk.mode === "swap";
  grid.append(mkPick(isSwap ? "换下旧词条（减）" : "方案 A", "aKey", "aAmt"), el("span", "calc-pk-vs", isSwap ? "⇄" : "VS"), mkPick(isSwap ? "换上新词条（加）" : "方案 B", "bKey", "bAmt"));
  card.append(grid, verdict);
  sync();
  return card;
}

function renderHealAB(app, panel, isConvert) {
  const { state, ui } = app;
  if (!state.snapshotA || typeof state.snapshotA !== "object") state.snapshotA = {};
  const snap = state.snapshotA.heal || null;
  const isPreview = Boolean(ui.isPreviewBannerVisible);
  const card = el("div", "calc-block calc-heal-ab");
  const head = el("div", "calc-block__head");
  head.append(el("h3", "calc-block__title", "换装快照对比（治疗 A/B）"), el("span", "calc-block__sub", "点「记为换装前」留底，调左侧面板对比增强与 6 技能总治"));
  card.appendChild(head);

  const acts = el("div", "calc-ab-actions");
  const saveB = mkBtn("btn-primary btn-primary--sm", snap ? "用当前值重设" : "记为换装前", () => {
    if (isPreview) return;
    state.snapshotA.heal = { myPanel: clone(panel), savedAt: Date.now() };
    clearSampleFlags(app); app.persist(); app.renderResultColumn();
  });
  saveB.disabled = isPreview;
  acts.appendChild(saveB);
  if (snap?.myPanel) {
    const rb = mkBtn("btn-outline btn-outline--sm", "恢复换前属性", () => {
      if (isPreview) return;
      saveUndo(app); state.myHeal = clone(snap.myPanel);
      ui.panelNotice = { tone: "ok", text: "已恢复换装前治疗面板。", undoTargetKey: "myHeal" };
      app.persist(); app.renderInputColumn(); app.renderResultColumn();
    });
    const cb = mkBtn("calc-link-btn", "结束对比", () => { if (!isPreview) { state.snapshotA.heal = null; app.persist(); app.renderResultColumn(); } });
    rb.disabled = isPreview; cb.disabled = isPreview;
    acts.append(rb, cb);
  }
  card.appendChild(acts);
  if (!snap?.myPanel) { card.appendChild(el("p", "calc-ab-empty", "尚未保存换前快照，点击「记为换装前」后调整左侧数值即可对比。")); return card; }

  const cmp = compareHealPanels(snap.myPanel, panel, { convert: isConvert, talent: Boolean(state.healOptions?.talent) });
  const sum = el("div", "calc-ab-summary");
  const sh = el("div", "calc-ab-summary__head");
  sh.append(el("span", "calc-ab-summary__label", "换装后基准治疗变化"), el("strong", `calc-ab-summary__delta tabular-nums ${cmp.verdict === "gain" ? "is-ok" : cmp.verdict === "loss" ? "is-danger" : ""}`, `${formatSignedPctNum(cmp.pctAdjusted, 2)}%`));
  sum.append(sh, el("span", "calc-ab-summary__sub tabular-nums", `治疗增强 ${fmtNum(cmp.before.enhanced, 1)} → ${fmtNum(cmp.after.enhanced, 1)}（${cmp.deltaEnhanced >= 0 ? "+" : ""}${fmtNum(cmp.deltaEnhanced, 1)}） · 基准 ${fmtInt(cmp.before.adjusted)} → ${fmtInt(cmp.after.adjusted)}`));
  card.appendChild(sum);

  const tbl = el("table", "calc-table calc-table--compact");
  const hr = el("tr"); ["技能", "换前", "换后", "差值"].forEach((t, i) => hr.appendChild(el("th", i > 0 ? "is-num" : "", t)));
  const th = el("thead"); th.appendChild(hr);
  const tb = el("tbody");
  cmp.skillDiffs.forEach((d) => {
    const tr = el("tr");
    tr.append(el("td", "", d.name), el("td", "is-num tabular-nums", fmtInt(d.beforeTotal)), el("td", "is-num tabular-nums", fmtInt(d.afterTotal)), el("td", `is-num tabular-nums ${d.diff > 0 ? "is-ok" : d.diff < 0 ? "is-danger" : "is-muted"}`, `${d.diff >= 0 ? "+" : ""}${fmtInt(d.diff)}（${formatSignedPctNum(d.pct, 1)}%）`));
    tb.appendChild(tr);
  });
  tbl.append(th, tb);
  const w = el("div", "calc-table-wrap calc-heal-table-wrap"); w.appendChild(tbl);
  card.appendChild(w);
  return card;
}

function renderHealSkillsTab(app, res, panel, isConvert) {
  const { data, state, ui } = app;
  const frag = document.createDocumentFragment();
  const sCard = el("div", "calc-block");
  const sh = el("div", "calc-block__head");
  sh.append(el("h3", "calc-block__title", "目标反推（整数 / 百分比分列）"), el("span", "calc-block__sub", "整数按「折合单条物质条数」排序、百分比仅在 % 内排序，杜绝跨单位混排"));
  sCard.appendChild(sh);
  if (!isConvert) sCard.appendChild(makeDirectNotice(app, "当前为直填模式，目标反推按换算模型估算；切换后与当前面板实时口径一致。"));

  const gRow = el("div", "calc-heal-goal-row");
  const gLbl = el("label", "calc-inline-select__label", "想多增加治疗增强");
  const gIn = document.createElement("input");
  gIn.type = "number"; gIn.id = "calc-heal-goal"; gIn.name = "healGoal"; gIn.className = "calc-input calc-heal-goal-row__input tabular-nums";
  gIn.min = "1"; gIn.max = "99999"; gIn.step = "any"; gIn.value = String(num(ui.healGoal, 100));
  gLbl.htmlFor = gIn.id;

  const listWrap = el("div", "calc-heal-rev-wrap");
  const renderGrids = () => {
    listWrap.replaceChildren();
    const goal = Math.max(0, num(ui.healGoal, 100));
    if (goal <= 0) { listWrap.appendChild(el("p", "calc-drift-note", "请输入大于 0 的目标增量。")); return; }
    const sat = ui.xmatSat || 1;
    const { intRows, pctRows } = computeHealReverseGroups(panel, REV_SPECS, goal, { saturation: sat, xmatAffixes: data.xmatAffixes || null, talent: Boolean(state.healOptions?.talent) });
    const mkGrp = (title, items) => {
      const box = el("div", "calc-heal-rev-group");
      box.appendChild(el("div", "calc-heal-section-title", title));
      const g = el("div", "calc-heal-rev-grid");
      items.forEach((it) => {
        const cell = el("div", `calc-mx-cell calc-mx-cell--${it.need === null ? "muted" : it.nonRollable ? "warn" : "normal"}`);
        const top = el("div", "calc-mx-cell__top");
        top.appendChild(el("span", "calc-mx-cell__name", it.label));
        if (it.nonRollable) top.appendChild(tagM("非普通"));
        const val = it.need === null ? "逼近上限" : it.isPct ? `+${it.need.toFixed(2)}%` : `+${Math.round(it.need).toLocaleString("zh-CN")} 点`;
        const sub = it.need === null ? "不可达" : it.rollsNeeded !== null ? `≈ ${it.rollsNeeded.toFixed(1)} 条` : it.nonRollable ? "不可普通洗" : it.isPct ? "百分比项" : "非物质池";
        cell.append(top, el("div", "calc-mx-cell__val tabular-nums", val), el("div", "calc-mx-cell__sub tabular-nums", sub));
        g.appendChild(cell);
      });
      box.appendChild(g);
      return box;
    };
    listWrap.append(mkGrp(`整数 / 主属性（按 ${Math.round(sat * 1000) / 10}% 单条条数从省到费）`, intRows), mkGrp("百分比词条（仅 % 内从低到高）", pctRows));
  };
  gIn.addEventListener("input", () => { const n = Number(gIn.value); ui.healGoal = Number.isFinite(n) && n >= 0 ? n : 0; renderGrids(); });
  gRow.append(gLbl, gIn, el("span", "calc-import-hint", "整数 1 点 / 百分比 0.01% 精度反推"));
  sCard.append(gRow, makeSatBar(ui, () => app.renderResultColumn()), listWrap);
  renderGrids();

  const skCard = el("div", "calc-block");
  const skHead = el("div", "calc-block__head");
  skHead.append(el("h3", "calc-block__title", "观众 6 项核心治疗技能估算"), el("span", "calc-block__sub", `按单次基准治疗 ${fmtInt(res.adjusted)} 估算单跳与总治`));
  const tbl = el("table", "calc-table");
  const hr = el("tr"); [["技能", ""], ["机制 / 跳数", ""], ["单跳", "is-num"], ["总治疗量", "is-num"]].forEach(([t, c]) => hr.appendChild(el("th", c, t)));
  const th = el("thead"); th.appendChild(hr);
  const tb = el("tbody");
  res.rows.forEach((row) => {
    const tr = el("tr");
    const nh = el("div", "calc-stat-head"); nh.appendChild(el("span", "", row.name));
    if (res.talent && row.talentBoost) nh.appendChild(el("span", "calc-heal-tag", "天赋 +10%"));
    const tdN = el("td"); tdN.appendChild(nh);
    const uq = new Set(row.hits);
    const ht = uq.size === 1 ? fmtInt(row.hits[0]) : row.hits.length <= 3 ? row.hits.map(fmtInt).join(" / ") : `首 ${fmtInt(row.hits[0])} · 续 ${fmtInt(row.hits[1])}`;
    tr.append(tdN, el("td", "", row.timing), el("td", "is-num tabular-nums", ht), el("td", "is-num tabular-nums is-strong", fmtInt(row.total)));
    tb.appendChild(tr);
  });
  tbl.append(th, tb);
  const sw = el("div", "calc-table-wrap calc-heal-table-wrap"); sw.appendChild(tbl);
  skCard.append(skHead, sw, el("p", "calc-drift-note", "说明：按单体、无过量治疗估算；空想姿态自疗仅在自身受控期间触发。"));

  frag.append(sCard, skCard, renderHealPkCard(app, panel), renderHealAB(app, panel, isConvert));
  return frag;
}

export function renderHealResultColumn(app) {
  const { data, state, dom, ui } = app;
  const panel = state.myHeal || {};
  const isConvert = state.healOptions?.convert !== false;
  const res = evalHeal(panel, { convert: isConvert, talent: Boolean(state.healOptions?.talent) });
  const healCtx = { side: "heal", mode: "heal", maxHp: 0 };
  const hasCore = isConvert ? num(panel.atk, 0) > 0 || num(panel.baseHealEnh, 0) > 0 || res.enhanced > 0 : num(panel.atk, 0) > 0 || num(panel.directHealEnh, 0) > 0;
  if (!hasCore) {
    const empty = el("div", "calc-empty");
    empty.append(el("h2", "calc-empty__title", "先填上观众治疗面板属性"), el("p", "calc-empty__desc", "填入攻击与基础/最终治疗增强即可实时计算 6 项治疗技能与词条换算，也可导入示例试算。"));
    if (data.healSample && !ui.isPreviewBannerVisible) empty.appendChild(mkBtn("calc-action-btn calc-action-btn--accent calc-empty__btn", "载入观众示例", () => { state.myHeal = clone(data.healSample); clearSampleFlags(app); app.persist(); app.renderInputColumn(); app.renderResultColumn(); }));
    dom.resultCol.appendChild(empty);
    app.updateMobileBar(null, healCtx, false);
    return;
  }

  const strip = el("div", "calc-kpi-strip");
  const modParts = ["含空想姿态 ×1.20"];
  if (num(panel.healAmp, 0)) modParts.push(`增幅 ${num(panel.healAmp) > 0 ? "+" : ""}${fmtNum(num(panel.healAmp), 1)}%`);
  if (num(panel.targetRecvMod, 0)) modParts.push(`受疗 ${num(panel.targetRecvMod) > 0 ? "+" : ""}${fmtNum(num(panel.targetRecvMod), 1)}%`);
  if (num(panel.sceneHealMod, 0)) modParts.push(`场景 ${num(panel.sceneHealMod) > 0 ? "+" : ""}${fmtNum(num(panel.sceneHealMod), 1)}%`);
  const mkKpi = (lbl, val, sub, pri) => { const k = el("div", pri ? "calc-kpi calc-kpi--primary" : "calc-kpi"); k.append(el("span", "calc-kpi__label", lbl), el("span", "calc-kpi__value tabular-nums", val), el("span", "calc-kpi__sub tabular-nums", sub)); return k; };
  strip.append(
    mkKpi("最终治疗增强", fmtNum(res.enhanced, 1), !isConvert ? "直填面板模式（不二次换算）" : res.activeMethod === "scale" ? `百分比生效（高 +${fmtNum(res.scale - res.flat, 1)}）` : res.activeMethod === "flat" ? `固定值生效（高 +${fmtNum(res.flat - res.scale, 1)}）` : "两式当前持平", true),
    mkKpi("单次基准治疗", fmtInt(res.adjusted), modParts.join(" · "), false),
    mkKpi("意识操纵 7 跳总治", fmtInt(res.rows[0].total), `心灵引导单段 ${fmtInt(res.rows[1].total)}`, false),
  );
  dom.resultCol.appendChild(strip);

  const diagList = el("div", "calc-diag-list");
  if (isConvert) {
    diagList.appendChild(makeDiagCard("ok", `固定值 ${fmtNum(res.flat, 1)} vs 百分比 ${fmtNum(res.scale, 1)}（取较高者）`, `转化净增 +${fmtNum(res.convertedGain, 1)}（基础池 ${fmtNum(res.base, 1)} · 等级系数 ${(57.6 * Math.max(1, num(panel.skillLv, 53))).toFixed(0)}）。`));
    if ((panel.critDmg === undefined || panel.critDmg === "" || panel.critDmg === null ? 150 : num(panel.critDmg, 150)) <= 150) diagList.appendChild(makeDiagCard("warn", "爆伤仅超过 150% 的部分参与治疗转化", "当前爆伤未超过 150%，暂无转化贡献。"));
    diagList.appendChild(makeDiagCard("neutral", "非普通词条提示", "怪物压制、途径压制、破甲与最终增伤不可通过普通非凡物质洗出。"));
  } else diagList.appendChild(makeDiagCard("neutral", "直填模式已跳过进攻属性换算", "适合在空想姿态下直接抄游戏面板「最终治疗增强」，避免重复计算。"));
  const diagWrap = el("div", "calc-diag-wrap"); diagWrap.appendChild(diagList);
  dom.resultCol.appendChild(diagWrap);

  const activeTab = ui.healTab === "skills" ? "skills" : "convert";
  const tabBar = el("div", "calc-tabs");
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", "治疗分析视图");
  [{ id: "convert", label: "词条转化与收益" }, { id: "skills", label: "目标反推 · 技能与对比" }].forEach((t) => {
    const on = activeTab === t.id;
    const b = el("button", `calc-tab ${on ? "is-active" : ""}`, t.label);
    b.type = "button"; b.id = `calc-heal-tab-${t.id}`;
    b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "calc-heal-tabpanel");
    b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1;
    b.addEventListener("click", () => { if (!on) { ui.healTab = t.id; app.renderResultColumn(); } });
    tabBar.appendChild(b);
  });
  bindTablistKeys(tabBar);
  const tabPanel = el("div", "calc-tab-panel");
  tabPanel.id = "calc-heal-tabpanel"; tabPanel.setAttribute("role", "tabpanel"); tabPanel.setAttribute("aria-labelledby", `calc-heal-tab-${activeTab}`);
  tabPanel.appendChild(activeTab === "convert" ? renderHealConversionTab(app, res, panel, isConvert) : renderHealSkillsTab(app, res, panel, isConvert));
  dom.resultCol.append(tabBar, tabPanel);
  app.updateMobileBar(res, healCtx, true);
}
