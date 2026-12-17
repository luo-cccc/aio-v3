import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, getComboItems, safeHref } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import { renderChannelsBand } from "../partials/channels.mjs";
import { renderClipTheater } from "../partials/cinema-plate.mjs";
import { renderCreatorSigil } from "../partials/creator-sigil.mjs";
import {
  renderDualPathwayGrimoire,
  renderProgressionStrip,
  renderPvxMatrix,
  renderSkillLedger,
} from "../partials/pathway-mechanics.mjs";

export function renderHomePage(siteModel, buildMeta) {
  const { site, demoness, singer } = siteModel;
  const profile = site?.profile || {};
  const activeClass = site?.activeClass || {};
  const heroDesktop = safeHref(activeClass.heroImage || "assets/demoness/demoness-eyes-hero.webp");
  const heroMobile = safeHref(activeClass.heroImageSmall || "assets/demoness/demoness-eyes-hero-sm.webp");
  const keyArt = safeHref(activeClass.keyArt || "assets/demoness/demoness-keyart-s2.webp");
  const imageDimensions = buildMeta?.imageDimensions;
  const heroDims = imageDimensions?.get?.(heroDesktop) ?? imageDimensions?.[heroDesktop];
  const heroWidth = Number(heroDims?.width) || 1920;
  const heroHeight = Number(heroDims?.height) || 950;
  const keyArtDims = imageDimensions?.get?.(keyArt) ?? imageDimensions?.[keyArt];
  const keyArtWidth = Number(keyArtDims?.width) || 1280;
  const keyArtHeight = Number(keyArtDims?.height) || 720;
  const keyArtAlt =
    activeClass.keyArtAlt ||
    "《诡秘之主》S2「渎神者」刺客（魔女）途径官方主视觉海报：是致命刺客，亦是惑心魔女，12月17日登场";

  const className = activeClass.name || activeClass.pathwayName || "魔女 · 刺客途径";
  const tagline = activeClass.tagline || "是致命刺客 亦是惑心魔女";
  const shortBio =
    profile.shortBio || "《诡秘之主》S2 转战魔女途径 · 专注 GVG / PVE 实战攻略与一键连招。";
  const launchNotice =
    activeClass.disclaimer ||
    "S2「渎神者」12 月 17 日开服，实测构筑与一键连招将第一时间上线；现已整理官方公开的序列技能与实机演示。";

  const mechanics = demoness?.mechanics || {};
  const progression = asArray(mechanics.progression);
  const branches = asArray(mechanics.branches);
  const scenarios = asArray(mechanics.scenarios);
  const pvxDiffs = asArray(mechanics.pvxDiffs);
  const resources = asArray(mechanics.resources);
  const keyStates = asArray(mechanics.keyStates);
  const skills = asArray(mechanics.skills);
  const pendingTests = asArray(mechanics.pendingTests);
  const showcases = asArray(activeClass.showcases);
  const gvgGuides = asArray(demoness?.gvg?.guides);
  const pveGuides = asArray(demoness?.pve?.guides);
  const gvgPortalDesc =
    demoness?.gvg?.section?.portalDesc ||
    demoness?.gvg?.section?.subtitle ||
    "收拢魔女 GVG / PVP 对人实战攻略与双流派机制对照。";
  const pvePortalDesc =
    demoness?.pve?.section?.portalDesc ||
    demoness?.pve?.section?.subtitle ||
    "收拢魔女 PVE 副本实战攻略与对怪机制对照。";
  const demonessCombos = getComboItems(demoness?.combos);
  const singerGuides = asArray(singer?.guides);
  const singerCombos = getComboItems(singer?.combos);
  const featuredSingerGuides = singerGuides.slice(0, 3);

  const headExtra = `<link rel="preload" as="image" href="${escapeAttr(heroDesktop)}" imagesrcset="${escapeAttr(heroMobile)} 960w, ${escapeAttr(heroDesktop)} 1920w" imagesizes="100vw" fetchpriority="high" />`;

  const theaterHtml = renderClipTheater(showcases, { reveal: true });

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
                <span>阅读攻略</span>
                ${icon("arrowRight", "archive-guide-row__arrow")}
              </span>
            </a>`;
          })
          .join("")}
      </div>`
    : "";

  const mainHtml = `
<section class="hero-cinema" data-scroll-hero aria-labelledby="home-hero-title">
  <div class="hero-cinema__backdrop">
    <picture class="hero-cinema__picture">
      <source media="(max-width: 760px)" srcset="${escapeAttr(heroMobile)}" />
      <img
        class="hero-cinema__img"
        src="${escapeAttr(heroDesktop)}"
        srcset="${escapeAttr(heroMobile)} 960w, ${escapeAttr(heroDesktop)} 1920w"
        sizes="100vw"
        alt="《诡秘之主》S2 刺客（魔女）途径官方特写：银灰发丝、锐利冷眸与雕花银刃"
        width="${heroWidth}"
        height="${heroHeight}"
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
          <span>S2 赛季「渎神者」· 杀机近战 / 灾厄远程</span>
        </span>
        <span class="hero-tagline">${escapeHtml(tagline)}</span>
      </div>
      <p class="hero-bio">${escapeHtml(shortBio)}</p>
      <div class="hero-actions">
        <a class="btn-primary" data-magnetic href="#sequence-grimoire">
          <span>探索双流派与倍率</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-outline" data-magnetic href="combos.html">
          ${icon("code", "btn-icon")}
          <span>一键连招码</span>
        </a>
        <a class="btn-outline" data-magnetic href="#channels">
          ${icon("signal", "btn-icon")}
          <span>关注频道</span>
        </a>
      </div>
    </div>

    ${renderCreatorSigil(profile, activeClass)}
  </div>
  <a class="hero-scroll-cue" href="#keyart-theater" aria-label="向下浏览官方主视觉">
    <span class="hero-scroll-cue__label">向下探索</span>
    <span class="hero-scroll-cue__track" aria-hidden="true"></span>
  </a>
</section>

<section class="stage-band stage-band--keyart" id="keyart-theater" aria-labelledby="keyart-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="keyart-heading" data-cipher>S2「渎神者」主视觉与双流派速览</h2>
      <p class="band-lead">已核验 S2 实装技能倍率、双天赋分支与对人对怪底层差异，实测属性阈值与一键连招码将持续跟进。</p>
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
      <div class="lore-col" data-reveal style="--stagger:0">
        <dt class="lore-col__key">两条天赋分支</dt>
        <dd class="lore-col__val">杀机近战 / 灾厄远程</dd>
        <dd class="lore-col__desc">「杀机」侧重隐匿重置突袭与寒霜黑焰；「灾厄」侧重 15 米范围伤害、痛苦鞭挞与疫病扩散。</dd>
      </div>
      <div class="lore-col" data-reveal style="--stagger:1">
        <dt class="lore-col__key">技能装配规则</dt>
        <dd class="lore-col__val tabular-nums">普通 8 选 4 · 特殊免装配</dd>
        <dd class="lore-col__desc">普通技能仅可装配 4 个；暗刃、镜子替身与镜像绞杀等 8 项特殊技能无需装配即可固定使用。</dd>
      </div>
      <div class="lore-col" data-reveal style="--stagger:2">
        <dt class="lore-col__key">对怪 / 对人核心倍率</dt>
        <dd class="lore-col__val tabular-nums">黑焰 409.4% / 鞭挞 547.5%</dd>
        <dd class="lore-col__desc">近程黑焰对怪翻倍、对人回落 204.7%；远程痛苦鞭挞 ≥2 种减益达 547.5%，对人对怪一致。</dd>
      </div>
    </dl>

    <p class="launch-statement">${escapeHtml(launchNotice)}</p>
  </div>
</section>

<section class="stage-band" id="sequence-grimoire" aria-labelledby="grimoire-heading">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="grimoire-heading" data-cipher>双流派机制与实机演示</h2>
        <p class="band-lead">先看清序列 9→7 解锁脉络与 4 格装配规则；下方切换「杀机（近战）」与「灾厄（远程）」查看天赋取舍与配招方案。</p>
      </div>
      <span class="band-meta">杀机近战 — 灾厄远程</span>
    </div>

    ${renderProgressionStrip(progression, mechanics.slotRule, mechanics.roleplayNote)}

    ${renderDualPathwayGrimoire(branches)}

    ${theaterHtml}
  </div>
</section>

${renderPvxMatrix(scenarios, pvxDiffs, resources, keyStates)}

${renderSkillLedger(skills, pendingTests)}

<section class="stage-band stage-band--curtain" id="guide-hub" aria-labelledby="guide-hub-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="guide-hub-heading" data-cipher>魔女战术专区</h2>
      <p class="band-lead">魔女途径 GVG 团战、PVE 副本与一键辅助连招码分栏整理，实测内容持续更新。</p>
    </div>
  </div>

  <nav class="curtain-wall" data-curtain-group data-reveal aria-label="魔女核心栏目">
    <a class="curtain-panel" data-curtain-item href="gvg.html">
      <img
        class="curtain-panel__bg"
        src="assets/demoness/portal-gvg-art.webp"
        alt=""
        width="${keyArtWidth}"
        height="${keyArtHeight}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">魔女 GVG</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${gvgGuides.length ? `${gvgGuides.length} 篇实战` : "实测整理中"}</span>
        </span>
        <p class="curtain-panel__desc">${escapeHtml(gvgPortalDesc)}</p>
        <span class="curtain-panel__action" data-magnetic>
          <span>进入 GVG 专区</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>

    <a class="curtain-panel" data-curtain-item href="pve.html">
      <img
        class="curtain-panel__bg"
        src="assets/demoness/portal-pve-art.webp"
        alt=""
        width="${keyArtWidth}"
        height="${keyArtHeight}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">魔女 PVE</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${pveGuides.length ? `${pveGuides.length} 篇实战` : "实测整理中"}</span>
        </span>
        <p class="curtain-panel__desc">${escapeHtml(pvePortalDesc)}</p>
        <span class="curtain-panel__action" data-magnetic>
          <span>进入 PVE 专区</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>

    <a class="curtain-panel" data-curtain-item href="combos.html">
      <img
        class="curtain-panel__bg"
        src="assets/demoness/portal-combo-art.webp"
        alt=""
        width="${keyArtWidth}"
        height="${keyArtHeight}"
        decoding="async"
      />
      <div class="curtain-panel__scrim" aria-hidden="true"></div>
      <div class="curtain-panel__body">
        <h3 class="curtain-panel__title">一键连招码</h3>
        <span class="meta-tag meta-tag--crimson curtain-panel__status">
          <span class="meta-dot" aria-hidden="true"></span>
          <span class="tabular-nums">${demonessCombos.length ? `${demonessCombos.length} 套实测连招` : `含歌颂者 ${singerCombos.length} 套现成连招`}</span>
        </span>
        <p class="curtain-panel__desc">收拢魔女 GVG / PVE 一键辅助方案（按近战杀机 / 远程灾厄标注），另完整保留歌颂者 ${singerCombos.length} 套现成连招。</p>
        <span class="curtain-panel__action" data-magnetic>
          <span>前往连招库</span>
          ${icon("arrowRight", "curtain-panel__arrow")}
        </span>
      </div>
    </a>
  </nav>
</section>

${renderChannelsBand(site)}

<section class="stage-band stage-band--archive archive-scope" id="singer-portal" aria-labelledby="singer-portal-heading">
  <div class="container">
    <div class="archive-shelf" data-reveal>
      <div class="archive-shelf__header">
        <div class="archive-shelf__copy">
          <h2 class="archive-shelf__title" id="singer-portal-heading" data-cipher>歌颂者全周期攻略与连招库</h2>
          <div class="archive-shelf__meta">
            <span class="meta-tag meta-tag--gold">
              ${icon("sunMark", "archive-shelf__icon")}
              <span>过往职业留档 · 歌颂者</span>
            </span>
            <span class="archive-shelf__count tabular-nums">${singerGuides.length} 篇实战图文 · ${singerCombos.length} 套一键连招</span>
          </div>
          <p class="archive-shelf__desc">曾用职业「歌颂者」全部 ${singerGuides.length} 篇实战图文与 ${singerCombos.length} 套一键连招码完整收纳于此，所有旧链接与连招锚点继续有效。</p>
        </div>
        <div class="archive-shelf__actions">
          <a class="btn-gold" data-magnetic href="singer.html">
            <span>进入歌颂者留档</span>
            ${icon("arrowRight", "btn-icon")}
          </a>
          <a class="btn-gold--outline" data-magnetic href="combos.html#singer-combos-archive">
            ${icon("code", "btn-icon")}
            <span>歌颂者 ${singerCombos.length} 套连招码</span>
          </a>
        </div>
      </div>

      ${featuredSingerHtml}
    </div>
  </div>
</section>
`;

  return {
    path: "index.html",
    html: renderDocument({
      site,
      title: `${profile.name || "老洛MMO"}｜${className} GVG / PVE 实战攻略与一键连招`,
      description: shortBio,
      pageId: "home",
      activeNav: "home",
      theme: "demoness",
      overlayHeader: true,
      headExtra,
      mainHtml,
      includeLightbox: true,
      ...buildMeta,
    }),
  };
}
