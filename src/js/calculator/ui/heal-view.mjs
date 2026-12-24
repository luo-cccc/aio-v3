/* ==========================================================================
   ui/heal-view.mjs — Spectator Healing Conversion Mode (Input + Output Views)
   Pure DOM builders via el(), zero innerHTML.
   ========================================================================== */

import { num } from "../engine/math.mjs";
import { computeHealConversionRows, evalHeal, solveHealTarget } from "../engine/heal.mjs";
import { NON_ROLLABLE_STAT_NOTES } from "../engine/scaling.mjs";
import {
  HEAL_ADV_CONVERT,
  HEAL_CORE_CONVERT,
  HEAL_CORE_DIRECT,
  HEAL_MOD_FIELDS,
  clone,
} from "../state/schema.mjs";
import { bindTablistKeys, el, fmtInputVal, fmtInt, fmtNum, mkBtn } from "./dom.mjs";
import { renderCarryBannerInto, renderPanelNoticeInto } from "./inputs.mjs";

const XMAT_SATS = Object.freeze([
  Object.freeze({ v: 0.5, label: "50%" }),
  Object.freeze({ v: 0.75, label: "75%" }),
  Object.freeze({ v: 0.875, label: "87.5%" }),
  Object.freeze({ v: 1, label: "100%" }),
]);

const OFFENSE_COPY_KEYS = Object.freeze([
  "atk",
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
  "skillLv",
]);

const REVERSE_SOLVE_SPECS = Object.freeze([
  Object.freeze({ key: "skEnh", label: "技能增强" }),
  Object.freeze({ key: "pd", label: "破防" }),
  Object.freeze({ key: "pen", label: "穿刺" }),
  Object.freeze({ key: "crit", label: "暴击" }),
  Object.freeze({ key: "monsterSpec", label: "怪物专攻" }),
  Object.freeze({ key: "pathAtk", label: "途径专攻" }),
  Object.freeze({ key: "ctrlAcc", label: "控制精准" }),
  Object.freeze({ key: "ctrlEnh", label: "控制增强" }),
  Object.freeze({ key: "ignorePct", label: "忽视防御", isPct: true }),
  Object.freeze({ key: "critDmg", label: "暴击伤害", isPct: true }),
  Object.freeze({ key: "deep", label: "伤害加深", isPct: true }),
  Object.freeze({ key: "mainPower", label: "力量 / 智慧" }),
  Object.freeze({ key: "agility", label: "敏捷" }),
  Object.freeze({ key: "will", label: "意志" }),
  Object.freeze({ key: "armorBreak", label: "破甲", nonRollable: true }),
  Object.freeze({ key: "lastDmg", label: "最终增伤", nonRollable: true }),
  Object.freeze({ key: "monsterSup", label: "怪物压制", isPct: true, nonRollable: true }),
  Object.freeze({ key: "pathSup", label: "途径压制", isPct: true, nonRollable: true }),
]);

function makeHealField(def, valueObj, onChange) {
  const wrap = el("label", "calc-field");
  const uid = `calc-heal-field-${def.key}`;
  wrap.htmlFor = uid;
  const labelText = def.unit ? `${def.label} (${def.unit})` : def.label;
  wrap.appendChild(el("span", "calc-field__label", labelText));

  const input = document.createElement("input");
  input.type = "number";
  input.id = uid;
  input.name = `heal_${def.key}`;
  input.className = "calc-input tabular-nums";
  input.inputMode = def.step === "1" ? "numeric" : "decimal";
  const min = def.min !== undefined ? def.min : 0;
  const max = def.max !== undefined ? def.max : 9999999;
  input.min = String(min);
  input.max = String(max);
  input.step = def.step || "any";
  input.value = fmtInputVal(valueObj[def.key]);
  input.placeholder = def.placeholder || (def.key === "critDmg" ? "150" : "0");

  input.addEventListener("input", () => {
    const raw = input.value.trim();
    if (raw === "") {
      onChange(undefined);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    onChange(Math.min(max, Math.max(min, n)));
  });

  wrap.appendChild(input);
  return wrap;
}

function makeSatBar(ui, onSelect) {
  const bar = el("div", "calc-xmat-bar");
  bar.appendChild(el("span", "calc-xmat-bar__label", "词条档位饱和度"));
  const chips = el("div", "calc-xmat-chips");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "非凡物质词条档位");
  XMAT_SATS.forEach((s) => {
    const btn = el("button", `calc-xmat-chip ${Math.abs((ui.xmatSat || 1) - s.v) < 1e-4 ? "is-active" : ""}`, s.label);
    btn.type = "button";
    btn.setAttribute("aria-pressed", Math.abs((ui.xmatSat || 1) - s.v) < 1e-4 ? "true" : "false");
    btn.addEventListener("click", () => {
      if (Math.abs((ui.xmatSat || 1) - s.v) < 1e-4) return;
      ui.xmatSat = s.v;
      onSelect();
    });
    chips.appendChild(btn);
  });
  bar.appendChild(chips);
  return bar;
}

