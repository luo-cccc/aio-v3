import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml } from "../escape.mjs";

export const BRANCH_GLYPH_SVG = {
  melee: `<svg class="grimoire-glyph" data-parallax-roman viewBox="0 0 180 96" aria-hidden="true" focusable="false">
    <line pathLength="100" x1="36" y1="84" x2="128" y2="12"></line>
    <line pathLength="100" x1="144" y1="84" x2="52" y2="12"></line>
    <line pathLength="100" x1="24" y1="72" x2="54" y2="72"></line>
    <line pathLength="100" x1="126" y1="72" x2="156" y2="72"></line>
    <polygon pathLength="100" points="90,26 102,48 90,70 78,48"></polygon>
  </svg>`,
  ranged: `<svg class="grimoire-glyph" data-parallax-roman viewBox="0 0 180 96" aria-hidden="true" focusable="false">
    <polygon pathLength="100" points="90,10 132,48 90,86 48,48"></polygon>
    <circle pathLength="100" cx="90" cy="48" r="18"></circle>
    <line pathLength="100" x1="18" y1="48" x2="48" y2="48"></line>
    <line pathLength="100" x1="132" y1="48" x2="162" y2="48"></line>
  </svg>`,
};

const SCENARIO_GLYPH_SVG = {
  pve: `<svg class="grimoire-glyph" viewBox="0 0 180 80" aria-hidden="true" focusable="false">
    <polygon pathLength="100" points="90,8 140,40 90,72 40,40"></polygon>
    <line pathLength="100" x1="20" y1="40" x2="160" y2="40"></line>
  </svg>`,
  pvp: `<svg class="grimoire-glyph" viewBox="0 0 180 80" aria-hidden="true" focusable="false">
    <line pathLength="100" x1="48" y1="12" x2="132" y2="68"></line>
    <line pathLength="100" x1="132" y1="12" x2="48" y2="68"></line>
    <circle pathLength="100" cx="90" cy="40" r="22"></circle>
  </svg>`,
};

/**
 * Compact ~1-screen Dual-Mirror Interactive Reference Stage for Homepage Act IV (`#pathway-ref`).
 * Strictly client-verified mechanics only (ZERO guide-level terms, ZERO `<video>` elements).
 * Preserves laser slider (`[data-sequence-stage]` + `[data-tab-slider]`), SVG geometric emblem,
 * `hidden="until-found"` (with `@media (scripting: none)` No-JS expansion), and 3 legacy anchor links.
 */
