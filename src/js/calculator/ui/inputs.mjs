/* ui/inputs.mjs — Left Input Column, Library Drawer, Carry Banner & Undo. */

import { num } from "../engine/math.mjs";
import {
  ALL_DEFENSE_KEYS,
  ALL_OFFENSE_KEYS,
  COMPARE_MODES,
  DEFENSE_ADVANCED,
  DEFENSE_CORE,
  FIELD_LABELS,
  FIELD_MAX,
  MODE_LABELS,
  OFFENSE_CORE,
  OPP_ATK_ADV,
  OPP_ATK_CORE,
  OPP_ATK_KEYS,
  OPP_DEF_ADV,
  OPP_DEF_CORE,
  OPP_DEF_KEYS,
  PVE_ADVANCED,
  PVP_OFFENSE_ADVANCED,
  clone,
  relevantKeysForMode,
  sanitizeMap,
} from "../state/schema.mjs";
import {
  MAX_LIBRARY_ITEMS,
  findDefPreset,
  findOffPreset,
  getDefaultDefPresetId,
  getDefaultOffPresetId,
  resolveOpponentAtk,
  resolveOpponentDef,
} from "../state/store.mjs";
import { importTeammateAsOpponent } from "../state/codec.mjs";
import { bindTablistKeys, el, fmtInputVal, fmtNum, mkBtn } from "./dom.mjs";

export function renderCarryBannerInto(app, slotEl, slotName) {
  if (!slotEl) return;
  const { state, ui } = app;
  slotEl.replaceChildren();
  const meta = state.importMeta?.[slotName];
  if (!meta || meta.reviewed) return;
  const isOppSlot = slotName === "oppDef" || slotName === "oppAtk";
  const relKeys =
    slotName === "oppDef"
      ? OPP_DEF_KEYS
      : slotName === "oppAtk"
        ? OPP_ATK_KEYS
        : relevantKeysForMode(state.mode, {
            healDirect: state.mode === "heal" && state.healOptions?.convert === false,
          });
  const visibleCarry = meta.carryKeys.filter((k) => relKeys.includes(k));
  const crossSkipped =
    !isOppSlot && meta.importMode !== state.mode ? meta.skippedKeys.filter((k) => relKeys.includes(k)) : [];
  if (visibleCarry.length === 0 && crossSkipped.length === 0) return;

  const box = el("div", "calc-import-carry");
  const parts = [];
  if (visibleCarry.length > 0) {
    parts.push(
      isOppSlot
        ? `以下对手项未在导入中找到，沿用当前模板或旧值：${visibleCarry.map((k) => FIELD_LABELS[k] || k).join("、")}`
        : `以下项未在导入中找到，沿用旧值：${visibleCarry.map((k) => FIELD_LABELS[k] || k).join("、")}`,
    );
  }
  if (crossSkipped.length > 0) {
    parts.push(
      `上次在 ${MODE_LABELS[meta.importMode] || meta.importMode} 导入时未更新：${crossSkipped.map((k) => FIELD_LABELS[k] || k).join("、")}`,
    );
  }
  box.appendChild(el("span", "calc-import-carry__text", parts.join("；")));
  box.appendChild(mkBtn("calc-action-btn calc-action-btn--sm", "已核对", () => {
    if (state.importMeta?.[slotName]) state.importMeta[slotName].reviewed = true;
    app.persist();
    renderCarryBannerInto(app, slotEl, slotName);
    if (ui.activeTab === "ab") app.renderResultColumn();
  }));
  slotEl.appendChild(box);
}

