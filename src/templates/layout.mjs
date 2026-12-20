import { icon } from "./icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "./escape.mjs";

export const PRIMARY_NAV = [
  { id: "home", label: "首页", href: "index.html" },
  { id: "gvg", label: "GVG", href: "gvg.html" },
  { id: "pve", label: "PVE", href: "pve.html" },
  { id: "combos", label: "连招码", href: "combos.html" },
  { id: "calculator", label: "计算器", href: "calculator.html" },
];

export const MECHANICS_NAV = {
  id: "mechanics",
  label: "途径机制",
  fullLabel: "魔女技能与机制速查",
  href: "mechanics.html",
};

export const ARCHIVE_NAV = {
  id: "singer",
  label: "歌颂者",
  archiveLabel: "过往职业 · 歌颂者",
  href: "singer.html",
};

function renderHeader(site, activeNav, { theme = "demoness", overlayHeader = false } = {}) {
  const brandName = site?.profile?.name || "老洛MMO";
  const isSingerTheme = theme === "singer" || activeNav === "singer";
  const crestIcon = isSingerTheme
    ? icon("sunMark", "wordmark__crest")
    : icon("mirrorPrism", "wordmark__crest");

  const headerClass = overlayHeader ? "site-header site-header--overlay" : "site-header";

  const navLinks = PRIMARY_NAV.map((item) => {
    const current = activeNav === item.id ? ' aria-current="page"' : "";
    return `<a class="nav-link" href="${item.href}"${current}>${escapeHtml(item.label)}</a>`;
  }).join("");

  const archiveCurrent = activeNav === ARCHIVE_NAV.id ? ' aria-current="page"' : "";
  const archiveLink = `<a class="nav-archive-link" href="${ARCHIVE_NAV.href}"${archiveCurrent}>
    ${icon("sunMark", "nav-archive-link__icon")}
    <span>${escapeHtml(ARCHIVE_NAV.label)}</span>
  </a>`;

  const searchTrigger = `<button type="button" class="nav-search-btn" data-search-open hidden title="搜索全站攻略、连招与技能 (Ctrl+K)" aria-keyshortcuts="Control+K Meta+K">
    ${icon("search", "nav-search-btn__icon")}
    <span class="nav-search-btn__label">搜索</span><span class="sr-only">全站攻略、连招与技能</span>
    <kbd class="nav-search-btn__kbd" aria-hidden="true">Ctrl K</kbd>
  </button>`;

  const mechanicsCurrent = activeNav === MECHANICS_NAV.id ? ' aria-current="page"' : "";
  const mobileLinks = [
    ...PRIMARY_NAV.map((item) => {
      const current = activeNav === item.id ? ' aria-current="page"' : "";
      const fullClass = item.id === "calculator" ? " drawer-link--full" : "";
      return `<a class="drawer-link${fullClass}" href="${item.href}"${current}><span>${escapeHtml(item.label)}</span></a>`;
    }),
    `<a class="drawer-link drawer-link--full drawer-link--secondary" href="${MECHANICS_NAV.href}"${mechanicsCurrent}>
      <span>${escapeHtml(MECHANICS_NAV.fullLabel)}</span>
      ${icon("arrowRight", "btn-icon")}
    </a>`,
    `<a class="drawer-link drawer-link--archive" href="${ARCHIVE_NAV.href}"${archiveCurrent}>
      <span>${escapeHtml(ARCHIVE_NAV.archiveLabel)}</span>
      ${icon("arrowRight", "btn-icon")}
    </a>`,
  ].join("");

  return `<header class="${headerClass}" id="site-header">
  <div class="nav-shell">
    <a class="wordmark" href="index.html" aria-label="${escapeAttr(brandName)} 首页">
      ${crestIcon}
      <span class="wordmark__text">${escapeHtml(brandName)}</span>
    </a>
    <nav class="site-nav" aria-label="主站栏目">
      ${navLinks}
    </nav>
    <div class="nav-utility">
      ${searchTrigger}
      ${archiveLink}
      <button type="button" class="menu-toggle" data-menu-toggle aria-expanded="false" aria-controls="mobile-nav-drawer" aria-label="展开导航菜单">
        ${icon("menu", "menu-toggle__icon menu-toggle__icon--open")}
        ${icon("close", "menu-toggle__icon menu-toggle__icon--close")}
      </button>
    </div>
  </div>
  <div class="mobile-drawer" id="mobile-nav-drawer" hidden>
    <nav class="mobile-drawer__nav" aria-label="移动端栏目">
      ${mobileLinks}
    </nav>
  </div>
  <div class="scroll-progress" aria-hidden="true"></div>
</header>`;
}

