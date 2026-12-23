/* ==========================================================================
   ui/mobile-bar.mjs — Sticky Mobile Summary Bar & Viewport Observer
   Zero innerHTML.
   ========================================================================== */

import { el, fmtInt } from "./dom.mjs";

export function createMobileBarController(app) {
  let resultsInView = false;
  let lastMobileReady = false;
  const mobileMql =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 960px)")
      : null;
  const isNarrowViewport = () =>
    mobileMql
      ? Boolean(mobileMql.matches)
      : (typeof window !== "undefined" ? window.innerWidth : 1280) <= 960;

  function syncMobileBarVisibility() {
    if (!app.dom.mobileBar) return;
    app.dom.mobileBar.hidden =
      !lastMobileReady ||
      resultsInView ||
      !isNarrowViewport() ||
      Boolean(app.ui.importDialogOpen);
  }

  function updateMobileBar(res, ctx, ready) {
    lastMobileReady = ready;
    if (!ready || !res) {
      if (app.dom.mobileBar) app.dom.mobileBar.hidden = true;
      return;
    }
    app.dom.mobileText.replaceChildren();
    if (ctx.side === "heal") {
      app.dom.mobileText.append(
        el("span", "calc-mobile-bar__item tabular-nums", `治疗增强 ${Math.round(res.enhanced).toLocaleString("zh-CN")}`),
        el("span", "calc-mobile-bar__sep", "·"),
        el("span", "calc-mobile-bar__item tabular-nums", `意识操纵 ${fmtInt(res.rows?.[0]?.total)}`),
      );
    } else if (ctx.side === "offense") {
      app.dom.mobileText.append(
        el("span", "calc-mobile-bar__item tabular-nums", `伤害 ${fmtInt(res.expected)}`),
        el("span", "calc-mobile-bar__sep", "·"),
        el("span", "calc-mobile-bar__item tabular-nums", `暴击 ${(res.pCrit * 100).toFixed(1)}%`),
      );
    } else {
      app.dom.mobileText.append(
        el("span", "calc-mobile-bar__item tabular-nums", `承伤 ${fmtInt(res.expected)}`),
        el("span", "calc-mobile-bar__sep", "·"),
        el(
          "span",
          "calc-mobile-bar__item tabular-nums",
          ctx.maxHp > 0 ? `扛 ${(ctx.maxHp / res.expected).toFixed(1)} 下` : `减伤 ${(res.defRatio * 100).toFixed(1)}%`,
        ),
      );
    }
    syncMobileBarVisibility();
  }

  function setupMobileBarObserver() {
    if (typeof IntersectionObserver !== "function") return;
    const obs = new IntersectionObserver(
      (entries) => {
        resultsInView = entries.some((e) => e.isIntersecting);
        syncMobileBarVisibility();
      },
      { threshold: 0.12 },
    );
    obs.observe(app.dom.resultCol);
    if (mobileMql && typeof mobileMql.addEventListener === "function") {
      mobileMql.addEventListener("change", syncMobileBarVisibility);
    } else {
      window.addEventListener("resize", syncMobileBarVisibility);
    }
  }

  return {
    syncMobileBarVisibility,
    updateMobileBar,
    setupMobileBarObserver,
  };
}
