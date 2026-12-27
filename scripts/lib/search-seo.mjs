import { gzipSync } from "node:zlib";
import { DEFAULT_SITE_URL, shortHash } from "./config.mjs";
import { COMBO_PATHWAYS, parseGuideTimestampMs } from "./content.mjs";
import { escapeHtml } from "./markdown.mjs";

const COMBO_PATHWAY_MAP = new Map(COMBO_PATHWAYS.map((item) => [item.id, item]));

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

const AUTHOR_KNOWS_ABOUT = Object.freeze([
  "诡秘之主",
  "魔女途径",
  "刺客途径",
  "歌颂者",
  "GVG团战",
  "PVE副本",
]);

function extractPlatformUrls(site) {
  return (Array.isArray(site?.platforms) ? site.platforms : [])
    .map((platform) => String(platform?.url || "").trim())
    .filter((url) => /^https:\/\//i.test(url));
}

function getGuideSectionLabel(guide) {
  if (guide?.classId === "singer" || guide?.category === "archive") {
    return "歌颂者留档";
  }
  if (guide?.classId === "singer-s2") {
    return guide?.category === "pve" ? "歌颂者 S2 PVE" : "歌颂者 S2 GVG";
  }
  if (guide?.category === "pve") {
    return "魔女 PVE";
  }
  return "魔女 GVG";
}

function extractLatestIsoDate(...texts) {
  let latest = "";
  for (const raw of texts) {
    const str = String(raw ?? "");
    for (const m of str.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日/g)) {
      const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
      if (iso > latest) latest = iso;
    }
    for (const m of str.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
      const iso = `${m[1]}-${m[2]}-${m[3]}`;
      if (iso > latest) latest = iso;
    }
  }
  return latest;
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function toRfc822Date(isoDate) {
  const iso = isIsoDate(isoDate) ? String(isoDate) : "2026-12-20";
  return new Date(`${iso}T00:00:00Z`).toUTCString();
}

export function buildSiteJsonLd(site, siteUrl) {
  const base = normalizeSiteUrl(siteUrl || site?.siteUrl);
  const name = String(site?.profile?.name || "老洛MMO");
  const description = String(site?.profile?.shortBio || site?.footer?.note || "");
  const sameAs = extractPlatformUrls(site);
  const publisher = {
    "@type": "Person",
    name,
    url: `${base}/`,
    ...(sameAs.length ? { sameAs } : {}),
    knowsAbout: AUTHOR_KNOWS_ABOUT,
  };
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name,
    alternateName: ["老洛MMO攻略站", "诡秘之主老洛攻略"],
    url: `${base}/`,
    description,
    inLanguage: "zh-CN",
    about: {
      "@type": "VideoGame",
      name: "诡秘之主",
    },
    publisher,
  };
}

export function parseChineseDateToIso(text) {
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
  const sameAs = extractPlatformUrls(site);
  const canonicalUrl = buildCanonicalUrl(base, guide.url);
  const datePublished = parseChineseDateToIso(guide.publishedAt) || parseChineseDateToIso(guide.published);
  const dateModified = extractLatestIsoDate(guide.updated, guide.publishedAt, guide.published) || datePublished;
  const abstract = String(guide.verdict || guide.summary || "").trim();
  const payload = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: String(guide.title || ""),
    description: String(guide.verdict || guide.summary || guide.intro || ""),
    url: canonicalUrl,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
    articleSection: getGuideSectionLabel(guide),
    inLanguage: "zh-CN",
    about: {
      "@type": "VideoGame",
      name: "诡秘之主",
    },
    author: {
      "@type": "Person",
      name: authorName,
      url: `${base}/`,
      ...(sameAs.length ? { sameAs } : {}),
    },
    publisher: {
      "@type": "Organization",
      name: authorName,
      url: `${base}/`,
    },
    isPartOf: {
      "@type": "WebSite",
      name: authorName,
      url: `${base}/`,
    },
  };
  if (abstract) payload.abstract = abstract;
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

export function buildBreadcrumbJsonLd(items = [], siteUrl = DEFAULT_SITE_URL) {
  const base = normalizeSiteUrl(siteUrl);
  const list = (Array.isArray(items) ? items : [])
    .filter((item) => item && String(item.name || "").trim() && String(item.path || "").trim())
    .map((item, idx) => {
      const rawPath = String(item.path).trim();
      const itemUrl = /^https:\/\//i.test(rawPath) ? rawPath : buildCanonicalUrl(base, rawPath);
      return {
        "@type": "ListItem",
        position: idx + 1,
        name: String(item.name).trim(),
        item: itemUrl,
      };
    });
  if (!list.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: list,
  };
}

export function buildCollectionJsonLd({
  name = "",
  description = "",
  pagePath = "index.html",
  items = [],
  site = null,
  siteUrl = "",
} = {}) {
  const base = normalizeSiteUrl(siteUrl || site?.siteUrl);
  const authorName = String(site?.profile?.name || "老洛MMO");
  const listItems = (Array.isArray(items) ? items : [])
    .filter((item) => item && String(item.name || item.title || "").trim() && String(item.url || item.path || "").trim())
    .map((item, idx) => {
      const rawUrl = String(item.url || item.path).trim();
      const resolvedUrl = /^https:\/\//i.test(rawUrl) ? rawUrl : buildCanonicalUrl(base, rawUrl);
      return {
        "@type": "ListItem",
        position: idx + 1,
        name: String(item.name || item.title).trim(),
        url: resolvedUrl,
      };
    });
  const payload = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: String(name || "").trim(),
    url: buildCanonicalUrl(base, pagePath),
    inLanguage: "zh-CN",
    about: {
      "@type": "VideoGame",
      name: "诡秘之主",
    },
    isPartOf: {
      "@type": "WebSite",
      name: authorName,
      url: `${base}/`,
    },
  };
  if (String(description || "").trim()) {
    payload.description = String(description).trim();
  }
  if (listItems.length) {
    payload.mainEntity = {
      "@type": "ItemList",
      numberOfItems: listItems.length,
      itemListElement: listItems,
    };
  }
  return payload;
}