function renderFooter(site, buildDate, { theme = "demoness" } = {}) {
  const profile = site?.profile || {};
  const brandName = profile.name || "老洛MMO";
  const wechat = profile.wechat || "Zephyrus1122";
  const platforms = asArray(site?.platforms);
  const footer = site?.footer || {};
  const crestIcon =
    theme === "singer"
      ? icon("sunMark", "wordmark__crest")
      : icon("mirrorPrism", "wordmark__crest");

  const platformHtml = platforms
    .map((p) => {
      const iconName = p.id === "douyin" ? "douyin" : p.id === "bilibili" ? "bilibili" : "external";
      return `<a class="footer-channel-link" href="${escapeAttr(safeHref(p.url))}" target="_blank" rel="noopener noreferrer">
        ${icon(iconName, "footer-channel-link__icon")}
        <span>${escapeHtml(p.name)}主页</span>
        ${icon("external", "footer-channel-link__ext")}
      </a>`;
    })
    .join("");

  const footerNote = footer.note || `${brandName} · 《诡秘之主》实战攻略与一键连招`;
  const copyrightYear = buildDate ? String(buildDate).slice(0, 4) : "2026";
  const copyrightText =
    footer.copyright || `© ${copyrightYear} ${brandName} · 攻略与连招持续更新，转载合作请联系微信`;

  const quickLinks = [
    ...PRIMARY_NAV.map((item) => `<li><a href="${item.href}">${escapeHtml(item.label)}</a></li>`),
    `<li><a href="${MECHANICS_NAV.href}">${escapeHtml(MECHANICS_NAV.fullLabel)}</a></li>`,
    `<li><a href="${ARCHIVE_NAV.href}">${escapeHtml(ARCHIVE_NAV.archiveLabel)}</a></li>`,
  ].join("");

  return `<footer class="site-footer" id="site-footer">
  <div class="footer-shell">
    <div class="footer-grid">
      <div class="footer-col footer-col--brand">
        <a class="footer-wordmark" href="index.html">
          ${crestIcon}
          <span>${escapeHtml(brandName)}</span>
        </a>
        <p class="footer-summary">${escapeHtml(footerNote)}</p>
      </div>
      <div class="footer-col">
        <p class="footer-heading">栏目导航</p>
        <ul class="footer-links" role="list">
          ${quickLinks}
        </ul>
      </div>
      <div class="footer-col">
        <p class="footer-heading">关注与联系</p>
        <div class="footer-channels">
          ${platformHtml}
        </div>
        <div class="footer-wechat">
          <span class="footer-wechat__meta">
            ${icon("wechat", "footer-wechat__icon")}
            <span class="footer-wechat__label">微信</span>
            <code class="footer-wechat__id" id="footer-wechat-id">${escapeHtml(wechat)}</code>
          </span>
          <span class="copy-control">
            <button
              type="button"
              class="btn-copy btn-copy--compact"
              data-copy-target="footer-wechat-id"
              aria-label="复制微信 ${escapeAttr(wechat)}"
            >
              ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
              ${icon("check", "btn-copy__icon btn-copy__icon--done")}
              <span>复制微信</span>
            </button>
            <span class="copy-tip" role="status"></span>
          </span>
        </div>
      </div>
    </div>
    <div class="footer-bottom">
      <p>${escapeHtml(copyrightText)}</p>
      <p>《诡秘之主》S2「渎神者」· 魔女（刺客途径）</p>
    </div>
  </div>
</footer>`;
}