export function applyUndoImport(app, targetKey) {
  const { data, state, ui } = app;
  const undo = ui.importUndoByTarget[targetKey];
  if (!undo) return;
  ui.importUndoByTarget[targetKey] = null;

  if (targetKey === "myOffense" || targetKey === "myDefense") {
    state[targetKey] = clone(undo.prevPanel || {});
    state.importMeta[targetKey] = undo.prevImportMeta ? clone(undo.prevImportMeta) : null;
    if (targetKey === "myOffense" && undo.prevPathway) {
      state.myPathway = undo.prevPathway;
    }
    if (undo.mirroredDivinityChanged) {
      const otherKey = targetKey === "myOffense" ? "myDefense" : "myOffense";
      if (undo.hadMirroredDivinity) state[otherKey].divinity = undo.prevMirroredDivinity;
      else delete state[otherKey].divinity;
      if (Object.prototype.hasOwnProperty.call(undo, "prevOtherImportMeta")) {
        state.importMeta[otherKey] = undo.prevOtherImportMeta ? clone(undo.prevOtherImportMeta) : null;
      }
    }
  } else if (targetKey === "myHeal") {
    state.myHeal = clone(undo.prevPanel || {});
    state.importMeta.myHeal = undo.prevImportMeta ? clone(undo.prevImportMeta) : null;
  } else if (targetKey === "oppDef") {
    state.opponent.defSource = undo.prevSource
      ? clone(undo.prevSource)
      : { kind: "builtin", id: getDefaultOffPresetId(data) };
    state.opponent.customDef = undo.prevCustomDef ? clone(undo.prevCustomDef) : null;
    state.opponent.customDefNote = undo.prevCustomDefNote || "";
    state.opponent.customDefBasedOn = undo.prevCustomDefBasedOn || null;
    if (Object.prototype.hasOwnProperty.call(undo, "prevImportMeta")) {
      state.importMeta.oppDef = undo.prevImportMeta ? clone(undo.prevImportMeta) : null;
    }
  } else if (targetKey === "oppAtk") {
    state.opponent.atkSource = undo.prevSource
      ? clone(undo.prevSource)
      : { kind: "builtin", id: getDefaultDefPresetId(data) };
    state.opponent.customAtk = undo.prevCustomAtk ? clone(undo.prevCustomAtk) : null;
    state.opponent.customAtkNote = undo.prevCustomAtkNote || "";
    state.opponent.customAtkPathwayId = undo.prevCustomAtkPathwayId || "demoness";
    if (undo.prevAtkPathwayId) state.opponent.atkPathwayId = undo.prevAtkPathwayId;
    state.opponent.customAtkBasedOn = undo.prevCustomAtkBasedOn || null;
    if (Object.prototype.hasOwnProperty.call(undo, "prevImportMeta")) {
      state.importMeta.oppAtk = undo.prevImportMeta ? clone(undo.prevImportMeta) : null;
    }
  }
  ui.panelNotice = {
    tone: "ok",
    text: undo.label ? `已撤销「${undo.label}」，面板已恢复。` : "已撤销上次操作，面板属性已恢复。",
  };
  app.persist();
  app.renderToolbar();
  app.renderInputColumn();
  app.renderResultColumn();
}

