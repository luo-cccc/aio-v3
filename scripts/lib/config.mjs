import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export const DEFAULT_SITE_URL = "https://zephyr-eyes.com";

export const CORE_STYLE_FILES = Object.freeze([
  "src/styles/core/00-fonts.css",
  "src/styles/core/01-reset.css",
  "src/styles/core/02-tokens.css",
  "src/styles/core/03-base.css",
  "src/styles/core/04-layout.css",
  "src/styles/core/05-primitives.css",
  "src/styles/core/06-components.css",
]);

export const PAGE_STYLE_ENTRIES = Object.freeze({
  home: "src/styles/pages/home.css",
  sections: "src/styles/pages/sections.css",
  article: "src/styles/pages/article.css",
  mechanics: "src/styles/pages/mechanics.css",
  calculator: "src/styles/pages/calculator.css",
  compat: "src/styles/pages/compat.css",
});

export const PAGE_JS_ENTRIES = Object.freeze({
  home: "src/js/pages/home.entry.mjs",
  sections: "src/js/pages/sections.entry.mjs",
  article: "src/js/pages/article.entry.mjs",
  mechanics: "src/js/pages/mechanics.entry.mjs",
});

// Backward-compatible alias exporting the core style basenames
export const STYLE_FILES = Object.freeze(
  CORE_STYLE_FILES.map((p) => p.replace(/^src\/styles\//, "")),
);

export const STATIC_EDGE_FILES = Object.freeze([
  "_headers",
  "_redirects",
  "robots.txt",
]);

export const ALLOWED_ASSET_EXTENSIONS = new Set([
  ".webp",
  ".jpg",
  ".jpeg",
  ".png",
  ".svg",
  ".avif",
  ".mp4",
  ".webm",
  ".ico",
  ".woff2",
]);

export const BUILT_ALLOWED_EXTENSIONS = new Set([
  ".html",
  ".css",
  ".js",
  ".json",
  ".txt",
  ".xml",
  ...ALLOWED_ASSET_EXTENSIONS,
]);

export const BUILT_SPECIAL_FILES = new Set([
  "_headers",
  "_redirects",
  "sitemap.xml",
  "llms.txt",
  "llms-full.txt",
  "feed.xml",
]);

export const MAX_ASSET_BYTES = 20 * 1024 * 1024; // 20 MiB safety margin under Cloudflare's 25 MiB limit.

export const REQUIRED_CORE_PAGES = Object.freeze([
  "index.html",
  "mechanics.html",
  "gvg.html",
  "pve.html",
  "combos.html",
  "calculator.html",
  "singer.html",
  "videos.html",
  "about.html",
  "guides.html",
]);

/**
 * Exact whitelist of all 6 preserved Singer legacy guide URLs and their 34 section anchors
 * (7 + 6 + 4 + 4 + 8 + 5 = 34). Any refactoring must preserve every URL and anchor losslessly.
 */
export const LEGACY_SINGER_GUIDE_ANCHORS = Object.freeze({
  "guide-singer-sequence7-gvg-10-12.html": Object.freeze([
    "gvg-1012-battle-record",
    "gvg-1012-attributes",
    "gvg-1012-equipment",
    "gvg-1012-skills",
    "gvg-1012-talents",
    "gvg-1012-marionettes",
    "gvg-1012-blessings",
  ]),
  "guide-singer-pvp-gvg-09-21.html": Object.freeze([
    "pvp-0921-equipment",
    "pvp-0921-skills",
    "pvp-0921-artifacts",
    "pvp-0921-battle-record",
    "pvp-0921-marionettes",
    "pvp-0921-talents-small-account",
  ]),
  "guide-singer-strategic-server.html": Object.freeze([
    "strategic-equipment",
    "strategic-artifacts",
    "strategic-marionettes",
    "strategic-skills",
  ]),
  "guide-singer-pve-09-15.html": Object.freeze([
    "pve-0915-equipment",
    "pve-0915-marionettes",
    "pve-0915-artifacts",
    "pve-0915-skills",
  ]),
  "guide-singer-pvp-gvg.html": Object.freeze([
    "talents",
    "equipment",
    "stats",
    "skills",
    "artifacts",
    "marionettes",
    "talent-switch",
    "small-account",
  ]),
  "guide-singer-pve.html": Object.freeze([
    "talents",
    "skills",
    "thresholds",
    "artifacts",
    "marionettes",
  ]),
});

export const BUDGETS = Object.freeze({
  heroDesktopBytes: 180 * 1024,
  heroMobileBytes: 60 * 1024,
  // HTML budgets
  indexHtmlRawBytes: 58 * 1024,
  indexHtmlGzipBytes: 16 * 1024,
  mechanicsHtmlRawBytes: 85 * 1024,
  combosHtmlRawBytes: 100 * 1024,
  combosHtmlGzipBytes: 18 * 1024,
  innerPageHtmlRawBytes: 48 * 1024,
  // CSS budgets (8-layer core + 6 per-page splits)
  coreCssRawBytes: 98 * 1024,
  coreCssGzipBytes: 21 * 1024,
  pageCssRawBytes: 48 * 1024,
  compatCssRawBytes: 4 * 1024,
  // JS budgets (zero-dep source-line-preserving Classic IIFE splits)
  coreJsRawBytes: 24 * 1024,
  coreJsGzipBytes: Math.round(7.5 * 1024),
  searchJsRawBytes: 15 * 1024,
  pageHomeJsRawBytes: 52 * 1024,
  pageHomeJsGzipBytes: 15 * 1024,
  pageSectionsJsRawBytes: 30 * 1024,
  pageSectionsJsGzipBytes: 9 * 1024,
  pageArticleJsRawBytes: 16 * 1024,
  pageArticleJsGzipBytes: Math.round(5.5 * 1024),
  pageMechanicsJsRawBytes: 52 * 1024,
  pageMechanicsJsGzipBytes: 15 * 1024,
  // Calculator & lazy chunks
  calcJsRawBytes: 424 * 1024,
  calcJsGzipBytes: 108 * 1024,
  calcImporterRawBytes: 100 * 1024,
  calcImporterGzipBytes: 29 * 1024,
  calcOcrRefRawBytes: 120 * 1024,
  // Search index
  searchIndexRawBytes: 40 * 1024,
  searchIndexGzipBytes: 12 * 1024,
  // Legacy alias keys kept for external callers
  siteCssRawBytes: 98 * 1024,
  siteJsRawBytes: 24 * 1024,
  calcCssRawBytes: 58 * 1024,
});

export const BANNED_TERMS = Object.freeze({
  global: Object.freeze([
    "白沐",
    "敛息藏锋",
    "镜面召唤",
    "80111",
    "80211",
    "断层第一",
    "贴身核爆",
    "801 杀机",
  ]),
  calculator: Object.freeze(["白沐", "baimu", "500 评分", "抖音白沐"]),
  legacyNoiseHtml: Object.freeze(["data-cipher", "btn-ripple"]),
  legacyNoiseJs: Object.freeze([
    "initCipherDecode",
    "initButtonRipples",
    "initTextCipher",
    "initButtonRipple",
  ]),
  legacyNoiseCss: Object.freeze(["btn-ripple", "hero-cinema-breath"]),
});

/**
 * Phase 2 full gate suite — all security, anchor, ID, CSP, lazy-img, lazy-chunk,
 * budget, mechanics page, AAA Mode Isolation, and 7-item legacy noise ban gates active.
 */
export const DEFAULT_PHASE_GATES = Object.freeze({
  legacySingerAnchors: true,
  uniquePageIds: true,
  singleCanonical: true,
  strictHtmlCsp: true,
  noLazyVisibleImg: true,
  zeroExternalResources: true,
  lazyChunkIsolation: true,
  budgets: true,
  requireMechanicsPage: true,
  strictAaaModeIsolation: true,
  banLegacyNoise: true,
});

const LOCAL_PATH_LEAK_RE = /(?:[A-Za-z]:\\Users\\|file:\/\/)/i;
const POSIX_LOCAL_PATH_RE = /(?<![:/\w])\/Users\//;

export function hasLocalPathLeak(text) {
  return LOCAL_PATH_LEAK_RE.test(text) || POSIX_LOCAL_PATH_RE.test(text);
}

export function shortHash(content) {
  return createHash("sha256").update(content, "utf8").digest("hex").slice(0, 8);
}
