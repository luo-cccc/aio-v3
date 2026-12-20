import { asArray } from "./escape.mjs";
import { renderHomePage } from "./pages/home.mjs";
import { renderMechanicsPage } from "./pages/mechanics.mjs";
import { renderCombatSectionPage } from "./pages/combat-section.mjs";
import { renderCombosPage } from "./pages/combos.mjs";
import { renderCalculatorPage } from "./pages/calculator.mjs";
import { renderSingerArchivePage } from "./pages/singer-archive.mjs";
import { renderGuideArticlePage } from "./pages/article.mjs";
import { renderCompatPages } from "./pages/compat.mjs";

/**
 * Resolve per-page CSS & JS bundles cleanly for both Phase 2 per-page split bundles
 * (`coreCssHref` + `pageCssMap[pageKey]` / `coreJsHref` + `pageJsMap[pageKey]`) and
 * backward-compatible legacy buildMeta (`cssHref` / `jsHref` / `calcCssHref` / `calcJsHref`).
 */
function resolvePageMeta(baseMeta, pageKey) {
  const cssHref = baseMeta.coreCssHref || baseMeta.cssHref || "static/site.css";
  const jsHref = baseMeta.coreJsHref || baseMeta.jsHref || "static/site.js";

  const extraCss = [];
  if (baseMeta.pageCssMap && baseMeta.pageCssMap[pageKey]) {
    extraCss.push(baseMeta.pageCssMap[pageKey]);
  } else if (pageKey === "calculator" && baseMeta.calcCssHref) {
    extraCss.push(baseMeta.calcCssHref);
  } else if (pageKey === "compat" && baseMeta.compatCssHref) {
    extraCss.push(baseMeta.compatCssHref);
  }

  const extraJs = [];
  if (baseMeta.pageJsMap && baseMeta.pageJsMap[pageKey]) {
    extraJs.push(baseMeta.pageJsMap[pageKey]);
  } else if (pageKey === "calculator" && baseMeta.calcJsHref) {
    extraJs.push(baseMeta.calcJsHref);
  }

  return {
    cssHref,
    jsHref,
    extraCss,
    extraJs,
    compatCssHref: baseMeta.pageCssMap?.compat || baseMeta.compatCssHref || "",
    searchIndexHref: baseMeta.searchIndexHref || "",
    searchJsHref: baseMeta.searchJsHref || "",
    buildDate: baseMeta.buildDate || "",
    imageDimensions: baseMeta.imageDimensions || new Map(),
  };
}

/**
 * Primary SSG entrypoint consumed by `scripts/build-public.mjs`.
 */
export function renderPages(siteModel, buildMeta = {}) {
  const pages = [
    renderHomePage(siteModel, resolvePageMeta(buildMeta, "home")),
    renderMechanicsPage(siteModel, resolvePageMeta(buildMeta, "mechanics")),
    renderCombatSectionPage(siteModel, resolvePageMeta(buildMeta, "sections"), "gvg"),
    renderCombatSectionPage(siteModel, resolvePageMeta(buildMeta, "sections"), "pve"),
    renderCombosPage(siteModel, resolvePageMeta(buildMeta, "sections")),
    renderCalculatorPage(siteModel, resolvePageMeta(buildMeta, "calculator")),
    renderSingerArchivePage(siteModel, resolvePageMeta(buildMeta, "sections")),
    ...asArray(siteModel.allGuides).map((guide) =>
      renderGuideArticlePage(guide, siteModel, resolvePageMeta(buildMeta, "article")),
    ),
    ...renderCompatPages(siteModel, resolvePageMeta(buildMeta, "compat")),
  ];

  return pages;
}