export function renderDocument({
  site,
  title,
  description,
  pageId,
  activeNav = "",
  theme = "demoness",
  overlayHeader = false,
  cssHref = "static/site.css",
  jsHref = "static/site.js",
  extraCss = [],
  extraJs = [],
  searchIndexHref = "",
  searchJsHref = "",
  buildDate = "",
  canonicalHref = "",
  robots = "",
  headExtra = "",
  mainHtml = "",
  bodyExtra = "",
  includeLightbox = false,
  includeSearchDialog = true,
}) {
  const themeAttr = theme === "singer" ? ' data-theme="singer"' : "";
  const searchIndexAttr = searchIndexHref ? ` data-search-index="${escapeAttr(searchIndexHref)}"` : "";
  const searchJsAttr = searchJsHref ? ` data-search-js="${escapeAttr(searchJsHref)}"` : "";
  const themeColor = theme === "singer" ? "#0d0c0a" : "#07080c";
  const faviconSvg =
    theme === "singer"
      ? `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='4' fill='%230d0c0a'/><circle cx='16' cy='16' r='6' fill='none' stroke='%23f2d699' stroke-width='2'/><path d='M16 4v4M16 24v4M4 16h4M24 16h4' stroke='%23d8b46e' stroke-width='1.8' stroke-linecap='round'/></svg>`
      : `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='4' fill='%2307080c'/><polygon points='16,3 26,16 16,29 6,16' fill='none' stroke='%23cfd5e2' stroke-width='1.8'/><polygon points='16,9 21,16 16,23 11,16' fill='%23b51c39' stroke='%23f6f4ef' stroke-width='1.2'/></svg>`;
  const faviconHref = `data:image/svg+xml,${faviconSvg}`;
  const lightboxHtml = includeLightbox
    ? `<dialog class="lightbox-dialog" id="image-lightbox" aria-labelledby="lightbox-caption" closedby="any">
  <div class="lightbox-frame">
    <div class="lightbox-bar">
      <span class="lightbox-title" id="lightbox-caption">图片预览</span>
      <button type="button" class="lightbox-close" data-lightbox-close aria-label="关闭大图预览">
        ${icon("close", "lightbox-close__icon")}
        <span>关闭</span>
      </button>
    </div>
    <div class="lightbox-stage" data-lightbox-stage></div>
  </div>
</dialog>`
    : "";

  const searchDialogHtml = includeSearchDialog
    ? `<dialog class="search-dialog" id="site-search-dialog" aria-label="全站搜索" closedby="any"></dialog>`
    : "";

  const effectiveRobots =
    robots || "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1";
  const robotsMeta = `\n  <meta name="robots" content="${escapeAttr(effectiveRobots)}" />`;
  const canonicalLink = canonicalHref
    ? `\n  <link rel="canonical" href="${escapeAttr(safeHref(canonicalHref))}" />`
    : "";
  const searchMetaLines = [
    searchIndexHref ? `<meta name="laoluo-search-index" content="${escapeAttr(searchIndexHref)}" />` : "",
    searchJsHref ? `<meta name="laoluo-search-chunk" content="${escapeAttr(searchJsHref)}" />` : "",
  ]
    .filter(Boolean)
    .join("\n  ");

  const cssList = [cssHref, ...asArray(extraCss)].filter(Boolean);
  const jsList = [jsHref, ...asArray(extraJs)].filter(Boolean);

  const rawHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <meta name="theme-color" content="${themeColor}" />
  <meta name="description" content="${escapeAttr(description)}" />${robotsMeta}
  <title>${escapeHtml(title)}</title>${canonicalLink}
  <link rel="icon" type="image/svg+xml" href="${faviconHref}" />
  ${searchMetaLines}
  ${cssList.map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}" />`).join("\n  ")}
  ${headExtra}
  ${jsList.map((href) => `<script defer src="${escapeAttr(href)}"></script>`).join("\n  ")}
</head>
<body data-page="${escapeAttr(pageId)}"${themeAttr}${searchIndexAttr}${searchJsAttr}>
  <a class="skip-link" href="#main-content">跳至主要内容</a>
  ${renderHeader(site, activeNav, { theme, overlayHeader })}
  <main id="main-content" tabindex="-1">
    ${mainHtml}
  </main>
  ${renderFooter(site, buildDate, { theme })}
  ${bodyExtra}
  ${lightboxHtml}
  ${searchDialogHtml}
</body>
</html>`;

  return compactHtmlWhitespace(rawHtml);
}

/**
 * Strip template-literal leading indentation and empty lines outside `<pre>`, `<code>`,
 * `<textarea>`, and `<script>` blocks so rendered HTML stays lean with zero DOM changes.
 */
function compactHtmlWhitespace(html) {
  const stashed = [];
  const protectedHtml = html.replace(
    /<(pre|code|textarea|script)\b[^>]*>[\s\S]*?<\/\1>/gi,
    (match) => {
      const idx = stashed.length;
      stashed.push(match);
      return `\u0000RAW${idx}\u0000`;
    },
  );
  const compacted = protectedHtml
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
  return compacted.replace(/\u0000RAW(\d+)\u0000/g, (_, idx) => stashed[Number(idx)]) + "\n";
}