export function renderPanelNoticeInto(app, slot, targetKey = app.ui.activePanelTargetKey) {
  if (!slot) return;
  const { data, state, dom, ui } = app;
  slot.replaceChildren();
  const makeNoticeBox = (cls, text, undoKey = null) => {
    const box = el("div", cls);
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    box.appendChild(el("span", "", text));
    if (undoKey) {
      const actions = el("span", "calc-panel-notice__actions");
      if (ui.importUndoByTarget[undoKey]) {
        actions.appendChild(mkBtn("calc-link-btn", "撤销", () => applyUndoImport(app, undoKey)));
      }
      const closeBtn = mkBtn("calc-notice-close", "×", () => {
        ui.panelNotice = null;
        if (ui.importUndoByTarget[undoKey]) {
          ui.importUndoByTarget[undoKey].noticeDismissed = true;
        }
        if (dom.undoPanelBtn && dom.undoPanelBtn.isConnected) {
          dom.undoPanelBtn.hidden = !ui.importUndoByTarget[undoKey];
        }
        renderPanelNoticeInto(app, slot, targetKey);
      });
      closeBtn.setAttribute("aria-label", "关闭提示");
      actions.appendChild(closeBtn);
      box.appendChild(actions);
    }
    return box;
  };
  if (ui.panelNotice) {
    const undoKey =
      ui.panelNotice.undoTargetKey && ui.importUndoByTarget[ui.panelNotice.undoTargetKey]
        ? ui.panelNotice.undoTargetKey
        : null;
    const box = makeNoticeBox(
      `calc-panel-notice calc-panel-notice--${ui.panelNotice.tone === "ok" ? "ok" : "warn"}`,
      ui.panelNotice.text,
      undoKey,
    );
    if (!undoKey) {
      const closeBtn = mkBtn("calc-notice-close", "×", () => {
        ui.panelNotice = null;
        renderPanelNoticeInto(app, slot, targetKey);
      });
      closeBtn.setAttribute("aria-label", "关闭提示");
      box.appendChild(closeBtn);
    }
    slot.appendChild(box);
    return;
  }

  if (targetKey && ui.importUndoByTarget[targetKey] && !ui.importUndoByTarget[targetKey].noticeDismissed) {
    slot.appendChild(makeNoticeBox("calc-panel-notice", "上次操作可撤销", targetKey));
    return;
  }

  if (state.mode !== "pve" && ui.leftTab === "opponent") {
    const isOff = state.mode === "pvp-offense";
    const resolved = isOff ? resolveOpponentDef(data, state) : resolveOpponentAtk(data, state);
    if (!isOff && num(resolved.stats.atk, 0) <= 0) {
      slot.appendChild(makeNoticeBox("calc-panel-notice calc-panel-notice--warn", "对手攻击当前为 0，仅按技能段计算。"));
    } else if (resolved.kind === "custom") {
      const note = resolved.note;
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

function createFieldInput(app, def, valueObj, onChange, { fallbackValue = undefined, onToggleAvg = null } = {}) {
  const { state, ui } = app;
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
    const uid = `calc-atk-input-${ui.leftTab}-${state.mode}`;
    input.id = uid;
    input.name = def.key;
    const head = el("span", "calc-field__head");
    const lbl = el("label", "calc-field__label", labelText);
    lbl.htmlFor = uid;
    const toolBtn = el("button", `calc-field__tool ${ui.atkAvgOpen ? "is-active" : ""}`, "算均值");
    toolBtn.type = "button";
    toolBtn.setAttribute("aria-expanded", ui.atkAvgOpen ? "true" : "false");
    toolBtn.addEventListener("click", () => onToggleAvg(toolBtn));
    head.append(lbl, toolBtn);
    wrap.append(head, input);
  } else {
    const uid = `calc-field-${def.key}-${ui.leftTab}-${state.mode}`;
    input.id = uid;
    input.name = def.key;
    wrap.htmlFor = uid;
    const head = el("span", "calc-field__label", labelText);
    wrap.append(head, input);
  }

  input.addEventListener("input", () => {
    if (ui.isSampleBannerVisible) {
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      app.renderBanners();
    } else if (ui.isUsingDefaultOffenseSample) {
      ui.isUsingDefaultOffenseSample = false;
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
    const clamped = def.step === "1" ? Math.round(Math.min(max, Math.max(min, n))) : Math.min(max, Math.max(min, n));
    onChange(clamped);
  });

  const syncClampedDom = () => {
    const raw = input.value.trim();
    if (raw === "") return;
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      const fallback = valueObj[def.key] !== undefined ? valueObj[def.key] : fallbackValue;
      input.value = fmtInputVal(fallback);
      return;
    }
    const min = def.min !== undefined ? def.min : 0;
    const max = def.max !== undefined ? def.max : 9999999;
    const clamped = def.step === "1" ? Math.round(Math.min(max, Math.max(min, n))) : Math.min(max, Math.max(min, n));
    if (clamped !== n) {
      input.value = String(clamped);
      onChange(clamped);
    }
  };
  input.addEventListener("change", syncClampedDom);
  input.addEventListener("blur", syncClampedDom);

  if (isAtkTool) return { node: wrap, input };
  return wrap;
}

function makeAtkAvgBar(app, getAtkInput, onApplyAvg) {
  const { ui } = app;
  const bar = el("div", "calc-atk-avg-bar");
  bar.hidden = !ui.atkAvgOpen;
  const row = el("div", "calc-atk-avg-bar__row");
  const minIn = document.createElement("input");
  minIn.type = "number";
  minIn.id = "calc-atk-min";
  minIn.name = "atkMin";
  minIn.className = "calc-input tabular-nums";
  minIn.min = "0";
  minIn.step = "any";
  minIn.placeholder = "最小攻击";
  minIn.setAttribute("aria-label", "最小攻击");
  const maxIn = document.createElement("input");
  maxIn.type = "number";
  maxIn.id = "calc-atk-max";
  maxIn.name = "atkMax";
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
    ui.atkAvgOpen = false;
    bar.hidden = true;
    if (ui.isSampleBannerVisible || ui.isUsingDefaultOffenseSample) {
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      app.renderBanners();
    }
    onApplyAvg(avg);
  });

  row.append(minIn, el("span", "calc-atk-avg-bar__sep", "至"), maxIn, applyBtn);
  bar.append(row, hint);
  return bar;
}

