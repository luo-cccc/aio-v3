import { gzipSync } from "node:zlib";
import { DEFAULT_SITE_URL, shortHash } from "./config.mjs";
import { escapeHtml } from "./markdown.mjs";

export const SITEMAP_EXCLUDED_PAGES = Object.freeze(
  new Set(["videos.html", "about.html", "guides.html"]),
);

const SITEMAP_PRIORITY_ORDER = Object.freeze([
  ["index.html", "1.0"],
  ["gvg.html", "0.9"],
  ["pve.html", "0.9"],
  ["combos.html", "0.9"],
  ["calculator.html", "0.9"],
  ["mechanics.html", "0.85"],
  ["singer.html", "0.8"],
]);

const ENTITY_TYPE_BOOST = Object.freeze({
  guide: 16,
  combo: 14,
  tool: 10,
  skill: 8,
});

export function normalizeSiteUrl(rawUrl = DEFAULT_SITE_URL) {
  return String(rawUrl || DEFAULT_SITE_URL)
    .trim()
    .replace(/\/+$/, "");
}

export function buildCanonicalUrl(siteUrl, pagePath = "index.html") {
  const base = normalizeSiteUrl(siteUrl);
  const cleanPath = String(pagePath || "index.html").replace(/^\/+/, "");
  if (!cleanPath || cleanPath === "index.html") {
    return `${base}/`;
  }
  return `${base}/${cleanPath}`;
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Serialize JSON-LD safely for embedding inside `<script type="application/ld+json">`.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so `</script>` or HTML-comment breakouts are impossible
 * while remaining 100% valid JSON that round-trips identically through `JSON.parse()`.
 */
export function serializeSafeJsonLd(payload) {
  const serialized = JSON.stringify(payload)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  // Self-verify JSON round-trip safety
  JSON.parse(serialized);
  return serialized;
}

export function buildSiteJsonLd(site, siteUrl) {
  const base = normalizeSiteUrl(siteUrl || site?.siteUrl);
  const name = String(site?.profile?.name || "老洛MMO");
  const description = String(site?.profile?.shortBio || site?.footer?.note || "");
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name,
    url: `${base}/`,
    description,
    inLanguage: "zh-CN",
    publisher: {
      "@type": "Person",
      name,
    },
  };
}

function parseChineseDateToIso(text) {
  const str = String(text ?? "");
  const cn = str.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (cn) {
    return `${cn[1]}-${cn[2].padStart(2, "0")}-${cn[3].padStart(2, "0")}`;
  }
  const iso = str.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return iso ? iso[1] : "";
}

export function buildGuideJsonLd(guide, site, siteUrl) {
  const base = normalizeSiteUrl(siteUrl || site?.siteUrl);
  const authorName = String(site?.profile?.name || "老洛MMO");
  const datePublished = parseChineseDateToIso(guide.published);
  const dateModified = parseChineseDateToIso(guide.updated) || datePublished;
  const payload = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: String(guide.title || ""),
    description: String(guide.verdict || guide.summary || guide.intro || ""),
    url: buildCanonicalUrl(base, guide.url),
    inLanguage: "zh-CN",
    author: {
      "@type": "Person",
      name: authorName,
    },
    publisher: {
      "@type": "Organization",
      name: authorName,
    },
  };
  if (datePublished) payload.datePublished = datePublished;
  if (dateModified) payload.dateModified = dateModified;
  if (guide.heroImage && guide.heroImage.startsWith("assets/")) {
    payload.image = `${base}/${guide.heroImage}`;
  }
  if (Array.isArray(guide.tags) && guide.tags.length) {
    payload.keywords = guide.tags.join(", ");
  }
  return payload;
}

/**
 * Generate Canonical, OpenGraph, and safe JSON-LD metadata tags for Phase 2+ page templates.
 */
