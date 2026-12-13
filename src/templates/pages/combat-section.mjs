import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderShowcasePlate } from "../partials/cinema-plate.mjs";
import { renderGuideLedger } from "../partials/guide-ledger.mjs";

function findShowcase(siteModel, id, fallbackIndex = 0) {
  const map = siteModel?.byId?.showcases;
  if (map instanceof Map && map.has(id)) return map.get(id);
  const list = asArray(siteModel?.site?.activeClass?.showcases);
  return list.find((item) => item.id === id) || list[fallbackIndex] || null;
}

export function renderCombatSectionPage(siteModel, buildMeta, mode) {
  const { site, demoness } = siteModel;
  const bucket = mode === "gvg" ? demoness?.gvg : demoness?.pve;
  const section = bucket?.section || {};
  const guides = asArray(bucket?.guides);

  const isGvg = mode === "gvg";
  const pageTitle = section.title || (isGvg ? "魔女 GVG" : "魔女 PVE");
  const subtitle =
    section.subtitle ||
    (isGvg
      ? "潜行切入、魅惑乱阵、疫病蔓延——先摸清魔女的团战底牌，开服实测构筑随后就位。"
      : "从双匕爆发到长鞭疫病扩散，看懂魔女的副本输出链路，新团本打法开服即更。");
  const badge = section.badge || "S2「渎神者」· 12.17 开服实测";
  const showcase = findShowcase(
    siteModel,
    section.showcaseId || (isGvg ? "seq7-witch" : "seq9-assassin"),
    isGvg ? 1 : 0,
  );
  const heroArt = isGvg ? "assets/demoness/portal-gvg-art.webp" : "assets/demoness/portal-pve-art.webp";
  const playstylePoints = asArray(section.playstylePoints);

  const emptyTitle =
    section.emptyTitle || (isGvg ? "第一手 GVG 实战构筑开服即更" : "新团本实战攻略开服实测后上线");
  const emptyText =
    section.emptyText ||
    (isGvg
      ? "12 月 17 日开服完成实战测试后，属性阈值、装备搭配与团战打法将第一时间上线。"
      : "S2「扭曲童话」「救赎圣典」12 月 17 日开启，开荒实测后的配装与输出循环将第一时间同步。");

  const pointsHtml = playstylePoints
    .map((pt, idx) => {
      const stagger = Math.min(idx, 5);
      if (typeof pt === "string") {
        return `<li class="tactical-item" data-sheen data-reveal style="--stagger:${stagger}"><p class="tactical-item__text">${escapeHtml(pt)}</p></li>`;
      }
      const title = pt.title || pt.name || "";
      const seq = pt.sequence || pt.tag || "";
      const text = pt.text || pt.description || "";
      return `<li class="tactical-item" data-sheen data-reveal style="--stagger:${stagger}">
        ${seq ? `<span class="tactical-item__seq"><span class="meta-dot" aria-hidden="true"></span><span>${escapeHtml(seq)}</span></span>` : ""}
        ${title ? `<h3 class="tactical-item__title">${escapeHtml(title)}</h3>` : ""}
        ${text ? `<p class="tactical-item__text">${escapeHtml(text)}</p>` : ""}
      </li>`;
    })
    .join("");

  const guideBlockHtml = guides.length
    ? renderGuideLedger(guides, { theme: "demoness" })
    : `<div class="dispatch-strip" data-sheen data-reveal>
        <div class="dispatch-strip__main">
          <span class="meta-tag meta-tag--crimson">
            <span class="meta-dot" aria-hidden="true"></span>
            <span>S2 12.17 开服实测</span>
          </span>
          <div class="dispatch-strip__copy">
            <h3 class="dispatch-strip__title">${escapeHtml(emptyTitle)}</h3>
            <p class="dispatch-strip__text">${escapeHtml(emptyText)}</p>
          </div>
        </div>
        <a class="btn-primary btn-primary--sm" data-magnetic href="index.html#channels">
          <span>关注开服更新</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
      </div>`;

  const mainHtml = `
<section class="section-cinema-hero" aria-labelledby="section-hero-title">
  <div class="section-cinema-hero__bg" aria-hidden="true">
    <img class="section-cinema-hero__img" src="${escapeAttr(heroArt)}" alt="" width="1280" height="720" fetchpriority="high" decoding="async" />
  </div>
  <div class="section-cinema-hero__scrim" aria-hidden="true"></div>
  <canvas class="hero-atmosphere hero-atmosphere--inner" data-hero-atmosphere data-atmosphere-theme="crimson" aria-hidden="true"></canvas>
  <div class="container section-cinema-hero__inner">
    <h1 class="section-hero-title" id="section-hero-title">${escapeHtml(pageTitle)}</h1>
    <p class="section-hero-sub">${escapeHtml(subtitle)}</p>
    <div class="section-hero-meta">
      <span class="meta-tag meta-tag--crimson">
        <span class="meta-dot" aria-hidden="true"></span>
        <span>${escapeHtml(badge)}</span>
      </span>
      <span class="section-hero-count tabular-nums">${guides.length ? `已收录 ${guides.length} 篇实战攻略` : "开服实测后同步更新"}</span>
    </div>
    <div class="section-hero-actions">
      <a class="btn-primary" data-magnetic href="#tactical-mechanics">
        <span>查看机制速览</span>
        ${icon("arrowRight", "btn-icon")}
      </a>
      <a class="btn-outline" data-magnetic href="combos.html">
        ${icon("code", "btn-icon")}
        <span>一键连招码</span>
      </a>
    </div>
  </div>
</section>

<section class="stage-band" id="tactical-mechanics" aria-labelledby="mechanics-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="mechanics-heading">${escapeHtml(section.playstyleTitle || (isGvg ? "团战核心机制速览" : "副本输出机制速览"))}</h2>
      <p class="band-lead">梳理官方已公开的实战机制与连招节奏，开服后同步补充配装与数值实测。</p>
    </div>
    <div class="tactical-split">
      <div class="tactical-split__media">${renderShowcasePlate(showcase, { headingTag: "h3" })}</div>
      <ul class="tactical-list" role="list">${pointsHtml}</ul>
    </div>
  </div>
</section>

<section class="stage-band stage-band--elevated" id="section-guides" aria-labelledby="section-guides-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="section-guides-heading">${escapeHtml(pageTitle)} 实战攻略</h2>
      <p class="band-lead">${guides.length ? "按最新实战核验顺序排列，点击阅读完整图文。" : "坚持开服前不编造云构筑，实测图文将在 12 月 17 日上线测试后发布。"}</p>
    </div>
    ${guideBlockHtml}
  </div>
</section>
`;

  return {
    path: `${mode}.html`,
    html: renderDocument({
      site,
      title: `${pageTitle}｜${site?.profile?.name || "老洛MMO"}`,
      description: subtitle,
      pageId: mode,
      activeNav: mode,
      theme: "demoness",
      overlayHeader: true,
      mainHtml,
      ...buildMeta,
    }),
  };
}
