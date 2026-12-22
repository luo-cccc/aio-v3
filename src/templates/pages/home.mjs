import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, getComboItems, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderChannelsBand } from "../partials/channels.mjs";
import { renderCreatorSigil } from "../partials/creator-sigil.mjs";
import { renderHomeDualMirrorPreview } from "../partials/pathway-mechanics.mjs";
import { sortGuides } from "../../../scripts/lib/content.mjs";
import { buildCalculatorHref } from "../../../scripts/lib/markdown.mjs";
import { buildSeoHeadMeta, buildSiteJsonLd } from "../../../scripts/lib/search-seo.mjs";

const HOME_SECONDARY_GUIDE_LIMIT = 2;

const SANCTUARY_SUN_ETCH_SVG = `<svg class="sanctuary-sun-etch" viewBox="0 0 240 240" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true" focusable="false">
  <circle cx="120" cy="120" r="88"></circle>
  <circle cx="120" cy="120" r="56"></circle>
  <circle cx="120" cy="120" r="24"></circle>
  <polygon points="120,16 140,80 204,100 140,120 120,184 100,120 36,100 100,80" opacity="0.55"></polygon>
  <line x1="120" y1="6" x2="120" y2="234"></line>
  <line x1="6" y1="120" x2="234" y2="120"></line>
  <line x1="40" y1="40" x2="200" y2="200"></line>
  <line x1="200" y1="40" x2="40" y2="200"></line>
</svg>`;

function pickDims(imageDimensions, src, fallbackW = 1280, fallbackH = 720) {
  const dims = imageDimensions?.get?.(src) ?? imageDimensions?.[src];
  return {
    width: Number(dims?.width) > 0 ? Number(dims.width) : fallbackW,
    height: Number(dims?.height) > 0 ? Number(dims.height) : fallbackH,
  };
}

function renderFeaturedStageCompare(guide) {
  if (guide.stageCompare) {
    const sc = guide.stageCompare;
    return `<div class="stage-compare stage-compare--compact" aria-label="双阶段对照">
      <div class="stage-compare__grid">
        <div class="stage-compare__col stage-compare__col--left">
          <div class="stage-compare__col-head">
            <p class="stage-compare__title">${escapeHtml(sc.leftTitle)}</p>
            ${sc.leftMeta ? `<span class="stage-compare__meta">${escapeHtml(sc.leftMeta)}</span>` : ""}
          </div>
          <p class="stage-compare__body">${escapeHtml(sc.leftBody)}</p>
        </div>
        <div class="stage-compare__col stage-compare__col--right">
          <div class="stage-compare__col-head">
            <p class="stage-compare__title">${escapeHtml(sc.rightTitle)}</p>
            ${sc.rightMeta ? `<span class="stage-compare__meta">${escapeHtml(sc.rightMeta)}</span>` : ""}
          </div>
          <p class="stage-compare__body">${escapeHtml(sc.rightBody)}</p>
        </div>
      </div>
    </div>`;
  }

  const highlights = asArray(guide.highlightsParsed);
  if (highlights.length) {
    return `<dl class="dossier-highlights" aria-label="核心速览指标">
      ${highlights
        .slice(0, 4)
        .map(
          (item) => `<div class="dossier-highlights__item">
            <dt class="dossier-highlights__label">${escapeHtml(item.label || "要点")}</dt>
            <dd class="dossier-highlights__val">${escapeHtml(item.value)}</dd>
          </div>`,
        )
        .join("")}
    </dl>`;
  }

  return "";
}