export function buildCalculatorJsonLd(siteModel, siteUrl = "") {
  const site = siteModel?.site || siteModel || {};
  const base = normalizeSiteUrl(siteUrl || site?.siteUrl);
  const authorName = String(site?.profile?.name || "老洛MMO");
  const sameAs = extractPlatformUrls(site);
  const dungeonCount = Array.isArray(siteModel?.calculator?.dungeons) ? siteModel.calculator.dungeons.length : 8;
  const pathwayCount = Array.isArray(siteModel?.calculator?.pathways) ? siteModel.calculator.pathways.length : 7;
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "S2 属性收益计算器",
    url: buildCanonicalUrl(base, "calculator.html"),
    description: `《诡秘之主》S2 属性收益计算器，内置 ${dungeonCount} 个副本与全 ${pathwayCount} 途径系数，支持 PVE 打本、PVP 输出与坦度测算及本地面板导入。`,
    inLanguage: "zh-CN",
    applicationCategory: "GameApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "CNY",
    },
    featureList: [
      `PVE 打本测算（${dungeonCount} 个 S2 副本）`,
      "PVP 输出测算（3 档目标预设与神性等级缩放）",
      "PVP 坦度测算（3 档对手预设）",
      "观众治疗换算（进攻换算 / 直填模式与目标反推）",
      `全 ${pathwayCount} 途径系数、非凡物质词条对比与溢出门槛提示`,
      "本地文本粘贴与双屏截图合并识别导入（零上传）",
    ],
    about: {
      "@type": "VideoGame",
      name: "诡秘之主",
    },
    author: {
      "@type": "Person",
      name: authorName,
      url: `${base}/`,
      ...(sameAs.length ? { sameAs } : {}),
    },
  };
}

export function buildMechanicsJsonLd(siteModel, siteUrl = "") {
  const site = siteModel?.site || {};
  const mechanics = siteModel?.demoness?.mechanics || {};
  const base = normalizeSiteUrl(siteUrl || site?.siteUrl);
  const authorName = String(site?.profile?.name || "老洛MMO");
  const sameAs = extractPlatformUrls(site);
  const skillCount = Array.isArray(mechanics.skills) ? mechanics.skills.length : 20;
  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: String(mechanics.title || "S2「渎神者」刺客（魔女）途径实装机制与双流派参考"),
    description: `整理《诡秘之主》S2 刺客（魔女）途径双流派「杀机（近战）」「灾厄（远程）」核心机制、PvE/PvP 差异与 ${skillCount} 项技能倍率台账。`,
    url: buildCanonicalUrl(base, "mechanics.html"),
    inLanguage: "zh-CN",
    about: {
      "@type": "VideoGame",
      name: "诡秘之主",
    },
    keywords: "诡秘之主, 魔女途径, 刺客途径, 杀机, 灾厄, S2 渎神者, 技能倍率",
    author: {
      "@type": "Person",
      name: authorName,
      url: `${base}/`,
      ...(sameAs.length ? { sameAs } : {}),
    },
    isPartOf: {
      "@type": "WebSite",
      name: authorName,
      url: `${base}/`,
    },
  };
}