function buildPanelDrawer(app, { isOpp, panelKind, currentStats, currentPathwayId }) {
  const { data, state, dom, ui } = app;
  const drawer = el("div", "calc-inline-drawer");
  const libList = state.library[panelKind];
  const libName = panelKind === "offense" ? "攻击面板库" : "防御面板库";

  if (ui.panelDrawer === "save") {
    const row = el("div", "calc-inline-drawer__row");
    const nameIn = document.createElement("input");
    nameIn.id = "calc-drawer-save-name";
    nameIn.name = "savePanelName";
    nameIn.type = "text";
    nameIn.maxLength = 18;
    nameIn.className = "calc-input calc-inline-drawer__input";
    nameIn.placeholder =
      panelKind === "offense" ? "起个名字，如 GVG 远程套" : "起个名字，如 区一高防战士";
    nameIn.setAttribute("aria-label", "面板方案名称");
    const saveBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "保存");
    saveBtn.type = "button";
    const cancelBtn = el("button", "calc-action-btn calc-action-btn--sm", "取消");
    cancelBtn.type = "button";

    const doSave = () => {
      const name = nameIn.value.trim().slice(0, 18);
      if (!name) {
        ui.panelNotice = { tone: "warn", text: "请先给方案起个名字再保存。" };
        renderPanelNoticeInto(app, dom.panelNoticeSlot);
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
          ui.panelNotice = { tone: "warn", text: `${libName}最多存 ${MAX_LIBRARY_ITEMS} 套，请先删掉一套再存。` };
          renderPanelNoticeInto(app, dom.panelNoticeSlot);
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
      ui.panelDrawer = null;
      ui.panelNotice = { tone: "ok", text: `已存入${libName}：「${name}」。` };
      app.persist();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    };
    saveBtn.addEventListener("click", doSave);
    nameIn.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        doSave();
      }
    });
    cancelBtn.addEventListener("click", () => {
      ui.panelDrawer = null;
      app.renderInputColumn();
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
          ui.panelDrawer = null;
          ui.panelNotice = { tone: "ok", text: `已用当前数值覆盖「${item.name}」。` };
          app.persist();
          app.renderToolbar();
          app.renderInputColumn();
          app.renderResultColumn();
        });
        const delBtn = el("button", "calc-link-btn", "删除");
        delBtn.type = "button";
        delBtn.addEventListener("click", () => {
          const idx = libList.indexOf(item);
          if (idx >= 0) libList.splice(idx, 1);
          if (state.opponent.defSource?.kind === "saved" && state.opponent.defSource.id === item.id) {
            state.opponent.defSource = { kind: "builtin", id: getDefaultOffPresetId(data) };
          }
          if (state.opponent.atkSource?.kind === "saved" && state.opponent.atkSource.id === item.id) {
            state.opponent.atkSource = { kind: "builtin", id: getDefaultDefPresetId(data) };
          }
          COMPARE_MODES.forEach((m) => {
            if (state.compareRef[m] === item.id) state.compareRef[m] = null;
          });
          ui.panelNotice = { tone: "ok", text: `已删除「${item.name}」。` };
          app.persist();
          app.renderToolbar();
          app.renderInputColumn();
          app.renderResultColumn();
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
  urlIn.id = "calc-drawer-import-url";
  urlIn.name = "teammateShareUrl";
  urlIn.type = "text";
  urlIn.className = "calc-input calc-inline-drawer__input";
  urlIn.placeholder = "粘贴队友分享链接（#v2= / #v1=）";
  urlIn.setAttribute("aria-label", "队友分享链接");
  if (ui.prefillShareText) {
    urlIn.value = ui.prefillShareText;
    ui.prefillShareText = "";
  }
  const importBtn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "导入");
  importBtn.type = "button";
  const cancelBtn = el("button", "calc-action-btn calc-action-btn--sm", "取消");
  cancelBtn.type = "button";

  const doImport = () => {
    const expectSide = state.mode === "pvp-offense" ? "defense" : "offense";
    const parsed = importTeammateAsOpponent(data, urlIn.value, expectSide);
    if (!parsed.ok) {
      ui.panelNotice = { tone: "warn", text: parsed.msg };
      renderPanelNoticeInto(app, dom.panelNoticeSlot);
      return;
    }
    const undoKey = expectSide === "defense" ? "oppDef" : "oppAtk";
    if (!ui.isPreviewBannerVisible) {
      if (expectSide === "defense") {
        ui.importUndoByTarget.oppDef = {
          prevSource: clone(state.opponent.defSource),
          prevCustomDef: state.opponent.customDef ? clone(state.opponent.customDef) : null,
          prevCustomDefNote: state.opponent.customDefNote,
          prevCustomDefBasedOn: state.opponent.customDefBasedOn || null,
          prevImportMeta: state.importMeta.oppDef ? clone(state.importMeta.oppDef) : null,
          label: "导入队友链接",
        };
      } else {
        ui.importUndoByTarget.oppAtk = {
          prevSource: clone(state.opponent.atkSource),
          prevCustomAtk: state.opponent.customAtk ? clone(state.opponent.customAtk) : null,
          prevCustomAtkNote: state.opponent.customAtkNote,
          prevCustomAtkPathwayId: state.opponent.customAtkPathwayId,
          prevAtkPathwayId: state.opponent.atkPathwayId,
          prevCustomAtkBasedOn: state.opponent.customAtkBasedOn || null,
          prevImportMeta: state.importMeta.oppAtk ? clone(state.importMeta.oppAtk) : null,
          label: "导入队友链接",
        };
      }
    }
    if (expectSide === "defense") {
      state.opponent.customDef = parsed.stats;
      state.opponent.customDefNote = parsed.note;
      state.opponent.customDefBasedOn = null;
      state.opponent.defSource = { kind: "custom" };
      state.importMeta.oppDef = null;
    } else {
      state.opponent.customAtk = parsed.stats;
      state.opponent.customAtkPathwayId = parsed.pathwayId;
      state.opponent.customAtkNote = parsed.note;
      state.opponent.customAtkBasedOn = null;
      state.opponent.atkSource = { kind: "custom" };
      state.importMeta.oppAtk = null;
    }
    ui.panelDrawer = null;
    ui.panelNotice = {
      tone: "ok",
      text: "已导入队友面板，可直接测算或点「存方案」留存。",
      undoTargetKey: undoKey,
    };
    app.persist();
    app.renderToolbar();
    app.renderInputColumn();
    app.renderResultColumn();
  };
  importBtn.addEventListener("click", doImport);
  urlIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      doImport();
    }
  });
  cancelBtn.addEventListener("click", () => {
    ui.panelDrawer = null;
    app.renderInputColumn();
  });
  row.append(urlIn, importBtn, cancelBtn);
  drawer.appendChild(row);
  return drawer;
}