export function renderHomeDualMirrorPreview(branches, slotRule = "") {
  const list = asArray(branches);
  if (!list.length) return "";

  const tabsHtml = list
    .map((branch, idx) => {
      const selected = idx === 0;
      const tabId = `mirror-tab-${branch.id || idx}`;
      const panelId = `mirror-panel-${branch.id || idx}`;
      const shortTag = branch.id === "melee" ? "近战" : "远程";

      return `<button
        type="button"
        class="grimoire-tab"
        role="tab"
        id="${escapeAttr(tabId)}"
        aria-controls="${escapeAttr(panelId)}"
        aria-selected="${selected ? "true" : "false"}"
        tabindex="${selected ? "0" : "-1"}"
        data-sequence-tab="${idx}"
      >
        <span class="grimoire-tab__roman" aria-hidden="true">${escapeHtml(shortTag)}</span>
        <span class="grimoire-tab__info">
          <span class="grimoire-tab__name">${escapeHtml(branch.name || "")} · ${escapeHtml(branch.role || "")}</span>
          <span class="grimoire-tab__seq">${escapeHtml(branch.tagline || "")}</span>
        </span>
      </button>`;
    })
    .join("");

  const panelsHtml = list
    .map((branch, idx) => {
      const selected = idx === 0;
      const tabId = `mirror-tab-${branch.id || idx}`;
      const panelId = `mirror-panel-${branch.id || idx}`;
      const hiddenAttr = selected ? "" : ' hidden="until-found"';
      const glyphSvg = BRANCH_GLYPH_SVG[branch.id] || "";

      return `<section
        class="grimoire-panel mirror-preview-panel"
        role="tabpanel"
        id="${escapeAttr(panelId)}"
        aria-labelledby="${escapeAttr(tabId)}"
        data-sequence-panel="${idx}"${hiddenAttr}
      >
        <div class="mirror-preview__head">
          <div class="mirror-preview__copy">
            <div class="mirror-preview__title-row">
              <h3 class="mirror-preview__title">${escapeHtml(branch.name || "")} · ${escapeHtml(branch.role || "")}</h3>
              ${branch.tagline ? `<span class="meta-tag meta-tag--crimson"><span class="meta-dot" aria-hidden="true"></span><span>${escapeHtml(branch.tagline)}</span></span>` : ""}
            </div>
            ${branch.summary ? `<p class="mirror-preview__summary">${escapeHtml(branch.summary)}</p>` : ""}
          </div>
          <div class="mirror-preview__glyph" aria-hidden="true">${glyphSvg}</div>
        </div>

        <dl class="mirror-preview__pillars">
          <div class="mirror-pillar">
            <dt class="mirror-pillar__label">对怪 PVE 实装定位</dt>
            <dd class="mirror-pillar__val tabular-nums">${escapeHtml(branch.pveHeadline || "")}</dd>
          </div>
          <div class="mirror-pillar">
            <dt class="mirror-pillar__label">对人 PVP / GVG 定位</dt>
            <dd class="mirror-pillar__val tabular-nums">${escapeHtml(branch.pvpHeadline || "")}</dd>
          </div>
          <div class="mirror-pillar">
            <dt class="mirror-pillar__label">免装配镜阵</dt>
            <dd class="mirror-pillar__val tabular-nums">${escapeHtml(branch.mirrorRole || "")}</dd>
          </div>
        </dl>
      </section>`;
    })
    .join("");

  return `<div class="grimoire-stage mirror-preview-stage" data-sequence-stage>
  <div class="grimoire-track grimoire-track--dual" role="tablist" aria-label="切换魔女双生流派速查">
    <span class="grimoire-track__slider" data-tab-slider aria-hidden="true"></span>
    ${tabsHtml}
  </div>
  <div class="grimoire-panels">
    ${panelsHtml}
  </div>
  ${slotRule ? `<p class="mirror-preview__slot-rule">${escapeHtml(slotRule)}</p>` : ""}
</div>`;
}

/**
 * Concise 3-step Sequence IX -> VIII -> VII progression strip + 4-slot rule banner.
 * Zero Eyebrow: name on top, sequence + weapon badge directly after.
 */
export function renderProgressionStrip(progression, slotRule = "", roleplayNote = "") {
  const list = asArray(progression);
  if (!list.length) return "";

  const colsHtml = list
    .map(
      (item, idx) => `<div class="progression-step" style="--stagger:${Math.min(idx, 3)}">
        <div class="progression-step__head">
          <h3 class="progression-step__name">${escapeHtml(item.name || "")}</h3>
          <span class="progression-step__meta">
            <span class="progression-step__seq">${escapeHtml(item.sequence || "")}</span>
            <span class="progression-step__weapon">${escapeHtml(item.weapon || "")}</span>
          </span>
        </div>
        ${item.unlock ? `<p class="progression-step__unlock">${escapeHtml(item.unlock)}</p>` : ""}
        ${item.summary ? `<p class="progression-step__desc">${escapeHtml(item.summary)}</p>` : ""}
      </div>`,
    )
    .join("");

  return `<div class="progression-wrap">
  <div class="progression-strip" aria-label="序列九至序列七晋升脉络">${colsHtml}</div>
  ${
    slotRule
      ? `<div class="slot-rule-bar" role="note">
          <p class="slot-rule-bar__text">${escapeHtml(slotRule)}</p>
          <span class="meta-tag meta-tag--crimson">
            <span class="meta-dot" aria-hidden="true"></span>
            <span>装配规则</span>
          </span>
        </div>`
      : ""
  }
  ${roleplayNote ? `<p class="progression-note">${escapeHtml(roleplayNote)}</p>` : ""}
</div>`;
}