export function buildSeoHeadMeta({
  siteUrl = DEFAULT_SITE_URL,
  pagePath = "index.html",
  title = "",
  description = "",
  type = "website",
  siteName = "老洛MMO",
  image = "",
  jsonLd = null,
} = {}) {
  const base = normalizeSiteUrl(siteUrl);
  const canonicalHref = buildCanonicalUrl(base, pagePath);
  const tags = [
    `<meta property="og:type" content="${escapeHtml(type)}" />`,
    `<meta property="og:locale" content="zh_CN" />`,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalHref)}" />`,
  ];

  if (image) {
    const absImage = /^https:\/\//i.test(image)
      ? image
      : `${base}/${String(image).replace(/^\/+/, "")}`;
    tags.push(`<meta property="og:image" content="${escapeHtml(absImage)}" />`);
  }

  if (jsonLd) {
    tags.push(`<script type="application/ld+json">${serializeSafeJsonLd(jsonLd)}</script>`);
  }

  return {
    canonicalHref,
    headHtml: tags.join("\n  "),
  };
}

/**
 * Normalize Chinese/English text for zero-dependency client & unit-test search matching.
 * Uses NFKC so fullwidth Latin/digits (`ＧＶＧ`, `Ｓ２`) fold to ASCII seamlessly.
 */
export function normalizeSearchText(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeSearchQuery(query) {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  return normalized.split(/\s+/).filter(Boolean);
}

/**
 * Multi-term weighted scorer for Chinese & Latin queries.
 * Every query token must match at least one field; higher weights reward exact/prefix title matches,
 * tags, and guide/combo priority over secondary keyword matches.
 */
export function scoreSearchItem(item, tokens) {
  if (!tokens.length) return 0;

  const title = normalizeSearchText(item.title);
  const tags = (item.tags || []).map((t) => normalizeSearchText(t));
  const summary = normalizeSearchText(item.summary);
  const keywords = normalizeSearchText(item.keywords);
  const code = normalizeSearchText(item.code);

  let totalScore = 0;
  for (const token of tokens) {
    let tokenScore = 0;

    if (title === token) {
      tokenScore = Math.max(tokenScore, 140);
    } else if (title.startsWith(token)) {
      tokenScore = Math.max(tokenScore, 110);
    } else if (title.includes(token)) {
      tokenScore = Math.max(tokenScore, 85);
    }

    for (const tag of tags) {
      if (tag === token) {
        tokenScore = Math.max(tokenScore, 75);
      } else if (tag.includes(token)) {
        tokenScore = Math.max(tokenScore, 55);
      }
    }

    if (summary.includes(token)) {
      tokenScore = Math.max(tokenScore, 40);
    }

    if (keywords.includes(token)) {
      tokenScore = Math.max(tokenScore, 28);
    }

    if (code && code.includes(token)) {
      tokenScore = Math.max(tokenScore, 20);
    }

    if (tokenScore === 0) return 0;
    totalScore += tokenScore;
  }

  // Exact full-phrase title boost when multi-word query matches title contiguously
  if (tokens.length > 1) {
    const fullQuery = tokens.join(" ");
    const compactQuery = tokens.join("");
    if (title.includes(fullQuery) || title.replaceAll(" ", "").includes(compactQuery)) {
      totalScore += 45;
    }
  }

  return totalScore + (ENTITY_TYPE_BOOST[item.type] || 0);
}

export function searchIndexItems(indexData, query, { limit = 20, type = "" } = {}) {
  const tokens = tokenizeSearchQuery(query);
  if (!tokens.length) return [];

  const items = Array.isArray(indexData?.items) ? indexData.items : [];
  const scored = [];
  for (const item of items) {
    if (type && item.type !== type) continue;
    const score = scoreSearchItem(item, tokens);
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.item.title || "").localeCompare(String(b.item.title || ""), "zh-Hans-CN");
  });

  return scored.slice(0, Math.max(1, limit)).map((entry) => ({
    ...entry.item,
    score: entry.score,
  }));
}

