import { asArray, escapeAttr, escapeHtml } from "../escape.mjs";
import { renderDocument } from "../layout.mjs";

export function renderCalculatorPage(siteModel, buildMeta) {
  const { site, calculator } = siteModel;
  const dungeons = asArray(calculator?.dungeons);
  const pathways = asArray(calculator?.pathways);
  const dungeonListHtml = dungeons
    .map((d) => `<li>${escapeHtml(d.name)}（战斗等级 ${escapeHtml(String(d.combatLv))} · 防御 ${escapeHtml(String(Math.round(d.def)))} · 护甲 ${escapeHtml(String(Math.round(d.armor)))}）</li>`)
    .join("");
  const pathwayListHtml = pathways
    .map((p) => `<li>${escapeHtml(p.name)}（系数 ${escapeHtml(String(p.mul))} · ${escapeHtml(p.note || "")}）</li>`)
    .join("");

  const mainHtml = `
<section class="section-cinema-hero section-cinema-hero--compact-ops" aria-labelledby="calc-hero-title">
  <div class="section-cinema-hero__bg" aria-hidden="true">
    <img class="section-cinema-hero__img" src="assets/demoness/portal-pve-art.webp" alt="" width="1280" height="720" fetchpriority="high" decoding="async" />
  </div>
  <div class="section-cinema-hero__scrim" aria-hidden="true"></div>
  <canvas class="hero-atmosphere hero-atmosphere--inner" data-hero-atmosphere data-atmosphere-theme="crimson" aria-hidden="true"></canvas>
  <div class="container section-cinema-hero__inner">
    <h1 class="section-hero-title" id="calc-hero-title">S2 属性计算器</h1>
    <p class="section-hero-sub">打本、打架、扛伤一套算清——洗词条哪个更赚、哪项已经堆满溢出，填面板立出结果。</p>
    <div class="section-hero-meta">
      <span class="meta-tag meta-tag--crimson">
        <span class="meta-dot" aria-hidden="true"></span>
        <span>S2 实战面板工具</span>
      </span>
      <span class="section-hero-count tabular-nums">内置 ${dungeons.length} 个副本 · 全 ${pathways.length} 途径通用</span>
      <a class="section-hero-inline-link" data-magnetic href="combos.html">查看一键连招码 →</a>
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
        <p>你也可以先返回 <a href="gvg.html">魔女 GVG</a>、<a href="pve.html">魔女 PVE</a> 或 <a href="combos.html">一键连招码</a> 查看图文攻略。</p>
      </div>
    </noscript>
  </div>
</section>
`;

  const extraCss = buildMeta.calcCssHref ? [buildMeta.calcCssHref] : [];
  const extraJs = buildMeta.calcJsHref ? [buildMeta.calcJsHref] : [];

  return {
    path: "calculator.html",
    html: renderDocument({
      site,
      title: `S2 属性计算器｜${site?.profile?.name || "老洛MMO"}`,
      description: "《诡秘之主》S2 属性计算器：支持 8 个副本 PVE、PVP 测输出与测坦度、全 7 途径切换，直接对比词条收益、命中暴击概率与换装前后变化。",
      pageId: "calculator",
      activeNav: "calculator",
      theme: "demoness",
      overlayHeader: true,
      mainHtml,
      cssHref: buildMeta.cssHref,
      jsHref: buildMeta.jsHref,
      buildDate: buildMeta.buildDate,
      extraCss,
      extraJs,
    }),
  };
}
