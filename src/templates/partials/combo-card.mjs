import { icon, iconUse } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";

const BRANCH_TAGS = {
  pvp: ["PVP"],
  "pvp-hammer": ["PVP"],
  pve: ["PVE"],
  "pve-hammer": ["PVE"],
  "gvg-small-account": ["GVG"],
};

function resolveComboTags(combo) {
  const explicit = asArray(combo.tags).map((t) => String(t).trim()).filter(Boolean);
  if (explicit.length) return explicit;
  const branch = String(combo.branch || combo.branchId || "").toLowerCase();
  if (BRANCH_TAGS[branch]) return BRANCH_TAGS[branch];
  const title = String(combo.title || "").toUpperCase();
  const inferred = [];
  if (title.includes("PVP")) inferred.push("PVP");
  if (title.includes("PVE")) inferred.push("PVE");
  if (title.includes("GVG")) inferred.push("GVG");
  return inferred;
}

function resolveTagToneClass(tag) {
  const t = String(tag || "").trim();
  if (t === "GVG" || t === "PVP") return "tag-chip tag-chip--gvg";
  if (t === "PVE") return "tag-chip tag-chip--pve";
  if (t === "治疗形态" || t === "输出形态") return "tag-chip tag-chip--spectator";
  if (t === "占卜家") return "tag-chip tag-chip--seer";
  if (t === "半自动+手搓") return "tag-chip tag-chip--amber";
  if (t.includes("远程") || t.includes("灾厄")) return "tag-chip tag-chip--ranged";
  if (t.includes("近战") || t.includes("杀机")) return "tag-chip tag-chip--melee";
  return "tag-chip";
}

function renderInlineLoadout(loadout) {
  if (!loadout || typeof loadout !== "object") return "";
  const parts = [];
  if (Array.isArray(loadout.skills) && loadout.skills.length) {
    parts.push(`<div class="combo-loadout-inline__item"><dt>技能</dt><dd>${escapeHtml(loadout.skills.join(" · "))}</dd></div>`);
  }
  if (loadout.connection) {
    parts.push(`<div class="combo-loadout-inline__item"><dt>人脉</dt><dd>${escapeHtml(loadout.connection)}</dd></div>`);
  }
  if (loadout.marionette) {
    parts.push(`<div class="combo-loadout-inline__item"><dt>密偶</dt><dd>${escapeHtml(loadout.marionette)}</dd></div>`);
  }
  if (Array.isArray(loadout.artifacts) && loadout.artifacts.length) {
    parts.push(`<div class="combo-loadout-inline__item"><dt>封印物</dt><dd>${escapeHtml(loadout.artifacts.join(" · "))}</dd></div>`);
  }
  return parts.length ? `<dl class="combo-loadout-inline" aria-label="推荐配装速览">${parts.join("")}</dl>` : "";
}

