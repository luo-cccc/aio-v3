import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, getComboItems } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderComboCard } from "../partials/combo-card.mjs";
import {
  buildBreadcrumbJsonLd,
  buildCollectionJsonLd,
  buildSeoHeadMeta,
} from "../../../scripts/lib/search-seo.mjs";

const COMBO_FILTER_TAGS = ["全部", "PVP", "PVE", "GVG"];
const DEMONESS_FILTER_TAGS = ["全部", "GVG", "PVE", "近战杀机", "远程灾厄"];

export function renderCombosPage(siteModel, buildMeta) {
  const { site, demoness, singer, byId, graph } = siteModel;
  const guideMap =
    byId?.guides instanceof Map
      ? byId.guides
      : new Map(asArray(siteModel.allGuides).map((g) => [g.id, g]));
  const guidesByComboId = graph?.guidesByComboId || null;

  const demonessNotice =
    demoness?.combos?.notice || "S2 魔女实测一键连招码持续更新，点击直接复制导入游戏。";
  const demonessBranches = asArray(demoness?.combos?.branches);
  const demonessItems = getComboItems(demoness?.combos);

  const singerBranches = asArray(singer?.combos?.branches);
  const singerItems = getComboItems(singer?.combos);

  const demonessFilterButtons = DEMONESS_FILTER_TAGS.map((tag, idx) => {
    const pressed = idx === 0 ? "true" : "false";
    return `<button type="button" class="filter-btn" data-filter-tag="${escapeAttr(tag)}" aria-pressed="${pressed}">${escapeHtml(tag)}</button>`;
  }).join("");

  const demonessBranchHtml = demonessBranches
    .map((branch) => {
      const items = demonessItems.filter((c) => (c.branch || c.branchId) === branch.id);
      if (!items.length) return "";
      return `<div class="combo-branch" id="branch-${escapeAttr(branch.id)}" data-filter-branch>
        <div class="combo-branch__head">
          <h3 class="combo-branch__title" id="branch-title-${escapeAttr(branch.id)}">${escapeHtml(branch.title)}</h3>
          ${branch.description ? `<p class="combo-branch__desc">${escapeHtml(branch.description)}</p>` : ""}
        </div>
        <div class="combo-ledger">${items.map((c, idx) => renderComboCard(c, { theme: "demoness", guideMap, guidesByComboId, index: idx, headingTag: "h4" })).join("")}</div>
      </div>`;
    })
    .join("");

  const demonessSectionHtml = demonessItems.length
    ? `<section class="stage-band" id="demoness-combos" aria-labelledby="demoness-combos-heading" data-filter-scope data-filter-unit="套连招">
        <div class="container">
          <div class="band-head band-head--split">
            <div>
              <h2 class="band-title" id="demoness-combos-heading">魔女一键连招库</h2>
              <p class="band-lead">当前已收录 ${demonessItems.length} 套魔女实测连招码，支持按玩法或「近战杀机 / 远程灾厄」流派快速筛选，点击直接复制。</p>
            </div>
            <div class="filter-toolbar">
              <div class="filter-bar" role="group" aria-label="按玩法或流派筛选魔女连招码" data-filter-group>
                ${demonessFilterButtons}
              </div>
              <label class="filter-search-wrap">
                ${icon("search", "filter-search__icon")}
                <span class="sr-only">搜索魔女连招码</span>
                <input type="search" id="demoness-combo-search" name="demonessComboSearch" class="filter-search" data-filter-search placeholder="搜索连招、流派或技能…" />
              </label>
            </div>
          </div>

          <p class="filter-status" data-filter-status role="status" aria-live="polite">当前显示全部 ${demonessItems.length} 套连招</p>

          <div class="combo-archive-list" data-guide-list>
            ${demonessBranchHtml}
          </div>

          <div class="filter-empty" data-filter-empty hidden>
            <p class="filter-empty__text">没有找到匹配的魔女连招条目，可点击重置恢复全部 ${demonessItems.length} 套连招。</p>
            <button type="button" class="btn-outline btn-outline--sm" data-filter-reset>重置筛选条件</button>
          </div>
        </div>
      </section>`
    : `<section class="combo-queue-band" id="demoness-combos" aria-label="S2 魔女实测队列">
        <div class="container">
          <div class="combo-dispatch-bar">
            <div class="combo-dispatch-bar__queue">
              <p class="combo-dispatch-bar__text">
                <strong>魔女「近战杀机 / 远程灾厄」连招实测中</strong>：完成后按流派标签归档于 GVG / PVE 分支；可先核对 <a class="combo-dispatch-bar__link" href="mechanics.html#sequence-grimoire">双流派天赋树</a> 与 <a class="combo-dispatch-bar__link" href="mechanics.html#skill-ledger">技能倍率速查</a>。
              </p>
              <span class="meta-tag meta-tag--crimson">
                <span class="meta-dot" aria-hidden="true"></span>
                <span>S2 实测队列</span>
              </span>
            </div>
          </div>
        </div>
      </section>`;

  const filterButtons = COMBO_FILTER_TAGS.map((tag, idx) => {
    const pressed = idx === 0 ? "true" : "false";
    return `<button type="button" class="filter-btn" data-filter-tag="${escapeAttr(tag)}" aria-pressed="${pressed}">${escapeHtml(tag)}</button>`;
  }).join("");

  const singerBranchHtml = singerBranches
    .map((branch) => {
      const items = singerItems.filter((c) => (c.branch || c.branchId) === branch.id);
      if (!items.length) return "";
      return `<div class="combo-branch" id="branch-${escapeAttr(branch.id)}" data-filter-branch>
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

  const allComboItems = [...demonessItems, ...singerItems];
  const combosDescription = `${demonessNotice} 另完整收纳过往歌颂者 ${singerItems.length} 套一键连招码。`;
  const collectionLd = buildCollectionJsonLd({
    name: "一键连招码",
    description: combosDescription,
    pagePath: "combos.html",
    items: allComboItems.map((c) => ({
      name: c.title,
      url: `combos.html#combo-${c.id}`,
    })),
    site,
    siteUrl: site?.siteUrl,
  });
  const breadcrumbLd = buildBreadcrumbJsonLd(
    [
      { name: "首页", path: "index.html" },
      { name: "一键连招码", path: "combos.html" },
    ],
    site?.siteUrl,
  );
  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: "combos.html",
    title: `一键连招码｜${site?.profile?.name || "老洛MMO"}`,
    description: combosDescription,
    type: "website",
    siteName: site?.profile?.name || "老洛MMO",
    image: "assets/demoness/portal-combo-art.webp",
    jsonLd: [collectionLd, breadcrumbLd].filter(Boolean),
  });

  const mainHtml = `
<section class="section-cinema-hero section-cinema-hero--compact-ops" data-scroll-hero aria-labelledby="combos-hero-title">
  <div class="section-cinema-hero__bg" aria-hidden="true">
    <img class="section-cinema-hero__img" src="assets/demoness/portal-combo-art.webp" alt="" width="1280" height="720" fetchpriority="high" decoding="async" />
  </div>
  <div class="section-cinema-hero__scrim" aria-hidden="true"></div>
  <canvas class="hero-atmosphere hero-atmosphere--inner" data-hero-atmosphere data-atmosphere-theme="crimson" aria-hidden="true"></canvas>
  <div class="container section-cinema-hero__inner">
    <h1 class="section-hero-title" id="combos-hero-title">一键连招码</h1>
    <p class="section-hero-sub">${escapeHtml(demonessNotice)}</p>
    <div class="section-hero-meta">
      <span class="meta-tag meta-tag--crimson">
        <span class="meta-dot" aria-hidden="true"></span>
        <span>${demonessItems.length ? `已上线 ${demonessItems.length} 套魔女连招` : "S2 魔女实测同步"}</span>
      </span>
      <span class="section-hero-count tabular-nums">另含歌颂者 ${singerItems.length} 套经典连招</span>
      <ol class="combo-steps combo-steps--inline" aria-label="3 步导入速览">
        <li class="combo-steps__item"><span class="combo-steps__num tabular-nums">1</span><span>复制连招码</span></li>
        <li class="combo-steps__item"><span class="combo-steps__num tabular-nums">2</span><span>打开一键辅助</span></li>
        <li class="combo-steps__item"><span class="combo-steps__num tabular-nums">3</span><span>右下角导入生效</span></li>
      </ol>
      <a class="section-hero-inline-link" href="mechanics.html#skill-ledger">查看途径技能倍率 →</a>
    </div>
  </div>
</section>

${demonessSectionHtml}

<section class="stage-band stage-band--singer archive-scope combos-archive-band" id="singer-combos-archive" aria-labelledby="singer-combos-heading" data-filter-scope data-filter-unit="套连招">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="singer-combos-heading">歌颂者即用连招库</h2>
        <p class="band-lead">当前可直接复制导入的 ${singerItems.length} 套歌颂者完整连招码，支持按玩法筛选或关键词定位。</p>
      </div>
      <div class="filter-toolbar">
        <div class="filter-bar" role="group" aria-label="按玩法筛选连招码" data-filter-group>
          ${filterButtons}
        </div>
        <label class="filter-search-wrap">
          ${icon("search", "filter-search__icon")}
          <span class="sr-only">搜索连招码</span>
          <input type="search" id="singer-combo-search" name="singerComboSearch" class="filter-search" data-filter-search placeholder="搜索连招、技能或作者…" />
        </label>
      </div>
    </div>

    <p class="filter-status" data-filter-status role="status" aria-live="polite">当前显示全部 ${singerItems.length} 套连招</p>

    <div class="combo-archive-list" data-guide-list>
      ${singerBranchHtml}
    </div>

    <div class="filter-empty" data-filter-empty hidden>
      <p class="filter-empty__text">没有找到匹配的连招条目，可点击重置恢复全部 ${singerItems.length} 套连招。</p>
      <button type="button" class="btn-gold--outline btn-gold--sm" data-filter-reset>重置筛选条件</button>
    </div>
  </div>
</section>
`;

  return {
    path: "combos.html",
    html: renderDocument({
      site,
      title: `一键连招码｜${site?.profile?.name || "老洛MMO"}`,
      description: `${demonessNotice} 另完整收纳过往歌颂者 ${singerItems.length} 套一键连招码。`,
      pageId: "combos",
      activeNav: "combos",
      theme: "demoness",
      overlayHeader: true,
      canonicalHref: seo.canonicalHref,
      headExtra: seo.headHtml,
      mainHtml,
      ...buildMeta,
    }),
  };
}
