/* ui/banners.mjs — Top Status Banners (Share Preview / Guide Preset / Sample). */

import {
  ALL_DEFENSE_KEYS,
  ALL_OFFENSE_KEYS,
  OPP_ATK_KEYS,
  OPP_DEF_KEYS,
  clone,
  sanitizeMap,
} from "../state/schema.mjs";
import { MAX_LIBRARY_ITEMS } from "../state/store.mjs";
import { mergePreviewIntoSavedState } from "../state/codec.mjs";
import { el, mkBtn } from "./dom.mjs";

function clearUrlHashAndSearch() {
  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch {}
}

function nextUniqueLibName(list, baseName) {
  const taken = new Set((list || []).map((x) => x.name));
  if (!taken.has(baseName)) return baseName;
  for (let i = 2; i <= 99; i += 1) {
    const candidate = `${baseName} ${i}`.slice(0, 18);
    if (!taken.has(candidate)) return candidate;
  }
  return `${baseName}-${Date.now().toString(36).slice(-3)}`.slice(0, 18);
}

export function renderBanners(app) {
  const { data, state, dom, ui } = app;
  dom.bannerHost.replaceChildren();

  if (ui.isPreviewBannerVisible) {
    const b = el("div", "calc-banner calc-banner--info");
    b.appendChild(el("span", "calc-banner__text", "正在看队友分享的面板（不会改掉你自己的数据）。"));
    const actions = el("div", "calc-banner__actions");

    const saveCurrentBtn = mkBtn("btn-primary btn-primary--sm", "覆盖当前模式（保留方案库）", () => {
      const merged = mergePreviewIntoSavedState(ui.savedBeforePreview, state, data);
      app.state = merged;
      ui.isPreviewBannerVisible = false;
      ui.savedBeforePreview = null;
      ui.hadStoredBeforePreview = true;
      ui.isSampleBannerVisible = false;
      ui.isUsingDefaultOffenseSample = false;
      ui.panelDrawer = null;
      app.clearImportUndo();
      ui.panelNotice = {
        tone: "ok",
        text: "已保存到当前模式，原有的面板库与其他模式数据均已保留。",
      };
      clearUrlHashAndSearch();
      app.persist();
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    actions.appendChild(saveCurrentBtn);

    // Optional branch: save shared combat build directly into library without overwriting current active panel
    if (state.mode !== "heal") {
      const isDefPreview = state.mode === "pvp-defense";
      const panelKind = isDefPreview ? "defense" : "offense";
      const rawStats = isDefPreview ? state.myDefense : state.myOffense;
      const cleanedStats = sanitizeMap(rawStats, isDefPreview ? ALL_DEFENSE_KEYS : ALL_OFFENSE_KEYS);
      if (Object.keys(cleanedStats).length > 0) {
        const saveToLibBtn = mkBtn("btn-outline btn-outline--sm", "另存为方案库", () => {
          const base = ui.savedBeforePreview ? clone(ui.savedBeforePreview) : clone(state);
          const libList = base.library[panelKind];
          const libName = panelKind === "offense" ? "攻击面板库" : "防御面板库";
          if (libList.length >= MAX_LIBRARY_ITEMS) {
            ui.panelNotice = {
              tone: "warn",
              text: `${libName}已满（最多 ${MAX_LIBRARY_ITEMS} 套），请先退出删除旧方案再另存。`,
            };
            app.renderPanelNoticeInto(dom.panelNoticeSlot);
            return;
          }
          const name = nextUniqueLibName(libList, "分享方案");
          const entry = {
            id: `${panelKind}-${Date.now().toString(36)}`,
            name,
            stats: cleanedStats,
          };
          if (panelKind === "offense") entry.pathwayId = state.myPathway || "demoness";
          libList.unshift(entry);
          app.state = base;
          ui.isPreviewBannerVisible = false;
          ui.savedBeforePreview = null;
          ui.hadStoredBeforePreview = true;
          ui.isSampleBannerVisible = false;
          ui.isUsingDefaultOffenseSample = false;
          ui.panelDrawer = null;
          if (app.state.mode === "pve" || app.state.mode === "heal") ui.leftTab = "mine";
          app.clearImportUndo();
          ui.panelNotice = {
            tone: "ok",
            text: `已另存至${libName}：「${name}」，未改动你当前面板。`,
          };
          clearUrlHashAndSearch();
          app.persist();
          app.renderBanners();
          app.renderToolbar();
          app.renderInputColumn();
          app.renderResultColumn();
        });
        actions.appendChild(saveToLibBtn);
      }
    }

    // Optional branch: import teammate's shared stats as PVP opponent without touching user's own panels
    const sharedOppDef = sanitizeMap(state.myDefense, OPP_DEF_KEYS);
    const sharedOppAtk = sanitizeMap(state.myOffense, OPP_ATK_KEYS);
    const hasSharedDef = Object.keys(sharedOppDef).length > 0;
    const hasSharedAtk = Object.keys(sharedOppAtk).length > 0;
    if (hasSharedDef || hasSharedAtk) {
      const importAsDefOpp =
        (state.mode === "pvp-defense" && hasSharedDef) || (!hasSharedAtk && hasSharedDef);
      const oppLabel = importAsDefOpp ? "导入为 PVP 对手（测输出）" : "导入为 PVP 对手（测坦度）";
      const asOppBtn = mkBtn("btn-outline btn-outline--sm", oppLabel, () => {
        const base = ui.savedBeforePreview ? clone(ui.savedBeforePreview) : clone(state);
        if (importAsDefOpp) {
          base.mode = "pvp-offense";
          base.opponent.customDef = sharedOppDef;
          base.opponent.customDefNote = "队友分享";
          base.opponent.customDefBasedOn = null;
          base.opponent.defSource = { kind: "custom" };
          if (base.importMeta) base.importMeta.oppDef = null;
        } else {
          base.mode = "pvp-defense";
          base.opponent.customAtk = sharedOppAtk;
          base.opponent.customAtkPathwayId = state.myPathway || "demoness";
          base.opponent.atkPathwayId = state.myPathway || "demoness";
          base.opponent.customAtkNote = "队友分享";
          base.opponent.customAtkBasedOn = null;
          base.opponent.atkSource = { kind: "custom" };
          if (base.importMeta) base.importMeta.oppAtk = null;
        }
        app.state = base;
        ui.isPreviewBannerVisible = false;
        ui.savedBeforePreview = null;
        ui.hadStoredBeforePreview = true;
        ui.isSampleBannerVisible = false;
        ui.isUsingDefaultOffenseSample = false;
        ui.leftTab = "mine";
        ui.panelDrawer = null;
        app.clearImportUndo();
        ui.panelNotice = {
          tone: "ok",
          text: importAsDefOpp
            ? "已将队友防御设为 PVP 对手，你自己的面板与方案库未改动。"
            : "已将队友进攻设为 PVP 对手，你自己的面板与方案库未改动。",
        };
        clearUrlHashAndSearch();
        app.persist();
        app.renderBanners();
        app.renderToolbar();
        app.renderInputColumn();
        app.renderResultColumn();
      });
      actions.appendChild(asOppBtn);
    }

    const exitBtn = mkBtn("btn-outline btn-outline--sm", "退出，回到我的面板", () => {
      const restoreSample = !ui.hadStoredBeforePreview;
      if (ui.savedBeforePreview) app.state = ui.savedBeforePreview;
      ui.savedBeforePreview = null;
      ui.isPreviewBannerVisible = false;
      ui.hadStoredBeforePreview = false;
      ui.panelDrawer = null;
      ui.panelNotice = null;
      app.clearImportUndo();
      if (app.state.mode === "pve" || app.state.mode === "heal") ui.leftTab = "mine";
      if (restoreSample) {
        ui.isSampleBannerVisible = true;
        ui.isUsingDefaultOffenseSample = true;
      }
      clearUrlHashAndSearch();
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    actions.appendChild(exitBtn);
    b.appendChild(actions);
    dom.bannerHost.appendChild(b);
    return;
  }

  if (ui.activePreset) {
    const { query, hasStoredStats } = ui.activePreset;
    const b = el("div", "calc-banner calc-banner--info");
    b.setAttribute("role", "status");

    const from = query.from;
    const viewPart = query.summaryLabel ? `已切换至「${query.summaryLabel}」` : "已按攻略视角打开";
    const keepNote = hasStoredStats
      ? "未改动你本地保存的面板数值"
      : "已先放一套参考面板，可直接改成你自己的属性";
    const text = from
      ? `来自「${from.title}」：${viewPart}（${keepNote}）。`
      : `预设视角：${viewPart}（${keepNote}）。`;

    b.appendChild(el("span", "calc-banner__text", text));

    const actions = el("div", "calc-banner__actions");
    if (from && from.href) {
      const backLabel =
        from.kind === "combo"
          ? "返回来源连招"
          : from.kind === "hub"
            ? `返回${from.title}`
            : "返回来源攻略";
      const backLink = el("a", "btn-outline btn-outline--sm", backLabel);
      backLink.href = from.href;
      actions.appendChild(backLink);
    }

    actions.appendChild(mkBtn("btn-outline btn-outline--sm", "恢复上次视角", () => app.restorePresetView()));

    const closeBtn = mkBtn("calc-notice-close", "×", () => app.dismissPresetBanner());
    closeBtn.setAttribute("aria-label", "关闭预设来源提示");
    actions.appendChild(closeBtn);

    b.appendChild(actions);
    dom.bannerHost.appendChild(b);
    return;
  }

  if (ui.isSampleBannerVisible) {
    const b = el("div", "calc-banner calc-banner--subtle");
    b.appendChild(
      el(
        "span",
        "calc-banner__text",
        "已先放了一套参考面板方便上手，直接改成你自己的属性就行，或者点左侧面板里的「清空」从头填。",
      ),
    );
    dom.bannerHost.appendChild(b);
  }
}
