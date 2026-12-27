import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderFigurePlate } from "../partials/cinema-plate.mjs";
import { renderComboCard } from "../partials/combo-card.mjs";
import { getCanonicalComboCodeId, getUnembeddedRelatedCombos } from "../../../scripts/lib/content.mjs";
import { buildCalculatorHref } from "../../../scripts/lib/markdown.mjs";
import {
  buildBreadcrumbJsonLd,
  buildGuideJsonLd,
  buildSeoHeadMeta,
  parseChineseDateToIso,
} from "../../../scripts/lib/search-seo.mjs";

const SINGER_ARTICLE_SANCTUARY_SVG = `<svg class="article-cinema-hero__sanctuary-art" viewBox="0 0 640 320" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true" focusable="false">
  <circle cx="480" cy="160" r="142" opacity="0.22"></circle>
  <circle cx="480" cy="160" r="92" opacity="0.34"></circle>
  <circle cx="480" cy="160" r="42" opacity="0.45"></circle>
  <polygon points="480,26 512,126 614,160 512,194 480,294 448,194 346,160 448,126" opacity="0.26"></polygon>
  <line x1="480" y1="8" x2="480" y2="312" opacity="0.2"></line>
  <line x1="300" y1="160" x2="640" y2="160" opacity="0.2"></line>
  <line x1="364" y1="44" x2="596" y2="276" opacity="0.16"></line>
  <line x1="596" y1="44" x2="364" y2="276" opacity="0.16"></line>
</svg>`;

function formatArticleTitle(rawTitle) {
  const title = String(rawTitle ?? "");
  const sepIndex = title.indexOf("｜");
  if (sepIndex <= 0) return escapeHtml(title);
  const head = title.slice(0, sepIndex).trim();
  const suffix = title.slice(sepIndex + 1).trim();
  if (!suffix) return escapeHtml(head);
  return `<span class="article-title__main">${escapeHtml(head)}</span><span class="article-title__suffix">${escapeHtml(suffix)}</span>`;
}

function renderTocItems(sections, includeSubsections) {
  return sections
    .map((sec) => {
      const subs = includeSubsections ? asArray(sec.subsections) : [];
      const subListHtml = subs.length
        ? `<ol class="toc-sublist">${subs
            .map(
              (sub) =>
                `<li><a class="toc-sublink" href="#${escapeAttr(sub.id)}" data-toc-link="${escapeAttr(sub.id)}">${escapeHtml(sub.title)}</a></li>`,
            )
            .join("")}</ol>`
        : "";
      return `<li><a class="toc-link" href="#${escapeAttr(sec.id)}" data-toc-link="${escapeAttr(sec.id)}">${escapeHtml(sec.title)}</a>${subListHtml}</li>`;
    })
    .join("");
}

/**
 * AAA War-Codex Article Page (`guide-*.html`).
 * - STRICT AAA MODE ISOLATION: zero `<canvas data-hero-atmosphere>`, zero `.cursor-halo`
 * - `overlayHeader: true` full-bleed `.article-cinema-hero` with strict 2-level safe fallback
 *   (explicit `heroImage` -> Demoness falls back to portal art, Singer falls back to warm-gold sun sanctuary;
 *   NEVER auto-pulls `sections[0].figures[0]` UI screenshots!)
 * - 30-second Verdict Command Console (`verdict` + `highlights`)
 * - 1180px shell (`minmax(0, 820px) 280px`), 66ch prose measure, 2K breakout galleries with `图 01`
 * - Canonical single-visible-source combo code ID deduplication across inline `:::combo`, sidebar, mobile bar & bottom
 */