export function renderHomePage(siteModel, buildMeta) {
  const { site, demoness, spectator, seer, singer, calculator, graph } = siteModel;
  const profile = site?.profile || {};
  const activeClass = site?.activeClass || {};
  const imageDimensions = buildMeta?.imageDimensions;

  const heroDesktop = safeHref(activeClass.heroImage || "assets/demoness/demoness-eyes-hero.webp");
  const heroMobile = safeHref(activeClass.heroImageSmall || "assets/demoness/demoness-eyes-hero-sm.webp");
  const heroDims = pickDims(imageDimensions, heroDesktop, 1920, 950);

  const className = activeClass.name || activeClass.pathwayName || "魔女 · 刺客途径";
  const tagline = activeClass.tagline || "是致命刺客 亦是惑心魔女";
  const shortBio =
    profile.shortBio || "《诡秘之主》S2 转战魔女途径 · 专注 GVG / PVE 实战攻略、一键连招与 S2 属性计算器。";

  const gvgGuides = asArray(demoness?.gvg?.guides);
  const pveGuides = asArray(demoness?.pve?.guides);
  const demonessGuides = sortGuides([...gvgGuides, ...pveGuides]);

  const featuredGuide = demonessGuides[0] || null;
  const allSecondaryGuides = featuredGuide
    ? demonessGuides.filter((g) => g.id !== featuredGuide.id)
    : [];
  const secondaryGuides = allSecondaryGuides.slice(0, HOME_SECONDARY_GUIDE_LIMIT);
  const hiddenSecondaryCount = Math.max(0, allSecondaryGuides.length - secondaryGuides.length);

  const demonessCombos = getComboItems(demoness?.combos);
  const spectatorCombos = getComboItems(spectator?.combos);
  const seerCombos = getComboItems(seer?.combos);
  const singerGuides = asArray(singer?.guides);
  const singerCombos = getComboItems(singer?.combos);
  const allCombosCount = demonessCombos.length + spectatorCombos.length + seerCombos.length + singerCombos.length;
  const featuredSingerGuides = singerGuides.slice(0, 3);

  const featuredLinkedCombos = featuredGuide
    ? graph?.combosByGuideId?.get(featuredGuide.id) || []
    : [];
  const featuredDirectCombo = featuredLinkedCombos[0] || null;
  const featuredDirectCodeId = featuredDirectCombo ? `combo-code-${featuredDirectCombo.id}` : "";
  const primaryCombo = featuredDirectCombo || demonessCombos[0] || singerCombos[0] || null;
  const primaryCodeId = primaryCombo ? `combo-code-${primaryCombo.id}` : "";
  const primaryComboGuide = primaryCombo
    ? (graph?.guidesByComboId?.get(primaryCombo.id) || [])[0] ||
      (primaryCombo.guideId ? siteModel.byId?.guides?.get(primaryCombo.guideId) : null)
    : null;

  const mechanics = demoness?.mechanics || {};
  const branches = asArray(mechanics.branches);
  const skillsCount = asArray(mechanics.skills).length;
  const dungeonsCount = asArray(calculator?.dungeons).length || 8;
  const pathwaysCount = asArray(calculator?.pathways).length || 7;

  // Featured Guide artwork for Act II 16:9 dossier plate
  const firstGuideFigure = featuredGuide
    ? asArray(featuredGuide.sections).flatMap((s) => asArray(s.figures))[0] || null
    : null;
  const dossierUsesHeroImage = Boolean(featuredGuide?.heroImage);
  const dossierArtSrc = safeHref(
    featuredGuide?.heroImage || firstGuideFigure?.src || "assets/demoness/portal-gvg-art.webp",
  );
  const dossierArtDims = pickDims(imageDimensions, dossierArtSrc, 1280, 720);
  const dossierArtAlt = dossierUsesHeroImage
    ? `${featuredGuide.title} 实战封面`
    : firstGuideFigure?.alt || (featuredGuide ? `${featuredGuide.title} 实战截图` : "魔女实战截图");
  const dossierArtCaption = dossierUsesHeroImage
    ? [
        featuredGuide.applicability || featuredGuide.title,
        featuredGuide.figureCount ? `正文含 ${featuredGuide.figureCount} 张实机截图` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : firstGuideFigure?.caption || (featuredGuide ? featuredGuide.title : "S2 魔女实战参考");

  const featuredCalcHref = featuredGuide?.calcPreset
    ? buildCalculatorHref(featuredGuide.calcPreset, featuredGuide.id)
    : featuredGuide
      ? buildCalculatorHref(
          {
            mode: featuredGuide.category === "pve" ? "pve" : "pvp-offense",
            pathway: "demoness",
            target: featuredGuide.category === "pve" ? "sanctum-2-150" : "balanced",
          },
          featuredGuide.id,
        )
      : "calculator.html";

  const featuredCalcLabel =
    featuredGuide?.calcPreset?.label || "带入 S2 计算器验算面板";

  // Four-Wing Curtain Wall art dimensions (all existing assets, zero new images)
  const gvgArt = "assets/demoness/portal-gvg-art.webp";
  const pveArt = "assets/demoness/portal-pve-art.webp";
  const comboArt = "assets/demoness/portal-combo-art.webp";
  const calcArt = "assets/demoness/demoness-mirror-poster.webp";
  const gvgDims = pickDims(imageDimensions, gvgArt, 1280, 720);
  const pveDims = pickDims(imageDimensions, pveArt, 1280, 720);
  const comboDims = pickDims(imageDimensions, comboArt, 1280, 720);
  const calcDims = pickDims(imageDimensions, calcArt, 960, 540);

  // Act I Smoked Obsidian Tactical Headline HUD (Zero Eyebrow: title strictly on top!)
  const heroDispatchHtml = featuredGuide
    ? `<a class="hero-dispatch-hud" href="${escapeAttr(safeHref(featuredGuide.url))}" data-brackets data-sheen>
        <div class="hero-dispatch-hud__head">
          <span class="hero-dispatch-hud__title">${escapeHtml(featuredGuide.title)}</span>
          ${featuredGuide.status ? `<span class="meta-tag meta-tag--crimson"><span class="meta-dot" aria-hidden="true"></span><span>${escapeHtml(featuredGuide.status)}</span></span>` : ""}
          ${icon("arrowRight", "hero-dispatch-hud__arrow")}
        </div>
        <p class="hero-dispatch-hud__summary">${escapeHtml(featuredGuide.verdict || featuredGuide.summary)}</p>
      </a>`
    : `<p class="hero-bio">${escapeHtml(shortBio)}</p>`;

  // Act II-A Featured War-Codex Dual-Stage Showcase + Deduplicated Secondary Filmstrip
  const featuredDossierHtml = featuredGuide
    ? `<article class="featured-dossier" aria-labelledby="featured-dossier-title">
        <figure class="featured-dossier__media" data-brackets>
          <div class="featured-dossier__frame">
            <img
              class="featured-dossier__img"
              src="${escapeAttr(dossierArtSrc)}"
              alt="${escapeAttr(dossierArtAlt)}"
              width="${dossierArtDims.width}"
              height="${dossierArtDims.height}"
              decoding="async"
            />
          </div>
          <figcaption class="featured-dossier__bar">
            <span class="featured-dossier__caption">${escapeHtml(dossierArtCaption)}</span>
            <button
              type="button"
              class="figure-zoom-btn"
              data-lightbox-src="${escapeAttr(dossierArtSrc)}"
              data-lightbox-alt="${escapeAttr(dossierArtAlt)}"
              data-lightbox-caption="${escapeAttr(dossierArtCaption)}"
              aria-label="查看大图：${escapeAttr(dossierArtCaption)}"
            >
              ${icon("zoom", "figure-zoom-btn__icon")}
              <span>查看大图</span>
            </button>
          </figcaption>
        </figure>

        <div class="featured-dossier__body">
          <h3 class="featured-dossier__title" id="featured-dossier-title">
            <a class="featured-dossier__title-link" href="${escapeAttr(safeHref(featuredGuide.url))}">${escapeHtml(featuredGuide.title)}</a>
          </h3>
          <div class="featured-dossier__meta">
            ${featuredGuide.status ? `<span class="meta-tag meta-tag--crimson"><span class="meta-dot" aria-hidden="true"></span><span>${escapeHtml(featuredGuide.status)}</span></span>` : ""}
            ${featuredGuide.applicability ? `<span>${escapeHtml(featuredGuide.applicability)}</span>` : ""}
            ${featuredGuide.updated ? `<span>${escapeHtml(featuredGuide.updated)}</span>` : ""}
            ${featuredGuide.readingMinutes ? `<span class="tabular-nums">约 ${featuredGuide.readingMinutes} 分钟阅读</span>` : ""}
          </div>
          <p class="featured-dossier__verdict">${escapeHtml(featuredGuide.verdict || featuredGuide.summary)}</p>
          ${renderFeaturedStageCompare(featuredGuide)}
          <div class="featured-dossier__actions">
            <a class="btn-primary" href="${escapeAttr(safeHref(featuredGuide.url))}">
              <span>看完整攻略</span>
              ${icon("arrowRight", "btn-icon")}
            </a>
            ${
              featuredDirectCombo?.code
                ? `<span class="copy-control">
                    <button
                      type="button"
                      class="btn-copy"
                      data-copy-target="${escapeAttr(featuredDirectCodeId)}"
                      aria-label="直抄本篇连招码：${escapeAttr(featuredDirectCombo.title)}"
                    >
                      ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
                      ${icon("check", "btn-copy__icon btn-copy__icon--done")}
                      <span>直抄本篇连招码</span>
                    </button>
                    <span class="copy-tip" role="status"></span>
                  </span>`
                : ""
            }
            <a class="btn-outline btn-outline--sm" href="${escapeAttr(featuredCalcHref)}">
              ${icon("sliders", "btn-icon")}
              <span>${escapeHtml(featuredCalcLabel)}</span>
            </a>
          </div>
        </div>
      </article>`
    : "";

  const secondaryRowsHtml = [
    ...secondaryGuides.map((g) => {
      const metaText = [g.status, g.updated || g.published, g.readingMinutes ? `约 ${g.readingMinutes} 分钟` : ""]
        .filter(Boolean)
        .join(" · ");
      return `<a class="codex-strip-row" data-sheen href="${escapeAttr(safeHref(g.url))}">
        <div class="codex-strip-row__main">
          <span class="codex-strip-row__title">${escapeHtml(g.title)}</span>
          ${metaText ? `<span class="codex-strip-row__meta">${escapeHtml(metaText)}</span>` : ""}
          ${g.summary ? `<p class="codex-strip-row__desc">${escapeHtml(g.summary)}</p>` : ""}
        </div>
        <span class="codex-strip-row__cta">
          <span>看攻略</span>
          ${icon("arrowRight", "codex-strip-row__arrow")}
        </span>
      </a>`;
    }),
    hiddenSecondaryCount > 0
      ? `<a class="codex-strip-row" data-sheen href="gvg.html#section-guides">
          <div class="codex-strip-row__main">
            <span class="codex-strip-row__title">查看其余 ${hiddenSecondaryCount} 篇攻略</span>
            <span class="codex-strip-row__meta">进入 GVG / PVE 栏目浏览全部历史实测</span>
          </div>
          <span class="codex-strip-row__cta">
            <span>全部攻略</span>
            ${icon("arrowRight", "codex-strip-row__arrow")}
          </span>
        </a>`
      : "",
    pveGuides.length === 0
      ? `<a class="codex-strip-row codex-strip-row--calc" data-sheen href="calculator.html?mode=pve">
          <div class="codex-strip-row__main">
            <span class="codex-strip-row__title">魔女 PVE 团本攻略实测中</span>
            <span class="codex-strip-row__meta">实测完再更，不云配装</span>
            <p class="codex-strip-row__desc">开荒前可以先用 S2 属性计算器算 ${dungeonsCount} 个团本防御和词条收益，或者看下方对怪机制。</p>
          </div>
          <span class="codex-strip-row__cta">
            <span>去算 PVE 收益</span>
            ${icon("arrowRight", "codex-strip-row__arrow")}
          </span>
        </a>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  // Act III Tactical Armory Desk (Left: Unique Canonical Combo Well, Right: 4-Mode Calculator Matrix)
  const primaryComboHtml = primaryCombo
    ? `<div class="armory-combo">
        <div class="armory-combo__head">
          <h3 class="armory-combo__title">${escapeHtml(primaryCombo.title)}</h3>
          ${primaryCombo.status ? `<span class="meta-tag meta-tag--crimson">${escapeHtml(primaryCombo.status)}</span>` : ""}
        </div>
        ${primaryCombo.scenario ? `<p class="armory-combo__desc">${escapeHtml(primaryCombo.scenario)}</p>` : ""}
        ${
          asArray(primaryCombo.tags).length
            ? `<ul class="tag-list" role="list" aria-label="连招流派标签">${asArray(primaryCombo.tags)
                .map((t) => `<li class="tag-chip">${escapeHtml(t)}</li>`)
                .join("")}</ul>`
            : ""
        }
        <div class="armory-combo__well">
          <div class="combo-row__code-wrap" role="region" aria-label="${escapeAttr(primaryCombo.title)} 导入码" tabindex="0">
            <code class="combo-row__code" id="${escapeAttr(primaryCodeId)}">${escapeHtml(primaryCombo.code || "实测整理中")}</code>
          </div>
          <span class="copy-control">
            <button
              type="button"
              class="btn-copy"
              data-copy-target="${escapeAttr(primaryCodeId)}"
              aria-label="一键复制连招码：${escapeAttr(primaryCombo.title)}"
            >
              ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
              ${icon("check", "btn-copy__icon btn-copy__icon--done")}
              <span>一键复制连招码</span>
            </button>
            <span class="copy-tip" role="status"></span>
          </span>
        </div>
        <div class="armory-combo__links">
          ${
            primaryComboGuide
              ? `<a class="armory-inline-link" href="${escapeAttr(safeHref(primaryComboGuide.url))}">对应攻略：${escapeHtml(primaryComboGuide.title)} →</a>`
              : ""
          }
          <a class="armory-astral-bridge" href="combos.html#spectator-combos">
            ${icon("spectatorEye", "armory-astral-bridge__icon")}
            <span>观众途径 ${spectatorCombos.length} 套方案（治疗 / 输出 · 含纯连招与全套码）→</span>
          </a>
          <a class="armory-gold-bridge" href="combos.html#singer-combos-archive">
            ${icon("sunMark", "armory-gold-bridge__icon")}
            <span>同步保留歌颂者 ${singerCombos.length} 套经典连招（PVP / PVE / 锤子 / 烧尸体）→</span>
          </a>
        </div>
      </div>`
    : "";

  // Act V-A Warm-Gold Singer Sanctuary featured rows
  const featuredSingerHtml = featuredSingerGuides.length
    ? `<div class="archive-featured" aria-label="歌颂者代表实战攻略">
        ${featuredSingerGuides
          .map((g) => {
            const firstTag = asArray(g.tags)[0] || "";
            const metaText = [firstTag, g.updated || g.published].filter(Boolean).join(" · ");
            return `<a class="archive-guide-row" data-sheen href="${escapeAttr(safeHref(g.url))}">
              <span class="archive-guide-row__main">
                <span class="archive-guide-row__title">${escapeHtml(g.title)}</span>
                ${metaText ? `<span class="archive-guide-row__meta">${escapeHtml(metaText)}</span>` : ""}
              </span>
              <span class="archive-guide-row__cta">
                <span>看攻略</span>
                ${icon("arrowRight", "archive-guide-row__arrow")}
              </span>
            </a>`;
          })
          .join("")}
      </div>`
    : "";

  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: "index.html",
    title: `${profile.name || "老洛MMO"}｜${className} 实战攻略、一键连招与 S2 属性计算器`,
    description: shortBio,
    type: "website",
    siteName: profile.name || "老洛MMO",
    image: heroDesktop,
    jsonLd: buildSiteJsonLd(site, site?.siteUrl),
  });

  const headExtra = `<link rel="preload" as="image" href="${escapeAttr(heroDesktop)}" imagesrcset="${escapeAttr(heroMobile)} 960w, ${escapeAttr(heroDesktop)} ${heroDims.width}w" imagesizes="100vw" fetchpriority="high" />
  ${seo.headHtml}`;

  const mainHtml = `
<section class="hero-cinema" data-scroll-hero aria-labelledby="home-hero-title">
  <div class="hero-cinema__backdrop">
    <picture class="hero-cinema__picture">
      <source media="(max-width: 760px)" srcset="${escapeAttr(heroMobile)}" />
      <img
        class="hero-cinema__img"
        src="${escapeAttr(heroDesktop)}"
        srcset="${escapeAttr(heroMobile)} 960w, ${escapeAttr(heroDesktop)} ${heroDims.width}w"
        sizes="100vw"
        alt="《诡秘之主》S2 刺客（魔女）途径官方特写：银灰发丝、锐利冷眸与雕花银刃"
        width="${heroDims.width}"
        height="${heroDims.height}"
        fetchpriority="high"
        decoding="async"
      />
    </picture>
    <div class="hero-cinema__lighting" aria-hidden="true"></div>
    <canvas class="hero-atmosphere" data-hero-atmosphere data-atmosphere-theme="crimson" aria-hidden="true"></canvas>
  </div>

  <div class="hero-cinema__inner">
    <div class="hero-cinema__copy">
      <h1 class="hero-display" id="home-hero-title">${escapeHtml(className)}</h1>
      <div class="hero-meta-row">
        <span class="meta-tag meta-tag--crimson">
          <span class="meta-dot" aria-hidden="true"></span>
          <span>S2「渎神者」· 已上线</span>
        </span>
        <span class="hero-tagline">${escapeHtml(tagline)}</span>
      </div>
      ${heroDispatchHtml}
      <div class="hero-actions">
        <a class="btn-primary hero-actions__primary" data-magnetic href="${escapeAttr(featuredGuide ? safeHref(featuredGuide.url) : "gvg.html")}">
          <span>${featuredGuide ? "看最新实战攻略" : "看魔女 GVG 攻略"}</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-outline hero-actions__secondary" data-magnetic href="combos.html">
          ${icon("code", "btn-icon")}
          <span>一键连招码</span>
        </a>
        <a class="btn-outline hero-actions__secondary" data-magnetic href="calculator.html">
          ${icon("sliders", "btn-icon")}
          <span>S2 属性计算器</span>
        </a>
      </div>
    </div>

    ${renderCreatorSigil(profile, activeClass)}
  </div>
  <a class="hero-scroll-cue" href="#guide-hub" aria-label="往下看攻略：最新实战攻略">
    <span class="hero-scroll-cue__label">往下看攻略</span>
    <span class="hero-scroll-cue__track" aria-hidden="true"></span>
  </a>
</section>

<section class="stage-band stage-band--guides" id="guide-hub" aria-labelledby="guide-hub-heading">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="guide-hub-heading">最新实战攻略</h2>
        <p class="band-lead">S2 魔女实测打法、封印物选择和连招思路，测完直接更新在这里。</p>
      </div>
      <div class="band-actions-inline">
        <a class="btn-outline btn-outline--sm" href="gvg.html">
          <span>进入 GVG</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-outline btn-outline--sm" href="pve.html">
          <span>进入 PVE</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
      </div>
    </div>

    ${featuredDossierHtml}

    ${secondaryRowsHtml ? `<div class="secondary-codex-strip" aria-label="更多攻略与实测进度">${secondaryRowsHtml}</div>` : ""}
  </div>

  <nav class="curtain-wall curtain-wall--four" data-curtain-group aria-label="全站核心实战入口">
    <a class="curtain-panel" data-curtain-item href="gvg.html">
      <img
        class="curtain-panel__bg"
        src="${escapeAttr(gvgArt)}"
        alt=""
        width="${gvgDims.width}"
        height="${gvgDims.height}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">魔女 GVG</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${gvgGuides.length} 篇实战攻略</span>
        </span>
        <p class="curtain-panel__desc">远近双天赋实测打法、封印物过渡与 12v12 团战站位</p>
        <span class="curtain-panel__action">
          <span>看 GVG 攻略</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>

    <a class="curtain-panel" data-curtain-item href="pve.html">
      <img
        class="curtain-panel__bg"
        src="${escapeAttr(pveArt)}"
        alt=""
        width="${pveDims.width}"
        height="${pveDims.height}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">魔女 PVE</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${pveGuides.length ? `${pveGuides.length} 篇实战攻略` : "团本实测中 · 含对怪机制"}</span>
        </span>
        <p class="curtain-panel__desc">对怪倍率翻倍机制、团本筹备和 8 副本属性测算</p>
        <span class="curtain-panel__action">
          <span>看 PVE 专区</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>

    <a class="curtain-panel" data-curtain-item href="combos.html">
      <img
        class="curtain-panel__bg"
        src="${escapeAttr(comboArt)}"
        alt=""
        width="${comboDims.width}"
        height="${comboDims.height}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">一键连招库</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${demonessCombos.length} 魔女 · ${spectatorCombos.length} 观众 · ${seerCombos.length} 占卜家 · ${singerCombos.length} 歌颂者</span>
        </span>
        <p class="curtain-panel__desc">现成导入码直接复制，实测新方案持续补充</p>
        <span class="curtain-panel__action">
          <span>去抄连招码</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>

    <a class="curtain-panel" data-curtain-item href="calculator.html">
      <img
        class="curtain-panel__bg"
        src="${escapeAttr(calcArt)}"
        alt=""
        width="${calcDims.width}"
        height="${calcDims.height}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">S2 属性计算器</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${dungeonsCount} 副本 · 全 ${pathwaysCount} 途径 · OCR</span>
        </span>
        <p class="curtain-panel__desc">打本、打架、扛伤一套算清，本地截图识别 0 上传</p>
        <span class="curtain-panel__action">
          <span>打开计算器</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>
  </nav>
</section>

<section class="stage-band stage-band--desk" id="tactical-desk" aria-labelledby="tactical-desk-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="tactical-desk-heading">连招码与属性计算器</h2>
      <p class="band-lead">游戏里直接导入的连招码放左边，洗词条、算输出和扛伤直接用右边计算器。</p>
    </div>

    <div class="tactical-desk-grid">
      <div class="tactical-desk__col tactical-desk__combos">
        <div class="desk-col-head">
          <h3 class="desk-col-head__title">直接复制连招码</h3>
          <a class="desk-col-head__link" href="combos.html">全部 ${allCombosCount} 套 →</a>
        </div>
        ${primaryComboHtml}
      </div>

      <div class="tactical-desk__col tactical-desk__calc">
        <div class="desk-col-head">
          <h3 class="desk-col-head__title">S2 属性计算器</h3>
          <a class="desk-col-head__link" href="calculator.html">进入工作台 →</a>
        </div>
        <div class="calc-launch-grid" aria-label="计算器四大模式快捷入口">
          <a class="calc-launch-tile" data-sheen href="calculator.html?mode=pve">
            <span class="calc-launch-tile__head">
              ${icon("swords", "calc-launch-tile__icon")}
              <span class="calc-launch-tile__title">PVE 副本算收益</span>
            </span>
            <span class="calc-launch-tile__desc">${dungeonsCount} 个 S2 副本精确求解词条溢出与收益</span>
          </a>
          <a class="calc-launch-tile" data-sheen href="calculator.html?mode=pvp-offense">
            <span class="calc-launch-tile__head">
              ${icon("target", "calc-launch-tile__icon")}
              <span class="calc-launch-tile__title">PVP 测输出</span>
            </span>
            <span class="calc-launch-tile__desc">3 档对手防御模板对比破防、忽视与暴击率</span>
          </a>
          <a class="calc-launch-tile" data-sheen href="calculator.html?mode=pvp-defense">
            <span class="calc-launch-tile__head">
              ${icon("shield", "calc-launch-tile__icon")}
              <span class="calc-launch-tile__title">PVP 测坦度</span>
            </span>
            <span class="calc-launch-tile__desc">对抗爆发魔女与高破甲近战，测算有效生命防线</span>
          </a>
          <a class="calc-launch-tile" data-sheen href="calculator.html?mode=pve&amp;open=import">
            <span class="calc-launch-tile__head">
              ${icon("scan", "calc-launch-tile__icon")}
              <span class="calc-launch-tile__title">截图 OCR 导面板</span>
            </span>
            <span class="calc-launch-tile__desc">粘贴文本或拖入面板截图，浏览器本地识别 0 上传</span>
          </a>
        </div>
        <p class="tactical-desk__foot tabular-nums">全 ${pathwaysCount} 途径实装公式 · 换装前后对比 · 支持分享给队友</p>
      </div>
    </div>
  </div>
</section>

<section class="stage-band stage-band--pathway" id="pathway-ref" aria-labelledby="pathway-ref-heading">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="pathway-ref-heading">魔女双流派速查</h2>
        <p class="band-lead">近战「杀机」与远程「灾厄」核心机制一屏速览；完整官方主视觉、实机演示、天赋树和 ${skillsCount} 项技能倍率都在独立速查页。</p>
      </div>
      <a class="btn-outline btn-outline--sm" href="mechanics.html">
        <span>完整技能与机制</span>
        ${icon("arrowRight", "btn-icon")}
      </a>
    </div>

    ${renderHomeDualMirrorPreview(branches, mechanics.slotRule)}

    <nav class="pathway-anchor-strip" aria-label="魔女途径完整机制直通索引">
      <a class="pathway-anchor-link" id="sequence-grimoire" href="mechanics.html#sequence-grimoire" data-sheen>
        <span class="pathway-anchor-link__head">
          <span class="pathway-anchor-link__title">序列 IX→VII 与双天赋树</span>
          ${icon("arrowRight", "pathway-anchor-link__arrow")}
        </span>
        <span class="pathway-anchor-link__desc">刺客 → 教唆者 → 女巫晋升脉络、主干与二选一分支详解</span>
      </a>
      <a class="pathway-anchor-link" id="pvx-matrix" href="mechanics.html#pvx-matrix" data-sheen>
        <span class="pathway-anchor-link__head">
          <span class="pathway-anchor-link__title">对怪 vs 对人 6 项差异与资源</span>
          ${icon("arrowRight", "pathway-anchor-link__arrow")}
        </span>
        <span class="pathway-anchor-link__desc">2×2 PvX 场景对比、灾厄值/杀意资源循环与 6 项关键状态</span>
      </a>
      <a class="pathway-anchor-link" id="skill-ledger" href="mechanics.html#skill-ledger" data-sheen>
        <span class="pathway-anchor-link__head">
          <span class="pathway-anchor-link__title">${skillsCount} 项技能倍率与冷却筛选表</span>
          ${icon("arrowRight", "pathway-anchor-link__arrow")}
        </span>
        <span class="pathway-anchor-link__desc">区分普通 8 选 4 与特殊免装配，支持按流派和关键词筛选</span>
      </a>
    </nav>

    <div class="pathway-ref-cta">
      <a class="btn-outline pathway-ref-cta__btn" href="mechanics.html">
        ${icon("book", "btn-icon")}
        <span>查看完整技能与机制速查（含官方主视觉、实机演示与 ${skillsCount} 项技能倍率）</span>
        ${icon("arrowRight", "btn-icon")}
      </a>
    </div>
  </div>
</section>

<section class="stage-band stage-band--archive archive-scope" id="singer-portal" aria-labelledby="singer-portal-heading">
  <div class="container">
    <div class="archive-shelf">
      ${SANCTUARY_SUN_ETCH_SVG}
      <div class="archive-shelf__header">
        <div class="archive-shelf__copy">
          <h2 class="archive-shelf__title" id="singer-portal-heading">歌颂者往期攻略</h2>
          <div class="archive-shelf__meta">
            <span class="meta-tag meta-tag--gold">
              ${icon("sunMark", "archive-shelf__icon")}
              <span>过往主玩职业 · 长期保留</span>
            </span>
            <span class="archive-shelf__count tabular-nums">${singerGuides.length} 篇图文攻略 · ${singerCombos.length} 套一键连招</span>
          </div>
          <p class="archive-shelf__desc">以前主玩职业「歌颂者」的 ${singerGuides.length} 篇实战图文和 ${singerCombos.length} 套一键连招码全部留档，原有链接随时可查。</p>
        </div>
        <div class="archive-shelf__actions">
          <a class="btn-gold" href="singer.html">
            <span>查看歌颂者攻略</span>
            ${icon("arrowRight", "btn-icon")}
          </a>
          <a class="btn-gold--outline" href="combos.html#singer-combos-archive">
            ${icon("code", "btn-icon")}
            <span>歌颂者 ${singerCombos.length} 套连招码</span>
          </a>
        </div>
      </div>

      ${featuredSingerHtml}
    </div>
  </div>
</section>

${renderChannelsBand(site)}
`;

  return {
    path: "index.html",
    html: renderDocument({
      site,
      title: `${profile.name || "老洛MMO"}｜${className} 实战攻略、一键连招与 S2 属性计算器`,
      description: shortBio,
      pageId: "home",
      activeNav: "home",
      theme: "demoness",
      overlayHeader: true,
      canonicalHref: seo.canonicalHref,
      headExtra,
      mainHtml,
      includeLightbox: true,
      ...buildMeta,
    }),
  };
}
