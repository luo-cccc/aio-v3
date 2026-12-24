/* ui/app.mjs — S2 Unified Attribute Calculator Application Orchestrator. */

import { num } from "../engine/math.mjs";
import { evalCombat } from "../engine/combat.mjs";
import { MODE_LABELS, OPP_ATK_KEYS, OPP_DEF_KEYS, clone, sanitizeMap } from "../state/schema.mjs";
import {
  findDungeon,
  findPathway,
  loadStoredState,
  resolveOpponentAtk,
  resolveOpponentDef,
  saveStoredState,
} from "../state/store.mjs";
import { decodeShareHash } from "../state/codec.mjs";
import { resolveStartupState, restoreViewSnapshot } from "../state/preset-query.mjs";
import { bindTablistKeys, el } from "./dom.mjs";
import { renderBanners } from "./banners.mjs";
import { renderToolbar, syncTargetChrome } from "./toolbar.mjs";
import { renderInputColumn, renderPanelNoticeInto } from "./inputs.mjs";
import { renderDiagnostics, renderKpiStrip } from "./result-kpi.mjs";
import { renderChoicePk, renderOnePctTable } from "./result-table.mjs";
import { renderHardBars, renderProbsAndTiers, renderSimBlock } from "./result-sim.mjs";
import { getLibraryBaselineForMode, renderABCompare } from "./result-ab.mjs";
import { renderHealInputColumn, renderHealResultColumn } from "./heal-view.mjs";
import { createMobileBarController } from "./mobile-bar.mjs";
import { createImporterLoader } from "./importer-loader.mjs";

