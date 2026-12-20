import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, getComboItems } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderComboCard } from "../partials/combo-card.mjs";
import { renderGuideLedger } from "../partials/guide-ledger.mjs";
import {
  buildBreadcrumbJsonLd,
  buildCollectionJsonLd,
  buildSeoHeadMeta,
} from "../../../scripts/lib/search-seo.mjs";

const SINGER_SUN_CREST_SVG = `<svg class="sanctuary-sun-etch sanctuary-sun-etch--hero" viewBox="0 0 240 240" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true" focusable="false">
  <circle cx="120" cy="120" r="88"></circle>
  <circle cx="120" cy="120" r="56"></circle>
  <circle cx="120" cy="120" r="24"></circle>
  <polygon points="120,16 140,80 204,100 140,120 120,184 100,120 36,100 100,80" opacity="0.55"></polygon>
  <line x1="120" y1="6" x2="120" y2="234"></line>
  <line x1="6" y1="120" x2="234" y2="120"></line>
</svg>`;

export function renderSingerArchivePage(siteModel, buildMeta) {
  const { site, singer, byId, graph } = siteModel;
  const section = singer?.section || {};
  const guides = asArray(singer?.guides);
  const comboBranches = asArray(singer?.combos?.branches);
  const comboItems = getComboItems(singer?.combos);
  const guideMap =
    byId?.guides instanceof Map
      ? byId.guides
      : new Map(asArray(siteModel.allGuides).map((g) => [g.id, g]));
  const guidesByComboId = graph?.guidesByComboId || null;

  const title = section.title || "歌颂者";
  const subtitle =
    section.subtitle || "过往主玩职业「歌颂者」的 6 篇实战攻略和 5 套一键连招码，完整留档方便随时查。";
  const badge = section.badge || "过往职业留档";
  const filterTags = asArray(section.filterTags).length ? section.filterTags : ["全部", "PVP", "GVG", "PVE"];

  const filterButtons = filterTags
    .map((tag, idx) => {
      const pressed = idx === 0 ? "true" : "false";
      return `<button type="button" class="filter-btn" data-filter-tag="${escapeAttr(tag)}" aria-pressed="${pressed}">${escapeHtml(tag)}</button>`;
    })
    .join("");

  const singerCombosHtml = comboBranches
    .map((branch) => {
      const items = comboItems.filter((c) => (c.branch || c.branchId) === branch.id);
      if (!items.length) return "";
      return `<div class="combo-branch">
        <div class="combo-branch__head">
          <h3 class="combo-branch__title">${escapeHtml(branch.title)}</h3>
          ${branch.description ? `<p class="combo-branch__desc">${escapeHtml(branch.description)}</p>` : ""}
        </div>
        <div class="combo-ledger">
          ${items.map((c, idx) => renderComboCard(c, { theme: "singer", guideMap, guidesByComboId, index: idx, headingTag: "h4" })).join("")}
        </div>
      </div>`;
    })
    .join("");

  const quickJumpGuides = guides.slice(0, 3);

  const quickJumpHtml = quickJumpGuides
    .map((g) => {
      const firstTag = asArray(g.tags)[0] || "攻略";
      return `<a class="singer-archive-ledger__row" href="${escapeAttr(g.url)}">
        <span class="singer-archive-ledger__name">${escapeHtml(g.title)}</span>
        <span class="singer-archive-ledger__tag">${escapeHtml(firstTag)}</span>
        ${icon("arrowRight", "singer-archive-ledger__arrow")}
      </a>`;
    })
    .join("");

  const collectionLd = buildCollectionJsonLd({
    name: `${title}（过往留档）`,
    description: subtitle,
    pagePath: "singer.html",
    items: guides.map((g) => ({ name: g.title, url: g.url })),
    site,
    siteUrl: site?.siteUrl,
  });
  const breadcrumbLd = buildBreadcrumbJsonLd(
    [
      { name: "首页", path: "index.html" },
      { name: `${title}（过往留档）`, path: "singer.html" },
    ],
    site?.siteUrl,
  );
  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: "singer.html",
    title: `${title}（过往留档）｜${site?.profile?.name || "老洛MMO"}`,
    description: subtitle,
    type: "website",
    siteName: site?.profile?.name || "老洛MMO",
    jsonLd: [collectionLd, breadcrumbLd].filter(Boolean),
  });

  const mainHtml = `
<section class="section-cinema-hero section-cinema-hero--gold" aria-labelledby="singer-hero-title">
  ${SINGER_SUN_CREST_SVG}
  <canvas class="hero-atmosphere hero-atmosphere--inner" data-hero-atmosphere data-atmosphere-theme="gold" aria-hidden="true"></canvas>
  <div class="container section-cinema-hero__inner section-cinema-hero__inner--split">
    <div class="section-hero-copy">
      <h1 class="section-hero-title" id="singer-hero-title">${escapeHtml(title)}</h1>
      <p class="section-hero-sub">${escapeHtml(subtitle)}</p>
      <div class="section-hero-meta">
        <span class="meta-tag meta-tag--gold">
          ${icon("sunMark", "meta-tag__icon")}
          <span>${escapeHtml(badge)}</span>
        </span>
        <span class="section-hero-count tabular-nums">${guides.length} 篇图文攻略 · ${comboItems.length} 套连招码</span>
      </div>
      <div class="section-hero-actions">
        <a class="btn-gold" href="#singer-guides">
          <span>浏览留档攻略</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-gold--outline" href="#singer-combos">
          ${icon("code", "btn-icon")}
          <span>查看连招码</span>
        </a>
        <a class="btn-outline btn-outline--sm" href="index.html">返回魔女主页</a>
      </div>
    </div>

    <aside class="singer-archive-ledger" data-sheen data-brackets aria-label="往期内容一览">
      <div class="singer-archive-ledger__head">
        <span class="singer-archive-ledger__title">往期内容一览</span>
        <span class="singer-archive-ledger__status">长期保留</span>
      </div>
      <dl class="singer-archive-ledger__stats">
        <div class="singer-archive-ledger__stat">
          <dt class="singer-archive-ledger__label">实战图文</dt>
          <dd class="singer-archive-ledger__val tabular-nums">${guides.length} 篇</dd>
        </div>
        <div class="singer-archive-ledger__stat">
          <dt class="singer-archive-ledger__label">可抄连招</dt>
          <dd class="singer-archive-ledger__val tabular-nums">${comboItems.length} 套</dd>
        </div>
        <div class="singer-archive-ledger__stat">
          <dt class="singer-archive-ledger__label">状态</dt>
          <dd class="singer-archive-ledger__val">长期保留</dd>
        </div>
      </dl>
      ${quickJumpHtml ? `<nav class="singer-archive-ledger__links" aria-label="核心攻略直达">${quickJumpHtml}</nav>` : ""}
    </aside>
  </div>
</section>

<section class="stage-band" id="singer-guides" aria-labelledby="singer-guides-heading" data-filter-scope data-filter-unit="篇攻略">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="singer-guides-heading">歌颂者实战攻略留档</h2>
        <p class="band-lead">完整保留原有攻略链接与配图，支持按 PVP / GVG / PVE 与关键词快速筛选。</p>
      </div>
      <div class="filter-toolbar">
        <div class="filter-bar" role="group" aria-label="按玩法筛选歌颂者攻略" data-filter-group>
          ${filterButtons}
        </div>
        <label class="filter-search-wrap">
          ${icon("search", "filter-search__icon")}
          <span class="sr-only">搜索攻略关键词</span>
          <input type="search" id="singer-guide-search" name="singerGuideSearch" class="filter-search" data-filter-search placeholder="搜索标题、序列或阈值…" />
        </label>
      </div>
    </div>

    <p class="filter-status" data-filter-status role="status" aria-live="polite">当前显示全部 ${guides.length} 篇攻略</p>
    ${renderGuideLedger(guides, { theme: "singer", graph })}

    <div class="filter-empty" data-filter-empty hidden>
      <p class="filter-empty__text">没有找到匹配的攻略，可尝试切换玩法标签或重置筛选条件。</p>
      <button type="button" class="btn-gold--outline btn-gold--sm" data-filter-reset>重置筛选条件</button>
    </div>
  </div>
</section>

<section class="stage-band stage-band--singer" id="singer-combos" aria-labelledby="singer-page-combos-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="singer-page-combos-heading">歌颂者一键连招码</h2>
      <p class="band-lead">${escapeHtml(singer?.combos?.notice || "过往职业歌颂者全部 5 套一键辅助方案，点击直接复制导入游戏。")}</p>
    </div>
    ${singerCombosHtml}
  </div>
</section>
`;

  return {
    path: "singer.html",
    html: renderDocument({
      site,
      title: `${title}（过往留档）｜${site?.profile?.name || "老洛MMO"}`,
      description: subtitle,
      pageId: "singer",
      activeNav: "singer",
      theme: "singer",
      overlayHeader: false,
      canonicalHref: seo.canonicalHref,
      headExtra: seo.headHtml,
      mainHtml,
      ...buildMeta,
    }),
  };
}
