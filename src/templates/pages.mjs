import { asArray } from "./escape.mjs";
import { renderHomePage } from "./pages/home.mjs";
import { renderCombatSectionPage } from "./pages/combat-section.mjs";
import { renderCombosPage } from "./pages/combos.mjs";
import { renderSingerArchivePage } from "./pages/singer-archive.mjs";
import { renderGuideArticlePage } from "./pages/article.mjs";
import { renderCompatPages } from "./pages/compat.mjs";

/**
 * Primary SSG entrypoint consumed by `scripts/build-public.mjs`.
 */
export function renderPages(
  siteModel,
  { cssHref = "static/site.css", jsHref = "static/site.js", buildDate = "", imageDimensions = new Map() } = {},
) {
  const buildMeta = { cssHref, jsHref, buildDate, imageDimensions };
  const pages = [
    renderHomePage(siteModel, buildMeta),
    renderCombatSectionPage(siteModel, buildMeta, "gvg"),
    renderCombatSectionPage(siteModel, buildMeta, "pve"),
    renderCombosPage(siteModel, buildMeta),
    renderSingerArchivePage(siteModel, buildMeta),
    ...asArray(siteModel.allGuides).map((guide) => renderGuideArticlePage(guide, siteModel, buildMeta)),
    ...renderCompatPages(siteModel, buildMeta),
  ];

  return pages;
}