function renderMultiCodeAction(combo, codeEntries, ic) {
  const id = combo.id;
  const pureCodes = codeEntries.filter((c) => c.importType === "combo" && c.code);
  const presetCodes = codeEntries.filter((c) => c.importType === "preset" && c.code);

  const pureBlockHtml = pureCodes.length
    ? `<div class="combo-tier">
        <p class="combo-tier__head">纯连招码 · 一键辅助配置 → 导入（不改天赋/物质）</p>
        <div class="combo-variant-list">
          ${pureCodes
            .map((entry, idx) => {
              const targetId = idx === 0 ? `combo-code-${id}` : `combo-code-${id}--${entry.key}`;
              const shortLabel = entry.label || `纯连招码 ${idx + 1}`;
              return `<div class="combo-variant-row">
                <div class="combo-variant-row__head">
                  <span class="combo-variant-row__label">${escapeHtml(shortLabel)}</span>
                </div>
                <div class="combo-variant-row__controls">
                  <div class="combo-row__code-wrap" role="region" aria-label="${escapeAttr(`${combo.title} - ${shortLabel}`)}" tabindex="0">
                    <code class="combo-row__code" id="${escapeAttr(targetId)}">${escapeHtml(entry.code)}</code>
                  </div>
                  <span class="copy-control">
                    <button
                      type="button"
                      class="btn-copy btn-copy--compact"
                      data-copy-target="${escapeAttr(targetId)}"
                      aria-label="复制纯连招码：${escapeAttr(`${combo.title} - ${shortLabel}`)}"
                    >
                      ${ic("copy", "btn-copy__icon btn-copy__icon--default")}
                      ${ic("check", "btn-copy__icon btn-copy__icon--done")}
                      <span>复制纯连招码</span>
                    </button>
                    <span class="copy-tip" role="status"></span>
                  </span>
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </div>`
    : `<p class="combo-tier-empty">本方案无独立纯连招码，请直接展开复制下方全套分享码。</p>`;

  const presetBlockHtml = presetCodes
    .map((entry) => {
      const targetId = `combo-code-${id}--${entry.key}`;
      const label = entry.label || "全套分享码（含天赋/物质）";
      const importPath = entry.importPath || "技能 → 我的方案 → 分享键 → 方案共享 → 方案导入";
      const openAttr = pureCodes.length === 0 ? " open" : "";
      return `<details class="combo-preset-fold"${openAttr}>
        <summary class="combo-preset-fold__summary">
          ${ic("alert", "combo-preset-fold__icon")}
          <span class="combo-preset-fold__label">${escapeHtml(label)}</span>
          <span class="meta-tag meta-tag--amber combo-preset-fold__badge">会覆盖加点</span>
          ${ic("chevronDown", "combo-preset-fold__chevron")}
        </summary>
        <div class="combo-preset-fold__body">
          <p class="combo-preset-fold__warn">路径：${escapeHtml(importPath)}（会覆盖原有非凡物质与非凡天赋加点，请先切换至对应形态）</p>
          <div class="combo-row__code-wrap combo-row__code-wrap--amber" role="region" aria-label="${escapeAttr(`${combo.title} - ${label}`)}" tabindex="0">
            <code class="combo-row__code" id="${escapeAttr(targetId)}">${escapeHtml(entry.code)}</code>
          </div>
          <span class="copy-control">
            <button
              type="button"
              class="btn-copy btn-copy--amber"
              data-copy-target="${escapeAttr(targetId)}"
              aria-label="复制全套码（覆盖加点）：${escapeAttr(`${combo.title} - ${label}`)}"
            >
              ${ic("copy", "btn-copy__icon btn-copy__icon--default")}
              ${ic("check", "btn-copy__icon btn-copy__icon--done")}
              <span>复制全套码（覆盖加点）</span>
            </button>
            <span class="copy-tip" role="status"></span>
          </span>
        </div>
      </details>`;
    })
    .join("");

  return `${pureBlockHtml}${presetBlockHtml}`;
}

/**
 * High-efficiency compact recessed-well ledger row for one-click combo import strings.
 * Preserves verbatim `combo.code` and legacy `id="combo-${id}"` anchor.
 * Zero hover row displacement so copy button stays rock-steady under cursor.
 */
export function renderComboCard(
  combo,
  { theme = "demoness", guideMap = null, guidesByComboId = null, index = 0, headingTag = "h3", useSprite = false } = {},
) {
  const ic = useSprite ? iconUse : icon;
  const id = combo.id;
  const codeId = `combo-code-${id}`;
  const safeHeadingTag = headingTag === "h4" ? "h4" : "h3";
  const isSinger = theme === "singer";
  const isSpectator = theme === "spectator";
  const isSeer = theme === "seer";
  const codeEntries = asArray(combo.codeEntries);
  const useMultiAction =
    codeEntries.length > 1 || (codeEntries.length === 1 && codeEntries[0]?.importType === "preset");
  const hasCode = Boolean(String(combo.code || "").trim());
  const rowCls = isSinger
    ? "combo-row combo-row--gold"
    : isSpectator
      ? "combo-row combo-row--spectator"
      : isSeer
        ? "combo-row combo-row--seer"
        : "combo-row";
  const statusTagCls = isSinger
    ? "meta-tag--gold"
    : isSpectator
      ? "meta-tag--astral"
      : isSeer
        ? "meta-tag--seer"
        : "meta-tag--crimson";

  let linkedGuide = combo.guideId && guideMap ? guideMap.get(combo.guideId) : null;
  if (!linkedGuide && guidesByComboId instanceof Map) {
    const graphGuides = guidesByComboId.get(id);
    if (Array.isArray(graphGuides) && graphGuides.length) {
      linkedGuide = graphGuides[0];
    }
  }

  const summary = combo.scenario || combo.summary || "";
  const note = combo.note || combo.notes || "";
  const metaParts = [combo.version, combo.updated].filter(Boolean);
  const filterTags = resolveComboTags(combo);
  const tagData = filterTags.join(",");

  const staggerAttr = Number(index) > 0 ? ` style="--stagger:${Math.min(Number(index), 5)}"` : "";

  const explicitTags = asArray(combo.tags).map((t) => String(t).trim()).filter(Boolean);
  const moveChipHtml = combo.moveToCast
    ? `<li class="tag-chip ${combo.moveToCast === "关" ? "tag-chip--amber" : "tag-chip--pve"}">移至范围施法：${escapeHtml(combo.moveToCast)}</li>`
    : "";
  const tagChipsHtml =
    explicitTags.length || moveChipHtml
      ? `<ul class="tag-list" role="list" aria-label="流派与设置标签">${explicitTags.map((t) => `<li class="${resolveTagToneClass(t)}">${escapeHtml(t)}</li>`).join("")}${moveChipHtml}</ul>`
      : "";

  const loadoutHtml = renderInlineLoadout(combo.loadout);

  const actionHtml = useMultiAction
    ? renderMultiCodeAction(combo, codeEntries, ic)
    : `<div class="combo-row__code-wrap" role="region" aria-label="${escapeAttr(combo.title)} 导入码" tabindex="0">
      ${
        hasCode
          ? `<code class="combo-row__code" id="${escapeAttr(codeId)}">${escapeHtml(combo.code)}</code>`
          : `<code class="combo-row__code combo-row__code--pending" id="${escapeAttr(codeId)}">实测整理中（暂未录入导入码）</code>`
      }
    </div>
    <span class="copy-control">
      ${
        hasCode
          ? `<button
        type="button"
        class="btn-copy${isSinger ? " btn-copy--gold" : ""}"
        data-copy-target="${escapeAttr(codeId)}"
        aria-label="复制连招码：${escapeAttr(combo.title)}"
      >
        ${ic("copy", "btn-copy__icon btn-copy__icon--default")}
        ${ic("check", "btn-copy__icon btn-copy__icon--done")}
        <span>复制连招码</span>
      </button>`
          : `<button
        type="button"
        class="btn-copy${isSinger ? " btn-copy--gold" : ""}"
        disabled
        aria-disabled="true"
        aria-label="暂未录入连招码：${escapeAttr(combo.title)}"
      >
        ${ic("copy", "btn-copy__icon btn-copy__icon--default")}
        ${ic("check", "btn-copy__icon btn-copy__icon--done")}
        <span>暂未录入</span>
      </button>`
      }
      <span class="copy-tip" role="status"></span>
    </span>`;

  return `<article class="${rowCls}${useMultiAction ? " combo-row--multi" : ""}" id="combo-${escapeAttr(id)}" data-filter-item data-tags="${escapeAttr(tagData)}" data-sheen${staggerAttr}>
  <div class="combo-row__info">
    <div class="combo-row__head">
      <${safeHeadingTag} class="combo-row__title">${escapeHtml(combo.title)}</${safeHeadingTag}>
      ${combo.status ? `<span class="meta-tag ${statusTagCls}">${escapeHtml(combo.status)}</span>` : ""}
    </div>
    ${summary ? `<p class="combo-row__summary">${escapeHtml(summary)}</p>` : ""}
    ${tagChipsHtml}
    ${loadoutHtml}
    <div class="combo-row__foot">
      ${metaParts.length ? `<span class="combo-row__meta">${escapeHtml(metaParts.join(" · "))}</span>` : ""}
      ${
        linkedGuide
          ? `<a class="combo-row__guide-link" href="${escapeAttr(safeHref(linkedGuide.url))}">对应攻略：${escapeHtml(linkedGuide.title)} →</a>`
          : note
            ? `<span class="combo-row__note">${escapeHtml(note)}</span>`
            : ""
      }
    </div>
  </div>
  <div class="combo-row__action">
    ${actionHtml}
  </div>
</article>`;
}
