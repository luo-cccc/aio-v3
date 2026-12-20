import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";

function renderCompatStub({
  site,
  title,
  targetHref,
  targetLabel,
  lead,
  bodyHtml,
  cssHref,
  jsHref,
  extraCss = [],
  extraJs = [],
  compatCssHref = "",
  searchIndexHref = "",
  searchJsHref = "",
  buildDate,
}) {
  const safeTarget = safeHref(targetHref, "index.html");
  const siteUrl = String(site?.siteUrl || "https://zephyr-eyes.com").replace(/\/+$/, "");
  const headExtra = `<meta http-equiv="refresh" content="0; url=${escapeAttr(safeTarget)}" />`;
  const mergedCss = extraCss.length ? extraCss : compatCssHref ? [compatCssHref] : [];

  const mainHtml = `<section class="compat-stage" aria-labelledby="compat-heading">
    <div class="compat-panel" data-brackets>
      <h1 class="compat-panel__title" id="compat-heading">${escapeHtml(title)}</h1>
      <div class="compat-panel__meta">
        <span class="meta-tag meta-tag--crimson">
          <span class="meta-dot" aria-hidden="true"></span>
          <span>入口已更新</span>
        </span>
      </div>
      <p class="compat-panel__lead">${escapeHtml(lead)}</p>
      <div class="compat-panel__actions">
        <a class="btn-primary btn-primary--sm" href="${escapeAttr(safeTarget)}">
          <span>${escapeHtml(targetLabel)}</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-outline btn-outline--sm" href="index.html">返回首页</a>
      </div>
      ${bodyHtml ? `<div class="compat-panel__fallback">${bodyHtml}</div>` : ""}
    </div>
  </section>`;

  return renderDocument({
    site,
    title: `${title}｜${site?.profile?.name || "老洛MMO"}`,
    description: lead,
    pageId: "compat",
    activeNav: "",
    overlayHeader: false,
    cssHref,
    jsHref,
    extraCss: mergedCss,
    extraJs,
    searchIndexHref,
    searchJsHref,
    buildDate,
    canonicalHref: `${siteUrl}/index.html`,
    robots: "noindex, follow",
    headExtra,
    mainHtml,
  });
}

export function renderCompatPages(siteModel, buildMeta) {
  const { site } = siteModel;
  const platforms = asArray(site?.platforms);
  const wechat = site?.profile?.wechat || "Zephyrus1122";
  const singerGuideCount = asArray(siteModel?.singer?.guides).length;

  return [
    {
      path: "videos.html",
      html: renderCompatStub({
        site,
        title: "视频主页入口已移至首页",
        targetHref: "index.html#channels",
        targetLabel: "直达视频主页",
        lead: "老洛MMO 的抖音与 B 站主页入口已在首页和全站页脚常驻展示，随时直达。",
        bodyHtml: `<div class="compat-links">${platforms
          .map(
            (p) =>
              `<a class="btn-outline btn-outline--sm" href="${escapeAttr(safeHref(p.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.name)}主页</a>`,
          )
          .join("")}</div>`,
        ...buildMeta,
      }),
    },
    {
      path: "about.html",
      html: renderCompatStub({
        site,
        title: "联系方式已移至首页与页脚",
        targetHref: "index.html#contact",
        targetLabel: "前往联系入口",
        lead: `微信号 ${wechat} 与视频平台入口已收纳在首页和全站页脚，支持一键复制添加。`,
        bodyHtml: `<div class="compat-wechat">
          <span>微信号：<code id="stub-wechat-id">${escapeHtml(wechat)}</code></span>
          <span class="copy-control">
            <button
              type="button"
              class="btn-copy btn-copy--compact"
              data-copy-target="stub-wechat-id"
              aria-label="复制微信号 ${escapeAttr(wechat)}"
            >
              ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
              ${icon("check", "btn-copy__icon btn-copy__icon--done")}
              <span>复制微信</span>
            </button>
            <span class="copy-tip" role="status"></span>
          </span>
        </div>`,
        ...buildMeta,
      }),
    },
    {
      path: "guides.html",
      html: renderCompatStub({
        site,
        title: "攻略栏目已按玩法清晰划分",
        targetHref: "index.html#guide-hub",
        targetLabel: "前往核心攻略入口",
        lead: `S2 魔女攻略拆分为 GVG 与 PVE 两大专区，过往歌颂者 ${singerGuideCount} 篇实战攻略收纳在「歌颂者」栏目。`,
        bodyHtml: `<div class="compat-links">
          <a class="btn-outline btn-outline--sm" href="gvg.html">魔女 GVG</a>
          <a class="btn-outline btn-outline--sm" href="pve.html">魔女 PVE</a>
          <a class="btn-gold btn-gold--sm" href="singer.html">
            <span>歌颂者留档（${singerGuideCount} 篇）</span>
            ${icon("arrowRight", "btn-icon")}
          </a>
        </div>`,
        ...buildMeta,
      }),
    },
  ];
}