export function renderInputColumn(app) {
  const { data, state, dom, ui } = app;
  dom.inputCol.replaceChildren();
  dom.oppBadge = null;
  dom.panelNoticeSlot = null;
  dom.resetTplBtn = null;
  dom.undoPanelBtn = null;

  const isPve = state.mode === "pve";
  const isPvpDefMode = state.mode === "pvp-defense";
  if (isPve) ui.leftTab = "mine";
  const isOpp = !isPve && ui.leftTab === "opponent";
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
      if (ui.leftTab === "mine") return;
      ui.leftTab = "mine";
      ui.panelDrawer = null;
      ui.panelNotice = null;
      ui.atkAvgOpen = false;
      app.renderInputColumn();
    });

    const resolvedOpp = isPvpDefMode ? resolveOpponentAtk(data, state) : resolveOpponentDef(data, state);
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
      if (ui.leftTab === "opponent") return;
      ui.leftTab = "opponent";
      ui.panelDrawer = null;
      ui.panelNotice = null;
      ui.atkAvgOpen = false;
      app.renderInputColumn();
    });

    tabs.append(mineBtn, oppBtn);
    bindTablistKeys(tabs);
    panel.appendChild(tabs);
  }

  const resolvedOpp = !isPve
    ? isPvpDefMode
      ? resolveOpponentAtk(data, state)
      : resolveOpponentDef(data, state)
    : null;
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
  ui.activePanelTargetKey = targetKey;
  const previewDisabledHint = "预览分享面板中，点顶部「存成我的面板」或「退出」后可导入";
  const makeImportPanelBtn = () => {
    const btn = el("button", "calc-action-btn calc-action-btn--sm calc-action-btn--accent", "导入面板");
    btn.type = "button";
    if (ui.isPreviewBannerVisible) {
      btn.disabled = true;
      btn.title = previewDisabledHint;
      btn.setAttribute("aria-describedby", "calc-import-preview-hint");
    }
    btn.addEventListener("click", () => {
      if (ui.isPreviewBannerVisible) return;
      app.openImportDialog({ targetKey, tab: "paste", triggerEl: btn });
    });
    return btn;
  };

  const recordMyUndo = (label) => {
    if (ui.isPreviewBannerVisible) return;
    const slotKey = isPvpDefMode ? "myDefense" : "myOffense";
    ui.importUndoByTarget[slotKey] = {
      prevPanel: clone(state[slotKey] || {}),
      prevImportMeta: state.importMeta[slotKey] ? clone(state.importMeta[slotKey]) : null,
      prevPathway: !isPvpDefMode ? state.myPathway : undefined,
      label,
    };
  };

  const recordOppUndo = (label) => {
    if (ui.isPreviewBannerVisible) return;
    if (isPvpDefMode) {
      ui.importUndoByTarget.oppAtk = {
        prevSource: clone(state.opponent.atkSource),
        prevCustomAtk: state.opponent.customAtk ? clone(state.opponent.customAtk) : null,
        prevCustomAtkNote: state.opponent.customAtkNote,
        prevCustomAtkPathwayId: state.opponent.customAtkPathwayId,
        prevAtkPathwayId: state.opponent.atkPathwayId,
        prevCustomAtkBasedOn: state.opponent.customAtkBasedOn || null,
        prevImportMeta: state.importMeta.oppAtk ? clone(state.importMeta.oppAtk) : null,
        label,
      };
    } else {
      ui.importUndoByTarget.oppDef = {
        prevSource: clone(state.opponent.defSource),
        prevCustomDef: state.opponent.customDef ? clone(state.opponent.customDef) : null,
        prevCustomDefNote: state.opponent.customDefNote,
        prevCustomDefBasedOn: state.opponent.customDefBasedOn || null,
        prevImportMeta: state.importMeta.oppDef ? clone(state.importMeta.oppDef) : null,
        label,
      };
    }
  };

  const undoPanelBtn = mkBtn("calc-action-btn calc-action-btn--sm", "撤销", () => {
    applyUndoImport(app, targetKey);
  });
  undoPanelBtn.hidden = !ui.importUndoByTarget[targetKey];
  dom.undoPanelBtn = undoPanelBtn;

  const bar = el("div", "calc-panel-bar");
  if (!isOpp) {
    const loadSel = el("select", "calc-select calc-select--sm");
    loadSel.id = "calc-library-load";
    loadSel.name = "libraryLoad";
    loadSel.setAttribute("aria-label", "载入面板方案");
    const ph = el("option", "", "载入方案 / 示例");
    ph.value = "";
    loadSel.appendChild(ph);

    const gSample = document.createElement("optgroup");
    gSample.label = "内置示例";
    if (isPvpDefMode) {
      const sOpt = el("option", "", "PVP 70(41)级防御示例");
      sOpt.value = "sample-def";
      gSample.appendChild(sOpt);
    } else {
      const pveOpt = el("option", "", "PVE 150级示例");
      pveOpt.value = "sample-pve";
      const pvpOpt = el("option", "", "PVP 70(41)级示例");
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
        recordMyUndo("载入防御示例");
        state.myDefense = clone(data.pvpDefenseSample);
        ui.panelNotice = { tone: "ok", text: "已载入 PVP 70(41)级防御示例。", undoTargetKey: targetKey };
      } else if (v === "sample-pve") {
        recordMyUndo("载入 PVE 示例");
        state.myOffense = clone(data.pveSample);
        ui.panelNotice = { tone: "ok", text: "已载入 PVE 150级示例。", undoTargetKey: targetKey };
      } else if (v === "sample-pvp") {
        recordMyUndo("载入 PVP 示例");
        state.myOffense = clone(data.pvpOffenseSample || data.pveSample);
        ui.panelNotice = { tone: "ok", text: "已载入 PVP 70(41)级示例。", undoTargetKey: targetKey };
      } else if (v.startsWith("saved:")) {
        const item = libList.find((x) => x.id === v.slice(6));
        if (item) {
          recordMyUndo(`载入方案「${item.name}」`);
          if (isPvpDefMode) {
            state.myDefense = clone(item.stats);
          } else {
            state.myOffense = clone(item.stats);
            if (item.pathwayId) state.myPathway = item.pathwayId;
          }
          ui.panelNotice = { tone: "ok", text: `已载入方案：「${item.name}」。`, undoTargetKey: targetKey };
        }
      }
      state.importMeta[isPvpDefMode ? "myDefense" : "myOffense"] = null;
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      app.persist();
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });

    const saveToggle = mkBtn(
      `calc-action-btn calc-action-btn--sm ${ui.panelDrawer === "save" ? "calc-action-btn--accent" : ""}`,
      "存方案",
      () => {
        if (ui.isPreviewBannerVisible) return;
        ui.panelDrawer = ui.panelDrawer === "save" ? null : "save";
        app.renderInputColumn();
      },
    );
    if (ui.isPreviewBannerVisible) {
      saveToggle.disabled = true;
      saveToggle.title = previewDisabledHint;
    }

    const clearBtn = mkBtn("calc-action-btn calc-action-btn--sm", "清空", () => {
      recordMyUndo(isPvpDefMode ? "清空防御面板" : "清空进攻面板");
      if (isPvpDefMode) {
        state.myDefense = {};
        state.importMeta.myDefense = null;
      } else {
        state.myOffense = {};
        state.importMeta.myOffense = null;
      }
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      ui.panelNotice = {
        tone: "ok",
        text: isPvpDefMode ? "已清空我的防御面板。" : "已清空我的进攻面板。",
        undoTargetKey: targetKey,
      };
      app.persist();
      app.renderBanners();
      app.renderInputColumn();
      app.renderResultColumn();
    });

    const importPanelBtn = makeImportPanelBtn();
    bar.append(loadSel, importPanelBtn, saveToggle, clearBtn, undoPanelBtn);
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
          ui.panelNotice = { tone: "warn", text: "你的进攻面板还是空的，先去 PVE/PVP 测输出填一下再来套用。" };
          renderPanelNoticeInto(app, dom.panelNoticeSlot);
          return;
        }
        recordOppUndo("套用我的进攻");
        state.opponent.customAtk = copy;
        state.opponent.customAtkPathwayId = state.myPathway;
        state.opponent.customAtkNote = "我的进攻";
        state.opponent.customAtkBasedOn = null;
        state.opponent.atkSource = { kind: "custom" };
        state.importMeta.oppAtk = null;
      } else {
        const copy = sanitizeMap(state.myDefense, OPP_DEF_KEYS);
        if (Object.keys(copy).length === 0) {
          ui.panelNotice = { tone: "warn", text: "你的防御面板还是空的，先去 PVP 测坦度填一下再来套用。" };
          renderPanelNoticeInto(app, dom.panelNoticeSlot);
          return;
        }
        recordOppUndo("套用我的防御");
        state.opponent.customDef = copy;
        state.opponent.customDefNote = "我的防御";
        state.opponent.customDefBasedOn = null;
        state.opponent.defSource = { kind: "custom" };
        state.importMeta.oppDef = null;
      }
      ui.panelDrawer = null;
      ui.panelNotice = {
        tone: "ok",
        text: isPvpDefMode ? "已拷贝「我的进攻」作镜像对手（后续可各自微调）。" : "已拷贝「我的防御」作镜像对手（后续可各自微调）。",
        undoTargetKey: targetKey,
      };
      app.persist();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });

    const importToggle = mkBtn(
      `calc-action-btn calc-action-btn--sm ${ui.panelDrawer === "import" ? "calc-action-btn--accent" : ""}`,
      "导入队友链接",
      () => {
        if (ui.isPreviewBannerVisible) return;
        ui.panelDrawer = ui.panelDrawer === "import" ? null : "import";
        app.renderInputColumn();
      },
    );
    if (ui.isPreviewBannerVisible) {
      importToggle.disabled = true;
      importToggle.title = previewDisabledHint;
    }

    const saveToggle = mkBtn(
      `calc-action-btn calc-action-btn--sm ${ui.panelDrawer === "save" ? "calc-action-btn--accent" : ""}`,
      "存方案",
      () => {
        if (ui.isPreviewBannerVisible) return;
        ui.panelDrawer = ui.panelDrawer === "save" ? null : "save";
        app.renderInputColumn();
      },
    );
    if (ui.isPreviewBannerVisible) {
      saveToggle.disabled = true;
      saveToggle.title = previewDisabledHint;
    }

    const resetTplBtn = mkBtn("calc-action-btn calc-action-btn--sm", "恢复模板", () => {
      const baseId = isPvpDefMode
        ? state.opponent.atkSource?.basedOn || state.opponent.customAtkBasedOn
        : state.opponent.defSource?.basedOn || state.opponent.customDefBasedOn;
      recordOppUndo("恢复内置模板");
      if (isPvpDefMode) {
        const preset = findDefPreset(data, baseId);
        state.opponent.atkSource = { kind: "builtin", id: preset.id };
        state.opponent.atkPathwayId = preset.pathwayId || "demoness";
        state.importMeta.oppAtk = null;
      } else {
        state.opponent.defSource = { kind: "builtin", id: findOffPreset(data, baseId).id };
        state.importMeta.oppDef = null;
      }
      ui.panelNotice = { tone: "ok", text: "已切回内置模板基准。", undoTargetKey: targetKey };
      app.persist();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    resetTplBtn.hidden = !(resolvedOpp.kind === "custom" && resolvedOpp.basedOn);
    dom.resetTplBtn = resetTplBtn;

    const clearBtn = mkBtn("calc-action-btn calc-action-btn--sm", "清空", () => {
      recordOppUndo(isPvpDefMode ? "清空对手攻击" : "清空对手防御");
      if (isPvpDefMode) {
        state.opponent.customAtk = {};
        state.opponent.customAtkNote = "已清空";
        state.opponent.customAtkBasedOn = null;
        state.opponent.atkSource = { kind: "custom" };
        state.importMeta.oppAtk = null;
      } else {
        state.opponent.customDef = {};
        state.opponent.customDefNote = "已清空";
        state.opponent.customDefBasedOn = null;
        state.opponent.defSource = { kind: "custom" };
        state.importMeta.oppDef = null;
      }
      ui.panelNotice = {
        tone: "ok",
        text: isPvpDefMode ? "已清空对手攻击面板（空格按 0 算）。" : "已清空对手防御面板（空格按 0 算）。",
        undoTargetKey: targetKey,
      };
      app.persist();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });

    const importPanelBtn = makeImportPanelBtn();
    bar.append(mirrorBtn, importPanelBtn, importToggle, saveToggle, resetTplBtn, clearBtn, undoPanelBtn);
  }
  panel.appendChild(bar);

  if (ui.isPreviewBannerVisible) {
    const pHint = el("p", "calc-import-preview-hint", previewDisabledHint);
    pHint.id = "calc-import-preview-hint";
    panel.appendChild(pHint);
  }

  if (ui.panelDrawer && !ui.isPreviewBannerVisible) {
    panel.appendChild(buildPanelDrawer(app, { isOpp, panelKind, currentStats, currentPathwayId }));
  }

  const carryBannerSlot = el("div", "calc-import-carry-slot");
  dom.carryBannerSlot = carryBannerSlot;
  renderCarryBannerInto(app, carryBannerSlot, targetKey);
  panel.appendChild(carryBannerSlot);

  const noticeSlot = el("div", "calc-panel-notice-slot");
  dom.panelNoticeSlot = noticeSlot;
  renderPanelNoticeInto(app, noticeSlot, targetKey);
  panel.appendChild(noticeSlot);

  const stripCarryKey = (slotName, k) => {
    const m = state.importMeta?.[slotName];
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
      let carryChanged = stripCarryKey(slotName, key);
      if (key === "divinity" && val !== undefined) {
        state.myOffense.divinity = val;
        state.myDefense.divinity = val;
        if (stripCarryKey(isPvpDefMode ? "myOffense" : "myDefense", "divinity")) {
          carryChanged = true;
        }
      }
      if (carryChanged && dom.carryBannerSlot) {
        renderCarryBannerInto(app, dom.carryBannerSlot, slotName);
      }
      app.persist();
      app.renderResultColumn();
      return;
    }

    if (isPvpDefMode) {
      if (state.opponent.atkSource?.kind !== "custom" || state.opponent.customAtk === null) {
        const cur = resolveOpponentAtk(data, state);
        state.opponent.customAtk = sanitizeMap(cur.stats, OPP_ATK_KEYS);
        state.opponent.customAtkPathwayId = cur.pathwayId;
        state.opponent.customAtkNote = cur.kind === "builtin" ? cur.shortLabel : cur.label;
        state.opponent.customAtkBasedOn = cur.kind === "builtin" ? cur.id : null;
        state.opponent.atkSource = cur.kind === "builtin" ? { kind: "custom", basedOn: cur.id } : { kind: "custom" };
      }
      if (val === undefined) delete state.opponent.customAtk[key];
      else state.opponent.customAtk[key] = val;
      if (stripCarryKey("oppAtk", key) && dom.carryBannerSlot) {
        renderCarryBannerInto(app, dom.carryBannerSlot, "oppAtk");
      }
    } else {
      if (state.opponent.defSource?.kind !== "custom" || state.opponent.customDef === null) {
        const cur = resolveOpponentDef(data, state);
        state.opponent.customDef = sanitizeMap(cur.stats, OPP_DEF_KEYS);
        state.opponent.customDefNote = cur.kind === "builtin" ? cur.shortLabel : cur.label;
        state.opponent.customDefBasedOn = cur.kind === "builtin" ? cur.id : null;
        state.opponent.defSource = cur.kind === "builtin" ? { kind: "custom", basedOn: cur.id } : { kind: "custom" };
      }
      if (val === undefined) delete state.opponent.customDef[key];
      else state.opponent.customDef[key] = val;
      if (stripCarryKey("oppDef", key) && dom.carryBannerSlot) {
        renderCarryBannerInto(app, dom.carryBannerSlot, "oppDef");
      }
    }
    app.syncTargetChrome();
    app.persist();
    app.renderResultColumn();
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
      const resField = createFieldInput(app, def, currentStats, (val) => applyChange("atk", val), {
        onToggleAvg: (btn) => {
          atkToolBtnRef = btn;
          ui.atkAvgOpen = !ui.atkAvgOpen;
          btn.classList.toggle("is-active", ui.atkAvgOpen);
          btn.setAttribute("aria-expanded", ui.atkAvgOpen ? "true" : "false");
          if (atkAvgBarRef) atkAvgBarRef.hidden = !ui.atkAvgOpen;
        },
      });
      atkInputRef = resField.input;
      atkToolBtnRef = resField.node.querySelector(".calc-field__tool");
      coreGrid.appendChild(resField.node);
      atkAvgBarRef = makeAtkAvgBar(
        app,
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
      coreGrid.appendChild(createFieldInput(app, def, currentStats, (val) => applyChange(def.key, val)));
    }
    if (idx === 1 && atkAvgBarRef) {
      coreGrid.appendChild(atkAvgBarRef);
    }
  });
  panel.appendChild(coreGrid);

  const filledAdv = advDefs.filter((d) => currentStats[d.key] !== undefined).length;
  const advDetails = el("details", "calc-details calc-details--sub");
  advDetails.open = isOpp ? ui.oppAdvOpen : ui.advOpen;
  advDetails.addEventListener("toggle", () => {
    if (isOpp) ui.oppAdvOpen = advDetails.open;
    else ui.advOpen = advDetails.open;
  });
  const advSummary = el("summary", "calc-details__summary", `更多属性（已填 ${filledAdv} / ${advDefs.length}）`);
  const advGrid = el("div", "calc-fields-grid calc-fields-grid--tight");
  advDefs.forEach((def) => {
    advGrid.appendChild(
      createFieldInput(app, def, currentStats, (val) => {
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
