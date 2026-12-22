import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderGuideLedger } from "../partials/guide-ledger.mjs";
import { buildCalculatorHref } from "../../../scripts/lib/markdown.mjs";
import {
  buildBreadcrumbJsonLd,
  buildCollectionJsonLd,
  buildSeoHeadMeta,
} from "../../../scripts/lib/search-seo.mjs";

function pickDims(imageDimensions, src, fallbackW = 1280, fallbackH = 720) {
  const dims = imageDimensions?.get?.(src) ?? imageDimensions?.[src];
  return {
    width: Number(dims?.width) > 0 ? Number(dims.width) : fallbackW,
    height: Number(dims?.height) > 0 ? Number(dims.height) : fallbackH,
  };
}

/**
 * Guide-First Combat Section Page (`gvg.html` & `pve.html`).
 * 1. Compact Cinema Header (keeps first guide visible above fold on 1440x900)
 * 2. `#section-guides` FIRST: Featured War-Dossier + deduplicated ledger (or PVE 3-exit Observatory)
 * 3. Collapsible `#dual-compare` & scenario mechanics reference BELOW guides (GVG collapsed, PVE open)
 */
export function renderCombatSectionPage(siteModel, buildMeta, mode) {
  const { site, demoness, graph } = siteModel;
  const bucket = mode === "gvg" ? demoness?.gvg : demoness?.pve;
  const section = bucket?.section || {};
  const guides = asArray(bucket?.guides);
  const imageDimensions = buildMeta?.imageDimensions;

  const isGvg = mode === "gvg";
  const pageTitle = section.title || (isGvg ? "魔女 GVG" : "魔女 PVE");
  const subtitle =
    section.subtitle ||
    (isGvg
      ? "S2 魔女 GVG 实战攻略、远近天赋切换与一键连招码直达。"
      : "S2 魔女 PVE 团本攻略筹备中，可先用 S2 属性计算器测算 8 副本收益与对怪机制。");
  const badge = section.badge || (guides.length ? "S2「渎神者」· 实测持续更新" : "S2「渎神者」· 开荒核验中");
  const heroArt = isGvg ? "assets/demoness/portal-gvg-art.webp" : "assets/demoness/portal-pve-art.webp";
  const heroArtDims = pickDims(imageDimensions, heroArt, 1280, 720);
  const playstylePoints = asArray(section.playstylePoints);

  const emptyTitle =
    section.emptyTitle || (isGvg ? "魔女 GVG 实战攻略持续更新" : "魔女 PVE 攻略实测中");
  const emptyText =
    section.emptyText ||
    (isGvg
      ? "完成实战测试后，属性阈值、装备搭配与团战打法将第一时间上线。"
      : "实测完再更，不云配装；S2「扭曲童话」「救赎圣典」打完实测后第一时间把图文和连招码发出来。");

  // Guide-First Block (#section-guides)
  let guideBlockHtml = "";
  if (guides.length) {
    const featured = guides[0];
    const remaining = guides.filter((g) => g.id !== featured.id);
    const firstFig = asArray(featured.sections).flatMap((s) => asArray(s.figures))[0] || null;
    const featImg = safeHref(featured.heroImage || firstFig?.src || heroArt);
    const featDims = pickDims(imageDimensions, featImg, 1280, 720);
    const featCombos = graph?.combosByGuideId?.get(featured.id) || [];
    const featCombo = featCombos[0] || null;
    const featCalcHref = featured.calcPreset
      ? buildCalculatorHref(featured.calcPreset, featured.id)
      : buildCalculatorHref(
          { mode: isGvg ? "pvp-offense" : "pve", pathway: "demoness", target: isGvg ? "balanced" : "sanctum-2-150" },
          featured.id,
        );

    const featuredCardHtml = `<article class="section-featured-dossier" id="guide-${escapeAttr(featured.id)}" data-sheen>
      <div class="section-featured-dossier__media" data-brackets>
        <img
          class="section-featured-dossier__img"
          src="${escapeAttr(featImg)}"
          alt="${escapeAttr(firstFig?.alt || featured.title)}"
          width="${featDims.width}"
          height="${featDims.height}"
          decoding="async"
        />
      </div>
      <div class="section-featured-dossier__body">
        <h3 class="section-featured-dossier__title">
          <a class="section-featured-dossier__link" href="${escapeAttr(safeHref(featured.url))}">${escapeHtml(featured.title)}</a>
        </h3>
        <div class="section-featured-dossier__meta">
          ${featured.status ? `<span class="meta-tag meta-tag--crimson"><span class="meta-dot" aria-hidden="true"></span><span>${escapeHtml(featured.status)}</span></span>` : ""}
          ${featured.updated ? `<span>${escapeHtml(featured.updated)}</span>` : ""}
          ${featured.readingMinutes ? `<span class="tabular-nums">约 ${featured.readingMinutes} 分钟阅读</span>` : ""}
        </div>
        <p class="section-featured-dossier__summary">${escapeHtml(featured.verdict || featured.summary)}</p>
        ${
          asArray(featured.tags).length
            ? `<ul class="tag-list" role="list" aria-label="内容标签">${asArray(featured.tags)
                .map((t) => `<li class="tag-chip">${escapeHtml(t)}</li>`)
                .join("")}</ul>`
            : ""
        }
        <div class="section-featured-dossier__actions">
          <a class="btn-primary btn-primary--sm" href="${escapeAttr(safeHref(featured.url))}">
            <span>看完整攻略</span>
            ${icon("arrowRight", "btn-icon")}
          </a>
          ${
            featCombo
              ? `<a class="btn-outline btn-outline--sm" href="combos.html#combo-${escapeAttr(featCombo.id)}">
                  ${icon("code", "btn-icon")}
                  <span>复制对应连招码</span>
                </a>`
              : ""
          }
          <a class="btn-outline btn-outline--sm" href="${escapeAttr(featCalcHref)}">
            ${icon("sliders", "btn-icon")}
            <span>带入计算器验算</span>
          </a>
        </div>
      </div>
    </article>`;

    guideBlockHtml = `${featuredCardHtml}${remaining.length ? renderGuideLedger(remaining, { theme: "demoness", graph }) : ""}`;
  } else {
    const pveCombos = !isGvg
      ? asArray(demoness?.combos?.items).filter((c) => (c.branch || c.branchId) === "demoness-pve")
      : [];
    // Obsidian War-Room Observatory empty state (zero fabricated stats, 3 sculpted action exits)
    guideBlockHtml = `<div class="pve-observatory" data-brackets>
      <div class="pve-observatory__head">
        <div class="pve-observatory__title-row">
          <h3 class="pve-observatory__title">${escapeHtml(emptyTitle)}</h3>
          <span class="meta-tag meta-tag--amber">
            <span>实测完再更 · 不云配装</span>
          </span>
        </div>
        <p class="pve-observatory__text">${escapeHtml(emptyText)}</p>
      </div>
      <div class="pve-observatory__exits" aria-label="当前可用实战工具与参考入口">
        <a class="observatory-exit" data-sheen href="calculator.html?mode=pve">
          <span class="observatory-exit__head">
            ${icon("sliders", "observatory-exit__icon")}
            <span class="observatory-exit__title">S2 计算器 · PVE 8 副本模式</span>
            ${icon("arrowRight", "observatory-exit__arrow")}
          </span>
          <span class="observatory-exit__desc">内置普通童话至圣典下卷 152 级实装防御数据，直接求解破防/穿刺/暴击收益</span>
        </a>
        <a class="observatory-exit" data-sheen href="${pveCombos.length ? "combos.html#branch-demoness-pve" : "combos.html"}">
          <span class="observatory-exit__head">
            ${icon("code", "observatory-exit__icon")}
            <span class="observatory-exit__title">${pveCombos.length ? "魔女 PVE 一键连招码" : "一键连招库与导入指南"}</span>
            ${icon("arrowRight", "observatory-exit__arrow")}
          </span>
          <span class="observatory-exit__desc">${pveCombos.length ? `已收录 ${pveCombos.length} 套魔女 PVE 实测连招码（含近战杀机），点击直达一键复制导入` : "查看魔女、观众与歌颂者全途径一键辅助连招方案"}</span>
        </a>
        <a class="observatory-exit" data-sheen href="#dual-compare">
          <span class="observatory-exit__head">
            ${icon("book", "observatory-exit__icon")}
            <span class="observatory-exit__title">核对下方对怪双流派机制对照</span>
            ${icon("arrowRight", "observatory-exit__arrow")}
          </span>
          <span class="observatory-exit__desc">先摸清近战黑焰对怪翻倍 409.4% 与远程 15 米鞭挞 547.5% 的底层差异</span>
        </a>
      </div>
    </div>`;
  }

  // Secondary Collapsible Mechanics Reference (BELOW guides; GVG collapsed by default, PVE open)
  const pointsHtml = playstylePoints
    .map((pt, idx) => {
      const stagger = Math.min(idx, 5);
      if (typeof pt === "string") {
        return `<li class="tactical-item" data-sheen style="--stagger:${stagger}"><p class="tactical-item__text">${escapeHtml(pt)}</p></li>`;
      }
      const title = pt.title || pt.name || "";
      const seq = pt.sequence || pt.tag || "";
      const text = pt.text || pt.description || "";
      // Zero Eyebrow: title FIRST, sequence/tag pill AFTER
      return `<li class="tactical-item" data-sheen style="--stagger:${stagger}">
        <div class="tactical-item__head">
          ${title ? `<h3 class="tactical-item__title">${escapeHtml(title)}</h3>` : ""}
          ${seq ? `<span class="tactical-item__seq">${escapeHtml(seq)}</span>` : ""}
        </div>
        ${text ? `<p class="tactical-item__text">${escapeHtml(text)}</p>` : ""}
      </li>`;
    })
    .join("");

  const dualCompare = section.dualCompare || null;
  const targetDiffs = asArray(section.targetDiffs);
  const upcomingPatch = demoness?.mechanics?.upcomingPatch || null;
  const patchItems = asArray(upcomingPatch?.items);
  const patchBannerCopy = isGvg
    ? `灾厄分支与痛苦鞭挞 / 蛊惑 ${patchItems.length} 项重调（预计最晚 12月23日前生效）；当前攻略保留现行实装版本，生效后复测更新。`
    : "【疾病】将新增对怪疫病与溢出增伤被动，痛苦鞭挞与灾厄分支同步重调（预计最晚 12月23日前生效）；当前保留现行实装机制。";
  const patchBannerHtml = patchItems.length
    ? `<div class="patch-banner" role="note">${icon("alert", "patch-banner__icon")}<p class="patch-banner__text"><strong>${escapeHtml(upcomingPatch.title)}</strong>：${escapeHtml(patchBannerCopy)}</p><a class="patch-banner__link" href="mechanics.html#upcoming-patch">查看完整 ${patchItems.length} 项预告 →</a></div>`
    : "";
  const drawerOpenAttr = guides.length === 0 ? " open" : "";

  const mechReferenceHtml = `<section class="stage-band stage-band--elevated" id="dual-compare" aria-labelledby="dual-compare-heading">
  <div class="container">
    <details class="mech-drawer"${drawerOpenAttr}>
      <summary class="mech-drawer__summary">
        <span class="mech-drawer__head">
          <span class="mech-drawer__title" id="dual-compare-heading">${escapeHtml(section.dualCompareTitle || (isGvg ? "对人双流派与底层机制参考" : "对怪双流派与底层机制参考"))}</span>
          <span class="mech-drawer__sub">${escapeHtml(section.dualCompareLead || (isGvg ? "按需展开核对对人双流派倍率分工与 4 项环境机制；完整技能表请看技能与机制速查页。" : "展开核对对怪双流派倍率分工、4 项团本机制与底层提醒。"))}</span>
        </span>
        <span class="mech-drawer__toggle">
          <span>${guides.length ? "展开 / 收起机制参考" : "收起 / 展开机制参考"}</span>
          ${icon("chevronDown", "mech-drawer__chevron")}
        </span>
      </summary>

      <div class="mech-drawer__body">
        ${
          dualCompare && dualCompare.melee && dualCompare.ranged
            ? `<div class="dual-compare-grid">
                ${[
                  { item: dualCompare.melee, isMelee: true },
                  { item: dualCompare.ranged, isMelee: false },
                ]
                  .map(
                    ({ item, isMelee }) => `<article class="dual-compare-col ${isMelee ? "dual-compare-col--melee" : "dual-compare-col--ranged"}">
                      <div class="dual-compare-col__head">
                        <h3 class="dual-compare-col__title">${escapeHtml(item.name || "")}</h3>
                        <span class="meta-tag ${isMelee ? "meta-tag--crimson" : ""}">
                          ${isMelee ? '<span class="meta-dot" aria-hidden="true"></span>' : ""}
                          <span>${escapeHtml(item.verdict || "")}</span>
                        </span>
                      </div>
                      ${item.role ? `<p class="dual-compare-col__role">${escapeHtml(item.role)}</p>` : ""}
                      <dl class="dual-compare-dl">
                        <div class="dual-compare-dl__row">
                          <dt>关键倍率</dt>
                          <dd class="tabular-nums">${escapeHtml(item.peakNote || "")}</dd>
                        </div>
                        <div class="dual-compare-dl__row">
                          <dt>核心优势</dt>
                          <dd>${escapeHtml(item.strengths || "")}</dd>
                        </div>
                        <div class="dual-compare-dl__row">
                          <dt>注意点</dt>
                          <dd>${escapeHtml(item.caution || "")}</dd>
                        </div>
                        <div class="dual-compare-dl__row">
                          <dt>推荐天赋</dt>
                          <dd>${escapeHtml(item.talents || "")}</dd>
                        </div>
                      </dl>
                    </article>`,
                  )
                  .join("")}
              </div>`
            : ""
        }

        ${
          pointsHtml
            ? `<div class="tactical-mechanics-block" id="tactical-mechanics">
                <h3 class="subsection-heading">${escapeHtml(section.playstyleTitle || (isGvg ? "对人核心机制速览" : "对怪机制解析与循环优先级"))}</h3>
                <ul class="tactical-list tactical-list--grid" role="list">${pointsHtml}</ul>
              </div>`
            : ""
        }

        ${
          targetDiffs.length
            ? `<div class="target-diffs-block">
                <h3 class="subsection-heading">${escapeHtml(section.targetDiffTitle || (isGvg ? "对人环境实战提醒" : "对怪环境实战提醒"))}</h3>
                <ul class="target-diffs-grid" role="list">
                  ${targetDiffs
                    .map(
                      (d) => `<li class="target-diff-item">
                        <h4 class="target-diff-item__label">${escapeHtml(d.label || "")}</h4>
                        <p class="target-diff-item__text">${escapeHtml(d.text || "")}</p>
                      </li>`,
                    )
                    .join("")}
                </ul>
              </div>`
            : ""
        }

        <div class="mech-drawer__foot">
          <a class="btn-outline btn-outline--sm" href="mechanics.html#sequence-grimoire">
            <span>查看完整双流派天赋树</span>
            ${icon("arrowRight", "btn-icon")}
          </a>
          <a class="btn-outline btn-outline--sm" href="mechanics.html#skill-ledger">
            <span>核对 20 技能完整倍率表</span>
            ${icon("arrowRight", "btn-icon")}
          </a>
        </div>
      </div>
    </details>
  </div>
</section>`;

  const collectionLd = buildCollectionJsonLd({
    name: pageTitle,
    description: subtitle,
    pagePath: `${mode}.html`,
    items: guides.map((g) => ({ name: g.title, url: g.url })),
    site,
    siteUrl: site?.siteUrl,
  });
  const breadcrumbLd = buildBreadcrumbJsonLd(
    [
      { name: "首页", path: "index.html" },
      { name: pageTitle, path: `${mode}.html` },
    ],
    site?.siteUrl,
  );
  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: `${mode}.html`,
    title: `${pageTitle}｜${site?.profile?.name || "老洛MMO"}`,
    description: subtitle,
    type: "website",
    siteName: site?.profile?.name || "老洛MMO",
    image: heroArt,
    jsonLd: [collectionLd, breadcrumbLd].filter(Boolean),
  });

  const mainHtml = `
<section class="section-cinema-hero section-cinema-hero--compact" data-scroll-hero aria-labelledby="section-hero-title">
  <div class="section-cinema-hero__bg" aria-hidden="true">
    <img class="section-cinema-hero__img" src="${escapeAttr(heroArt)}" alt="" width="${heroArtDims.width}" height="${heroArtDims.height}" fetchpriority="high" decoding="async" />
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
      <span class="section-hero-count tabular-nums">${guides.length ? `已收录 ${guides.length} 篇实战攻略` : "实装双流派机制已整理 · 团本配装实测中"}</span>
    </div>
    <div class="section-hero-actions">
      <a class="btn-outline btn-outline--sm" href="combos.html">
        ${icon("code", "btn-icon")}
        <span>一键连招码</span>
      </a>
      <a class="btn-outline btn-outline--sm" href="calculator.html?mode=${isGvg ? "pvp-offense" : "pve"}">
        ${icon("sliders", "btn-icon")}
        <span>${isGvg ? "PVP 属性测算" : "PVE 8 副本测算"}</span>
      </a>
      <a class="btn-outline btn-outline--sm" href="mechanics.html">
        ${icon("book", "btn-icon")}
        <span>技能与机制速查</span>
      </a>
    </div>
  </div>
</section>

<section class="stage-band stage-band--guides-top" id="section-guides" aria-labelledby="section-guides-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="section-guides-heading">${escapeHtml(pageTitle)} 实战攻略</h2>
      <p class="band-lead">${guides.length ? "最新实测攻略排在最前，点开直接看打法、封印物选择和一键连招。" : "PVE 攻略实测整理中，可以先用下面的 S2 计算器和对怪机制对照备战。"}</p>
    </div>
    ${patchBannerHtml}
    ${guideBlockHtml}
  </div>
</section>

${mechReferenceHtml}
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
      canonicalHref: seo.canonicalHref,
      headExtra: seo.headHtml,
      mainHtml,
      ...buildMeta,
    }),
  };
}