/**
 * Generate Canonical, OpenGraph, Twitter, discovery alternate links, and safe JSON-LD metadata tags.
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
  includeDiscoveryLinks = true,
} = {}) {
  const base = normalizeSiteUrl(siteUrl);
  const canonicalHref = buildCanonicalUrl(base, pagePath);
  const tags = [
    `<meta name="author" content="${escapeHtml(siteName)}" />`,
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

  tags.push(`<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />`);

  if (includeDiscoveryLinks !== false) {
    tags.push(`<link rel="alternate" type="text/markdown" title="LLMs Index" href="llms.txt" />`);
    tags.push(`<link rel="alternate" type="application/rss+xml" title="${escapeHtml(siteName)}更新订阅" href="feed.xml" />`);
  }

  const ldList = Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [];
  for (const entry of ldList) {
    if (entry && typeof entry === "object") {
      tags.push(`<script type="application/ld+json">${serializeSafeJsonLd(entry)}</script>`);
    }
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
    const classKeywords =
      guide.classId === "demoness"
        ? "魔女 刺客"
        : guide.classId === "singer-s2"
          ? "歌颂者 S2 太阳神官"
          : "歌颂者 留档";
    const keywordParts = [
      classKeywords,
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

  // 2. Combos (explicitly includes safe primary verbatim `code` only; destructive presets stay out of quick-copy)
  const spectatorAuthor = siteModel.spectator?.combos?.attribution?.author || "";
  for (const combo of siteModel.allCombos || []) {
    const pathwayMeta = COMBO_PATHWAY_MAP.get(combo.classId);
    const loadoutParts = combo.loadout
      ? [
          ...(Array.isArray(combo.loadout.skills) ? combo.loadout.skills : []),
          combo.loadout.connection,
          combo.loadout.marionette,
          ...(Array.isArray(combo.loadout.artifacts) ? combo.loadout.artifacts : []),
        ]
      : [];
    const variantLabels = Array.isArray(combo.codeEntries)
      ? combo.codeEntries.map((c) => c.label).filter(Boolean)
      : [];
    const keywordParts = [
      pathwayMeta?.searchKeywords || `${combo.classId || ""} 连招 一键辅助`,
      combo.classId === "spectator" ? spectatorAuthor : "",
      combo.branch,
      combo.version,
      combo.note,
      ...variantLabels,
      ...loadoutParts,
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
      keywords: `属性计算器 打本 洗词条 非凡物质 溢出 ${dungeonNames} ${pathwayNames}`.trim(),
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
      id: "calc-heal",
      title: "观众治疗换算｜S2 属性计算器",
      url: "calculator.html?mode=heal&pathway=spectator",
      classId: "spectator",
      tags: ["计算器", "观众", "治疗"],
      summary: "支持进攻属性换算与直填治疗增强双模式，核算治疗增幅与目标反推。",
      keywords: "观众 治疗形态 治疗增强 换算 空想姿态 治疗增幅 属性计算器",
    },
    {
      type: "tool",
      id: "calc-import",
      title: "S2 属性计算器 · 面板导入 / 截图识别",
      url: "calculator.html?mode=pve&open=import",
      classId: "demoness",
      tags: ["计算器", "导入", "OCR"],
      summary: "本地粘贴文本或上传面板截图直接识别填入，零上传、一键对比换装前后收益。",
      keywords: "截图 识别 OCR 双屏 合并 粘贴 面板 导入 属性计算器",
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
  if (pagePath.startsWith("guide-demoness-") || pagePath.startsWith("guide-singer-s2-")) {
    return { rank: 100, priority: "0.85" };
  }
  if (pagePath.startsWith("guide-singer-")) {
    return { rank: 200, priority: "0.7" };
  }
  return { rank: 300, priority: "0.6" };
}

/**
 * Generate standard XML Sitemap excluding compat redirect pages (`videos/about/guides.html`)
 * and any page marked `noindex`. Computes accurate per-page `<lastmod>` when `siteModel` is supplied.
 */
export function buildSitemapXml({
  pages = [],
  siteUrl = DEFAULT_SITE_URL,
  buildDate = "",
  siteModel = null,
} = {}) {
  const base = normalizeSiteUrl(siteUrl);
  const fallbackDate = isIsoDate(buildDate) ? String(buildDate) : "";

  const guideLastmodByUrl = new Map();
  let combosLastmod = "";
  if (siteModel) {
    for (const guide of siteModel.allGuides || []) {
      const iso = extractLatestIsoDate(guide.updated, guide.publishedAt, guide.published);
      if (iso && guide.url) {
        guideLastmodByUrl.set(guide.url, iso);
      }
    }
    combosLastmod = extractLatestIsoDate(
      ...(siteModel.allCombos || []).map((combo) => combo?.updated || ""),
    );
  }

  const eligible = [];

  for (const page of pages) {
    const pagePath = String(page?.path || "").trim();
    if (!pagePath || !pagePath.endsWith(".html")) continue;
    if (SITEMAP_EXCLUDED_PAGES.has(pagePath)) continue;
    if (typeof page.html === "string" && /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(page.html)) {
      continue;
    }
    let lastmod = fallbackDate;
    if (guideLastmodByUrl.has(pagePath)) {
      lastmod = guideLastmodByUrl.get(pagePath);
    } else if (pagePath === "combos.html" && combosLastmod) {
      lastmod = combosLastmod;
    }
    eligible.push({ pagePath, lastmod, ...getSitemapEntryMeta(pagePath) });
  }

  eligible.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.pagePath.localeCompare(b.pagePath, "en");
  });

  const urlsXml = eligible
    .map(({ pagePath, priority, lastmod }) => {
      const lastmodTag = isIsoDate(lastmod) ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : "";
      return `  <url>\n    <loc>${escapeXml(buildCanonicalUrl(base, pagePath))}</loc>${lastmodTag}\n    <priority>${priority}</priority>\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
}

function decodeHtmlEntities(text) {
  return String(text ?? "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replaceAll("&amp;", "&");
}

function stripInlineTags(html) {
  return decodeHtmlEntities(
    String(html ?? "")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
      .replace(/<button\b[\s\S]*?<\/button>/gi, "")
      .replace(/<\/?[a-z][a-z0-9:-]*(?:\s+[^>]*)?>/gi, ""),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function formatMdTableCell(value) {
  return stripInlineTags(value).replaceAll("|", "｜");
}

function convertHtmlTableToMarkdown(tableHtml) {
  const rows = [];
  for (const rowMatch of tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [];
    for (const cellMatch of rowMatch[1].matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)) {
      cells.push(formatMdTableCell(cellMatch[1]));
    }
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return "";
  const colCount = Math.max(...rows.map((r) => r.length));
  const pad = (row) => [...row, ...Array(Math.max(0, colCount - row.length)).fill("")];
  const header = `| ${pad(rows[0]).join(" | ")} |`;
  const sep = `| ${Array(colCount).fill("---").join(" | ")} |`;
  const body = rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`);
  return `\n\n${[header, sep, ...body].join("\n")}\n\n`;
}

