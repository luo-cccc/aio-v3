import { icon, iconUse, renderIconSprite } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, getComboItems } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderComboCard } from "../partials/combo-card.mjs";
import {
  buildBreadcrumbJsonLd,
  buildCollectionJsonLd,
  buildSeoHeadMeta,
} from "../../../scripts/lib/search-seo.mjs";

const COMBO_FILTER_TAGS = ["全部", "PVP", "PVE", "GVG"];
const DEMONESS_FILTER_TAGS = ["全部", "GVG", "PVP", "PVE", "近战杀机", "远程灾厄"];
const SPECTATOR_FILTER_TAGS = ["全部", "治疗形态", "输出形态", "PVE", "GVG", "PVP"];
const SEER_FILTER_TAGS = ["全部", "PVE", "PVP", "GVG"];

export function renderCombosPage(siteModel, buildMeta) {
  const { site, demoness, spectator, seer, singer, byId, graph } = siteModel;
  const guideMap =
    byId?.guides instanceof Map
      ? byId.guides
      : new Map(asArray(siteModel.allGuides).map((g) => [g.id, g]));
  const guidesByComboId = graph?.guidesByComboId || null;

  const demonessNotice =
    demoness?.combos?.notice || "S2 魔女实测一键连招码持续更新，点击直接复制导入游戏。";
  const demonessBranches = asArray(demoness?.combos?.branches);
  const demonessItems = getComboItems(demoness?.combos);
  const upcomingPatch = demoness?.mechanics?.upcomingPatch || null;
  const patchItems = asArray(upcomingPatch?.items);
  const demonessPatchBannerHtml = patchItems.length
    ? `<div class="patch-banner" role="note">${iconUse("alert", "patch-banner__icon")}<p class="patch-banner__text"><strong>${escapeHtml(upcomingPatch.title)}</strong>：12/23 灾厄分支与蛊惑 / 黑焰 / 痛苦鞭挞技改已正式实装，最新 5 套 12/24 远程魔女连招码已按新版机制更新。</p><a class="patch-banner__link" href="mechanics.html#upcoming-patch">查看 ${patchItems.length} 项实装改动 →</a></div>`
    : "";

  const spectatorBranches = asArray(spectator?.combos?.branches);
  const spectatorItems = getComboItems(spectator?.combos);
  const spectatorAttr = spectator?.combos?.attribution || null;
  const spectatorPrep = spectator?.combos?.prepGuide || null;
  const spectatorCodeCount = spectatorItems.reduce(
    (sum, c) => sum + asArray(c.codeEntries).filter((e) => Boolean(e?.code)).length,
    0,
  );

  const seerBranches = asArray(seer?.combos?.branches);
  const seerItems = getComboItems(seer?.combos);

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
        <div class="combo-ledger">${items.map((c, idx) => renderComboCard(c, { theme: "demoness", guideMap, guidesByComboId, index: idx, headingTag: "h4", useSprite: true })).join("")}</div>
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

          ${demonessPatchBannerHtml}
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

  const presentSpectatorTags = new Set(
    spectatorItems.flatMap((c) => asArray(c.tags).map((t) => String(t).trim()).filter(Boolean)),
  );
  const spectatorFilterButtons = SPECTATOR_FILTER_TAGS.filter(
    (tag, idx) => idx === 0 || presentSpectatorTags.has(tag),
  )
    .map((tag, idx) => {
      const pressed = idx === 0 ? "true" : "false";
      return `<button type="button" class="filter-btn" data-filter-tag="${escapeAttr(tag)}" aria-pressed="${pressed}">${escapeHtml(tag)}</button>`;
    })
    .join("");

  const spectatorBranchHtml = spectatorBranches
    .map((branch) => {
      const items = spectatorItems.filter((c) => (c.branch || c.branchId) === branch.id);
      if (!items.length) return "";
      return `<div class="combo-branch" id="branch-${escapeAttr(branch.id)}" data-filter-branch>
        <div class="combo-branch__head">
          <h3 class="combo-branch__title" id="branch-title-${escapeAttr(branch.id)}">${escapeHtml(branch.title)}</h3>
          ${branch.description ? `<p class="combo-branch__desc">${escapeHtml(branch.description)}</p>` : ""}
        </div>
        <div class="combo-ledger">${items.map((c, idx) => renderComboCard(c, { theme: "spectator", guideMap, guidesByComboId, index: idx, headingTag: "h4", useSprite: true })).join("")}</div>
      </div>`;
    })
    .join("");

  const spectatorPrepHtml =
    spectatorPrep && asArray(spectatorPrep.items).length
      ? `<details class="spectator-prep">
          <summary class="spectator-prep__summary">
            ${icon("alert", "spectator-prep__icon")}
            <span class="spectator-prep__summary-text"><strong>导前必看</strong>：${escapeHtml(spectatorPrep.summary || "导入前请先切换对应形态并核对战斗设置。")}</span>
            <span class="spectator-prep__toggle">
              <span>展开设置与解锁说明</span>
              ${icon("chevronDown", "spectator-prep__chevron")}
            </span>
          </summary>
          <div class="spectator-prep__body">
            <ul class="spectator-prep__grid" role="list">
              ${asArray(spectatorPrep.items)
                .map(
                  (item) => `<li class="spectator-prep__item">
                    <h3 class="spectator-prep__item-title">${escapeHtml(item.title || "")}</h3>
                    <p class="spectator-prep__item-text">${escapeHtml(item.text || "")}</p>
                  </li>`,
                )
                .join("")}
            </ul>
          </div>
        </details>`
      : "";

  const spectatorAttributionLinks = [
    spectatorAttr?.douyinUrl
      ? `<a class="spectator-attr-link" href="${escapeAttr(spectatorAttr.douyinUrl)}" target="_blank" rel="noopener noreferrer">抖音主页（${escapeHtml(spectatorAttr.douyinId || "萧逸")}）↗</a>`
      : "",
    spectatorAttr?.sourceUrl
      ? `<a class="spectator-attr-link" href="${escapeAttr(spectatorAttr.sourceUrl)}" target="_blank" rel="noopener noreferrer">原飞书文档 ↗</a>`
      : "",
    `<a class="spectator-attr-link" href="calculator.html?mode=heal&amp;pathway=spectator&amp;from=combos">观众治疗计算器 →</a>`,
  ]
    .filter(Boolean)
    .join(" · ");

  const spectatorSectionHtml = spectatorItems.length
    ? `<section class="stage-band stage-band--spectator" id="spectator-combos" data-pathway="spectator" aria-labelledby="spectator-combos-heading" data-filter-scope data-filter-unit="套方案">
        <div class="container">
          <div class="band-head band-head--split">
            <div>
              <h2 class="band-title" id="spectator-combos-heading">观众一键连招库</h2>
              <p class="band-lead">收录 ${escapeHtml(spectatorAttr?.author || "萧逸")} 11.00 方案，共 <span class="tabular-nums">${spectatorItems.length}</span> 套场景 <span class="tabular-nums">${spectatorCodeCount}</span> 组导入码（含纯连招码与全套分享码）。${spectatorAttributionLinks ? `<span class="spectator-attr-sep"> · </span>${spectatorAttributionLinks}` : ""}</p>
            </div>
            <div class="filter-toolbar">
              <div class="filter-bar" role="group" aria-label="按形态或玩法筛选观众连招码" data-filter-group>
                ${spectatorFilterButtons}
              </div>
              <label class="filter-search-wrap">
                ${icon("search", "filter-search__icon")}
                <span class="sr-only">搜索观众连招码</span>
                <input type="search" id="spectator-combo-search" name="spectatorComboSearch" class="filter-search" data-filter-search placeholder="搜索场景、密偶、技能或封印物…" />
              </label>
            </div>
          </div>

          ${spectatorPrepHtml}

          <p class="filter-status" data-filter-status role="status" aria-live="polite">当前显示全部 ${spectatorItems.length} 套方案</p>

          <div class="combo-archive-list" data-guide-list>
            ${spectatorBranchHtml}
          </div>

          <div class="filter-empty" data-filter-empty hidden>
            <p class="filter-empty__text">没有找到匹配的观众连招方案，可点击重置恢复全部 ${spectatorItems.length} 套方案。</p>
            <button type="button" class="btn-outline btn-outline--sm" data-filter-reset>重置筛选条件</button>
          </div>
        </div>
      </section>`
    : "";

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
          ${items.map((c, idx) => renderComboCard(c, { theme: "singer", guideMap, guidesByComboId, index: idx, headingTag: "h4", useSprite: true })).join("")}
        </div>
      </div>`;
    })
    .join("");

  const presentSeerTags = new Set(
    seerItems.flatMap((c) => asArray(c.tags).map((t) => String(t).trim()).filter(Boolean)),
  );
  const seerFilterButtons = SEER_FILTER_TAGS.filter(
    (tag, idx) => idx === 0 || presentSeerTags.has(tag),
  )
    .map((tag, idx) => {
      const pressed = idx === 0 ? "true" : "false";
      return `<button type="button" class="filter-btn" data-filter-tag="${escapeAttr(tag)}" aria-pressed="${pressed}">${escapeHtml(tag)}</button>`;
    })
    .join("");

  const seerBranchHtml = seerBranches
    .map((branch) => {
      const items = seerItems.filter((c) => (c.branch || c.branchId) === branch.id);
      if (!items.length) return "";
      return `<div class="combo-branch" id="branch-${escapeAttr(branch.id)}" data-filter-branch>
        <div class="combo-branch__head">
          <h3 class="combo-branch__title" id="branch-title-${escapeAttr(branch.id)}">${escapeHtml(branch.title)}</h3>
          ${branch.description ? `<p class="combo-branch__desc">${escapeHtml(branch.description)}</p>` : ""}
        </div>
        <div class="combo-ledger">${items.map((c, idx) => renderComboCard(c, { theme: "seer", guideMap, guidesByComboId, index: idx, headingTag: "h4", useSprite: true })).join("")}</div>
      </div>`;
    })
    .join("");

  const seerSectionHtml = seerItems.length
    ? `<section class="stage-band stage-band--seer" id="seer-combos" data-pathway="seer" aria-labelledby="seer-combos-heading" data-filter-scope data-filter-unit="套连招">
        <div class="container">
          <div class="band-head band-head--split">
            <div>
              <h2 class="band-title" id="seer-combos-heading">占卜家一键连招库</h2>
              <p class="band-lead">收录【奏鸣丶】占卜家方案，共 <span class="tabular-nums">${seerItems.length}</span> 套 PVE 连招码。<span class="spectator-attr-sep"> · </span><a class="seer-attr-link" href="calculator.html?mode=pve&amp;pathway=seer">占卜家 S2 计算器 →</a></p>
            </div>
            <div class="filter-toolbar">
              <div class="filter-bar" role="group" aria-label="按玩法筛选占卜家连招码" data-filter-group>
                ${seerFilterButtons}
              </div>
              <label class="filter-search-wrap">
                ${icon("search", "filter-search__icon")}
                <span class="sr-only">搜索占卜家连招码</span>
                <input type="search" id="seer-combo-search" name="seerComboSearch" class="filter-search" data-filter-search placeholder="搜索技能或方案…" />
              </label>
            </div>
          </div>

          <p class="filter-status" data-filter-status role="status" aria-live="polite">当前显示全部 ${seerItems.length} 套连招</p>

          <div class="combo-archive-list" data-guide-list>
            ${seerBranchHtml}
          </div>

          <div class="filter-empty" data-filter-empty hidden>
            <p class="filter-empty__text">没有找到匹配的占卜家连招方案，可点击重置恢复全部 ${seerItems.length} 套连招。</p>
            <button type="button" class="btn-outline btn-outline--sm" data-filter-reset>重置筛选条件</button>
          </div>
        </div>
      </section>`
    : "";

  const allComboItems = [...demonessItems, ...spectatorItems, ...seerItems, ...singerItems];
  const combosDescription = `魔女 ${demonessItems.length} 套、观众 ${spectatorItems.length} 套（${spectatorCodeCount} 组纯连招与全套分享码，萧逸 11.00）、占卜家 ${seerItems.length} 套（奏鸣丶 PVE）及歌颂者 ${singerItems.length} 套经典一键连招码。`;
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
${renderIconSprite(["copy", "check", "alert", "chevronDown"])}
<section class="section-cinema-hero section-cinema-hero--compact-ops" data-scroll-hero aria-labelledby="combos-hero-title">
  <div class="section-cinema-hero__bg" aria-hidden="true">
    <img class="section-cinema-hero__img" src="assets/demoness/portal-combo-art.webp" alt="" width="1280" height="720" fetchpriority="high" decoding="async" />
  </div>
  <div class="section-cinema-hero__scrim" aria-hidden="true"></div>
  <canvas class="hero-atmosphere hero-atmosphere--inner" data-hero-atmosphere data-atmosphere-theme="crimson" aria-hidden="true"></canvas>
  <div class="container section-cinema-hero__inner">
    <h1 class="section-hero-title" id="combos-hero-title">一键连招码</h1>
    <p class="section-hero-sub">汇总 S2 魔女、观众、占卜家与过往歌颂者经典一键连招码，点击即可复制导入。</p>
    <div class="section-hero-meta">
      <span class="meta-tag meta-tag--crimson">
        <span class="meta-dot" aria-hidden="true"></span>
        <span class="tabular-nums">魔女 ${demonessItems.length} · 观众 ${spectatorItems.length} · 占卜家 ${seerItems.length} · 歌颂者 ${singerItems.length}</span>
      </span>
      <span class="section-hero-count tabular-nums">观众含 ${spectatorCodeCount} 组纯连招与全套码</span>
      <ol class="combo-steps combo-steps--inline" aria-label="3 步导入速览">
        <li class="combo-steps__item"><span class="combo-steps__num tabular-nums">1</span><span>复制连招码</span></li>
        <li class="combo-steps__item"><span class="combo-steps__num tabular-nums">2</span><span>打开一键辅助</span></li>
        <li class="combo-steps__item"><span class="combo-steps__num tabular-nums">3</span><span>右下角导入生效</span></li>
      </ol>
      <a class="section-hero-inline-link" href="mechanics.html#skill-ledger">查看途径技能倍率 →</a>
    </div>
  </div>
</section>

<nav class="combos-subnav" aria-label="按途径快速跳转">
  <div class="container combos-subnav__inner">
    <div class="combos-subnav__links">
      <a class="combos-subnav__link combos-subnav__link--demoness" href="#demoness-combos">
        ${icon("mirrorPrism", "combos-subnav__icon")}
        <span>魔女</span>
        <span class="combos-subnav__count tabular-nums">${demonessItems.length}</span>
      </a>
      <a class="combos-subnav__link combos-subnav__link--spectator" href="#spectator-combos">
        ${icon("spectatorEye", "combos-subnav__icon")}
        <span>观众</span>
        <span class="combos-subnav__count tabular-nums">${spectatorItems.length}</span>
      </a>
      <a class="combos-subnav__link combos-subnav__link--seer" href="#seer-combos">
        ${icon("seerCard", "combos-subnav__icon")}
        <span>占卜家</span>
        <span class="combos-subnav__count tabular-nums">${seerItems.length}</span>
      </a>
      <a class="combos-subnav__link combos-subnav__link--singer" href="#singer-combos-archive">
        ${icon("sunMark", "combos-subnav__icon")}
        <span>歌颂者</span>
        <span class="combos-subnav__count tabular-nums">${singerItems.length}</span>
      </a>
    </div>
    <a class="combos-subnav__calc" href="calculator.html?mode=heal&amp;pathway=spectator&amp;from=combos">观众治疗计算器 →</a>
  </div>
</nav>

${demonessSectionHtml}

${spectatorSectionHtml}

${seerSectionHtml}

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
      description: combosDescription,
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