export function renderGuideArticlePage(guide, siteModel, buildMeta) {
  const { site, byId, graph } = siteModel;
  const isSinger = guide.classId === "singer";
  const isSingerS2 = guide.classId === "singer-s2";
  const theme = isSinger ? "singer" : "demoness";
  const activeNav = isSinger ? "singer" : guide.category === "pve" ? "pve" : "gvg";
  const backHref = isSinger ? "singer.html" : guide.category === "pve" ? "pve.html" : "gvg.html";
  const backLabel = isSinger ? "返回歌颂者留档" : guide.category === "pve" ? "返回魔女 PVE" : "返回魔女 GVG";

  const sections = asArray(guide.sections);
  const tags = asArray(guide.tags);
  const platforms = asArray(site?.platforms);
  const imageDimensions = buildMeta?.imageDimensions;

  const comboMap =
    byId?.combos instanceof Map
      ? byId.combos
      : new Map(asArray(siteModel.allCombos).map((c) => [c.id, c]));

  const relatedCombos = graph?.combosByGuideId?.get(guide.id)
    ? graph.combosByGuideId.get(guide.id)
    : asArray(guide.comboIds).map((cid) => comboMap.get(cid)).filter(Boolean);

  const unembeddedCombos = graph
    ? getUnembeddedRelatedCombos(guide, graph)
    : relatedCombos.filter((c) => !asArray(guide.inlineComboIds).includes(c.id));

  const firstCombo = relatedCombos[0] || null;
  const firstComboCodeId = firstCombo ? getCanonicalComboCodeId(firstCombo.id) : "";

  // Strict 2-level safe Hero background fallback (NEVER pulls sections[0].figures[0])
  const explicitHero = guide.heroImage ? safeHref(guide.heroImage) : "";
  const heroBgImg = explicitHero
    ? explicitHero
    : isSinger
      ? ""
      : guide.category === "pve"
        ? "assets/demoness/portal-pve-art.webp"
        : "assets/demoness/portal-gvg-art.webp";
  const heroDims = heroBgImg
    ? imageDimensions?.get?.(heroBgImg) ?? imageDimensions?.[heroBgImg]
    : null;
  const heroImgWidth = Number(heroDims?.width) || 1280;
  const heroImgHeight = Number(heroDims?.height) || 720;

  const includeSubsections = Number(guide.tocDepth) === 3;
  const tocLinks = renderTocItems(sections, includeSubsections);

  const sectionsHtml = sections
    .map((sec) => {
      const figures = asArray(sec.figures);
      const figuresGridCls =
        figures.length > 1 ? "figure-grid figure-grid--multi figure-breakout" : "figure-grid";
      const figuresHtml = figures.length
        ? `<div class="${figuresGridCls}">${figures
            .map((fig) =>
              renderFigurePlate({
                src: fig.src,
                alt: fig.alt || fig.caption,
                caption: fig.caption || fig.alt || "",
                indexLabel: fig.indexLabel || "",
                breakout: figures.length === 1 && Boolean(fig.breakout),
                imageDimensions,
                variant: "article",
              }),
            )
            .join("")}</div>`
        : "";

      return `<section class="article-section" id="${escapeAttr(sec.id)}" data-article-section>
        <h2 class="article-section__title">${escapeHtml(sec.title)}</h2>
        ${sec.lead || sec.leadHtml ? `<p class="article-section__lead">${sec.leadHtml || escapeHtml(sec.lead)}</p>` : ""}
        ${figuresHtml}
        ${sec.bodyHtml ? `<div class="article-prose">${sec.bodyHtml}</div>` : ""}
      </section>`;
    })
    .join("");

  // 30-Second Tactical Verdict Command Console (renders when verdict or highlights exist)
  const highlights = asArray(guide.highlightsParsed);
  const verdictCardHtml =
    guide.verdict || highlights.length
      ? `<section class="verdict-card${isSinger ? " verdict-card--gold" : ""}" data-brackets aria-labelledby="verdict-card-heading">
          <div class="verdict-card__head">
            <h2 class="verdict-card__title" id="verdict-card-heading">先看结论</h2>
            <div class="verdict-card__badges">
              ${guide.playstyle ? `<span class="meta-tag ${isSinger ? "meta-tag--gold" : "meta-tag--crimson"}">${escapeHtml(guide.playstyle)}</span>` : ""}
              ${guide.patch ? `<span class="verdict-card__patch">${escapeHtml(guide.patch)}</span>` : ""}
              ${guide.difficulty ? `<span class="verdict-card__patch">上手难度：${escapeHtml(guide.difficulty)}</span>` : ""}
            </div>
          </div>
          ${guide.verdict ? `<p class="verdict-card__body">${escapeHtml(guide.verdict)}</p>` : ""}
          ${
            highlights.length
              ? `<dl class="verdict-highlights">
                  ${highlights
                    .map(
                      (h) => `<div class="verdict-highlights__item">
                        <dt class="verdict-highlights__label">${escapeHtml(h.label || "要点")}</dt>
                        <dd class="verdict-highlights__val">${escapeHtml(h.value)}</dd>
                      </div>`,
                    )
                    .join("")}
                </dl>`
              : ""
          }
        </section>`
      : "";

  // Optional Frontmatter stageCompare block if body didn't already include a `:::stage-compare`
  const hasInlineStageCompare = asArray(guide.directives).some((d) => d?.type === "stage-compare");
  const frontmatterStageCompareHtml =
    guide.stageCompare && !hasInlineStageCompare
      ? `<section class="stage-compare" aria-label="双阶段对照">
          <div class="stage-compare__grid">
            <div class="stage-compare__col stage-compare__col--left">
              <div class="stage-compare__col-head">
                <p class="stage-compare__title">${escapeHtml(guide.stageCompare.leftTitle)}</p>
                ${guide.stageCompare.leftMeta ? `<span class="stage-compare__meta">${escapeHtml(guide.stageCompare.leftMeta)}</span>` : ""}
              </div>
              <p class="stage-compare__body">${escapeHtml(guide.stageCompare.leftBody)}</p>
            </div>
            <div class="stage-compare__col stage-compare__col--right">
              <div class="stage-compare__col-head">
                <p class="stage-compare__title">${escapeHtml(guide.stageCompare.rightTitle)}</p>
                ${guide.stageCompare.rightMeta ? `<span class="stage-compare__meta">${escapeHtml(guide.stageCompare.rightMeta)}</span>` : ""}
              </div>
              <p class="stage-compare__body">${escapeHtml(guide.stageCompare.rightBody)}</p>
            </div>
          </div>
        </section>`
      : "";

  // Sidebar calculator preset CTA
  const calcHref = guide.calcPreset
    ? buildCalculatorHref(guide.calcPreset, guide.id)
    : !isSinger
      ? buildCalculatorHref(
          {
            mode: guide.category === "pve" ? "pve" : "pvp-offense",
            pathway: isSingerS2 ? "singer" : "demoness",
            target: guide.category === "pve" ? "sanctum-2-150" : "balanced",
          },
          guide.id,
        )
      : "";
  const calcLabel = guide.calcPreset?.label || "带入 S2 属性计算器验算";

  // Sidebar direct copy + combo links (always binds to unique canonicalCodeId)
  const relatedCombosSidebar = relatedCombos.length
    ? `<div class="toc-panel__block">
        <p class="toc-panel__heading">本篇一键连招</p>
        ${
          firstCombo?.code
            ? `<div class="toc-combo-quick">
                <p class="toc-combo-quick__title">${escapeHtml(firstCombo.title)}</p>
                <span class="copy-control">
                  <button
                    type="button"
                    class="btn-copy btn-copy--compact${isSinger ? " btn-copy--gold" : ""}"
                    data-copy-target="${escapeAttr(firstComboCodeId)}"
                    aria-label="一键复制连招码：${escapeAttr(firstCombo.title)}"
                  >
                    ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
                    ${icon("check", "btn-copy__icon btn-copy__icon--done")}
                    <span>一键复制连招码</span>
                  </button>
                  <span class="copy-tip" role="status"></span>
                </span>
              </div>`
            : ""
        }
        <ul class="toc-related" role="list">
          ${relatedCombos
            .map(
              (c) =>
                `<li><a class="toc-related__link" href="combos.html#combo-${escapeAttr(c.id)}">${icon("code", "toc-related__icon")}<span>${escapeHtml(c.title)}</span></a></li>`,
            )
            .join("")}
        </ul>
      </div>`
    : "";

  const calcSidebarHtml = calcHref
    ? `<div class="toc-panel__block">
        <p class="toc-panel__heading">面板验算直通</p>
        <a class="toc-calc-cta" href="${escapeAttr(calcHref)}">
          ${icon("sliders", "toc-calc-cta__icon")}
          <span>${escapeHtml(calcLabel)}</span>
          ${icon("arrowRight", "toc-calc-cta__arrow")}
        </a>
      </div>`
    : "";

  const platformsSidebar = platforms.length
    ? `<div class="toc-panel__block">
        <p class="toc-panel__heading">视频主页</p>
        <ul class="toc-related" role="list">
          ${platforms
            .map((p) => {
              const iconName = p.id === "douyin" ? "douyin" : p.id === "bilibili" ? "bilibili" : "external";
              return `<li><a class="toc-related__link" href="${escapeAttr(safeHref(p.url))}" target="_blank" rel="noopener noreferrer">${icon(iconName, "toc-related__icon")}<span>${escapeHtml(p.name)}主页</span></a></li>`;
            })
            .join("")}
        </ul>
      </div>`
    : "";

  // Bottom related combos: ONLY renders combos NOT already embedded via `:::combo` (0 duplicate IDs!)
  const relatedBottomHtml = unembeddedCombos.length
    ? `<section class="article-related" aria-labelledby="article-related-combos">
        <h2 class="article-related__title" id="article-related-combos">本篇对应一键连招码</h2>
        <div class="combo-ledger">
          ${unembeddedCombos.map((c) => renderComboCard(c, { theme, guideMap: null })).join("")}
        </div>
      </section>`
    : "";

  const archiveBannerHtml = isSinger
    ? `<div class="archive-banner" role="note">
        <span class="archive-banner__label">
          ${icon("sunMark", "archive-banner__icon")}
          <span>过往职业留档 · 歌颂者</span>
        </span>
        <a class="archive-banner__link" href="singer.html">
          <span>查看全部歌颂者留档</span>
          ${icon("arrowRight", "archive-banner__arrow")}
        </a>
      </div>`
    : `<div class="archive-banner archive-banner--demoness" role="note">
        <span class="archive-banner__label">
          ${icon("mirrorPrism", "archive-banner__icon")}
          <span>${isSingerS2 ? "S2「渎神者」· 歌颂者实战攻略" : "S2「渎神者」· 魔女实战攻略"}</span>
        </span>
        <a class="archive-banner__link" href="${escapeAttr(backHref)}">
          <span>${escapeHtml(backLabel)}</span>
          ${icon("arrowRight", "archive-banner__arrow")}
        </a>
      </div>`;

  const backBtnHtml = isSinger
    ? `<a class="btn-gold btn-gold--sm" href="${escapeAttr(backHref)}">
        <span>${escapeHtml(backLabel)}</span>
        ${icon("arrowRight", "btn-icon")}
      </a>`
    : `<a class="btn-primary btn-primary--sm" href="${escapeAttr(backHref)}">
        <span>${escapeHtml(backLabel)}</span>
        ${icon("arrowRight", "btn-icon")}
      </a>`;

  const readingText =
    Number.isFinite(guide.readingMinutes) && guide.readingMinutes > 0
      ? `约 ${guide.readingMinutes} 分钟阅读`
      : "";
  const dateLabel = guide.updated || guide.published || "";
  const dateIso = parseChineseDateToIso(dateLabel);
  const metaHtmlItems = [
    guide.applicability ? `<span class="tabular-nums">${escapeHtml(guide.applicability)}</span>` : "",
    dateLabel
      ? dateIso
        ? `<time class="tabular-nums" datetime="${escapeAttr(dateIso)}">${escapeHtml(dateLabel)}</time>`
        : `<span class="tabular-nums">${escapeHtml(dateLabel)}</span>`
      : "",
    readingText ? `<span class="tabular-nums">${escapeHtml(readingText)}</span>` : "",
  ].filter(Boolean);

  // Mobile bottom combat dock (default `hidden`, revealed by `page-article.js`, mutually exclusive with `#mobile-nav-drawer`)
  const mobileBarHtml = `<div class="article-mobile-bar${isSinger ? " article-mobile-bar--gold" : ""}" data-article-mobile-bar hidden>
  ${
    sections.length
      ? `<button type="button" class="article-mobile-bar__toc-btn" data-article-toc-open aria-controls="article-toc-dialog">
          ${icon("list", "article-mobile-bar__icon")}
          <span>目录</span>
          <span class="article-mobile-bar__progress tabular-nums" data-mobile-toc-progress>0%</span>
        </button>`
      : `<a class="article-mobile-bar__toc-btn" href="${escapeAttr(backHref)}"><span>${escapeHtml(backLabel)}</span></a>`
  }
  ${
    firstCombo?.code
      ? `<span class="copy-control article-mobile-bar__copy">
          <button
            type="button"
            class="btn-copy btn-copy--compact${isSinger ? " btn-copy--gold" : ""}"
            data-copy-target="${escapeAttr(firstComboCodeId)}"
            aria-label="复制连招码：${escapeAttr(firstCombo.title)}"
          >
            ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
            ${icon("check", "btn-copy__icon btn-copy__icon--done")}
            <span>复制连招码</span>
          </button>
          <span class="copy-tip" role="status"></span>
        </span>`
      : `<a class="article-mobile-bar__top-link" href="#main-content">
          ${icon("arrowUp", "article-mobile-bar__icon")}
          <span>回到顶部</span>
        </a>`
  }
</div>
${
  sections.length
    ? `<dialog class="article-toc-dialog" id="article-toc-dialog" aria-labelledby="article-toc-dialog-title" closedby="any">
  <div class="article-toc-dialog__frame">
    <div class="article-toc-dialog__head">
      <p class="article-toc-dialog__title" id="article-toc-dialog-title">本篇章节目录（${sections.length} 节）</p>
      <button type="button" class="article-toc-dialog__close" data-article-toc-close aria-label="关闭目录">
        ${icon("close", "article-toc-dialog__close-icon")}
        <span>关闭</span>
      </button>
    </div>
    <ol class="article-toc-dialog__list">${tocLinks}</ol>
  </div>
</dialog>`
    : ""
}`;

  const sectionLabel = isSinger
    ? "歌颂者"
    : isSingerS2
      ? guide.category === "pve" ? "歌颂者 S2 PVE" : "歌颂者 S2 GVG"
      : guide.category === "pve" ? "魔女 PVE" : "魔女 GVG";
  const breadcrumbLd = buildBreadcrumbJsonLd(
    [
      { name: "首页", path: "index.html" },
      { name: sectionLabel, path: backHref },
      { name: guide.title, path: guide.url },
    ],
    site?.siteUrl,
  );
  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: guide.url,
    title: `${guide.title}｜${site?.profile?.name || "老洛MMO"}`,
    description: guide.verdict || guide.summary || guide.intro || guide.title,
    type: "article",
    siteName: site?.profile?.name || "老洛MMO",
    image: heroBgImg || "",
    jsonLd: [buildGuideJsonLd(guide, site, site?.siteUrl), breadcrumbLd].filter(Boolean),
  });

  const mainHtml = `
<header class="article-cinema-hero${isSinger ? " article-cinema-hero--gold" : ""}" data-scroll-hero>
  <div class="article-cinema-hero__bg" aria-hidden="true">
    ${
      heroBgImg
        ? `<img
            class="article-cinema-hero__img"
            src="${escapeAttr(heroBgImg)}"
            alt=""
            width="${heroImgWidth}"
            height="${heroImgHeight}"
            fetchpriority="high"
            decoding="async"
          />`
        : SINGER_ARTICLE_SANCTUARY_SVG
    }
  </div>
  <div class="article-cinema-hero__scrim" aria-hidden="true"></div>
  <div class="article-cinema-hero__inner">
    ${archiveBannerHtml}
    <h1 class="article-title">${formatArticleTitle(guide.title)}</h1>
    ${
      guide.status || metaHtmlItems.length
        ? `<div class="article-meta">
            ${guide.status ? `<span class="meta-tag ${isSinger ? "meta-tag--gold" : "meta-tag--crimson"}">${escapeHtml(guide.status)}</span>` : ""}
            ${metaHtmlItems.join("")}
          </div>`
        : ""
    }
    ${tags.length ? `<ul class="tag-list" role="list" aria-label="内容标签">${tags.map((t) => `<li class="tag-chip">${escapeHtml(t)}</li>`).join("")}</ul>` : ""}
  </div>
</header>

<div class="article-shell">
  ${
    sections.length
      ? `<nav class="mobile-toc" aria-label="文章章节快捷跳转">
          <details class="mobile-toc__details">
            <summary class="mobile-toc__summary">
              ${icon("list", "mobile-toc__icon")}
              <span>本篇目录（${sections.length} 节）</span>
              ${icon("chevronDown", "mobile-toc__chevron")}
            </summary>
            <ol class="mobile-toc__list">${tocLinks}</ol>
          </details>
        </nav>`
      : ""
  }

  <div class="article-layout">
    <article class="article-body">
      ${verdictCardHtml}
      ${frontmatterStageCompareHtml}
      ${guide.introHtml ? `<div class="article-intro">${guide.introHtml}</div>` : guide.intro ? `<p class="article-intro">${escapeHtml(guide.intro)}</p>` : ""}
      ${sectionsHtml}
      ${relatedBottomHtml}
      <div class="article-end-nav">
        ${backBtnHtml}
        <a class="btn-outline btn-outline--sm" href="combos.html">
          ${icon("code", "btn-icon")}
          <span>前往一键连招码</span>
        </a>
        ${
          calcHref
            ? `<a class="btn-outline btn-outline--sm" href="${escapeAttr(calcHref)}">
                ${icon("sliders", "btn-icon")}
                <span>进入 S2 计算器</span>
              </a>`
            : ""
        }
        ${isSinger ? `<a class="btn-outline btn-outline--sm" href="index.html">前往魔女主页</a>` : ""}
      </div>
    </article>

    <aside class="article-sidebar" aria-label="文章目录与关联资源">
      <div class="toc-panel">
        ${
          sections.length
            ? `<nav class="toc-panel__block" aria-label="章节目录">
                <div class="toc-panel__head">
                  <p class="toc-panel__heading">章节目录</p>
                  <span class="toc-panel__progress tabular-nums" data-toc-progress-label>0%</span>
                </div>
                <div class="toc-progress" aria-hidden="true">
                  <span class="toc-progress__bar" data-toc-progress></span>
                </div>
                <ol class="toc-list">${tocLinks}</ol>
              </nav>`
            : ""
        }
        ${relatedCombosSidebar}
        ${calcSidebarHtml}
        ${platformsSidebar}
      </div>
    </aside>
  </div>
</div>
`;

  return {
    path: guide.url,
    html: renderDocument({
      site,
      title: `${guide.title}｜${site?.profile?.name || "老洛MMO"}`,
      description: guide.verdict || guide.summary || guide.intro || guide.title,
      pageId: "guide",
      activeNav,
      theme,
      overlayHeader: true,
      canonicalHref: seo.canonicalHref,
      headExtra: seo.headHtml,
      mainHtml,
      bodyExtra: mobileBarHtml,
      includeLightbox: true,
      ...buildMeta,
    }),
  };
}
