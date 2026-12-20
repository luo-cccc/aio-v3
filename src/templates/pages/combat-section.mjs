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
  const badge = section.badge || "S2「渎神者」· 实测整理中";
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
            <span>S2 实测整理中</span>
          </span>
          <div class="dispatch-strip__copy">
            <h3 class="dispatch-strip__title">${escapeHtml(emptyTitle)}</h3>
            <p class="dispatch-strip__text">${escapeHtml(emptyText)}</p>
          </div>
        </div>
        <a class="btn-primary btn-primary--sm" data-magnetic href="index.html#channels">
          <span>关注实测更新</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
      </div>`;

  const dualCompare = section.dualCompare || null;
  const targetDiffs = asArray(section.targetDiffs);
  const dualCompareHtml =
    dualCompare && dualCompare.melee && dualCompare.ranged
      ? `<section class="stage-band stage-band--elevated" id="dual-compare" aria-labelledby="dual-compare-heading">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="dual-compare-heading">${escapeHtml(section.dualCompareTitle || (isGvg ? "对人双流派分工对照" : "对怪双流派对照"))}</h2>
        ${section.dualCompareLead ? `<p class="band-lead">${escapeHtml(section.dualCompareLead)}</p>` : ""}
      </div>
      <div class="band-actions-inline">
        <a class="btn-outline btn-outline--sm" href="index.html#sequence-grimoire">
          <span>双流派天赋树</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-outline btn-outline--sm" href="index.html#skill-ledger">
          <span>核对完整倍率表</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
      </div>
    </div>

    <div class="dual-compare-grid">
      ${[
        { item: dualCompare.melee, isMelee: true },
        { item: dualCompare.ranged, isMelee: false },
      ]
        .map(
          ({ item, isMelee }) => `<article class="dual-compare-col ${isMelee ? "dual-compare-col--melee" : "dual-compare-col--ranged"}" data-reveal>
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
    </div>

    ${
      targetDiffs.length
        ? `<div class="target-diffs-block" data-reveal>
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
  </div>
</section>`
      : "";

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
      <span class="section-hero-count tabular-nums">${guides.length ? `已收录 ${guides.length} 篇实战攻略` : "实装双流派机制已整理 · 配装待实测"}</span>
    </div>
    <div class="section-hero-actions">
      ${
        guides.length
          ? `<a class="btn-primary" data-magnetic href="#section-guides">
              <span>阅读实战攻略</span>
              ${icon("arrowRight", "btn-icon")}
            </a>
            <a class="btn-outline" data-magnetic href="#dual-compare">
              <span>看双流派对照</span>
            </a>`
          : `<a class="btn-primary" data-magnetic href="#dual-compare">
              <span>${isGvg ? "看对人流派对照" : "看对怪流派对照"}</span>
              ${icon("arrowRight", "btn-icon")}
            </a>`
      }
      <a class="btn-outline" data-magnetic href="combos.html">
        ${icon("code", "btn-icon")}
        <span>一键连招码</span>
      </a>
      <a class="btn-outline" data-magnetic href="calculator.html">
        ${icon("sliders", "btn-icon")}
        <span>属性计算器</span>
      </a>
    </div>
  </div>
</section>

<section class="stage-band" id="tactical-mechanics" aria-labelledby="mechanics-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="mechanics-heading">${escapeHtml(section.playstyleTitle || (isGvg ? "对人核心机制速览" : "对怪机制解析与循环优先级"))}</h2>
      <p class="band-lead">${escapeHtml(section.playstyleLead || (isGvg ? "围绕双流派装配规则、对人脱战循环与减疗致盲拆解魔女对人底层机制。" : "围绕暗影掌控对怪翻倍红利、15 米无损疫变与首领战脱战差异拆解魔女对怪底层机制。"))}</p>
    </div>
    <div class="tactical-split">
      <div class="tactical-split__media">${renderShowcasePlate(showcase, { headingTag: "h3" })}</div>
      <ul class="tactical-list" role="list">${pointsHtml}</ul>
    </div>
  </div>
</section>

${dualCompareHtml}

<section class="stage-band" id="section-guides" aria-labelledby="section-guides-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="section-guides-heading">${escapeHtml(pageTitle)} 实战攻略</h2>
      <p class="band-lead">${guides.length ? "按最新更新时间排列，点击阅读完整图文。" : "坚持不编造未实测阈值与云配装，开荒与 12v12 实测图文将随后发布。"}</p>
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