function htmlToCleanMarkdown(html, { base, guideUrl = "" } = {}) {
  let out = String(html ?? "");
  // Drop comments, inline SVG icons, interactive buttons, copy status tips, and raw images.
  out = out
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
    .replace(/<button\b[\s\S]*?<\/button>/gi, "")
    .replace(/<span\b[^>]*class="[^"]*\bcopy-tip\b[^"]*"[^>]*>[\s\S]*?<\/span>/gi, "")
    .replace(/<img\b[^>]*>/gi, "");

  // Preserve figure captions cleanly as italic notes.
  out = out.replace(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/gi, (_, cap) => {
    const text = stripInlineTags(cap);
    return text ? `\n\n*图注：${text}*\n\n` : "";
  });

  // Convert HTML tables to Markdown tables before stripping tags.
  out = out.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (table) => convertHtmlTableToMarkdown(table));

  // Convert links to canonical absolute URLs (never javascript:).
  out = out.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, rawHref, inner) => {
    const label = stripInlineTags(inner);
    if (!label) return "";
    const href = decodeHtmlEntities(rawHref).trim();
    if (!href || /^(?:javascript|vbscript):/i.test(href)) return label;
    if (/^https:\/\//i.test(href)) return `[${label}](${href})`;
    if (href.startsWith("#")) {
      return guideUrl ? `[${label}](${base}/${guideUrl}${href})` : label;
    }
    return `[${label}](${base}/${href.replace(/^\/+/, "")})`;
  });

  // Inline & structural tags -> clean Markdown.
  out = out
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, "\n\n#### $1\n\n")
    .replace(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi, "\n\n##### $1\n\n")
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**")
    .replace(/<em\b[^>]*>([\s\S]*?)<\/em>/gi, "*$1*")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${decodeHtmlEntities(inner).trim()}\``)
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|aside|section|ul|ol|figure)>/gi, "\n\n")
    .replace(/<\/?[a-z][a-z0-9:-]*(?:\s+[^>]*)?>/gi, "");

  out = decodeHtmlEntities(out);
  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/^[ \t]{2,}/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getBuildDateLabel(siteModel, buildDate) {
  if (isIsoDate(buildDate)) return String(buildDate);
  const latest = extractLatestIsoDate(
    ...(siteModel?.allGuides || []).flatMap((g) => [g.updated, g.published]),
    ...(siteModel?.allCombos || []).map((c) => c.updated),
    siteModel?.site?.activeClass?.releaseDate,
  );
  return latest || "2026-12-20";
}

/**
 * Build concise `llms.txt` index conforming to llmstxt.org specification.
 */