/**
 * Build static full-site search index (`static/search-index.<hash>.json`) covering 4 entity types:
 * - `guide`: all Demoness & Singer guides
 * - `combo`: all Demoness & Singer combos WITH verbatim `code` for 1-click copy from search dialog
 * - `skill`: all Demoness mechanics skills linking to `mechanics.html#<id>`
 * - `tool`: 4 S2 calculator presets / import entrypoints
 */
export function buildSearchIndex(siteModel) {
  const items = [];

  // 1. Guides
  for (const guide of siteModel.allGuides || []) {
    const sectionTitles = (guide.sections || []).map((s) => s.title).filter(Boolean);
    const keywordParts = [
      guide.classId === "demoness" ? "魔女 刺客" : "歌颂者 留档",
      guide.category === "gvg" ? "GVG PVP 团战" : guide.category === "pve" ? "PVE 副本" : "留档",
      guide.playstyle,
      guide.patch,
      guide.applicability,
      ...sectionTitles,
    ].filter(Boolean);

    items.push({
      type: "guide",
      id: guide.id,
      title: guide.title,
      url: guide.url,
      classId: guide.classId,
      category: guide.category,
      tags: guide.tags || [],
      summary: guide.verdict || guide.summary || "",
      keywords: keywordParts.join(" "),
    });
  }

  // 2. Combos (explicitly includes verbatim `code` for instant 1-click copy)
  for (const combo of siteModel.allCombos || []) {
    const keywordParts = [
      combo.classId === "demoness" ? "魔女 连招 一键辅助" : "歌颂者 连招 一键辅助",
      combo.branch,
      combo.version,
      combo.note,
    ].filter(Boolean);

    items.push({
      type: "combo",
      id: combo.id,
      title: combo.title,
      url: `combos.html#combo-${combo.id}`,
      classId: combo.classId,
      branch: combo.branch,
      tags: Array.isArray(combo.tags) ? combo.tags : [],
      summary: combo.scenario || combo.note || "",
      code: String(combo.code || ""),
      keywords: keywordParts.join(" "),
    });
  }

  // 3. Skills (Demoness mechanics ledger -> mechanics.html#<skill.id>)
  for (const skill of siteModel.demoness?.mechanics?.skills || []) {
    const ratioNote =
      skill.pvpRatio && skill.pvpRatio !== skill.pveRatio
        ? `PVE ${skill.pveRatio} / PVP ${skill.pvpRatio}`
        : skill.pveRatio || "";
    const summaryParts = [skill.slotType, skill.cd, ratioNote, skill.summary].filter(Boolean);
    items.push({
      type: "skill",
      id: skill.id,
      title: skill.name,
      url: `mechanics.html#${skill.id}`,
      classId: "demoness",
      tags: Array.isArray(skill.categories) ? skill.categories : [],
      summary: summaryParts.join(" · "),
      keywords: [skill.slotType, skill.resource, "魔女 技能 途径机制"].filter(Boolean).join(" "),
    });
  }

  // 4. S2 Calculator Tool Entrypoints
  const calc = siteModel.calculator || {};
  const dungeonNames = (calc.dungeons || []).map((d) => d.name).join(" ");
  const pathwayNames = (calc.pathways || []).map((p) => p.name).join(" ");

  const toolItems = [
    {
      type: "tool",
      id: "calc-pve",
      title: "S2 属性计算器 · PVE 打本测算",
      url: "calculator.html?mode=pve",
      classId: "demoness",
      tags: ["计算器", "PVE", "属性收益"],
      summary: "内置 8 个 S2 副本与全 7 途径系数，一键算清破防、穿刺、暴击、技增词条收益与溢出门槛。",
      keywords: `属性计算器 打本 洗词条 溢出 ${dungeonNames} ${pathwayNames}`.trim(),
    },
    {
      type: "tool",
      id: "calc-pvp-offense",
      title: "S2 属性计算器 · PVP 测输出",
      url: "calculator.html?mode=pvp-offense",
      classId: "demoness",
      tags: ["计算器", "PVP", "GVG", "输出"],
      summary: "对比脆皮、同战常规与高防前排三档目标，实测进攻面板词条收益与换装归因。",
      keywords: `属性计算器 打架 破防 忽视 穿刺 暴击 GVG ${pathwayNames}`.trim(),
    },
    {
      type: "tool",
      id: "calc-pvp-defense",
      title: "S2 属性计算器 · PVP 测坦度",
      url: "calculator.html?mode=pvp-defense",
      classId: "demoness",
      tags: ["计算器", "PVP", "GVG", "生存"],
      summary: "面对爆发魔女、常规输出与高破甲近战，测算防御、护甲、格挡与抗暴的真实承伤变化。",
      keywords: `属性计算器 扛伤 防御 格挡 抗暴 技抵 减伤 ${pathwayNames}`.trim(),
    },
    {
      type: "tool",
      id: "calc-import",
      title: "S2 属性计算器 · 面板导入 / 截图识别",
      url: "calculator.html?mode=pve&open=import",
      classId: "demoness",
      tags: ["计算器", "导入", "OCR"],
      summary: "本地粘贴文本或上传面板截图直接识别填入，零上传、一键对比换装前后收益。",
      keywords: "截图 识别 OCR 粘贴 面板 导入 属性计算器",
    },
  ];
  items.push(...toolItems);

  const data = {
    version: 1,
    counts: {
      guide: (siteModel.allGuides || []).length,
      combo: (siteModel.allCombos || []).length,
      skill: (siteModel.demoness?.mechanics?.skills || []).length,
      tool: toolItems.length,
    },
    items,
  };

  const json = JSON.stringify(data);
  const hash = shortHash(json);
  const relPath = `static/search-index.${hash}.json`;

  return {
    data,
    json,
    hash,
    relPath,
    href: relPath,
    bytes: Buffer.byteLength(json, "utf8"),
    gzipBytes: gzipSync(json).length,
  };
}

