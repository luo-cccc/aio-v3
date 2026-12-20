/* ui/banners.mjs — Top Status Banners (Share Preview / Guide Preset / Sample). */

import { el, mkBtn } from "./dom.mjs";

export function renderBanners(app) {
  const { dom, ui } = app;
  dom.bannerHost.replaceChildren();

  if (ui.isPreviewBannerVisible) {
    const b = el("div", "calc-banner calc-banner--info");
    b.appendChild(el("span", "calc-banner__text", "正在看队友分享的面板（不会改掉你自己的数据）。"));
    const actions = el("div", "calc-banner__actions");
    const saveBtn = mkBtn("btn-primary btn-primary--sm", "存成我的面板", () => {
      ui.isPreviewBannerVisible = false;
      ui.savedBeforePreview = null;
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch {}
      app.persist();
      app.renderBanners();
      app.renderInputColumn();
    });
    const exitBtn = mkBtn("btn-outline btn-outline--sm", "退出，回到我的面板", () => {
      if (ui.savedBeforePreview) app.state = ui.savedBeforePreview;
      ui.savedBeforePreview = null;
      ui.isPreviewBannerVisible = false;
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch {}
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    actions.append(saveBtn, exitBtn);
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
      : `攻略预设视角：${viewPart}（${keepNote}）。`;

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
