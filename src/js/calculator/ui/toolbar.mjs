/* ==========================================================================
   ui/toolbar.mjs — Mode Switcher, Target & Pathway Selectors, Share Action
   Zero innerHTML.
   ========================================================================== */

import { num } from "../engine/math.mjs";
import { evalCombat } from "../engine/combat.mjs";
import { computeHealConversionRows, evalHeal } from "../engine/heal.mjs";
import { buildDiagnostics } from "../engine/insights.mjs";
import { computeXmatRollGains } from "../engine/scaling.mjs";
import { MODE_LABELS, OPP_ATK_KEYS, clone, sanitizeMap } from "../state/schema.mjs";
import {
  findDefPreset,
  getDefaultDefPresetId,
  getDefaultOffPresetId,
  resolveOpponentAtk,
  resolveOpponentDef,
} from "../state/store.mjs";
import { encodeShareHash } from "../state/codec.mjs";
import { bindTablistKeys, el, fallbackCopy, fmtInt, fmtNum } from "./dom.mjs";

export function buildDiagnosticSummaryText(app) {
  const { data, state, ui } = app;
  const baseHref =
    typeof window !== "undefined" && window.location?.href
      ? window.location.href.split(/[?#]/)[0]
      : "calculator.html";
  const shareUrl = `${baseHref}${encodeShareHash(data, state)}`;
  const sat = ui?.xmatSat || 1;
  const satPct = Math.round(sat * 100);

  if (state.mode === "heal") {
    const panel = state.myHeal || {};
    const isConvert = state.healOptions?.convert !== false;
    const talent = Boolean(state.healOptions?.talent);
    const res = evalHeal(panel, { convert: isConvert, talent });
    const hasCore = isConvert
      ? num(panel.atk, 0) > 0 || num(panel.baseHealEnh, 0) > 0 || res.enhanced > 0
      : num(panel.atk, 0) > 0 || num(panel.directHealEnh, 0) > 0;
    if (!hasCore) return null;

    const lines = [
      `【S2 计算器体检】观众 · 治疗（${isConvert ? "进攻属性换算" : "直填治疗增强"}${talent ? " · 疗愈天赋+10%" : ""}）`,
      `最终治疗增强 ${fmtNum(res.enhanced, 1)}｜单次基准治疗 ${fmtInt(res.adjusted)}｜意识操纵7跳 ${fmtInt(res.rows[0].total)}`,
    ];
    if (isConvert) {
      const { xmatRows } = computeHealConversionRows(panel, {
        saturation: sat,
        xmatAffixes: data.xmatAffixes || null,
        talent,
      });
      const top2 = xmatRows.filter((r) => r.actualGain > 0.01).slice(0, 2);
      if (top2.length > 0) {
        lines.push(
          `单条词条优先（${satPct}%档）：${top2.map((r) => `${r.label}(+${fmtNum(r.actualGain, 1)})`).join(" > ")}`,
        );
      }
    }
    lines.push(`面板链接：${shareUrl}`);
    return lines.join("\n");
  }

  const ctx = app.buildCombatInputs(state);
  const ready =
    ctx.side === "offense"
      ? num(ctx.attacker.atk, 0) > 0
      : num(ctx.defender.def, 0) > 0 || num(ctx.defender.armor, 0) > 0 || num(ctx.maxHp, 0) > 0;
  if (!ready) return null;

  const res = evalCombat({
    mode: ctx.mode,
    attacker: ctx.attacker,
    defender: ctx.defender,
    pathwayMul: ctx.pathwayMul,
    combatTable: data.combat,
  });
  const diags = buildDiagnostics({
    side: ctx.side,
    mode: ctx.mode,
    state: res,
    attacker: ctx.attacker,
    defender: ctx.defender,
    pathwayMul: ctx.pathwayMul,
    combatTable: data.combat,
    maxHp: ctx.maxHp,
  });
  const xmatRows = computeXmatRollGains({
    side: ctx.side,
    mode: ctx.mode,
    saturation: sat,
    attacker: ctx.attacker,
    defender: ctx.defender,
    pathwayMul: ctx.pathwayMul,
    combatTable: data.combat,
    maxHp: ctx.maxHp,
    xmatAffixes: data.xmatAffixes || null,
  });

  const pwText = ctx.side === "defense" ? `对手${ctx.pathway.name}` : ctx.pathway.name;
  const lines = [`【S2 计算器体检】${MODE_LABELS[state.mode]}｜${ctx.targetLabel}｜${pwText}`];
  if (ctx.side === "offense") {
    lines.push(
      `期望伤害 ${fmtInt(res.expected)}（平 ${fmtInt(res.dNorm)} / 暴 ${fmtInt(res.dCrit)} / 挡 ${fmtInt(res.dBlock)}）｜暴击 ${(res.r * 100).toFixed(1)}% · 防格挡 ${(res.p * 100).toFixed(1)}%`,
    );
  } else {
    const hitsTxt = ctx.maxHp > 0 && res.expected > 0 ? `（约扛 ${(ctx.maxHp / res.expected).toFixed(1)} 下）` : "";
    lines.push(
      `单次承伤 ${fmtInt(res.expected)}${hitsTxt}｜防御减伤 ${(res.defRatio * 100).toFixed(1)}% · 格挡 ${((1 - res.p) * 100).toFixed(1)}%`,
    );
  }
  const top2 = xmatRows.filter((r) => r.gainPct > 0.01).slice(0, 2);
  if (top2.length > 0) {
    lines.push(
      `单条词条优先（${satPct}%档）：${top2.map((r) => `${r.label}(+${r.gainPct.toFixed(2)}%)`).join(" > ")}`,
    );
  }
  const alerts = diags.filter((d) => d.level !== "ok").slice(0, 2);
  lines.push(
    alerts.length > 0 ? `体检提醒：${alerts.map((d) => d.title).join("；")}` : "体检结论：面板无明显溢出或倒扣",
  );
  lines.push(`面板链接：${shareUrl}`);
  return lines.join("\n");
}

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
  dom.shareBtn = null;
  dom.summaryBtn = null;

  const dismissPresetOnUserNav = () => {
    const hadPreset = Boolean(ui.activePreset);
    if (hadPreset) ui.activePreset = null;
    app.clearSearchQuery();
    if (hadPreset) app.renderBanners();
  };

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
      ui.leftTab = "mine";
      ui.panelDrawer = null;
      ui.panelNotice = null;
      ui.atkAvgOpen = false;
      ui.showAllDiags = false;
      ui.selectedStepIdx = 1;
      dismissPresetOnUserNav();
      app.persist({ browseOnly: true });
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
      dismissPresetOnUserNav();
      if (state.mode === "pve") {
        state.dungeonId = val;
        app.persist({ browseOnly: true });
        app.renderResultColumn();
        return;
      }
      const isOff = state.mode === "pvp-offense";
      if (val === "custom:draft") {
        if (isOff) {
          const basedOn = state.opponent.customDefBasedOn || state.opponent.defSource?.basedOn;
          state.opponent.defSource = basedOn ? { kind: "custom", basedOn } : { kind: "custom" };
        } else {
          const basedOn = state.opponent.customAtkBasedOn || state.opponent.atkSource?.basedOn;
          state.opponent.atkSource = basedOn ? { kind: "custom", basedOn } : { kind: "custom" };
        }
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
      app.persist({ browseOnly: true });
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
        app.persist({ browseOnly: true });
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
      const syncDivClamped = () => {
        const raw = divIn.value.trim();
        if (raw === "") return;
        const n = Number(raw);
        if (!Number.isFinite(n)) {
          const cur = isOff ? state.opponent.defDivinity : state.opponent.atkDivinity;
          divIn.value = cur === null || cur === undefined ? "" : String(cur);
          return;
        }
        const clamped = Math.min(150, Math.max(0, Math.round(n)));
        if (clamped !== n || String(clamped) !== raw) {
          divIn.value = String(clamped);
          applyDiv(clamped);
        }
      };
      divIn.addEventListener("change", syncDivClamped);
      divIn.addEventListener("blur", syncDivClamped);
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
      dismissPresetOnUserNav();
      let forkedToCustom = false;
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
          state.opponent.customAtkBasedOn = null;
          state.opponent.atkSource = { kind: "custom" };
          forkedToCustom = true;
        }
        app.syncTargetChrome();
      } else {
        state.myPathway = pwSel.value;
      }
      app.persist({ browseOnly: !forkedToCustom });
      app.renderResultColumn();
    });
    dom.pwSel = pwSel;
    pwWrap.appendChild(pwSel);
    controls.appendChild(pwWrap);
  }

  const actions = el("div", "calc-toolbar-actions");

  const summaryBtn = el("button", "calc-action-btn", ui.summaryCopyStatusText || "复制体检摘要");
  summaryBtn.type = "button";
  dom.summaryBtn = summaryBtn;
  summaryBtn.addEventListener("click", () => {
    const text = buildDiagnosticSummaryText(app);
    const setSummaryStatus = (msg) => {
      ui.summaryCopyStatusText = msg;
      if (dom.summaryBtn && dom.summaryBtn.isConnected) dom.summaryBtn.textContent = msg;
      app.announceStatus(msg);
      if (ui.summaryCopyTimer) clearTimeout(ui.summaryCopyTimer);
      ui.summaryCopyTimer = setTimeout(() => {
        ui.summaryCopyStatusText = "";
        if (dom.summaryBtn && dom.summaryBtn.isConnected) dom.summaryBtn.textContent = "复制体检摘要";
        if (dom.liveStatus) dom.liveStatus.textContent = "";
      }, 2400);
    };
    if (!text) {
      setSummaryStatus("先填核心属性");
      return;
    }
    const done = (ok) => setSummaryStatus(ok ? "摘要已复制" : "复制失败");
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => done(true)).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  });

  const shareBtn = el("button", "calc-action-btn calc-action-btn--accent", ui.copyStatusText || "分享面板");
  shareBtn.type = "button";
  dom.shareBtn = shareBtn;
  shareBtn.addEventListener("click", () => {
    const hash = encodeShareHash(data, state);
    const url = `${window.location.href.split(/[?#]/)[0]}${hash}`;
    const done = (ok) => {
      ui.copyStatusText = ok ? "链接已复制" : "复制失败";
      if (dom.shareBtn && dom.shareBtn.isConnected) dom.shareBtn.textContent = ui.copyStatusText;
      app.announceStatus(ui.copyStatusText);
      if (ui.copyTimer) clearTimeout(ui.copyTimer);
      ui.copyTimer = setTimeout(() => {
        ui.copyStatusText = "";
        if (dom.shareBtn && dom.shareBtn.isConnected) dom.shareBtn.textContent = "分享面板";
        if (dom.liveStatus) dom.liveStatus.textContent = "";
      }, 2400);
    };
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => done(true)).catch(() => fallbackCopy(url, done));
    } else {
      fallbackCopy(url, done);
    }
  });

  actions.append(summaryBtn, shareBtn);
  dom.toolbar.append(modeGroup, controls, actions);
}
