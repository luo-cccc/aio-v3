import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderFigurePlate } from "../partials/cinema-plate.mjs";
import { renderComboCard } from "../partials/combo-card.mjs";

function formatArticleTitle(rawTitle) {
  const title = String(rawTitle ?? "");
  const sepIndex = title.indexOf("｜");
  if (sepIndex <= 0) return escapeHtml(title);
  const head = title.slice(0, sepIndex).trim();
  const suffix = title.slice(sepIndex + 1).trim();
  if (!suffix) return escapeHtml(head);
  return `<span class="article-title__main">${escapeHtml(head)}</span><span class="article-title__suffix">${escapeHtml(suffix)}</span>`;
}

export function renderGuideArticlePage(guide, siteModel, buildMeta) {
  const { site, byId } = siteModel;
  const isSinger = guide.classId === "singer";
  const theme = isSinger ? "singer" : "demoness";
  const activeNav = isSinger ? "singer" : guide.category === "pve" ? "pve" : "gvg";
  const backHref = isSinger ? "singer.html" : guide.category === "pve" ? "pve.html" : "gvg.html";
  const backLabel = isSinger ? "返回歌颂者留档" : guide.category === "pve" ? "返回魔女 PVE" : "返回魔女 GVG";

  const sections = asArray(guide.sections);
  const tags = asArray(guide.tags);
  const comboIds = asArray(guide.comboIds);
  const comboMap =
    byId?.combos instanceof Map
      ? byId.combos
      : new Map(asArray(siteModel.allCombos).map((c) => [c.id, c]));
  const relatedCombos = comboIds.map((cid) => comboMap.get(cid)).filter(Boolean);
  const platforms = asArray(site?.platforms);

  const tocLinks = sections
    .map(
      (sec) =>
        `<li><a class="toc-link" href="#${escapeAttr(sec.id)}" data-toc-link="${escapeAttr(sec.id)}">${escapeHtml(sec.title)}</a></li>`,
    )
    .join("");

  const sectionsHtml = sections
    .map((sec) => {
      const figures = asArray(sec.figures);
      const figuresGridCls = figures.length > 1 ? "figure-grid figure-grid--multi" : "figure-grid";
      const figuresHtml = figures.length
        ? `<div class="${figuresGridCls}">${figures
            .map((fig) =>
              renderFigurePlate({
                src: fig.src,
                alt: fig.alt || fig.caption,
                caption: fig.caption || fig.alt || "",
                imageDimensions: buildMeta?.imageDimensions,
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

  const relatedCombosSidebar = relatedCombos.length
    ? `<div class="toc-panel__block">
        <p class="toc-panel__heading">对应连招码</p>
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

  const relatedBottomHtml = relatedCombos.length
    ? `<section class="article-related" aria-labelledby="article-related-combos">
        <h2 class="article-related__title" id="article-related-combos">本篇对应一键连招码</h2>
        <div class="combo-ledger">
          ${relatedCombos.map((c) => renderComboCard(c, { theme, guideMap: null })).join("")}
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
          <span>S2「渎神者」· 魔女实战攻略</span>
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

  const metaItems = [guide.applicability, guide.updated || guide.published].filter(Boolean);

  const mainHtml = `
<div class="article-shell">
  ${archiveBannerHtml}

  <header class="article-hero">
    <h1 class="article-title">${formatArticleTitle(guide.title)}</h1>
    ${
      guide.status || metaItems.length
        ? `<div class="article-meta">
            ${guide.status ? `<span class="meta-tag ${isSinger ? "meta-tag--gold" : "meta-tag--crimson"}">${escapeHtml(guide.status)}</span>` : ""}
            ${metaItems.map((m) => `<span>${escapeHtml(m)}</span>`).join("")}
          </div>`
        : ""
    }
    ${tags.length ? `<ul class="tag-list" role="list" aria-label="内容标签">${tags.map((t) => `<li class="tag-chip">${escapeHtml(t)}</li>`).join("")}</ul>` : ""}
    ${guide.introHtml ? `<div class="article-intro">${guide.introHtml}</div>` : guide.intro ? `<p class="article-intro">${escapeHtml(guide.intro)}</p>` : ""}
  </header>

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
      ${sectionsHtml}
      ${relatedBottomHtml}
      <div class="article-end-nav">
        ${backBtnHtml}
        <a class="btn-outline btn-outline--sm" href="combos.html">
          ${icon("code", "btn-icon")}
          <span>前往一键连招码</span>
        </a>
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
      description: guide.summary || guide.intro || guide.title,
      pageId: "guide",
      activeNav,
      theme,
      overlayHeader: false,
      mainHtml,
      includeLightbox: true,
      ...buildMeta,
    }),
  };
}
