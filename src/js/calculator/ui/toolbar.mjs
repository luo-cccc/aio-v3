/* ==========================================================================
   ui/toolbar.mjs — Mode Switcher, Target & Pathway Selectors, Share Action
   Zero innerHTML.
   ========================================================================== */

import { OPP_ATK_KEYS, clone, sanitizeMap } from "../state/schema.mjs";
import {
  findDefPreset,
  getDefaultDefPresetId,
  getDefaultOffPresetId,
  resolveOpponentAtk,
  resolveOpponentDef,
} from "../state/store.mjs";
import { encodeShareHash } from "../state/codec.mjs";
import { bindTablistKeys, el, fallbackCopy } from "./dom.mjs";

export function targetOptionValue(data, s) {
  if (s.mode === "pve") return s.dungeonId;
  const src = s.mode === "pvp-offense" ? s.opponent.defSource : s.opponent.atkSource;
  if (src?.kind === "saved") return `saved:${src.id}`;
  if (src?.kind === "custom") return "custom:draft";
  const fallback = s.mode === "pvp-offense" ? getDefaultOffPresetId(data) : getDefaultDefPresetId(data);
  return `builtin:${src?.id || fallback}`;
}

export function populateTargetSelect(app, sel) {
  const { data, state } = app;
  sel.replaceChildren();
  if (state.mode === "pve") {
    data.dungeons.forEach((d) => {
      const opt = el("option", "", d.name);
      opt.value = d.id;
      if (d.id === state.dungeonId) opt.selected = true;
      sel.appendChild(opt);
    });
    return;
  }

  const isOff = state.mode === "pvp-offense";
  const presets = isOff ? data.pvpOffensePresets : data.pvpDefensePresets;
  const libList = isOff ? state.library.defense : state.library.offense;
  const hasDraft = isOff ? state.opponent.customDef !== null : state.opponent.customAtk !== null;
  const curVal = targetOptionValue(data, state);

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

export function syncTargetChrome(app) {
  const { data, state, dom, ui } = app;
  if (state.mode === "heal") return;
  if (dom.targetSel) {
    populateTargetSelect(app, dom.targetSel);
  }
  if (dom.oppDivInput) {
    const src = state.mode === "pvp-offense" ? state.opponent.defSource : state.opponent.atkSource;
    const isBuiltin = src?.kind !== "custom" && src?.kind !== "saved";
    const curDiv = state.mode === "pvp-offense" ? state.opponent.defDivinity : state.opponent.atkDivinity;
    if (dom.oppDivWrap) dom.oppDivWrap.hidden = !isBuiltin;
    if (document.activeElement !== dom.oppDivInput) {
      dom.oppDivInput.value = curDiv === null || curDiv === undefined ? "" : String(curDiv);
    }
    if (dom.oppDivResetBtn) dom.oppDivResetBtn.hidden = curDiv === null || curDiv === undefined;
  }
  if (state.mode !== "pve" && dom.oppBadge) {
    const resolved = state.mode === "pvp-offense" ? resolveOpponentDef(data, state) : resolveOpponentAtk(data, state);
    dom.oppBadge.textContent = resolved.badge;
    dom.oppBadge.classList.toggle("is-custom", resolved.kind !== "builtin");
  }
  if (dom.pwSel && state.mode === "pvp-defense") {
    dom.pwSel.value = resolveOpponentAtk(data, state).pathwayId;
  }
  if (dom.panelNoticeSlot && !ui.panelNotice) {
    app.renderPanelNoticeInto(dom.panelNoticeSlot);
  }
  if (dom.resetTplBtn) {
    const resolved = state.mode === "pvp-offense" ? resolveOpponentDef(data, state) : resolveOpponentAtk(data, state);
    dom.resetTplBtn.hidden = !(resolved.kind === "custom" && resolved.basedOn);
  }
}

export function renderToolbar(app) {
  const { data, state, dom, ui } = app;
  dom.toolbar.replaceChildren();
  dom.targetSel = null;
  dom.pwSel = null;
  dom.oppDivInput = null;
  dom.oppDivWrap = null;
  dom.oppDivResetBtn = null;

  const modeGroup = el("div", "calc-mode-tabs");
  modeGroup.setAttribute("role", "tablist");
  modeGroup.setAttribute("aria-label", "计算模式");
  [
    { id: "pve", label: "PVE 副本" },
    { id: "pvp-offense", label: "PVP 测输出" },
    { id: "pvp-defense", label: "PVP 测坦度" },
    { id: "heal", label: "观众 · 治疗" },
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
      if (ui.isUsingDefaultOffenseSample && data.pvpOffenseSample) {
        if (m.id === "pve") state.myOffense = clone(data.pveSample);
        else if (m.id === "pvp-offense") state.myOffense = clone(data.pvpOffenseSample);
      }
      if (m.id === "pve" || m.id === "heal") {
        ui.leftTab = "mine";
      }
      ui.panelDrawer = null;
      ui.panelNotice = null;
      ui.atkAvgOpen = false;
      ui.showAllDiags = false;
      ui.selectedStepIdx = 1;
      app.persist();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    modeGroup.appendChild(btn);
  });
  bindTablistKeys(modeGroup);

  const controls = el("div", "calc-toolbar-controls");

  if (state.mode === "heal") {
    const badge = el("span", "calc-heal-mode-badge", "观众 · 空想姿态");
    const link = el("a", "calc-toolbar-link", "观众连招码 →");
    link.href = "combos.html#spectator-combos";
    controls.append(badge, link);
  } else {
    const targetWrap = el("label", "calc-inline-select");
    targetWrap.appendChild(el("span", "calc-inline-select__label", state.mode === "pve" ? "副本" : "对手"));
    const targetSel = el("select", "calc-select");
    targetSel.id = "calc-target-select";
    targetSel.name = "targetSelect";
    targetWrap.htmlFor = targetSel.id;
    populateTargetSelect(app, targetSel);
    targetSel.addEventListener("change", () => {
      const val = targetSel.value;
      if (state.mode === "pve") {
        state.dungeonId = val;
        app.persist();
        app.renderResultColumn();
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
          const preset = findDefPreset(data, id);
          state.opponent.atkSource = { kind: "builtin", id: preset.id };
          state.opponent.atkPathwayId = preset.pathwayId || "demoness";
        }
      }
      ui.panelNotice = null;
      app.persist();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    dom.targetSel = targetSel;
    targetWrap.appendChild(targetSel);
    controls.appendChild(targetWrap);

    if (state.mode === "pvp-offense" || state.mode === "pvp-defense") {
      const isOff = state.mode === "pvp-offense";
      const src = isOff ? state.opponent.defSource : state.opponent.atkSource;
      const isBuiltin = src?.kind !== "custom" && src?.kind !== "saved";
      const curDiv = isOff ? state.opponent.defDivinity : state.opponent.atkDivinity;
      const divWrap = el("div", "calc-div-control");
      divWrap.hidden = !isBuiltin;
      const divLbl = el("label", "calc-inline-select__label", "对手神性");
      const divIn = document.createElement("input");
      divIn.type = "number";
      divIn.id = "calc-opp-divinity";
      divIn.name = "oppDivinity";
      divIn.className = "calc-input calc-div-control__input tabular-nums";
      divIn.min = "0";
      divIn.max = "150";
      divIn.step = "1";
      divIn.inputMode = "numeric";
      divIn.placeholder = String(app.pvpDefaultDivinity || 41);
      divIn.value = curDiv === null || curDiv === undefined ? "" : String(curDiv);
      divLbl.htmlFor = divIn.id;

      const resetDivBtn = el("button", "calc-link-btn calc-div-control__reset", "重置");
      resetDivBtn.type = "button";
      resetDivBtn.hidden = curDiv === null || curDiv === undefined;
      resetDivBtn.setAttribute("aria-label", `重置对手神性到默认 ${app.pvpDefaultDivinity || 41} 级`);

      const applyDiv = (val) => {
        if (isOff) state.opponent.defDivinity = val;
        else state.opponent.atkDivinity = val;
        resetDivBtn.hidden = val === null;
        app.syncTargetChrome();
        app.persist();
        if (ui.leftTab === "opponent") app.renderInputColumn();
        app.renderResultColumn();
      };

      divIn.addEventListener("input", () => {
        const raw = divIn.value.trim();
        if (raw === "") {
          applyDiv(null);
          return;
        }
        const n = Number(raw);
        if (!Number.isFinite(n)) return;
        applyDiv(Math.min(150, Math.max(0, Math.round(n))));
      });
      resetDivBtn.addEventListener("click", () => {
        divIn.value = "";
        applyDiv(null);
      });

      dom.oppDivWrap = divWrap;
      dom.oppDivInput = divIn;
      dom.oppDivResetBtn = resetDivBtn;
      divWrap.append(divLbl, divIn, resetDivBtn);
      controls.appendChild(divWrap);
    }

    const pwWrap = el("label", "calc-inline-select");
    const isDefMode = state.mode === "pvp-defense";
    pwWrap.appendChild(el("span", "calc-inline-select__label", isDefMode ? "对手途径" : "我的途径"));
    const pwSel = el("select", "calc-select");
    pwSel.id = "calc-pathway-select";
    pwSel.name = "pathwaySelect";
    pwWrap.htmlFor = pwSel.id;
    const activePwId = isDefMode ? resolveOpponentAtk(data, state).pathwayId : state.myPathway;
    data.pathways.forEach((p) => {
      const opt = el("option", "", p.name);
      opt.value = p.id;
      if (p.id === activePwId) opt.selected = true;
      pwSel.appendChild(opt);
    });
    pwSel.addEventListener("change", () => {
      if (isDefMode) {
        const resolved = resolveOpponentAtk(data, state);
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
        app.syncTargetChrome();
      } else {
        state.myPathway = pwSel.value;
      }
      app.persist();
      app.renderResultColumn();
    });
    dom.pwSel = pwSel;
    pwWrap.appendChild(pwSel);
    controls.appendChild(pwWrap);
  }

  const actions = el("div", "calc-toolbar-actions");
  const shareBtn = el("button", "calc-action-btn calc-action-btn--accent", ui.copyStatusText || "分享面板");
  shareBtn.type = "button";
  shareBtn.addEventListener("click", () => {
    const hash = encodeShareHash(data, state);
    const url = `${window.location.href.split(/[?#]/)[0]}${hash}`;
    const done = (ok) => {
      ui.copyStatusText = ok ? "链接已复制" : "复制失败";
      shareBtn.textContent = ui.copyStatusText;
      app.announceStatus(ui.copyStatusText);
      if (ui.copyTimer) clearTimeout(ui.copyTimer);
      ui.copyTimer = setTimeout(() => {
        ui.copyStatusText = "";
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