/**
 * Full Interactive Dual-Pathway Grimoire (`杀机 · 近身作战` vs `灾厄 · 远程作战`) for `mechanics.html`.
 * Zero `data-cipher`; uses `[data-sequence-stage]` + `[data-tab-slider]` + `hidden="until-found"`.
 */
export function renderDualPathwayGrimoire(branches) {
  const list = asArray(branches);
  if (!list.length) return "";

  const tabsHtml = list
    .map((branch, idx) => {
      const selected = idx === 0;
      const tabId = `pathway-tab-${branch.id || idx}`;
      const panelId = `pathway-panel-${branch.id || idx}`;
      const shortTag = branch.id === "melee" ? "近战" : "远程";

      return `<button
        type="button"
        class="grimoire-tab"
        role="tab"
        id="${escapeAttr(tabId)}"
        aria-controls="${escapeAttr(panelId)}"
        aria-selected="${selected ? "true" : "false"}"
        tabindex="${selected ? "0" : "-1"}"
        data-sequence-tab="${idx}"
      >
        <span class="grimoire-tab__roman" aria-hidden="true">${escapeHtml(shortTag)}</span>
        <span class="grimoire-tab__info">
          <span class="grimoire-tab__name">${escapeHtml(branch.name || "")}分支</span>
          <span class="grimoire-tab__seq">${escapeHtml(branch.role || "")}</span>
        </span>
      </button>`;
    })
    .join("");

  const panelsHtml = list
    .map((branch, idx) => {
      const selected = idx === 0;
      const tabId = `pathway-tab-${branch.id || idx}`;
      const panelId = `pathway-panel-${branch.id || idx}`;
      const hiddenAttr = selected ? "" : ' hidden="until-found"';
      const glyphSvg = BRANCH_GLYPH_SVG[branch.id] || "";
      const spineNodes = asArray(branch.spineNodes);
      const choices = asArray(branch.choices);
      const loadouts = asArray(branch.loadouts);
      const pitfalls = asArray(branch.pitfalls);

      const spineHtml = spineNodes
        .map(
          (node, nodeIdx) => `<div class="grimoire-skill" data-sheen style="--skill-i:${nodeIdx}">
            <dt class="grimoire-skill__name">${escapeHtml(node.name || "")}</dt>
            <dd class="grimoire-skill__desc">${escapeHtml(node.desc || "")}</dd>
          </div>`,
        )
        .join("");

      const choicesHtml = choices
        .map(
          (ch) => `<div class="talent-choice">
            <div class="talent-choice__head">
              <span class="talent-choice__tier">${escapeHtml(ch.tier || "互斥二选一")}</span>
              <span class="talent-choice__picks">
                <span>对怪：${escapeHtml(ch.pvePick || "")}</span>
                <span>对人：${escapeHtml(ch.pvpPick || "")}</span>
              </span>
            </div>
            <div class="talent-choice__pair">
              <div class="talent-choice__opt">
                <p class="talent-choice__name">${escapeHtml(ch.left?.name || "")}</p>
                <p class="talent-choice__effect">${escapeHtml(ch.left?.effect || "")}</p>
              </div>
              <div class="talent-choice__opt">
                <p class="talent-choice__name">${escapeHtml(ch.right?.name || "")}</p>
                <p class="talent-choice__effect">${escapeHtml(ch.right?.effect || "")}</p>
              </div>
            </div>
            ${ch.verdict ? `<p class="talent-choice__verdict">${escapeHtml(ch.verdict)}</p>` : ""}
          </div>`,
        )
        .join("");

      const loadoutsHtml = loadouts.length
        ? `<div class="branch-loadouts">
            <p class="branch-loop__label">普通技能 4 格机制组合参考</p>
            ${loadouts
              .map(
                (lo) => `<div class="branch-loadout">
                  <p class="branch-loadout__name">${escapeHtml(lo.name || "")}</p>
                  <p class="branch-loadout__slots">${asArray(lo.slots).map((s) => `<span>${escapeHtml(s)}</span>`).join(" + ")}</p>
                  ${lo.freeNote ? `<p class="branch-loadout__free">${escapeHtml(lo.freeNote)}</p>` : ""}
                  ${lo.usage ? `<p class="branch-loadout__usage">${escapeHtml(lo.usage)}</p>` : ""}
                </div>`,
              )
              .join("")}
          </div>`
        : "";

      const pitfallsHtml = pitfalls.length
        ? `<ul class="branch-pitfalls" aria-label="实战注意点">${pitfalls.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
        : "";

      return `<section
        class="grimoire-panel"
        role="tabpanel"
        id="${escapeAttr(panelId)}"
        aria-labelledby="${escapeAttr(tabId)}"
        data-sequence-panel="${idx}"${hiddenAttr}
      >
        <div class="grimoire-layout">
          <div class="grimoire-profile">
            ${glyphSvg}
            <h3 class="grimoire-name">${escapeHtml(branch.name || "")} · ${escapeHtml(branch.role || "")}</h3>
            <div class="grimoire-meta">
              ${branch.tagline ? `<span class="meta-tag meta-tag--crimson"><span class="meta-dot" aria-hidden="true"></span><span>${escapeHtml(branch.tagline)}</span></span>` : ""}
            </div>
            ${branch.summary ? `<p class="grimoire-summary">${escapeHtml(branch.summary)}</p>` : ""}

            <dl class="branch-headlines">
              <div class="branch-headline-row">
                <dt>对怪 PVE</dt>
                <dd class="tabular-nums">${escapeHtml(branch.pveHeadline || "")}</dd>
              </div>
              <div class="branch-headline-row">
                <dt>对人 PVP/GVG</dt>
                <dd class="tabular-nums">${escapeHtml(branch.pvpHeadline || "")}</dd>
              </div>
              ${
                branch.mirrorRole
                  ? `<div class="branch-headline-row">
                      <dt>镜像绞杀 / 镜像袭杀</dt>
                      <dd class="tabular-nums">${escapeHtml(branch.mirrorRole)}</dd>
                    </div>`
                  : ""
              }
            </dl>

            ${
              branch.engine
                ? `<div class="branch-engine">
                    <p class="branch-engine__title">核心机制天赋 · ${escapeHtml(branch.engine.name)}</p>
                    <p class="branch-engine__desc">${escapeHtml(branch.engine.desc || "")}</p>
                  </div>`
                : ""
            }

            ${loadoutsHtml}

            ${
              branch.coreLoop
                ? `<div class="branch-loop">
                    <p class="branch-loop__label">常规起手与输出顺序</p>
                    <p class="branch-loop__text">${escapeHtml(branch.coreLoop)}</p>
                    ${pitfallsHtml}
                  </div>`
                : ""
            }
          </div>

          <div class="grimoire-skills-wrap">
            <p class="grimoire-skills-label">主干机制天赋</p>
            ${spineHtml ? `<dl class="grimoire-skills">${spineHtml}</dl>` : ""}
            ${
              choicesHtml
                ? `<div class="talent-choices-block">
                    <p class="grimoire-skills-label">关键互斥分支（按场景二选一）</p>
                    <div class="talent-choices">${choicesHtml}</div>
                  </div>`
                : ""
            }
          </div>
        </div>
      </section>`;
    })
    .join("");

  return `<div class="grimoire-stage" data-sequence-stage>
  <div class="grimoire-track grimoire-track--dual" role="tablist" aria-label="魔女途径双天赋分支">
    <span class="grimoire-track__slider" data-tab-slider aria-hidden="true"></span>
    ${tabsHtml}
  </div>
  <div class="grimoire-panels">
    ${panelsHtml}
  </div>
</div>`;
}

/**
 * 2x2 PvE vs PvP Matrix + 6 Underlying PvX Differences + 4 Core Resources & Key States.
 */
export function renderPvxMatrix(scenarios, pvxDiffs, resources, keyStates) {
  const scenarioList = asArray(scenarios);
  const diffList = asArray(pvxDiffs);
  const resourceList = asArray(resources);
  const stateList = asArray(keyStates);

  const tabsHtml = scenarioList
    .map((sc, idx) => {
      const selected = idx === 0;
      const tabId = `pvx-tab-${sc.id || idx}`;
      const panelId = `pvx-panel-${sc.id || idx}`;
      const codeLabel = sc.id === "pve" ? "PVE" : "PVP";
      const subLabel = sc.id === "pve" ? "团本与首领" : "12v12 与单挑";

      return `<button
        type="button"
        class="grimoire-tab"
        role="tab"
        id="${escapeAttr(tabId)}"
        aria-controls="${escapeAttr(panelId)}"
        aria-selected="${selected ? "true" : "false"}"
        tabindex="${selected ? "0" : "-1"}"
        data-sequence-tab="${idx}"
      >
        <span class="grimoire-tab__roman" aria-hidden="true">${escapeHtml(codeLabel)}</span>
        <span class="grimoire-tab__info">
          <span class="grimoire-tab__name">${escapeHtml(sc.title || "")}</span>
          <span class="grimoire-tab__seq">${escapeHtml(subLabel)}</span>
        </span>
      </button>`;
    })
    .join("");

  const panelsHtml = scenarioList
    .map((sc, idx) => {
      const selected = idx === 0;
      const tabId = `pvx-tab-${sc.id || idx}`;
      const panelId = `pvx-panel-${sc.id || idx}`;
      const hiddenAttr = selected ? "" : ' hidden="until-found"';
      const glyph = SCENARIO_GLYPH_SVG[sc.id] || "";

      const renderCol = (side, isMelee) => {
        if (!side) return "";
        return `<article class="pvx-col ${isMelee ? "pvx-col--melee" : "pvx-col--ranged"}">
          <div class="pvx-col__head">
            <h3 class="pvx-col__title">${escapeHtml(side.title || "")}</h3>
            <span class="meta-tag ${isMelee ? "meta-tag--crimson" : ""}">
              ${isMelee ? '<span class="meta-dot" aria-hidden="true"></span>' : ""}
              <span>${escapeHtml(side.verdict || "")}</span>
            </span>
          </div>
          <dl class="pvx-col__dl">
            <div class="pvx-col__row">
              <dt>核心倍率</dt>
              <dd class="tabular-nums">${escapeHtml(side.peakMultipliers || "")}</dd>
            </div>
            <div class="pvx-col__row">
              <dt>实战优势</dt>
              <dd>${escapeHtml(side.advantage || "")}</dd>
            </div>
            <div class="pvx-col__row">
              <dt>环境短板</dt>
              <dd>${escapeHtml(side.painPoint || "")}</dd>
            </div>
            <div class="pvx-col__row">
              <dt>天赋点法</dt>
              <dd>${escapeHtml(side.talents || "")}</dd>
            </div>
          </dl>
        </article>`;
      };

      return `<section
        class="grimoire-panel pvx-panel"
        role="tabpanel"
        id="${escapeAttr(panelId)}"
        aria-labelledby="${escapeAttr(tabId)}"
        data-sequence-panel="${idx}"${hiddenAttr}
      >
        <div class="pvx-panel__summary">
          ${glyph}
          <p class="pvx-panel__lead">${escapeHtml(sc.summary || "")}</p>
          ${sc.winnerNote ? `<p class="pvx-panel__winner">${escapeHtml(sc.winnerNote)}</p>` : ""}
        </div>
        <div class="pvx-compare-grid">
          ${renderCol(sc.melee, true)}
          ${renderCol(sc.ranged, false)}
        </div>
        ${sc.bonusNote ? `<p class="pvx-bonus-note">${escapeHtml(sc.bonusNote)}</p>` : ""}
      </section>`;
    })
    .join("");

  const diffsHtml = diffList.length
    ? `<div class="pvx-diffs-block">
        <h3 class="subsection-heading">对怪与对人的 6 项核心区别</h3>
        <div class="pvx-diff-list">
          ${diffList
            .map(
              (d) => `<div class="pvx-diff-row">
                <div class="pvx-diff-row__topic">${escapeHtml(d.topic)}</div>
                <div class="pvx-diff-row__cell">
                  <span class="pvx-diff-row__label">对怪 (PVE)</span>
                  <p>${escapeHtml(d.pve)}</p>
                </div>
                <div class="pvx-diff-row__cell">
                  <span class="pvx-diff-row__label">对人 (PVP / GVG)</span>
                  <p>${escapeHtml(d.pvp)}</p>
                </div>
                <div class="pvx-diff-row__impact">${escapeHtml(d.impact)}</div>
              </div>`,
            )
            .join("")}
        </div>
      </div>`
    : "";

  const resourcesHtml = resourceList.length
    ? `<div class="resource-block">
        <h3 class="subsection-heading">四项核心资源与状态说明</h3>
        <dl class="resource-ledger">
          ${resourceList
            .map(
              (r) => `<div class="resource-col">
                <dt class="resource-col__name">${escapeHtml(r.name)}</dt>
                <dd class="resource-col__cap tabular-nums">${escapeHtml(r.cap)}</dd>
                <dd class="resource-col__desc"><strong>获取：</strong>${escapeHtml(r.gain)}</dd>
                <dd class="resource-col__desc"><strong>消耗：</strong>${escapeHtml(r.spend)}</dd>
              </div>`,
            )
            .join("")}
        </dl>
        ${
          stateList.length
            ? `<ul class="state-strip" aria-label="关键状态触发规则">
                ${stateList
                  .map(
                    (s) => `<li class="state-item">
                      <span class="state-item__head">
                        <strong>${escapeHtml(s.name)}</strong>
                        <span class="tabular-nums">${escapeHtml(s.duration)}</span>
                      </span>
                      <span class="state-item__rule">${escapeHtml(s.rule)}</span>
                    </li>`,
                  )
                  .join("")}
              </ul>`
            : ""
        }
      </div>`
    : "";

  return `<section class="stage-band stage-band--elevated" id="pvx-matrix" aria-labelledby="pvx-heading">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="pvx-heading">对怪与对人 · 两种打法对照</h2>
        <p class="band-lead">所有技能等级项均按「攻击倍率 × 1.2 × Lv」成长——同面板下，近战「杀机」与远程「灾厄」在打怪和打人时定位完全不同。</p>
      </div>
      <div class="band-actions-inline">
        <a class="btn-outline btn-outline--sm" href="gvg.html">
          <span>进入 GVG 对人专区</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
        <a class="btn-outline btn-outline--sm" href="pve.html">
          <span>进入 PVE 对怪专区</span>
          ${icon("arrowRight", "btn-icon")}
        </a>
      </div>
    </div>

    <div class="grimoire-stage" data-sequence-stage>
      <div class="grimoire-track grimoire-track--dual" role="tablist" aria-label="切换对怪与对人场景对比">
        <span class="grimoire-track__slider" data-tab-slider aria-hidden="true"></span>
        ${tabsHtml}
      </div>
      <div class="grimoire-panels">
        ${panelsHtml}
      </div>
    </div>

    ${diffsHtml}
    ${resourcesHtml}
  </div>
</section>`;
}

/**
 * Filterable Skill Multiplier & CD Ledger (`data-filter-scope`).
 * Zero `data-cipher`; every skill row carries `id="${sk.id}"` for direct search-index linking.
 */
export function renderSkillLedger(skills, pendingTests) {
  const list = asArray(skills);
  const pending = asArray(pendingTests);
  if (!list.length) return "";

  const filterTags = ["全部", "近战杀机", "远程灾厄", "共通", "扮演"];
  const filterButtons = filterTags
    .map((tag, idx) => {
      const pressed = idx === 0 ? "true" : "false";
      return `<button type="button" class="filter-btn" data-filter-tag="${escapeAttr(tag)}" aria-pressed="${pressed}">${escapeHtml(tag)}</button>`;
    })
    .join("");

  const rowsHtml = list
    .map((sk) => {
      const categories = asArray(sk.categories);
      const tagData = categories.join(",");
      const diverges = sk.pveRatio && sk.pvpRatio && sk.pveRatio !== sk.pvpRatio;
      const slotCls =
        sk.slotType === "普通技能"
          ? "skill-mini-tag skill-mini-tag--normal"
          : sk.slotType === "特殊免装配"
            ? "skill-mini-tag skill-mini-tag--free"
            : "skill-mini-tag";
      return `<tr class="skill-row" id="${escapeAttr(sk.id)}" data-filter-item data-tags="${escapeAttr(tagData)}">
        <td class="skill-row__name-cell">
          <div class="skill-row__name">${escapeHtml(sk.name)}</div>
          <div class="skill-row__tags">
            ${sk.slotType ? `<span class="${slotCls}">${escapeHtml(sk.slotType)}</span>` : ""}
            ${categories.map((t) => `<span class="skill-mini-tag">${escapeHtml(t)}</span>`).join("")}
          </div>
        </td>
        <td class="tabular-nums">${escapeHtml(sk.cd || "—")}</td>
        <td class="tabular-nums">${escapeHtml(sk.resource || "—")}</td>
        <td class="tabular-nums${diverges ? " skill-ratio--boost" : ""}">${escapeHtml(sk.pveRatio || "—")}</td>
        <td class="tabular-nums">${escapeHtml(sk.pvpRatio || "—")}</td>
        <td class="skill-row__summary">${escapeHtml(sk.summary || "")}</td>
      </tr>`;
    })
    .join("");

  const pendingHtml = pending.length
    ? `<div class="pending-strip">
        <div class="pending-strip__head">
          <p class="pending-strip__note">以下细节会影响配装与连招微调，实测验证后会同步更新到攻略和连招码：</p>
          <span class="meta-tag meta-tag--amber">
            <span>实测待核验项</span>
          </span>
        </div>
        <ol class="pending-list">
          ${pending.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ol>
      </div>`
    : "";

  return `<section class="stage-band" id="skill-ledger" aria-labelledby="skill-ledger-heading" data-filter-scope data-filter-unit="项技能">
  <div class="container">
    <div class="band-head band-head--split">
      <div>
        <h2 class="band-title" id="skill-ledger-heading">技能倍率与冷却速查</h2>
        <p class="band-lead">收录常规战斗与扮演技能倍率（已区分普通 8 选 4 与特殊免装配）；暗影突袭与暗影之刃共享 2 秒公共冷却，绯红标注对怪 / 对人数值差异。</p>
      </div>
      <div class="filter-toolbar">
        <div class="filter-bar" role="group" aria-label="按流派筛选技能倍率" data-filter-group>
          ${filterButtons}
        </div>
        <label class="filter-search-wrap">
          ${icon("search", "filter-search__icon")}
          <span class="sr-only">搜索技能名称或机制</span>
          <input type="search" id="mechanics-skill-search" name="mechanicsSkillSearch" class="filter-search" data-filter-search placeholder="搜索技能、倍率或效果…" />
        </label>
      </div>
    </div>

    <p class="filter-status" data-filter-status role="status" aria-live="polite">当前显示全部 ${list.length} 项技能</p>

    <div class="skill-ledger-wrap" role="region" aria-label="刺客途径实装技能倍率表" tabindex="0">
      <table class="skill-table">
        <thead>
          <tr>
            <th scope="col">技能 / 装配类型</th>
            <th scope="col">基础 CD</th>
            <th scope="col">灾厄 / 标记</th>
            <th scope="col">对怪倍率 (PVE)</th>
            <th scope="col">对人倍率 (PVP/GVG)</th>
            <th scope="col">核心机制与差异</th>
          </tr>
        </thead>
        <tbody data-guide-list>
          ${rowsHtml}
        </tbody>
      </table>
    </div>

    <div class="filter-empty" data-filter-empty hidden>
      <p class="filter-empty__text">没有找到匹配的技能条目，可切换流派标签或重置搜索词。</p>
      <button type="button" class="btn-outline btn-outline--sm" data-filter-reset>重置筛选条件</button>
    </div>

    ${pendingHtml}
  </div>
</section>`;
}
