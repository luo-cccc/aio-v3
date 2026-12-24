import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderClipTheater } from "../partials/cinema-plate.mjs";
import {
  renderDualPathwayGrimoire,
  renderProgressionStrip,
  renderPvxMatrix,
  renderSkillLedger,
} from "../partials/pathway-mechanics.mjs";
import {
  buildBreadcrumbJsonLd,
  buildMechanicsJsonLd,
  buildSeoHeadMeta,
} from "../../../scripts/lib/search-seo.mjs";

/**
 * Dedicated AAA Reference Sanctuary (`mechanics.html`) housing the full client-verified
 * Demoness (Assassin) Pathway Encyclopedia, 16:9 Keyart Cinema Aperture, Sequence IX->VII
 * progression, Dual-Pathway Grimoire, Dual-Clip Video Theater, 2x2 PvX Matrix, and
 * filterable 20-skill multiplier ledger.
 * Strictly isolated from guide-level speculation or unreleased items.
 */
export function renderMechanicsPage(siteModel, buildMeta) {
  const { site, demoness } = siteModel;
  const activeClass = site?.activeClass || {};
  const imageDimensions = buildMeta?.imageDimensions;

  const keyArt = safeHref(activeClass.keyArt || "assets/demoness/demoness-keyart-s2.webp");
  const keyArtDims = imageDimensions?.get?.(keyArt) ?? imageDimensions?.[keyArt];
  const keyArtWidth = Number(keyArtDims?.width) || 1280;
  const keyArtHeight = Number(keyArtDims?.height) || 720;
  const keyArtAlt =
    activeClass.keyArtAlt ||
    "《诡秘之主》S2「渎神者」刺客（魔女）途径官方主视觉海报：是致命刺客，亦是惑心魔女，12月17日登场";

  const launchNotice =
    activeClass.disclaimer ||
    "S2「渎神者」现已上线，实装「杀机（近战）」与「灾厄（远程）」双流派机制、普通技能 8 选 4 装配与技能倍率已整理完毕。";

  const mechanics = demoness?.mechanics || {};
  const progression = asArray(mechanics.progression);
  const branches = asArray(mechanics.branches);
  const scenarios = asArray(mechanics.scenarios);
  const pvxDiffs = asArray(mechanics.pvxDiffs);
  const resources = asArray(mechanics.resources);
  const keyStates = asArray(mechanics.keyStates);
  const skills = asArray(mechanics.skills);
  const pendingTests = asArray(mechanics.pendingTests);
  const upcomingPatch = mechanics.upcomingPatch || null;
  const patchItems = asArray(upcomingPatch?.items);
  const patchNoticeHtml = patchItems.length
    ? `<div class="pn-strip"><div class="container"><details class="pn" id="upcoming-patch"><summary class="pn-sum">${icon("alert", "pn-ic")}<span class="pn-txt"><strong>${escapeHtml(upcomingPatch.title)}</strong>（${escapeHtml(upcomingPatch.effectiveBy || "已实装")}）：本页已同步最新实装数值，点击查看 ${patchItems.length} 项改动明细。</span><span class="pn-tog"><span>展开</span>${icon("chevronDown", "pn-chev")}</span></summary><div class="pn-body"><ol class="pn-list">${patchItems.map((it) => `<li><b>${escapeHtml(it.scope || "")}</b><p>${escapeHtml(it.text || "")}</p></li>`).join("")}</ol>${upcomingPatch.note ? `<p class="pn-note">${escapeHtml(upcomingPatch.note)}</p>` : ""}</div></details></div></div>`
    : "";
  const showcases = asArray(activeClass.showcases);

  const theaterHtml = renderClipTheater(showcases, { reveal: false });

  const pageTitle = "魔女技能与机制速查";
  const pageDesc =
    "《诡秘之主》S2「渎神者」刺客（魔女）途径实装机制速查：官方 16:9 主视觉、序列 9→7 晋升、杀机近战与灾厄远程双天赋树、官方实机演示、2×2 对怪对人矩阵与 20 项技能倍率筛选表。";

  const breadcrumbLd = buildBreadcrumbJsonLd(
    [
      { name: "首页", path: "index.html" },
      { name: pageTitle, path: "mechanics.html" },
    ],
    site?.siteUrl,
  );
  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: "mechanics.html",
    title: `${pageTitle}｜${site?.profile?.name || "老洛MMO"}`,
    description: pageDesc,
    type: "website",
    siteName: site?.profile?.name || "老洛MMO",
    image: keyArt,
    jsonLd: [buildMechanicsJsonLd(siteModel, site?.siteUrl), breadcrumbLd].filter(Boolean),
  });

  const mainHtml = `
<section class="section-cinema-hero section-cinema-hero--mechanics" data-scroll-hero aria-labelledby="mechanics-hero-title">
  <div class="section-cinema-hero__bg" aria-hidden="true">
    <img
      class="section-cinema-hero__img"
      src="${escapeAttr(keyArt)}"
      alt=""
      width="${keyArtWidth}"
      height="${keyArtHeight}"
      fetchpriority="high"
      decoding="async"
    />
  </div>
  <div class="section-cinema-hero__scrim" aria-hidden="true"></div>
  <canvas class="hero-atmosphere hero-atmosphere--inner" data-hero-atmosphere data-atmosphere-theme="crimson" aria-hidden="true"></canvas>
  <div class="container section-cinema-hero__inner">
    <h1 class="section-hero-title" id="mechanics-hero-title">${escapeHtml(pageTitle)}</h1>
    <p class="section-hero-sub">基于客户端实装文本与官方实机整理：序列 9→7 解锁、普通 8 选 4 装配规则、双流派天赋树、双实机演示与 ${skills.length} 项技能倍率全量可查。</p>
    <div class="section-hero-meta">
      <span class="meta-tag meta-tag--crimson">
        <span class="meta-dot" aria-hidden="true"></span>
        <span>客户端实装机制</span>
      </span>
      <span class="section-hero-count tabular-nums">2 大分支 · ${skills.length} 项技能 · ${showcases.length} 段官方实机</span>
    </div>
    <div class="section-hero-actions">
      <a class="btn-primary" href="gvg.html">
        <span>看 GVG 实战攻略</span>
        ${icon("arrowRight", "btn-icon")}
      </a>
      <a class="btn-outline" href="pve.html">
        <span>看 PVE 专区</span>
      </a>
      <a class="btn-outline" href="combos.html">
        ${icon("code", "btn-icon")}
        <span>一键连招码</span>
      </a>
      <a class="btn-outline" href="calculator.html">
        ${icon("sliders", "btn-icon")}
        <span>属性计算器</span>
      </a>
    </div>
  </div>
</section>

<nav class="mechanics-subnav" aria-label="技能与机制速查导航">
  <div class="container mechanics-subnav__inner">
    <div class="mechanics-subnav__links">
      ${patchItems.length ? `<a class="mechanics-subnav__link mechanics-subnav__link--amber" href="#upcoming-patch">12/23 实装改动</a>` : ""}
      <a class="mechanics-subnav__link" href="#keyart-theater">官方主视觉</a>
      <a class="mechanics-subnav__link" href="#sequence-grimoire">序列与双天赋</a>
      <a class="mechanics-subnav__link" href="#clip-theater">实机演示</a>
      <a class="mechanics-subnav__link" href="#pvx-matrix">对人对怪矩阵</a>
      <a class="mechanics-subnav__link" href="#skill-ledger">${skills.length} 技能倍率表</a>
    </div>
    <a class="mechanics-subnav__return" href="gvg.html">
      <span>返回实战攻略</span>
      ${icon("arrowRight", "btn-icon")}
    </a>
  </div>
</nav>
${patchNoticeHtml}

<section class="stage-band stage-band--keyart" id="keyart-theater" aria-labelledby="keyart-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="keyart-heading">官方主视觉与机制概览</h2>
      <p class="band-lead">把客户端实装的技能倍率、双天赋分支和对人对怪差异整理在一页，看攻略时方便随时翻查。</p>
    </div>
  </div>

  <figure class="keyart-aperture" data-scroll-aperture>
    <div class="keyart-aperture__frame" data-brackets>
      <img
        class="keyart-aperture__img"
        src="${escapeAttr(keyArt)}"
        alt="${escapeAttr(keyArtAlt)}"
        width="${keyArtWidth}"
        height="${keyArtHeight}"
        decoding="async"
      />
    </div>
    <figcaption class="container keyart-caption-bar">
      <div class="keyart-caption-bar__copy">
        <span class="keyart-caption-bar__title">是致命刺客，亦是惑心魔女</span>
        <span class="keyart-caption-bar__meta">S2「渎神者」官方主视觉</span>
      </div>
      <button
        type="button"
        class="figure-zoom-btn"
        data-lightbox-src="${escapeAttr(keyArt)}"
        data-lightbox-alt="${escapeAttr(keyArtAlt)}"
        data-lightbox-caption="S2「渎神者」刺客（魔女）途径官方主视觉海报"
        aria-label="查看大图：S2「渎神者」官方主视觉海报"
      >
        ${icon("zoom", "figure-zoom-btn__icon")}
        <span>查看大图</span>
      </button>
    </figcaption>
  </figure>

  <div class="container">
    <dl class="lore-architecture" aria-label="S2 魔女双流派核心情报">
      <div class="lore-col">
        <dt class="lore-col__key">两条天赋分支</dt>
        <dd class="lore-col__val">杀机近战 / 灾厄远程</dd>
        <dd class="lore-col__desc">「杀机」侧重隐匿重置突袭与寒霜黑焰；「灾厄」侧重 15 米范围伤害、痛苦鞭挞与疫病扩散。</dd>
      </div>
      <div class="lore-col">
        <dt class="lore-col__key">技能装配规则</dt>
        <dd class="lore-col__val tabular-nums">普通 8 选 4 · 特殊免装配</dd>
        <dd class="lore-col__desc">普通技能仅可装配 4 个；暗刃、镜子替身与镜像绞杀/镜像袭杀等 8 项特殊技能无需装配即可固定使用。</dd>
      </div>
      <div class="lore-col">
        <dt class="lore-col__key">对怪 / 对人核心倍率</dt>
        <dd class="lore-col__val tabular-nums">黑焰 409.4% / 鞭挞 547.5%</dd>
        <dd class="lore-col__desc">近程黑焰对怪翻倍、对人回落 204.7%；远程痛苦鞭挞固定 547.5%（基础 456.3%），镜像袭杀点蚀骨之丝达 150%。</dd>
      </div>
    </dl>

    <p class="launch-statement">${escapeHtml(launchNotice)}</p>
  </div>
</section>

<section class="stage-band" id="sequence-grimoire" aria-labelledby="grimoire-heading">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="grimoire-heading">序列晋升与双流派天赋树</h2>
        <p class="band-lead">先看清序列 9→7 解锁脉络与 4 格装配规则；下方切换「杀机（近战）」与「灾厄（远程）」查看天赋取舍与基础配招组合。</p>
      </div>
      <span class="band-meta">杀机近战 — 灾厄远程</span>
    </div>

    ${renderProgressionStrip(progression, mechanics.slotRule, mechanics.roleplayNote)}

    ${renderDualPathwayGrimoire(branches)}
  </div>
</section>

<section class="stage-band stage-band--elevated" id="clip-theater" aria-labelledby="clip-theater-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="clip-theater-heading">官方实机演示</h2>
      <p class="band-lead">按需点击播放无声实机演示，直观对照序列 9 近战「镜像绞杀」与序列 7 远程「绯红牵引 · 镜雾压制」。</p>
    </div>
    ${theaterHtml}
  </div>
</section>

${renderPvxMatrix(scenarios, pvxDiffs, resources, keyStates)}

${renderSkillLedger(skills, pendingTests)}
`;

  return {
    path: "mechanics.html",
    html: renderDocument({
      site,
      title: `${pageTitle}｜${site?.profile?.name || "老洛MMO"}`,
      description: pageDesc,
      pageId: "mechanics",
      activeNav: "mechanics",
      theme: "demoness",
      overlayHeader: true,
      canonicalHref: seo.canonicalHref,
      headExtra: seo.headHtml,
      mainHtml,
      includeLightbox: true,
      ...buildMeta,
    }),
  };
}