export function mountCalculatorApp(rootEl, bootstrap) {
  if (!rootEl || !bootstrap || !bootstrap.data) return null;

  const DATA = bootstrap.data;
  const OCR_REF_HREF = typeof bootstrap.ocrRefHref === "string" ? bootstrap.ocrRefHref : "";
  const IMPORTER_HREF = typeof bootstrap.importerHref === "string" ? bootstrap.importerHref : "";
  const GUIDES_MAP = bootstrap.guides && typeof bootstrap.guides === "object" ? bootstrap.guides : null;
  const PVP_DEFAULT_DIVINITY = Number.isFinite(Number(DATA.pvpDefaultDivinity))
    ? Number(DATA.pvpDefaultDivinity)
    : 41;

  const stored = loadStoredState(DATA);
  const startup = resolveStartupState({
    hash: typeof window !== "undefined" ? window.location.hash : "",
    search: typeof window !== "undefined" ? window.location.search : "",
    storedState: stored,
    data: DATA,
    guides: GUIDES_MAP,
  });

  const importerLoader = createImporterLoader({
    importerHref: IMPORTER_HREF,
    preloaded: bootstrap.importer || null,
  });

  const app = {
    rootEl,
    data: DATA,
    ocrRefHref: OCR_REF_HREF,
    importerHref: IMPORTER_HREF,
    pvpDefaultDivinity: PVP_DEFAULT_DIVINITY,
    state: startup.state,
    dom: {},
    ui: {
      activeTab: "choose",
      activeSimTab: "pair1",
      activeStepStat: { offense: "pd", defense: "def" },
      selectedStepIdx: 1,
      showAllDiags: false,
      leftTab: "mine",
      healTab: "convert",
      healGoal: 100,
      healXmatView: "unit",
      statView: "matrix",
      xmatView: "onepct",
      xmatSat: 1,
      sealedSim: { activeIds: [], lv: 70, star: 2 },
      multiSwap: null,
      abExpandAll: false,
      panelDrawer: null,
      panelNotice: null,
      atkAvgOpen: false,
      advOpen: false,
      oppAdvOpen: false,
      mainRefOpen: false,
      driftOpen: false,
      copyStatusText: "",
      copyTimer: null,
      summaryCopyStatusText: "",
      summaryCopyTimer: null,
      activePanelTargetKey: null,
      prefillShareText: "",
      importDialogOpen: false,
      isSampleBannerVisible: startup.isSampleBannerVisible,
      isUsingDefaultOffenseSample: startup.isUsingDefaultOffenseSample,
      isPreviewBannerVisible: startup.isPreviewBannerVisible,
      savedBeforePreview: startup.savedBeforePreview,
      hadStoredBeforePreview: Boolean(startup.hadStoredBeforePreview),
      activePreset: startup.activePreset,
      hasPersistedInSession: false,
      importUndoByTarget: {
        myOffense: null,
        myDefense: null,
        myHeal: null,
        oppDef: null,
        oppAtk: null,
      },
      choiceMode: "swap",
      choiceState: {
        offense: { aKey: "pd", aAmt: 150, bKey: "crit", bAmt: 180 },
        defense: { aKey: "maxHp", aAmt: 3000, bKey: "def", bAmt: 400 },
      },
    },
    persist({ browseOnly = false } = {}) {
      if (app.ui.isPreviewBannerVisible) return;
      if (
        browseOnly &&
        app.ui.isSampleBannerVisible &&
        app.ui.isUsingDefaultOffenseSample &&
        !app.ui.hasPersistedInSession
      ) {
        return;
      }
      saveStoredState(app.state);
      app.ui.hasPersistedInSession = true;
    },
    clearSearchQuery({ openOnly = false } = {}) {
      try {
        if (typeof window === "undefined" || !window.location || !window.location.search) return;
        if (openOnly) {
          const params = new URLSearchParams(window.location.search);
          if (!params.has("open")) return;
          params.delete("open");
          const qs = params.toString();
          const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
          window.history.replaceState(null, "", nextUrl);
          return;
        }
        window.history.replaceState(null, "", window.location.pathname + window.location.hash);
      } catch {}
    },
    clearImportUndo() {
      app.ui.importUndoByTarget = {
        myOffense: null,
        myDefense: null,
        myHeal: null,
        oppDef: null,
        oppAtk: null,
      };
    },
    buildCombatInputs(s = app.state) {
      return buildCombatInputs(s);
    },
    announceStatus(msg) {
      if (!app.dom.liveStatus) return;
      app.dom.liveStatus.textContent = app.dom.liveStatus.textContent === msg ? `${msg}\u00A0` : msg;
    },
    renderBanners() {
      renderBanners(app);
    },
    renderToolbar() {
      renderToolbar(app);
    },
    renderInputColumn() {
      if (app.state.mode === "heal") {
        app.dom.inputCol.replaceChildren();
        app.dom.oppBadge = null;
        app.dom.panelNoticeSlot = null;
        app.dom.resetTplBtn = null;
        app.ui.activePanelTargetKey = "myHeal";
        renderHealInputColumn(app);
        return;
      }
      renderInputColumn(app);
    },
    renderPanelNoticeInto(slot, targetKey) {
      renderPanelNoticeInto(app, slot, targetKey);
    },
    syncTargetChrome() {
      syncTargetChrome(app);
    },
    renderResultColumn() {
      renderResultColumn();
    },
    syncMobileBarVisibility() {
      mobileBarCtrl.syncMobileBarVisibility();
    },
    updateMobileBar(res, ctx, ready) {
      mobileBarCtrl.updateMobileBar(res, ctx, ready);
    },
    restorePresetView() {
      if (!app.ui.activePreset) return;
      const shouldPersist = Boolean(
        app.ui.activePreset.hasStoredStats ||
          !app.ui.isUsingDefaultOffenseSample ||
          app.ui.hasPersistedInSession,
      );
      const prevView = app.ui.activePreset.previousView;
      app.state = restoreViewSnapshot(app.state, prevView, DATA, {
        isUsingDefaultOffenseSample: app.ui.isUsingDefaultOffenseSample,
      });
      app.ui.activePreset = null;
      if (app.state.mode === "pve" || app.state.mode === "heal") app.ui.leftTab = "mine";
      app.ui.panelDrawer = null;
      app.ui.panelNotice = null;
      if (shouldPersist) app.persist();
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.hash);
      } catch {}
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
      app.announceStatus("已恢复上次计算器视角");
    },
    dismissPresetBanner() {
      app.ui.activePreset = null;
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.hash);
      } catch {}
      app.renderBanners();
    },
    openImportDialog(opts) {
      return requestOpenImportDialog(opts);
    },
  };

  const mobileBarCtrl = createMobileBarController(app);

  function buildCombatInputs(s = app.state) {
    if (s.mode === "pve") {
      const dungeon = findDungeon(DATA, s.dungeonId);
      const pw = findPathway(DATA, s.myPathway);
      const attacker = { ...s.myOffense };
      if (attacker.skillLv === undefined) attacker.skillLv = 70;
      const defender = {
        combatLv: dungeon.combatLv,
        def: dungeon.def,
        block: dungeon.block,
        antiCrit: dungeon.antiCrit,
        critDmgRed: dungeon.critDmgRed,
        armor: dungeon.armor,
        skResist: dungeon.skResist,
        monsterCut: dungeon.monsterCut,
      };
      return {
        side: "offense",
        mode: "pve",
        attacker,
        defender,
        pathway: pw,
        pathwayMul: pw.mul,
        targetLabel: dungeon.name,
        maxHp: 0,
      };
    }

    if (s.mode === "pvp-offense") {
      const oppDef = resolveOpponentDef(DATA, s);
      const pw = findPathway(DATA, s.myPathway);
      const attacker = { ...s.myOffense };
      if (attacker.skillLv === undefined) attacker.skillLv = 70;
      if (attacker.divinity === undefined) attacker.divinity = PVP_DEFAULT_DIVINITY;
      const defender = { ...oppDef.stats };
      return {
        side: "offense",
        mode: "pvp",
        attacker,
        defender,
        pathway: pw,
        pathwayMul: pw.mul,
        targetLabel: oppDef.label,
        maxHp: 0,
      };
    }

    const oppAtk = resolveOpponentAtk(DATA, s);
    const atkPw = findPathway(DATA, oppAtk.pathwayId);
    const attacker = { ...oppAtk.stats };
    if (attacker.skillLv === undefined) attacker.skillLv = 70;
    const defender = { ...s.myDefense };
    if (defender.divinity === undefined) defender.divinity = PVP_DEFAULT_DIVINITY;
    return {
      side: "defense",
      mode: "pvp",
      attacker,
      defender,
      pathway: atkPw,
      pathwayMul: atkPw.mul,
      targetLabel: oppAtk.label,
      maxHp: num(s.myDefense.maxHp, 0),
    };
  }

  function isReadyForDisplay(ctx) {
    if (ctx.side === "offense") {
      return num(ctx.attacker.atk, 0) > 0;
    }
    return num(ctx.defender.def, 0) > 0 || num(ctx.defender.armor, 0) > 0 || num(ctx.maxHp, 0) > 0;
  }

  function renderResultColumn() {
    app.dom.resultCol.replaceChildren();
    if (app.state.mode === "heal") {
      renderHealResultColumn(app);
      return;
    }
    const ctx = buildCombatInputs();
    const ready = isReadyForDisplay(ctx);

    if (!ready) {
      const empty = el("div", "calc-empty");
      empty.appendChild(
        el(
          "h2",
          "calc-empty__title",
          ctx.side === "offense" ? "先填上你的攻击数值" : "先填上你的防御属性",
        ),
      );
      empty.appendChild(
        el(
          "p",
          "calc-empty__desc",
          ctx.side === "offense"
            ? "空格按 0 算。填好就能实时看伤害、概率和词条换算，也可以点左侧「载入方案 / 示例」先试玩。"
            : "填入防御、护甲或最大生命值即可测算承伤与生存收益，也可以点左侧「载入方案 / 示例」先试玩。",
        ),
      );
      app.dom.resultCol.appendChild(empty);
      mobileBarCtrl.updateMobileBar(null, ctx, false);
      return;
    }

    const res = evalCombat({
      mode: ctx.mode,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: DATA.combat,
    });

    app.dom.resultCol.appendChild(renderKpiStrip(res, ctx));
    app.dom.resultCol.appendChild(renderDiagnostics(app, res, ctx));

    const tabBar = el("div", "calc-tabs");
    tabBar.setAttribute("role", "tablist");
    tabBar.setAttribute("aria-label", "分析结果视图");
    const hasCompareActive = Boolean(
      app.state.snapshotA[app.state.mode] || getLibraryBaselineForMode(app, app.state.mode),
    );
    [
      { id: "choose", label: "词条怎么选" },
      { id: "probs", label: "概率与上限" },
      { id: "ab", label: "换装对比", hasDot: hasCompareActive },
    ].forEach((t) => {
      const btn = el("button", "calc-tab", t.label);
      btn.type = "button";
      btn.id = `calc-result-tab-${t.id}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", "calc-result-tabpanel");
      btn.setAttribute("aria-selected", app.ui.activeTab === t.id ? "true" : "false");
      btn.tabIndex = app.ui.activeTab === t.id ? 0 : -1;
      if (app.ui.activeTab === t.id) btn.classList.add("is-active");
      if (t.hasDot) {
        const dot = el("span", "calc-tab__dot");
        dot.setAttribute("aria-hidden", "true");
        btn.appendChild(dot);
      }
      btn.addEventListener("click", () => {
        if (app.ui.activeTab === t.id) return;
        app.ui.activeTab = t.id;
        renderResultColumn();
      });
      tabBar.appendChild(btn);
    });
    bindTablistKeys(tabBar);
    app.dom.resultCol.appendChild(tabBar);

    const tabPanel = el("div", "calc-tab-panel");
    tabPanel.id = "calc-result-tabpanel";
    tabPanel.setAttribute("role", "tabpanel");
    tabPanel.setAttribute("aria-labelledby", `calc-result-tab-${app.ui.activeTab}`);
    if (app.ui.activeTab === "choose") {
      tabPanel.append(renderOnePctTable(app, res, ctx), renderChoicePk(app, res, ctx));
    } else if (app.ui.activeTab === "probs") {
      tabPanel.append(renderProbsAndTiers(res, ctx), renderHardBars(res, ctx), renderSimBlock(app, res, ctx));
    } else {
      tabPanel.appendChild(renderABCompare(app, res, ctx));
    }
    app.dom.resultCol.appendChild(tabPanel);

    mobileBarCtrl.updateMobileBar(res, ctx, true);
  }

  function getTargetDescriptor(targetKey) {
    const { state } = app;
    if (targetKey === "myOffense") {
      return {
        targetKey,
        importerTarget: state.mode === "pve" ? "pve-offense" : "pvp-offense",
        mode: state.mode,
        isOpp: false,
        isPvpDefMode: false,
        label: `我的进攻面板（${MODE_LABELS[state.mode]}）`,
        currentStats: state.myOffense,
      };
    }
    if (targetKey === "myHeal") {
      const isDirect = state.healOptions?.convert === false;
      return {
        targetKey: "myHeal",
        importerTarget: isDirect ? "heal-direct" : "heal-convert",
        mode: "heal",
        isOpp: false,
        isPvpDefMode: false,
        label: `观众治疗面板（${isDirect ? "直填治疗增强" : "进攻属性换算"}）`,
        currentStats: state.myHeal,
      };
    }
    if (targetKey === "myDefense") {
      return {
        targetKey,
        importerTarget: "pvp-defense",
        mode: state.mode,
        isOpp: false,
        isPvpDefMode: true,
        label: `我的防御面板（${MODE_LABELS[state.mode]}）`,
        currentStats: state.myDefense,
      };
    }
    if (targetKey === "oppDef") {
      return {
        targetKey,
        importerTarget: "opp-defense",
        mode: state.mode,
        isOpp: true,
        isPvpDefMode: false,
        label: "对手防御面板（PVP 测输出）",
        currentStats: resolveOpponentDef(DATA, state).stats,
      };
    }
    return {
      targetKey: "oppAtk",
      importerTarget: "opp-offense",
      mode: state.mode,
      isOpp: true,
      isPvpDefMode: true,
      label: "对手攻击面板（PVP 测坦度）",
      currentStats: resolveOpponentAtk(DATA, state).stats,
    };
  }

  function applyImportedStats({ targetKey, source, applied, skippedKeys, buildImportMeta }) {
    const { state, ui } = app;
    const appliedKeys = applied.map(([k]) => k);
    let undoRecord;

    if (targetKey === "myHeal") {
      undoRecord = {
        prevPanel: clone(state.myHeal || {}),
        prevImportMeta: state.importMeta.myHeal ? clone(state.importMeta.myHeal) : null,
        label: source === "ocr" ? "截图导入" : "粘贴导入",
      };
      if (!state.myHeal || typeof state.myHeal !== "object") state.myHeal = {};
      applied.forEach(([k, v]) => {
        state.myHeal[k] = v;
      });
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      if (typeof buildImportMeta === "function") {
        state.importMeta.myHeal = buildImportMeta({
          source,
          importMode: "heal",
          healDirect: state.healOptions?.convert === false,
          prevPanel: undoRecord.prevPanel,
          importedKeys: appliedKeys,
          skippedKeys: skippedKeys || [],
          timestamp: Date.now(),
        });
      }
    } else if (targetKey === "myOffense" || targetKey === "myDefense") {
      const targetObj = state[targetKey];
      const otherKey = targetKey === "myOffense" ? "myDefense" : "myOffense";
      const otherObj = state[otherKey];
      const hasDiv = appliedKeys.includes("divinity");
      const hadMirroredDivinity = Object.prototype.hasOwnProperty.call(otherObj, "divinity");
      undoRecord = {
        prevPanel: clone(targetObj),
        prevImportMeta: state.importMeta[targetKey] ? clone(state.importMeta[targetKey]) : null,
        mirroredDivinityChanged: hasDiv,
        hadMirroredDivinity,
        prevMirroredDivinity: otherObj.divinity,
        prevOtherImportMeta: hasDiv && state.importMeta[otherKey] ? clone(state.importMeta[otherKey]) : null,
        label: source === "ocr" ? "截图导入" : "粘贴导入",
      };
      applied.forEach(([k, v]) => {
        targetObj[k] = v;
        if (k === "divinity") otherObj.divinity = v;
      });
      if (hasDiv && state.importMeta[otherKey]?.carryKeys) {
        const idx = state.importMeta[otherKey].carryKeys.indexOf("divinity");
        if (idx >= 0) {
          state.importMeta[otherKey].carryKeys.splice(idx, 1);
          if (state.importMeta[otherKey].carryKeys.length === 0) {
            state.importMeta[otherKey].reviewed = true;
          }
        }
      }
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      if (typeof buildImportMeta === "function") {
        state.importMeta[targetKey] = buildImportMeta({
          source,
          importMode: state.mode,
          prevPanel: undoRecord.prevPanel,
          importedKeys: appliedKeys,
          skippedKeys: skippedKeys || [],
          timestamp: Date.now(),
        });
      }
    } else if (targetKey === "oppDef") {
      const baseBefore = sanitizeMap(resolveOpponentDef(DATA, state).stats, OPP_DEF_KEYS);
      undoRecord = {
        prevSource: clone(state.opponent.defSource),
        prevCustomDef: state.opponent.customDef ? clone(state.opponent.customDef) : null,
        prevCustomDefNote: state.opponent.customDefNote,
        prevCustomDefBasedOn: state.opponent.customDefBasedOn || null,
        prevImportMeta: state.importMeta.oppDef ? clone(state.importMeta.oppDef) : null,
        label: source === "ocr" ? "截图导入对手" : "粘贴导入对手",
      };
      const base = clone(baseBefore);
      applied.forEach(([k, v]) => {
        if (OPP_DEF_KEYS.includes(k)) base[k] = v;
      });
      state.opponent.customDef = base;
      state.opponent.customDefNote = source === "ocr" ? "截图导入" : "粘贴导入";
      state.opponent.customDefBasedOn = null;
      state.opponent.defSource = { kind: "custom" };
      const impSet = new Set(appliedKeys.filter((k) => OPP_DEF_KEYS.includes(k)));
      const carryKeys = OPP_DEF_KEYS.filter(
        (k) => !impSet.has(k) && baseBefore[k] !== undefined && baseBefore[k] !== null && baseBefore[k] !== "",
      );
      state.importMeta.oppDef = {
        source: source === "ocr" ? "ocr" : "paste",
        importMode: "pvp-offense",
        importedKeys: [...impSet],
        carryKeys,
        skippedKeys: (skippedKeys || []).filter((k) => OPP_DEF_KEYS.includes(k)),
        importTimestamp: Date.now(),
        reviewed: carryKeys.length === 0,
      };
    } else {
      const curOpp = resolveOpponentAtk(DATA, state);
      const baseBefore = sanitizeMap(curOpp.stats, OPP_ATK_KEYS);
      undoRecord = {
        prevSource: clone(state.opponent.atkSource),
        prevCustomAtk: state.opponent.customAtk ? clone(state.opponent.customAtk) : null,
        prevCustomAtkNote: state.opponent.customAtkNote,
        prevCustomAtkPathwayId: state.opponent.customAtkPathwayId,
        prevAtkPathwayId: state.opponent.atkPathwayId,
        prevCustomAtkBasedOn: state.opponent.customAtkBasedOn || null,
        prevImportMeta: state.importMeta.oppAtk ? clone(state.importMeta.oppAtk) : null,
        label: source === "ocr" ? "截图导入对手" : "粘贴导入对手",
      };
      const base = clone(baseBefore);
      applied.forEach(([k, v]) => {
        if (OPP_ATK_KEYS.includes(k)) base[k] = v;
      });
      state.opponent.customAtk = base;
      state.opponent.customAtkPathwayId = curOpp.pathwayId || "demoness";
      state.opponent.customAtkNote = source === "ocr" ? "截图导入" : "粘贴导入";
      state.opponent.customAtkBasedOn = null;
      state.opponent.atkSource = { kind: "custom" };
      const impSet = new Set(appliedKeys.filter((k) => OPP_ATK_KEYS.includes(k)));
      const carryKeys = OPP_ATK_KEYS.filter(
        (k) => !impSet.has(k) && baseBefore[k] !== undefined && baseBefore[k] !== null && baseBefore[k] !== "",
      );
      state.importMeta.oppAtk = {
        source: source === "ocr" ? "ocr" : "paste",
        importMode: "pvp-defense",
        importedKeys: [...impSet],
        carryKeys,
        skippedKeys: (skippedKeys || []).filter((k) => OPP_ATK_KEYS.includes(k)),
        importTimestamp: Date.now(),
        reviewed: carryKeys.length === 0,
      };
    }

    if (!ui.isPreviewBannerVisible) {
      ui.importUndoByTarget[targetKey] = undoRecord;
    }
    ui.panelNotice = { tone: "ok", text: `已填入 ${applied.length} 项属性。`, undoTargetKey: targetKey };
    app.persist();
    app.renderBanners();
    app.renderToolbar();
    app.renderInputColumn();
    app.renderResultColumn();
  }

  function createImporterHostContext() {
    return {
      rootEl,
      ocrRefHref: OCR_REF_HREF,
      isPreviewMode: () => app.ui.isPreviewBannerVisible,
      getMode: () => app.state.mode,
      getTargetDescriptor: (targetKey) => getTargetDescriptor(targetKey),
      onApplyImport: (payload) => applyImportedStats(payload),
      onRedirectShareLink: (rawText) => {
        if (app.state.mode === "pve" || app.state.mode === "heal") {
          app.ui.panelNotice = {
            tone: "warn",
            text: "队友分享链接用于 PVP 测输出/测坦度，请先切换到 PVP 模式再使用「导入队友链接」。",
          };
          renderPanelNoticeInto(
            app,
            app.dom.panelNoticeSlot,
            app.state.mode === "heal" ? "myHeal" : undefined,
          );
        } else {
          app.ui.prefillShareText = rawText;
          app.ui.leftTab = "opponent";
          app.ui.panelDrawer = "import";
          app.renderInputColumn();
        }
      },
      onDialogVisibilityChange: (isOpen) => {
        app.ui.importDialogOpen = Boolean(isOpen);
        mobileBarCtrl.syncMobileBarVisibility();
      },
    };
  }

  async function requestOpenImportDialog({
    targetKey,
    tab = "paste",
    initialImageFile = null,
    triggerEl = null,
    fromOpenParam = false,
  } = {}) {
    if (app.ui.isPreviewBannerVisible) return;
    if (!importerLoader.hasSource) {
      app.ui.panelNotice = {
        tone: "warn",
        text: "面板导入模块暂未配置，请直接手动输入面板属性。",
      };
      renderPanelNoticeInto(app, app.dom.panelNoticeSlot);
      return;
    }

    const alreadyLoaded = importerLoader.getLoaded();
    if (!alreadyLoaded) {
      app.announceStatus("正在加载面板导入模块…");
      if (triggerEl && triggerEl.tagName === "BUTTON") {
        triggerEl.disabled = true;
      }
    }

    try {
      const mod = await importerLoader.load();
      if (triggerEl && triggerEl.tagName === "BUTTON" && triggerEl.isConnected) {
        triggerEl.disabled = false;
      }
      if (app.ui.isPreviewBannerVisible) return;
      mod.openImportDialog(createImporterHostContext(), {
        targetKey:
          targetKey ||
          app.ui.activePanelTargetKey ||
          (app.state.mode === "heal"
            ? "myHeal"
            : app.state.mode === "pvp-defense"
              ? "myDefense"
              : "myOffense"),
        tab,
        initialImageFile,
        triggerEl,
      });
      if (fromOpenParam) {
        app.clearSearchQuery({ openOnly: Boolean(app.ui.activePreset) });
      }
    } catch (err) {
      if (triggerEl && triggerEl.tagName === "BUTTON" && triggerEl.isConnected) {
        triggerEl.disabled = false;
      }
      app.ui.panelNotice = {
        tone: "warn",
        text: err?.message || "面板导入模块加载失败，请刷新页面后重试。",
      };
      renderPanelNoticeInto(app, app.dom.panelNoticeSlot);
    }
  }

  function bindGlobalPasteListener() {
    document.addEventListener("paste", (ev) => {
      const dlgOpen = Boolean(app.ui.importDialogOpen);
      if (dlgOpen && !OCR_REF_HREF) return;
      if (app.ui.isPreviewBannerVisible) return;
      const active = document.activeElement;
      if (
        !dlgOpen &&
        active &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable)
      ) {
        return;
      }
      const items = ev.clipboardData?.items;
      if (!items) return;
      let imgFile = null;
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          imgFile = items[i].getAsFile();
          break;
        }
      }
      if (!imgFile) return;
      ev.preventDefault();

      if (dlgOpen) {
        const mod = importerLoader.getLoaded();
        if (mod && typeof mod.handlePasteImage === "function") {
          mod.handlePasteImage(imgFile);
        }
        return;
      }
      const { state, ui } = app;
      const targetKey =
        state.mode === "heal"
          ? "myHeal"
          : state.mode === "pve"
            ? "myOffense"
            : ui.leftTab === "opponent"
              ? state.mode === "pvp-defense"
                ? "oppAtk"
                : "oppDef"
              : state.mode === "pvp-defense"
                ? "myDefense"
                : "myOffense";
      requestOpenImportDialog({ targetKey, tab: "ocr", initialImageFile: imgFile, triggerEl: active });
    });
  }

  function buildShell() {
    rootEl.replaceChildren();

    const bannerHost = el("div", "calc-banner-host");
    const toolbar = el("div", "calc-toolbar");
    const grid = el("div", "calc-grid");
    grid.id = "calc-workspace-grid";
    const inputCol = el("div", "calc-input-col");
    const resultCol = el("div", "calc-result-col");
    resultCol.id = "calc-results-anchor";
    grid.append(inputCol, resultCol);

    const mobileBar = el("div", "calc-mobile-bar");
    mobileBar.hidden = true;
    const mobileText = el("div", "calc-mobile-bar__stats");
    const mobileBtn = el("button", "calc-mobile-bar__btn", "看结果 ↓");
    mobileBtn.type = "button";
    mobileBtn.addEventListener("click", () => {
      resultCol.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    mobileBar.append(mobileText, mobileBtn);

    const liveStatus = el("span", "calc-sr-only");
    liveStatus.setAttribute("role", "status");
    liveStatus.setAttribute("aria-live", "polite");

    rootEl.append(bannerHost, toolbar, grid, mobileBar, liveStatus);

    app.dom = { bannerHost, toolbar, inputCol, resultCol, mobileBar, mobileText, liveStatus };

    app.renderBanners();
    app.renderToolbar();
    app.renderInputColumn();
    app.renderResultColumn();
    mobileBarCtrl.setupMobileBarObserver();
  }

  function bindHashChangeListener() {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    window.addEventListener("hashchange", () => {
      const rawHash = window.location?.hash || "";
      const decoded = decodeShareHash(DATA, rawHash);
      if (!decoded) return;
      if (!app.ui.isPreviewBannerVisible) {
        const currentStored = loadStoredState(DATA);
        app.ui.hadStoredBeforePreview = Boolean(currentStored || app.ui.hasPersistedInSession);
        app.ui.savedBeforePreview = clone(app.state);
      }
      app.state = decoded;
      app.ui.isPreviewBannerVisible = true;
      app.ui.isSampleBannerVisible = false;
      app.ui.isUsingDefaultOffenseSample = false;
      app.ui.activePreset = null;
      app.ui.panelDrawer = null;
      app.ui.panelNotice = null;
      app.ui.leftTab = "mine";
      app.clearImportUndo();
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
      app.announceStatus("已打开分享面板预览（不会改动你的本地面板）");
    });
  }

  buildShell();
  bindGlobalPasteListener();
  bindHashChangeListener();

  if (startup.openImport && !app.ui.isPreviewBannerVisible) {
    requestOpenImportDialog({
      tab: startup.importTab || "paste",
      fromOpenParam: true,
    });
  }

  return app;
}