function getSitemapEntryMeta(pagePath) {
  for (let i = 0; i < SITEMAP_PRIORITY_ORDER.length; i += 1) {
    if (SITEMAP_PRIORITY_ORDER[i][0] === pagePath) {
      return { rank: i, priority: SITEMAP_PRIORITY_ORDER[i][1] };
    }
  }
  if (pagePath.startsWith("guide-demoness-")) {
    return { rank: 100, priority: "0.85" };
  }
  if (pagePath.startsWith("guide-singer-")) {
    return { rank: 200, priority: "0.7" };
  }
  return { rank: 300, priority: "0.6" };
}

/**
 * Generate standard XML Sitemap excluding compat redirect pages (`videos/about/guides.html`)
 * and any page marked `noindex`.
 */
export function buildSitemapXml({ pages = [], siteUrl = DEFAULT_SITE_URL, buildDate = "" } = {}) {
  const base = normalizeSiteUrl(siteUrl);
  const eligible = [];

  for (const page of pages) {
    const pagePath = String(page?.path || "").trim();
    if (!pagePath || !pagePath.endsWith(".html")) continue;
    if (SITEMAP_EXCLUDED_PAGES.has(pagePath)) continue;
    if (typeof page.html === "string" && /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(page.html)) {
      continue;
    }
    eligible.push({ pagePath, ...getSitemapEntryMeta(pagePath) });
  }

  eligible.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.pagePath.localeCompare(b.pagePath, "en");
  });

  const lastmodTag = /^\d{4}-\d{2}-\d{2}$/.test(String(buildDate || ""))
    ? `\n    <lastmod>${escapeXml(buildDate)}</lastmod>`
    : "";

  const urlsXml = eligible
    .map(
      ({ pagePath, priority }) =>
        `  <url>\n    <loc>${escapeXml(buildCanonicalUrl(base, pagePath))}</loc>${lastmodTag}\n    <priority>${priority}</priority>\n  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
}