function stripCarryKey(state, k) {
  const m = state.importMeta?.myHeal;
  if (!m || !Array.isArray(m.carryKeys)) return false;
  const idx = m.carryKeys.indexOf(k);
  if (idx < 0) return false;
  m.carryKeys.splice(idx, 1);
  if (m.carryKeys.length === 0) m.reviewed = true;
  return true;
}

export function renderHealInputColumn(app) {
  const { data, state, dom, ui } = app;
  if (!state.myHeal || typeof state.myHeal !== "object") state.myHeal = {};
  if (!state.healOptions || typeof state.healOptions !== "object") {
    state.healOptions = { convert: true, talent: false };
  }
  const isConvert = state.healOptions.convert !== false;

  const panel = el("section", "calc-panel");
  panel.id = "calc-input-panel";

  const head = el("div", "calc-panel__head");
  head.appendChild(el("h2", "calc-panel__title", "观众 · 治疗面板"));
  head.appendChild(el("span", "calc-panel__hint", "纯本地计算 · 自动记住面板"));
  panel.appendChild(head);

  const subWrap = el("div", "calc-heal-subswitch");
  const subSwitch = el("div", "calc-mini-switch");
  subSwitch.setAttribute("role", "tablist");
  subSwitch.setAttribute("aria-label", "治疗计算口径");
  [
    { id: "convert", convert: true, label: "进攻属性换算" },
    { id: "direct", convert: false, label: "直填治疗增强" },
  ].forEach((m) => {
    const active = isConvert === m.convert;
    const btn = el("button", `calc-mini-btn ${active ? "is-active" : ""}`, m.label);
    btn.type = "button";
    btn.id = `calc-heal-mode-${m.id}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", active ? "true" : "false");
    btn.tabIndex = active ? 0 : -1;
    btn.addEventListener("click", () => {
      if (isConvert === m.convert) return;
      state.healOptions.convert = m.convert;
      ui.panelNotice = null;
      app.persist();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    subSwitch.appendChild(btn);
  });
  bindTablistKeys(subSwitch);
  subWrap.append(
    subSwitch,
    el(
      "p",
      "calc-heal-subdesc",
      isConvert
        ? "选装 / 洗词条口径：自动比较固定值与百分比两套公式并取较高者。"
        : "空想姿态直填口径：直接填写面板「最终治疗增强」，不叠加进攻属性换算。",
    ),
  );
  panel.appendChild(subWrap);

  const bar = el("div", "calc-panel-bar");
  const previewHint = "预览分享面板中，点顶部「存成我的面板」或「退出」后可导入";
  const importBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "导入面板");
  importBtn.type = "button";
  if (ui.isPreviewBannerVisible) {
    importBtn.disabled = true;
    importBtn.title = previewHint;
    importBtn.setAttribute("aria-describedby", "calc-import-preview-hint");
  }
  importBtn.addEventListener("click", () => {
    if (ui.isPreviewBannerVisible) return;
    app.openImportDialog({ targetKey: "myHeal", tab: "paste", triggerEl: importBtn });
  });

  const bringOffBtn = mkBtn("calc-action-btn calc-action-btn--sm", "从我的进攻面板带入", () => {
    const src = state.myOffense || {};
    const valid = OFFENSE_COPY_KEYS.filter((k) => src[k] !== undefined && src[k] !== "" && Number.isFinite(Number(src[k])));
    if (!valid.length) {
      ui.panelNotice = { tone: "warn", text: "我的进攻面板为空，请先去 PVE/PVP 填写或导入后再带入。" };
      renderPanelNoticeInto(app, dom.panelNoticeSlot, "myHeal");
      return;
    }
    ui.importUndoByTarget.myHeal = {
      prevPanel: clone(state.myHeal),
      prevImportMeta: state.importMeta?.myHeal ? clone(state.importMeta.myHeal) : null,
    };
    valid.forEach((k) => {
      state.myHeal[k] = Number(src[k]);
    });
    ui.panelNotice = {
      tone: "ok",
      text: `已从进攻面板带入 ${valid.length} 项属性（已保留基础治疗增强与治疗增幅）。`,
      undoTargetKey: "myHeal",
    };
    app.persist();
    app.renderInputColumn();
    app.renderResultColumn();
  });

  const sampleBtn = mkBtn("calc-action-btn calc-action-btn--sm", "载入观众示例", () => {
    if (!data.healSample) return;
    ui.importUndoByTarget.myHeal = {
      prevPanel: clone(state.myHeal),
      prevImportMeta: state.importMeta?.myHeal ? clone(state.importMeta.myHeal) : null,
    };
    state.myHeal = clone(data.healSample);
    state.importMeta.myHeal = null;
    ui.panelNotice = { tone: "ok", text: "已载入观众治疗示例面板。", undoTargetKey: "myHeal" };
    app.persist();
    app.renderInputColumn();
    app.renderResultColumn();
  });

  const clearBtn = mkBtn("calc-action-btn calc-action-btn--sm", "清空", () => {
    ui.importUndoByTarget.myHeal = {
      prevPanel: clone(state.myHeal),
      prevImportMeta: state.importMeta?.myHeal ? clone(state.importMeta.myHeal) : null,
    };
    state.myHeal = {};
    state.importMeta.myHeal = null;
    ui.panelNotice = { tone: "ok", text: "已清空观众治疗面板。", undoTargetKey: "myHeal" };
    app.persist();
    app.renderInputColumn();
    app.renderResultColumn();
  });

  bar.append(importBtn, bringOffBtn, sampleBtn, clearBtn);
  panel.appendChild(bar);

  if (ui.isPreviewBannerVisible) {
    const pHint = el("p", "calc-import-preview-hint", previewHint);
    pHint.id = "calc-import-preview-hint";
    panel.appendChild(pHint);
  }

  const carrySlot = el("div", "calc-import-carry-slot");
  dom.carryBannerSlot = carrySlot;
  renderCarryBannerInto(app, carrySlot, "myHeal");
  panel.appendChild(carrySlot);

  const noticeSlot = el("div", "calc-panel-notice-slot");
  dom.panelNoticeSlot = noticeSlot;
  renderPanelNoticeInto(app, noticeSlot, "myHeal");
  panel.appendChild(noticeSlot);

  const applyChange = (key, val) => {
    if (ui.isSampleBannerVisible) {
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      app.renderBanners();
    } else if (ui.isUsingDefaultOffenseSample) {
      ui.isUsingDefaultOffenseSample = false;
    }
    if (val === undefined) delete state.myHeal[key];
    else state.myHeal[key] = val;
    if (stripCarryKey(state, key) && dom.carryBannerSlot) {
      renderCarryBannerInto(app, dom.carryBannerSlot, "myHeal");
    }
    app.persist();
    app.renderResultColumn();
  };

  const coreGrid = el("div", "calc-fields-grid");
  const coreDefs = isConvert ? HEAL_CORE_CONVERT : HEAL_CORE_DIRECT;
  coreDefs.forEach((def) => {
    coreGrid.appendChild(makeHealField(def, state.myHeal, (val) => applyChange(def.key, val)));
  });
  panel.appendChild(coreGrid);

  if (isConvert) {
    const filledAdv = HEAL_ADV_CONVERT.filter((d) => state.myHeal[d.key] !== undefined).length;
    const advDetails = el("details", "calc-details calc-details--sub");
    advDetails.open = Boolean(ui.advOpen);
    advDetails.addEventListener("toggle", () => {
      ui.advOpen = advDetails.open;
    });
    const advSummary = el(
      "summary",
      "calc-details__summary",
      `更多转化属性（已填 ${filledAdv} / ${HEAL_ADV_CONVERT.length}）`,
    );
    const advGrid = el("div", "calc-fields-grid calc-fields-grid--tight");
    HEAL_ADV_CONVERT.forEach((def) => {
      advGrid.appendChild(
        makeHealField(def, state.myHeal, (val) => {
          applyChange(def.key, val);
          const cnt = HEAL_ADV_CONVERT.filter((d) => state.myHeal[d.key] !== undefined).length;
          advSummary.textContent = `更多转化属性（已填 ${cnt} / ${HEAL_ADV_CONVERT.length}）`;
        }),
      );
    });
    advDetails.append(advSummary, advGrid);
    panel.appendChild(advDetails);
  }

  panel.appendChild(el("div", "calc-heal-section-title", "治疗修正系数"));
  const modGrid = el("div", "calc-fields-grid");
  HEAL_MOD_FIELDS.forEach((def) => {
    modGrid.appendChild(makeHealField(def, state.myHeal, (val) => applyChange(def.key, val)));
  });
  panel.appendChild(modGrid);

  const talentLabel = el("label", "calc-heal-check");
  const talentCb = document.createElement("input");
  talentCb.type = "checkbox";
  talentCb.id = "calc-heal-talent";
  talentCb.name = "healTalent";
  talentCb.checked = Boolean(state.healOptions.talent);
  talentCb.addEventListener("change", () => {
    state.healOptions.talent = talentCb.checked;
    app.persist();
    app.renderResultColumn();
  });
  talentLabel.htmlFor = talentCb.id;
  talentLabel.append(talentCb, el("span", "", "疗愈天赋 +10%（意识操纵 / 心理治疗）"));
  panel.appendChild(talentLabel);

  dom.inputCol.appendChild(panel);
}

function makeDiagCard(tone, title, detail) {
  const row = el("div", `calc-diag calc-diag--${tone}`);
  const dot = el("span", "calc-diag__dot");
  dot.setAttribute("aria-hidden", "true");
  const copy = el("div", "calc-diag__copy");
  copy.append(el("span", "calc-diag__title", title), el("span", "calc-diag__detail", detail));
  row.append(dot, copy);
  return row;
}

function renderHealConversionTab(app, res, panel, isConvert) {
  const { data, state, ui } = app;
  const view = ui.healXmatView === "xmat" ? "xmat" : "unit";
  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head calc-block__head--row");
  const titleWrap = el("div", "calc-sim-title-wrap");
  titleWrap.append(
    el("h3", "calc-block__title", "词条转化与收益"),
    el(
      "span",
      "calc-block__sub",
      view === "xmat"
        ? "按单条非凡物质词条档位横评实际治疗增强与基准治疗提升（已排除非普通词条）"
        : "展示固定折算增量与取 max(固定值, 百分比) 后的实际最终增强增量",
    ),
  );
  const sw = el("div", "calc-mini-switch");
  [
    { id: "unit", label: "标准单位（+100 / +1%）" },
    { id: "xmat", label: "单条非凡物质词条" },
  ].forEach((m) => {
    const b = el("button", `calc-mini-btn ${view === m.id ? "is-active" : ""}`, m.label);
    b.type = "button";
    b.addEventListener("click", () => {
      if (view === m.id) return;
      ui.healXmatView = m.id;
      app.renderResultColumn();
    });
    sw.appendChild(b);
  });
  head.append(titleWrap, sw);
  card.appendChild(head);

  if (!isConvert) {
    const notice = el("div", "calc-panel-notice calc-panel-notice--warn");
    notice.appendChild(
      el("span", "", "当前为「直填治疗增强」模式，进攻属性不参与计算；以下按换算模型作选装参考。"),
    );
    notice.appendChild(
      mkBtn("calc-link-btn", "切到换算模式", () => {
        state.healOptions.convert = true;
        app.persist();
        app.renderInputColumn();
        app.renderResultColumn();
      }),
    );
    card.appendChild(notice);
  }

  if (view === "xmat") {
    card.appendChild(makeSatBar(ui, () => app.renderResultColumn()));
  }

  const { unitRows, xmatRows } = computeHealConversionRows(panel, {
    saturation: ui.xmatSat || 1,
    xmatAffixes: data.xmatAffixes || null,
    talent: Boolean(state.healOptions?.talent),
  });
  const rows = view === "xmat" ? xmatRows : unitRows;

  const wrap = el("div", "calc-table-wrap calc-heal-table-wrap");
  const table = el("table", "calc-table");
  const thead = el("thead");
  const hr = el("tr");
  [
    { text: view === "xmat" ? "词条（单条数值）" : "属性（标准单位）", cls: "" },
    { text: "固定折算增量", cls: "is-num" },
    { text: "实际最终增量", cls: "is-num" },
    { text: "基准治疗提升", cls: "is-num" },
  ].forEach((c) => hr.appendChild(el("th", c.cls, c.text)));
  thead.appendChild(hr);

  const tbody = el("tbody");
  const baseCore = Math.max(
    1e-6,
    isConvert ? res.core : evalHeal(panel, { convert: true, talent: Boolean(state.healOptions?.talent) }).core,
  );
  rows.forEach((r) => {
    const tr = el("tr");
    const tdName = el("td");
    const cell = el("div", "calc-stat-cell");
    const sHead = el("div", "calc-stat-head");
    const tagTxt =
      view === "xmat"
        ? r.rawAmount && Math.abs(r.rawAmount - r.amount) > 0.5
          ? `+${r.amount.toFixed(1)}（词条 +${fmtInt(r.rawAmount)}）`
          : `+${fmtInt(r.amount)}`
        : r.unitLabel;
    sHead.append(el("span", "", `${r.label} ${tagTxt}`));
    if (r.nonRollable) {
      sHead.appendChild(el("span", "calc-stage-tag calc-stage-tag--muted", "非普通词条"));
    } else if (r.isMainStat) {
      sHead.appendChild(el("span", "calc-stage-tag calc-stage-tag--muted", "主属性折算"));
    }
    cell.appendChild(sHead);
    if (r.nonRollable) {
      cell.appendChild(
        el(
          "span",
          "calc-stat-sub",
          r.note || NON_ROLLABLE_STAT_NOTES[r.statKey] || "来源：历史研究 / 套装 / 后期神话词条，不可普通洗出。",
        ),
      );
    } else if (r.note) {
      cell.appendChild(el("span", "calc-stat-sub", r.note));
    }
    tdName.appendChild(cell);

    const tdFlat = el("td", "is-num tabular-nums", `+${fmtNum(r.flatGain, 2)}`);
    const tdActual = el("td", `is-num tabular-nums ${r.actualGain > 0 ? "is-ok" : "is-muted"}`, `+${fmtNum(r.actualGain, 2)}`);
    if (r.methodChanged) {
      tdActual.appendChild(el("span", "calc-unit-sub", "触发公式切换"));
    }
    // Treatment baseline boost accounts for core = 0.06*atk + enhanced + 57.6*skillLv
    const healLiftPct = (r.actualGain / baseCore) * 100;
    const tdPct = el(
      "td",
      `is-num tabular-nums ${healLiftPct > 0 ? "is-strong" : "is-muted"}`,
      `+${healLiftPct.toFixed(2)}%`,
    );
    tr.append(tdName, tdFlat, tdActual, tdPct);
    tbody.appendChild(tr);
  });

  table.append(thead, tbody);
  wrap.appendChild(table);
  card.appendChild(wrap);
  card.appendChild(
    el(
      "p",
      "calc-drift-note",
      "说明：怪物压制、途径压制、破甲与最终增伤不在普通非凡物质词条池内；实际收益均按 max(固定值公式, 百分比公式) 差值计算。",
    ),
  );
  return card;
}

function renderHealSkillsTab(app, res, panel, isConvert) {
  const { state, ui } = app;
  const frag = document.createDocumentFragment();

  const solverCard = el("div", "calc-block");
  const sHead = el("div", "calc-block__head");
  sHead.append(
    el("h3", "calc-block__title", "目标反推（还差多少词条）"),
    el("span", "calc-block__sub", "输入想额外增加的「最终治疗增强」，自动按当前面板反推各属性精确需求量"),
  );
  solverCard.appendChild(sHead);

  const goalRow = el("div", "calc-heal-goal-row");
  const gLbl = el("label", "calc-inline-select__label", "想多增加治疗增强");
  const gIn = document.createElement("input");
  gIn.type = "number";
  gIn.id = "calc-heal-goal";
  gIn.name = "healGoal";
  gIn.className = "calc-input calc-heal-goal-row__input tabular-nums";
  gIn.min = "1";
  gIn.max = "99999";
  gIn.step = "any";
  gIn.value = String(num(ui.healGoal, 100));
  gLbl.htmlFor = gIn.id;

  const listWrap = el("div", "calc-table-wrap");
  const renderSolveRows = () => {
    listWrap.replaceChildren();
    const goal = Math.max(0, num(ui.healGoal, 100));
    if (goal <= 0) {
      listWrap.appendChild(el("p", "calc-drift-note", "请输入大于 0 的目标增量。"));
      return;
    }
    const items = REVERSE_SOLVE_SPECS.map((spec) => {
      const need = solveHealTarget(panel, spec.key, goal, {
        convert: true,
        talent: Boolean(state.healOptions?.talent),
      });
      return { ...spec, need };
    });
    items.sort((a, b) => {
      const aOk = a.need !== null;
      const bOk = b.need !== null;
      if (aOk !== bOk) return aOk ? -1 : 1;
      if (Boolean(a.nonRollable) !== Boolean(b.nonRollable)) return a.nonRollable ? 1 : -1;
      if (!aOk) return 0;
      return a.need - b.need;
    });

    const t = el("table", "calc-table calc-table--compact");
    const th = el("thead");
    const htr = el("tr");
    htr.append(el("th", "", "属性"), el("th", "is-num", `增加 +${fmtNum(goal, 1)} 需补`));
    th.appendChild(htr);
    const tb = el("tbody");
    items.forEach((it) => {
      const tr = el("tr");
      const nameTd = el("td");
      const sHead2 = el("div", "calc-stat-head");
      sHead2.appendChild(el("span", "", it.label));
      if (it.nonRollable) {
        sHead2.appendChild(el("span", "calc-stage-tag calc-stage-tag--muted", "非普通词条"));
      }
      nameTd.appendChild(sHead2);
      const valTd = el("td", "is-num tabular-nums");
      if (it.need === null) {
        valTd.textContent = "不可达（已逼近上限）";
        valTd.classList.add("is-muted");
      } else {
        valTd.textContent = it.isPct
          ? `+${it.need.toFixed(2)}%`
          : `+${Math.round(it.need).toLocaleString("zh-CN")} 点`;
        valTd.classList.add(it.nonRollable ? "is-warn" : "is-ok");
      }
      tr.append(nameTd, valTd);
      tb.appendChild(tr);
    });
    t.append(th, tb);
    listWrap.appendChild(t);
  };

  gIn.addEventListener("input", () => {
    const n = Number(gIn.value);
    ui.healGoal = Number.isFinite(n) && n >= 0 ? n : 0;
    renderSolveRows();
  });

  goalRow.append(gLbl, gIn, el("span", "calc-import-hint", isConvert ? "整数项按 1 点、百分比项按 0.01% 精度反推" : "当前直填模式，以下按换算模型估算"));
  solverCard.append(goalRow, listWrap);
  renderSolveRows();
  frag.appendChild(solverCard);

  const skillCard = el("div", "calc-block");
  const skHead = el("div", "calc-block__head");
  skHead.append(
    el("h3", "calc-block__title", "观众 6 项核心治疗技能估算"),
    el("span", "calc-block__sub", `按当前单次基准治疗 ${fmtInt(res.adjusted)} 估算各技能单跳与总治疗量`),
  );
  skillCard.appendChild(skHead);

  const skWrap = el("div", "calc-table-wrap calc-heal-table-wrap");
  const skTable = el("table", "calc-table");
  const skTh = el("thead");
  const skHr = el("tr");
  [
    { text: "技能", cls: "" },
    { text: "机制 / 跳数", cls: "" },
    { text: "单跳", cls: "is-num" },
    { text: "总治疗量", cls: "is-num" },
  ].forEach((c) => skHr.appendChild(el("th", c.cls, c.text)));
  skTh.appendChild(skHr);

  const skTb = el("tbody");
  res.rows.forEach((row) => {
    const tr = el("tr");
    const tdName = el("td");
    const nHead = el("div", "calc-stat-head");
    nHead.appendChild(el("span", "", row.name));
    if (res.talent && row.talentBoost) {
      nHead.appendChild(el("span", "calc-heal-tag", "天赋 +10%"));
    }
    tdName.appendChild(nHead);

    const uniqueHits = new Set(row.hits);
    const hitText =
      uniqueHits.size === 1
        ? fmtInt(row.hits[0])
        : row.hits.length <= 3
          ? row.hits.map((h) => fmtInt(h)).join(" / ")
          : `首 ${fmtInt(row.hits[0])} · 续 ${fmtInt(row.hits[1])}`;

    tr.append(
      tdName,
      el("td", "", row.timing),
      el("td", "is-num tabular-nums", hitText),
      el("td", "is-num tabular-nums is-strong", fmtInt(row.total)),
    );
    skTb.appendChild(tr);
  });
  skTable.append(skTh, skTb);
  skWrap.appendChild(skTable);
  skillCard.appendChild(skWrap);
  skillCard.appendChild(
    el(
      "p",
      "calc-drift-note",
      "说明：按单体、无过量治疗估算；空想姿态自疗仅在自身受控期间触发。",
    ),
  );
  frag.appendChild(skillCard);

  return frag;
}

export function renderHealResultColumn(app) {
  const { data, state, dom, ui } = app;
  const panel = state.myHeal || {};
  const isConvert = state.healOptions?.convert !== false;
  const talent = Boolean(state.healOptions?.talent);
  const healCtx = { side: "heal", mode: "heal", maxHp: 0 };

  const res = evalHeal(panel, { convert: isConvert, talent });
  const hasCore = isConvert
    ? num(panel.atk, 0) > 0 || num(panel.baseHealEnh, 0) > 0 || res.enhanced > 0
    : num(panel.atk, 0) > 0 || num(panel.directHealEnh, 0) > 0;
  if (!hasCore) {
    const empty = el("div", "calc-empty");
    empty.appendChild(el("h2", "calc-empty__title", "先填上观众治疗面板属性"));
    empty.appendChild(
      el(
        "p",
        "calc-empty__desc",
        "填入攻击与基础/最终治疗增强即可实时计算 6 项治疗技能与词条换算，也可点下方按钮或左侧导入示例试算。",
      ),
    );
    if (data.healSample) {
      const btn = mkBtn("calc-action-btn calc-action-btn--accent calc-empty__btn", "载入观众示例", () => {
        state.myHeal = clone(data.healSample);
        app.persist();
        app.renderInputColumn();
        app.renderResultColumn();
      });
      empty.appendChild(btn);
    }
    dom.resultCol.appendChild(empty);
    app.updateMobileBar(null, healCtx, false);
    return;
  }

  const strip = el("div", "calc-kpi-strip");
  const primarySub = !isConvert
    ? "直填面板模式（不二次换算）"
    : res.activeMethod === "scale"
      ? `百分比公式生效（高于固定值 +${fmtNum(res.scale - res.flat, 1)}）`
      : res.activeMethod === "flat"
        ? `固定值公式生效（高于百分比 +${fmtNum(res.flat - res.scale, 1)}）`
        : "固定值与百分比公式当前持平";

  const k1 = el("div", "calc-kpi calc-kpi--primary");
  k1.append(
    el("span", "calc-kpi__label", "最终治疗增强"),
    el("span", "calc-kpi__value tabular-nums", fmtNum(res.enhanced, 1)),
    el("span", "calc-kpi__sub", primarySub),
  );

  const modParts = ["含空想姿态 ×1.20"];
  if (num(panel.healAmp, 0) !== 0) modParts.push(`增幅 ${num(panel.healAmp) > 0 ? "+" : ""}${fmtNum(num(panel.healAmp), 1)}%`);
  if (num(panel.targetRecvMod, 0) !== 0) modParts.push(`受疗 ${num(panel.targetRecvMod) > 0 ? "+" : ""}${fmtNum(num(panel.targetRecvMod), 1)}%`);
  if (num(panel.sceneHealMod, 0) !== 0) modParts.push(`场景 ${num(panel.sceneHealMod) > 0 ? "+" : ""}${fmtNum(num(panel.sceneHealMod), 1)}%`);

  const k2 = el("div", "calc-kpi");
  k2.append(
    el("span", "calc-kpi__label", "单次基准治疗"),
    el("span", "calc-kpi__value tabular-nums", fmtInt(res.adjusted)),
    el("span", "calc-kpi__sub", modParts.join(" · ")),
  );

  const k3 = el("div", "calc-kpi");
  k3.append(
    el("span", "calc-kpi__label", "意识操纵 7 跳总治"),
    el("span", "calc-kpi__value tabular-nums", fmtInt(res.rows[0].total)),
    el("span", "calc-kpi__sub tabular-nums", `心灵引导单段 ${fmtInt(res.rows[1].total)}`),
  );
  strip.append(k1, k2, k3);
  dom.resultCol.appendChild(strip);

  const diagWrap = el("div", "calc-diag-wrap");
  const diagList = el("div", "calc-diag-list");
  if (isConvert) {
    diagList.appendChild(
      makeDiagCard(
        "ok",
        `固定值 ${fmtNum(res.flat, 1)} vs 百分比 ${fmtNum(res.scale, 1)}（当前取较高者）`,
        `转化净增 +${fmtNum(res.convertedGain, 1)}（基础池 ${fmtNum(res.base, 1)} · 技能等级系数 ${(57.6 * Math.max(1, num(panel.skillLv, 53))).toFixed(0)}）。`,
      ),
    );
    const critVal =
      panel.critDmg === undefined || panel.critDmg === "" || panel.critDmg === null
        ? 150
        : num(panel.critDmg, 150);
    if (critVal <= 150) {
      diagList.appendChild(
        makeDiagCard("warn", "爆伤仅超过 150% 的部分参与治疗转化", "当前爆伤未超过 150%，爆伤对最终治疗增强暂无转化贡献。"),
      );
    }
    diagList.appendChild(
      makeDiagCard(
        "neutral",
        "非普通词条提示",
        "怪物压制、途径压制、破甲与最终增伤不可通过普通非凡物质洗出；来源为人脉「历史研究」、套装或后期神话词条。",
      ),
    );
  } else {
    diagList.appendChild(
      makeDiagCard(
        "neutral",
        "直填模式已跳过进攻属性换算",
        "适合在空想姿态下直接抄游戏面板「最终治疗增强」，避免将已转化数值重复计算。",
      ),
    );
  }
  diagWrap.appendChild(diagList);
  dom.resultCol.appendChild(diagWrap);

  const activeTab = ui.healTab === "skills" ? "skills" : "convert";
  const tabBar = el("div", "calc-tabs");
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", "治疗分析视图");
  [
    { id: "convert", label: "词条转化与收益" },
    { id: "skills", label: "目标反推与技能估算" },
  ].forEach((t) => {
    const b = el("button", `calc-tab ${activeTab === t.id ? "is-active" : ""}`, t.label);
    b.type = "button";
    b.id = `calc-heal-tab-${t.id}`;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", "calc-heal-tabpanel");
    b.setAttribute("aria-selected", activeTab === t.id ? "true" : "false");
    b.tabIndex = activeTab === t.id ? 0 : -1;
    b.addEventListener("click", () => {
      if (ui.healTab === t.id) return;
      ui.healTab = t.id;
      app.renderResultColumn();
    });
    tabBar.appendChild(b);
  });
  bindTablistKeys(tabBar);
  dom.resultCol.appendChild(tabBar);

  const tabPanel = el("div", "calc-tab-panel");
  tabPanel.id = "calc-heal-tabpanel";
  tabPanel.setAttribute("role", "tabpanel");
  tabPanel.setAttribute("aria-labelledby", `calc-heal-tab-${activeTab}`);
  if (activeTab === "convert") {
    tabPanel.appendChild(renderHealConversionTab(app, res, panel, isConvert));
  } else {
    tabPanel.appendChild(renderHealSkillsTab(app, res, panel, isConvert));
  }
  dom.resultCol.appendChild(tabPanel);

  app.updateMobileBar(res, healCtx, true);
}