export function buildLlmsTxt(siteModel, { siteUrl = DEFAULT_SITE_URL, buildDate = "" } = {}) {
  const site = siteModel?.site || {};
  const base = normalizeSiteUrl(siteUrl || site.siteUrl);
  const siteName = String(site.profile?.name || "老洛MMO");
  const shortBio = String(site.profile?.shortBio || site.footer?.note || "");
  const season = String(site.activeClass?.season || "S2 赛季「渎神者」");
  const releaseDate = String(site.activeClass?.releaseDate || "");
  const resolvedDate = getBuildDateLabel(siteModel, buildDate);

  const demonessGuides = [
    ...(siteModel?.demoness?.gvg?.guides || []),
    ...(siteModel?.demoness?.pve?.guides || []),
  ];
  const singerGuides = siteModel?.singer?.guides || [];
  const allCombos = siteModel?.allCombos || [];
  const totalCodeCount = allCombos.reduce((sum, combo) => {
    if (Array.isArray(combo.codeEntries) && combo.codeEntries.length) {
      return sum + combo.codeEntries.filter((e) => Boolean(e?.code)).length;
    }
    return sum + (combo.code ? 1 : 0);
  }, 0);

  const lines = [
    `# ${siteName} · 《诡秘之主》攻略站`,
    "",
    `> ${shortBio} 引用本站攻略、机制数据或一键连招码时，请注明来源「${siteName}」并附对应 canonical 链接；连招导入码（[[...]]）须原样保留，不可改写。`,
    "",
    `最后更新：${resolvedDate}｜适用版本：${season}${releaseDate ? `（${releaseDate}）` : ""}`,
    "",
    "## 索引与订阅",
    "",
    `- [完整知识库（llms-full.txt）](${base}/llms-full.txt): 包含全部魔女攻略全文、${allCombos.length} 套方案（${totalCodeCount} 组原样导入码）、双流派机制与 20 技能倍率表、S2 计算器参数及 6 篇歌颂者留档索引`,
    `- [XML 站点地图（sitemap.xml）](${base}/sitemap.xml): 全部可索引页面及逐页 lastmod 更新日期`,
    `- [RSS 更新订阅（feed.xml）](${base}/feed.xml): 全站攻略最新更新订阅源`,
    "",
    "## 核心栏目与工具",
    "",
    `- [首页总览](${base}/): S2 魔女攻略入口、双流派速查与站内检索`,
    `- [魔女机制与 20 技能倍率](${base}/mechanics.html): 序列 9→7 演进、「杀机（近战）」「灾厄（远程）」天赋抉择、PvE/PvP 差异与技能台账`,
    `- [魔女 GVG 实战专栏](${base}/gvg.html): S2 团战与单挑配装、双流派对人对比`,
    `- [魔女 PVE 副本专栏](${base}/pve.html): S2 团本与对怪对比`,
    `- [一键连招码库](${base}/combos.html): 魔女、观众、占卜家与歌颂者全部一键辅助导入码（共 ${allCombos.length} 套方案 / ${totalCodeCount} 组导入码）`,
    `- [S2 属性收益计算器](${base}/calculator.html): 8 个 S2 副本、全 7 途径系数、PVE/PVP 输出与坦度、观众治疗换算及本地双屏合并导入`,
    `- [歌颂者经典留档](${base}/singer.html): 过往主玩职业 6 篇攻略与 5 组连招完整留档`,
    "",
    "## 魔女 / 刺客途径攻略（S2 现行）",
    "",
  ];

  for (const guide of demonessGuides) {
    const date = extractLatestIsoDate(guide.updated, guide.published);
    const desc = String(guide.verdict || guide.summary || "").replace(/\s+/g, " ").trim();
    lines.push(`- [${guide.title}](${base}/${guide.url})${date ? `（${date}）` : ""}: ${desc}`);
  }

  lines.push("", "## 一键连招码索引", "");
  for (const combo of allCombos) {
    const classLabel = COMBO_PATHWAY_MAP.get(combo.classId)?.label || combo.classId || "未知途径";
    const desc = String(combo.scenario || combo.note || "").replace(/\s+/g, " ").trim();
    lines.push(`- [${combo.title}](${base}/combos.html#combo-${combo.id})（${classLabel}）: ${desc}`);
  }

  lines.push("", "## 歌颂者经典留档（6 篇）", "");
  for (const guide of singerGuides) {
    const date = extractLatestIsoDate(guide.updated, guide.published);
    const desc = String(guide.summary || guide.verdict || "").replace(/\s+/g, " ").trim();
    lines.push(`- [${guide.title}](${base}/${guide.url})${date ? `（${date}）` : ""}: ${desc}`);
  }

  lines.push("", "## 官方主页与联系", "");
  for (const platform of Array.isArray(site.platforms) ? site.platforms : []) {
    if (!platform?.url || !/^https:\/\//i.test(platform.url)) continue;
    lines.push(`- [${platform.name}](${platform.url}): ${platform.note || platform.description || ""}`);
  }
  if (site.profile?.wechat) {
    lines.push(`- 联系微信：${site.profile.wechat}（${site.profile.contactNote || "交流玩法与合作"}）`);
  }

  return `${lines.join("\n")}\n`;
}

/**
 * Build deterministic, zero-HTML Markdown full-site corpus (`llms-full.txt`).
 * Deliberately excludes internal numeric talent IDs to satisfy `BANNED_TERMS` gates.
 */
export function buildLlmsFullTxt(siteModel, { siteUrl = DEFAULT_SITE_URL, buildDate = "" } = {}) {
  const site = siteModel?.site || {};
  const base = normalizeSiteUrl(siteUrl || site.siteUrl);
  const siteName = String(site.profile?.name || "老洛MMO");
  const shortBio = String(site.profile?.shortBio || site.footer?.note || "");
  const resolvedDate = getBuildDateLabel(siteModel, buildDate);

  const demonessGuides = [
    ...(siteModel?.demoness?.gvg?.guides || []),
    ...(siteModel?.demoness?.pve?.guides || []),
  ];
  const singerGuides = siteModel?.singer?.guides || [];
  const allCombos = siteModel?.allCombos || [];
  const mechanics = siteModel?.demoness?.mechanics || {};
  const calc = siteModel?.calculator || {};

  const lines = [
    `# ${siteName} · 完整攻略知识库（llms-full.txt）`,
    "",
    `> ${shortBio} 引用本站攻略、机制数据或一键连招码时，请注明来源「${siteName}」并附对应 canonical 链接；连招导入码（[[...]]）须原样保留，不可改写。`,
    "",
    `- 站点主域名：${base}/`,
    `- 简明索引：${base}/llms.txt`,
    `- 站点地图：${base}/sitemap.xml`,
    `- 更新订阅：${base}/feed.xml`,
    `- 最后更新：${resolvedDate}`,
    "",
    "## 站点概览与作者信息",
    "",
    `- 作者：${siteName}`,
    `- 专注方向：${site.profile?.specialty || ""}`,
    `- 当前主玩：${site.activeClass?.name || ""}（${site.activeClass?.season || ""}，${site.activeClass?.releaseDate || ""}）`,
    ...(site.activeClass?.disclaimer ? [`- 版本说明：${site.activeClass.disclaimer}`] : []),
    ...((Array.isArray(site.platforms) ? site.platforms : [])
      .filter((p) => p?.url && /^https:\/\//i.test(p.url))
      .map((p) => `- ${p.name}主页：${p.url}`)),
    ...(site.profile?.wechat ? [`- 联系微信：${site.profile.wechat}`] : []),
    "",
    "## 魔女（刺客途径）S2 现行攻略全文",
    "",
  ];

  for (const guide of demonessGuides) {
    lines.push(
      `### ${guide.title}`,
      "",
      `- Canonical 链接：${base}/${guide.url}`,
      `- 分类：${getGuideSectionLabel(guide)}${guide.playstyle ? `｜流派：${guide.playstyle}` : ""}${guide.difficulty ? `｜难度：${guide.difficulty}` : ""}`,
      ...(guide.patch ? [`- 适用版本：${guide.patch}`] : []),
      ...(guide.updated ? [`- 更新时间：${guide.updated}`] : []),
      ...(guide.applicability ? [`- 适用范围：${guide.applicability}`] : []),
      ...(guide.tags?.length ? [`- 标签：${guide.tags.join("、")}`] : []),
      ...(guide.verdict ? [`- 核心结论：${guide.verdict}`] : []),
      ...(guide.summary && guide.summary !== guide.verdict ? [`- 摘要：${guide.summary}`] : []),
    );

    if (Array.isArray(guide.highlights) && guide.highlights.length) {
      lines.push("", "核心要点：");
      for (const h of guide.highlights) {
        lines.push(`- ${h}`);
      }
    }

    if (guide.stageCompare) {
      const sc = guide.stageCompare;
      lines.push(
        "",
        "双阶段对照：",
        `- ${sc.leftTitle}${sc.leftMeta ? `（${sc.leftMeta}）` : ""}：${sc.leftBody}`,
        `- ${sc.rightTitle}${sc.rightMeta ? `（${sc.rightMeta}）` : ""}：${sc.rightBody}`,
      );
    }

    if (guide.intro) {
      lines.push("", htmlToCleanMarkdown(guide.introHtml || guide.intro, { base, guideUrl: guide.url }));
    }

    for (const section of guide.sections || []) {
      lines.push("", `#### ${section.title}`);
      if (section.lead) {
        lines.push("", stripInlineTags(section.lead));
      }
      if (section.bodyHtml) {
        const cleanBody = htmlToCleanMarkdown(section.bodyHtml, { base, guideUrl: guide.url });
        if (cleanBody) lines.push("", cleanBody);
      }
    }
    lines.push("");
  }

  lines.push("## 一键辅助连招码全集（原样保留）", "");
  const spectatorPrep = siteModel?.spectator?.combos?.prepGuide;
  const spectatorAttr = siteModel?.spectator?.combos?.attribution;
  if (spectatorPrep) {
    lines.push("### 观众途径导入前必看与战斗设置", "");
    if (spectatorAttr?.author) {
      lines.push(`- 方案来源：${spectatorAttr.author}${spectatorAttr.douyinId ? `（抖音号：${spectatorAttr.douyinId}）` : ""}${spectatorAttr.douyinUrl ? ` · ${spectatorAttr.douyinUrl}` : ""}`);
    }
    if (spectatorAttr?.sourceUrl) {
      lines.push(`- 原始文档：${spectatorAttr.sourceTitle || "飞书云文档"}（${spectatorAttr.sourceUrl}）`);
    }
    if (spectatorPrep.summary) {
      lines.push(`- 核心提醒：${spectatorPrep.summary}`);
    }
    for (const item of spectatorPrep.items || []) {
      lines.push(`- **${item.title}**：${item.text}`);
    }
    lines.push("");
  }

  for (const combo of allCombos) {
    const classLabel = COMBO_PATHWAY_MAP.get(combo.classId)?.label || combo.classId || "未知途径";
    const entries = Array.isArray(combo.codeEntries) && combo.codeEntries.length
      ? combo.codeEntries
      : combo.code ? [{ key: "main", importType: "combo", label: "一键连招码", code: combo.code, importPath: "" }] : [];
    const isMultiOrPreset = entries.length > 1 || entries[0]?.importType === "preset";

    lines.push(
      `### ${combo.title}`,
      "",
      `- 深链：${base}/combos.html#combo-${combo.id}`,
      `- 职业 / 分支：${classLabel} / ${combo.branch || ""}`,
      ...(combo.version ? [`- 适用版本：${combo.version}`] : []),
      ...(combo.updated ? [`- 更新记录：${combo.updated}`] : []),
      ...(combo.moveToCast ? [`- 移动到范围内施法：${combo.moveToCast}`] : []),
      ...(combo.scenario ? [`- 适用说明：${combo.scenario}`] : []),
      ...(combo.loadout
        ? [
            `- 配装速览：技能「${(combo.loadout.skills || []).join(" / ")}」｜人脉「${combo.loadout.connection || ""}」｜密偶「${combo.loadout.marionette || ""}」｜封印物「${(combo.loadout.artifacts || []).join(" / ")}」`,
          ]
        : []),
      ...(combo.note ? [`- 导入方法：${combo.note}`] : []),
      "",
    );

    if (isMultiOrPreset) {
      for (const entry of entries) {
        if (!entry.code) continue;
        const typeTag = entry.importType === "preset" ? "全套分享码（警告：会覆盖非凡物质与天赋加点）" : "纯连招码（安全，不改加点）";
        lines.push(`#### ${entry.label || typeTag}｜${typeTag}`);
        if (entry.importPath) lines.push(`- 导入路径：${entry.importPath}`);
        lines.push("", "```text", entry.code, "```", "");
      }
    } else {
      lines.push("```text", String(combo.code || ""), "```", "");
    }
  }

  lines.push("## 魔女（刺客途径）双流派机制与 20 技能倍率台账", "");
  lines.push(`- 机制参考页：${base}/mechanics.html`);
  if (mechanics.slotRule) lines.push(`- 技能栏位规则：${mechanics.slotRule}`);
  if (mechanics.roleplayNote) lines.push(`- 扮演技能说明：${mechanics.roleplayNote}`);
  lines.push("");

  if (Array.isArray(mechanics.upcomingPatch?.items) && mechanics.upcomingPatch.items.length) {
    const patch = mechanics.upcomingPatch;
    lines.push(
      `### ${patch.title}${patch.effectiveBy ? `（${patch.effectiveBy}）` : ""}`,
      "",
      patch.summary,
      "",
    );
    patch.items.forEach((item, idx) => {
      lines.push(`${idx + 1}. **${item.scope}**：${item.text}`);
    });
    if (patch.note) lines.push("", patch.note);
    lines.push("");
  }

  if (Array.isArray(mechanics.progression) && mechanics.progression.length) {
    lines.push("### 序列晋升路线（9 → 8 → 7）", "");
    lines.push("| 序列 | 名称 | 武器 | 解锁方式 | 特点 |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const p of mechanics.progression) {
      lines.push(`| ${p.sequence} | ${p.name} | ${p.weapon} | ${p.unlock} | ${p.summary} |`);
    }
    lines.push("");
  }

  for (const branch of mechanics.branches || []) {
    // Never output branch.code or internal numeric talent node IDs.
    lines.push(
      `### 流派分支：「${branch.name}」（${branch.role}）`,
      "",
      `- 定位：${branch.tagline}`,
      `- 概述：${branch.summary}`,
      `- PVE 特点：${branch.pveHeadline}`,
      `- PVP 特点：${branch.pvpHeadline}`,
      `- 镜像绞杀 / 镜像袭杀分工：${branch.mirrorRole}`,
      `- 核心驱动天赋「${branch.engine?.name || ""}」：${branch.engine?.desc || ""}`,
      "",
      "主干天赋：",
    );
    for (const node of branch.spineNodes || []) {
      lines.push(`- **${node.name}**：${node.desc}`);
    }
    lines.push("", "二选一天赋抉择：");
    for (const choice of branch.choices || []) {
      lines.push(
        `- **${choice.tier}**：${choice.left.name}（${choice.left.effect}） vs ${choice.right.name}（${choice.right.effect}）。PVE：${choice.pvePick}；PVP：${choice.pvpPick}。结论：${choice.verdict}`,
      );
    }
    lines.push("", "典型 4 格装配：");
    for (const loadout of branch.loadouts || []) {
      lines.push(`- **${loadout.name}**：[${(loadout.slots || []).join(" / ")}]。${loadout.freeNote ? `${loadout.freeNote}。` : ""}${loadout.usage || ""}`);
    }
    if (branch.coreLoop) lines.push("", `标准循环：${branch.coreLoop}`);
    if (Array.isArray(branch.pitfalls) && branch.pitfalls.length) {
      lines.push("", "避坑要点：");
      for (const pit of branch.pitfalls) lines.push(`- ${pit}`);
    }
    lines.push("");
  }

  if (Array.isArray(mechanics.pvxDiffs) && mechanics.pvxDiffs.length) {
    lines.push("### PvE 与 PvP 核心差异对照", "");
    lines.push("| 机制项 | 对怪（PVE） | 对人（PVP / GVG） | 实战影响 |");
    lines.push("| --- | --- | --- | --- |");
    for (const diff of mechanics.pvxDiffs) {
      lines.push(`| ${diff.topic} | ${diff.pve} | ${diff.pvp} | ${diff.impact} |`);
    }
    lines.push("");
  }

  if (Array.isArray(mechanics.resources) && mechanics.resources.length) {
    lines.push("### 核心资源机制", "");
    lines.push("| 资源 | 上限 | 获取 | 消耗 / 效果 |");
    lines.push("| --- | --- | --- | --- |");
    for (const res of mechanics.resources) {
      lines.push(`| ${res.name} | ${res.cap} | ${res.gain} | ${res.spend} |`);
    }
    lines.push("");
  }

  if (Array.isArray(mechanics.keyStates) && mechanics.keyStates.length) {
    lines.push("### 关键状态与印记", "");
    lines.push("| 状态 | 持续时间 | 判定规则 |");
    lines.push("| --- | --- | --- |");
    for (const st of mechanics.keyStates) {
      lines.push(`| ${st.name} | ${st.duration} | ${st.rule} |`);
    }
    lines.push("");
  }

  if (Array.isArray(mechanics.skills) && mechanics.skills.length) {
    lines.push(`### 全 ${mechanics.skills.length} 项技能倍率台账`, "");
    lines.push("| 技能 | 栏位类型 | 适用流派 | 冷却 | 资源 | PVE 倍率 | PVP 倍率 | 说明 |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const sk of mechanics.skills) {
      lines.push(
        `| ${sk.name} | ${sk.slotType} | ${(sk.categories || []).join("/")} | ${sk.cd} | ${sk.resource} | ${sk.pveRatio} | ${sk.pvpRatio} | ${sk.summary} |`,
      );
    }
    lines.push("");
  }

  if (Array.isArray(mechanics.pendingTests) && mechanics.pendingTests.length) {
    lines.push("### 待实测核验项", "");
    for (const item of mechanics.pendingTests) lines.push(`- ${item}`);
    lines.push("");
  }

  lines.push("## S2 属性收益计算器参考", "");
  lines.push(`- 工具链接：${base}/calculator.html`);
  lines.push("- 核心模式：PVE 打本测算（`?mode=pve`）、PVP 输出测算（`?mode=pvp-offense`）、PVP 坦度测算（`?mode=pvp-defense`）、观众治疗换算（`?mode=heal&pathway=spectator`）、本地面板导入（`?mode=pve&open=import`，零上传）");
  lines.push("");

  if (Array.isArray(calc.dungeons) && calc.dungeons.length) {
    lines.push(`### ${calc.dungeons.length} 个 S2 副本基准参数`, "");
    lines.push("| 副本 | 季节等级 | 战斗等级 | 防御 | 格挡 | 抗暴 | 暴伤减免(%) | 护甲 | 技抵 | 怪物减伤 |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    const fmt = (n) => (Number.isFinite(n) ? Number(n).toFixed(1) : "-");
    for (const dg of calc.dungeons) {
      lines.push(
        `| ${dg.name} | ${dg.seasonLv} | ${dg.combatLv} | ${fmt(dg.def)} | ${fmt(dg.block)} | ${fmt(dg.antiCrit)} | ${fmt(dg.critDmgRed)} | ${fmt(dg.armor)} | ${fmt(dg.skResist)} | ${dg.monsterCut ?? "-"} |`,
      );
    }
    lines.push("");
  }

  if (Array.isArray(calc.pathways) && calc.pathways.length) {
    lines.push(`### 全 ${calc.pathways.length} 途径系数`, "");
    lines.push("| 途径 | 系数 | 说明 |");
    lines.push("| --- | --- | --- |");
    for (const pw of calc.pathways) {
      lines.push(`| ${pw.name} | ${pw.mul} | ${pw.note || ""} |`);
    }
    lines.push("");
  }

  if (Array.isArray(calc.pvpOffensePresets) && calc.pvpOffensePresets.length) {
    lines.push("### PVP 输出目标预设", "");
    for (const p of calc.pvpOffensePresets) {
      lines.push(`- **${p.label}**：${p.summary || ""}`);
    }
    lines.push("");
  }
  if (Array.isArray(calc.pvpDefensePresets) && calc.pvpDefensePresets.length) {
    lines.push("### PVP 坦度对手预设", "");
    for (const p of calc.pvpDefensePresets) {
      lines.push(`- **${p.label}**：${p.summary || ""}`);
    }
    lines.push("");
  }
  if (Array.isArray(calc.mainStatConversions) && calc.mainStatConversions.length) {
    lines.push("### 主属性换算参考", "");
    for (const m of calc.mainStatConversions) {
      lines.push(`- **${m.label}**：${m.note || ""}`);
    }
    lines.push("");
  }

  lines.push("## 歌颂者经典攻略留档（6 篇）", "");
  lines.push(`- 留档总览：${base}/singer.html`, "");
  for (const guide of singerGuides) {
    lines.push(
      `### ${guide.title}`,
      "",
      `- Canonical 链接：${base}/${guide.url}`,
      ...(guide.updated ? [`- 更新时间：${guide.updated}`] : []),
      ...(guide.tags?.length ? [`- 标签：${guide.tags.join("、")}`] : []),
      ...(guide.summary || guide.verdict ? [`- 摘要：${guide.summary || guide.verdict}`] : []),
      "",
      "章节锚点：",
    );
    for (const sec of guide.sections || []) {
      const lead = sec.lead ? `：${stripInlineTags(sec.lead)}` : "";
      lines.push(`- [${sec.title}](${base}/${guide.url}#${sec.id})${lead}`);
    }
    lines.push("");
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

/**
 * Build deterministic RSS 2.0 XML feed listing all guides newest-first.
 */
export function buildRssFeedXml(siteModel, { siteUrl = DEFAULT_SITE_URL, buildDate = "" } = {}) {
  const site = siteModel?.site || {};
  const base = normalizeSiteUrl(siteUrl || site.siteUrl);
  const siteName = String(site.profile?.name || "老洛MMO");
  const channelDesc = String(site.profile?.shortBio || site.footer?.note || "");
  const resolvedBuildDate = getBuildDateLabel(siteModel, buildDate);

  const sortedGuides = [...(siteModel?.allGuides || [])].sort((a, b) => {
    const tsA = Number.isFinite(a.publishedTs) && a.publishedTs > 0 ? a.publishedTs : parseGuideTimestampMs(a);
    const tsB = Number.isFinite(b.publishedTs) && b.publishedTs > 0 ? b.publishedTs : parseGuideTimestampMs(b);
    if (tsA !== tsB) return tsB - tsA;
    const orderA = Number.isFinite(a.order) ? a.order : Number.POSITIVE_INFINITY;
    const orderB = Number.isFinite(b.order) ? b.order : Number.POSITIVE_INFINITY;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.id || "").localeCompare(String(b.id || ""), "en");
  });

  const itemsXml = sortedGuides
    .map((guide) => {
      const url = buildCanonicalUrl(base, guide.url);
      const itemDate =
        parseChineseDateToIso(guide.publishedAt) ||
        parseChineseDateToIso(guide.published) ||
        parseChineseDateToIso(guide.updated) ||
        resolvedBuildDate;
      const desc = String(guide.verdict || guide.summary || guide.intro || "").trim();
      return [
        "    <item>",
        `      <title>${escapeXml(guide.title || "")}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${escapeXml(toRfc822Date(itemDate))}</pubDate>`,
        `      <category>${escapeXml(getGuideSectionLabel(guide))}</category>`,
        `      <description>${escapeXml(desc)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(`${siteName} · 《诡秘之主》攻略更新`)}</title>`,
    `    <link>${escapeXml(`${base}/`)}</link>`,
    `    <atom:link href="${escapeXml(`${base}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    `    <description>${escapeXml(channelDesc)}</description>`,
    "    <language>zh-CN</language>",
    `    <lastBuildDate>${escapeXml(toRfc822Date(resolvedBuildDate))}</lastBuildDate>`,
    itemsXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
