import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";
import {
  buildBreadcrumbJsonLd,
  buildCalculatorJsonLd,
  buildSeoHeadMeta,
} from "../../../scripts/lib/search-seo.mjs";

/**
 * Pure Tactical Instrument page (`calculator.html`).
 * STRICT AAA MODE ISOLATION:
 * - Zero `<canvas data-hero-atmosphere>`
 * - Zero `.cursor-halo`, zero `[data-magnetic]`, zero decorative motion
 * - Immediate flush workspace entry with static machined obsidian header
 */
export function renderCalculatorPage(siteModel, buildMeta) {
  const { site, calculator } = siteModel;
  const dungeons = asArray(calculator?.dungeons);
  const pathways = asArray(calculator?.pathways);
  const dungeonListHtml = dungeons
    .map(
      (d) =>
        `<li>${escapeHtml(d.name)}（战斗等级 ${escapeHtml(String(d.combatLv))} · 防御 ${escapeHtml(String(Math.round(d.def)))} · 护甲 ${escapeHtml(String(Math.round(d.armor)))}）</li>`,
    )
    .join("");
  const pathwayListHtml = pathways
    .map((p) => `<li>${escapeHtml(p.name)}（系数 ${escapeHtml(String(p.mul))} · ${escapeHtml(p.note || "")}）</li>`)
    .join("");

  const description =
    "《诡秘之主》S2 属性计算器：支持 8 个副本 PVE、PVP 输出/坦度（含神性缩放与非凡物质词条对比）、观众治疗换算及全 7 途径切换，支持双屏截图本地合并导入 0 上传。";

  const breadcrumbLd = buildBreadcrumbJsonLd(
    [
      { name: "首页", path: "index.html" },
      { name: "S2 属性计算器", path: "calculator.html" },
    ],
    site?.siteUrl,
  );
  const seo = buildSeoHeadMeta({
    siteUrl: site?.siteUrl,
    pagePath: "calculator.html",
    title: `S2 属性计算器｜${site?.profile?.name || "老洛MMO"}`,
    description,
    type: "website",
    siteName: site?.profile?.name || "老洛MMO",
    image: "assets/demoness/portal-pve-art.webp",
    jsonLd: [buildCalculatorJsonLd(siteModel, site?.siteUrl), breadcrumbLd].filter(Boolean),
  });

  const mainHtml = `
<section class="calc-instrument-hero" aria-labelledby="calc-hero-title">
  <div class="calc-instrument-hero__bg" aria-hidden="true">
    <img class="calc-instrument-hero__img" src="assets/demoness/portal-pve-art.webp" alt="" width="1280" height="720" fetchpriority="high" decoding="async" />
  </div>
  <div class="calc-instrument-hero__scrim" aria-hidden="true"></div>
  <div class="container calc-instrument-hero__inner">
    <div class="calc-instrument-hero__main">
      <h1 class="calc-instrument-hero__title" id="calc-hero-title">S2 属性计算器</h1>
      <p class="calc-instrument-hero__sub">打本、打架、扛伤与观众治疗换算一套算清——非凡物质洗词条哪个更赚、哪项已经溢出，填面板或支持 Ctrl+V 贴截图 3 秒导入立出结果。</p>
    </div>
    <div class="calc-instrument-hero__meta">
      <span class="meta-tag meta-tag--crimson">
        <span class="meta-dot" aria-hidden="true"></span>
        <span>S2 面板计算工具</span>
      </span>
      <span class="section-hero-count tabular-nums">内置 ${dungeons.length} 个副本 · 全 ${pathways.length} 途径通用 · 本地 0 上传</span>
      <div class="calc-instrument-hero__links">
        <a class="section-hero-inline-link" href="combos.html">${icon("code", "btn-icon")}<span>一键连招码</span></a>
        <a class="section-hero-inline-link" href="mechanics.html">${icon("book", "btn-icon")}<span>技能与机制速查</span></a>
      </div>
    </div>
  </div>
</section>

<section class="stage-band calc-section" aria-label="S2 属性计算工作台">
  <div class="container">
    <div id="calc-app" class="calc-app"></div>
    <noscript>
      <div class="calc-noscript">
        <h2>打开浏览器 JavaScript 即可开始计算</h2>
        <p>全部计算都在本地完成，不会上传你的面板数据。当前已内置以下 S2 基础参考：</p>
        <h3>内置副本</h3>
        <ul>${dungeonListHtml}</ul>
        <h3>内置途径系数</h3>
        <ul>${pathwayListHtml}</ul>
        <h3>观众治疗参考</h3>
        <p>开启 JavaScript 后可切换「观众 · 治疗」模式，支持进攻属性换算 / 空想姿态直填治疗增强双口径、目标反推与 6 项核心治疗技能估算。也可先前往 <a href="combos.html#spectator-combos">观众一键连招码</a> 查看配招。</p>
        <p>你也可以先返回 <a href="gvg.html">魔女 GVG</a>、<a href="pve.html">魔女 PVE</a> 或 <a href="combos.html">一键连招码</a> 查看图文攻略。</p>
      </div>
    </noscript>
  </div>
</section>
`;

  return {
    path: "calculator.html",
    html: renderDocument({
      site,
      title: `S2 属性计算器｜${site?.profile?.name || "老洛MMO"}`,
      description,
      pageId: "calculator",
      activeNav: "calculator",
      theme: "demoness",
      overlayHeader: false,
      canonicalHref: seo.canonicalHref,
      headExtra: seo.headHtml,
      mainHtml,
      ...buildMeta,
    }),
  };
}
