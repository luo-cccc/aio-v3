import { icon } from "../icons.mjs";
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

/**
 * High-efficiency compact ledger row for one-click combo import strings.
 * Preserves verbatim `combo.code` and legacy `id="combo-${id}"` anchor.
 */
export function renderComboCard(combo, { theme = "demoness", guideMap = null, index = 0 } = {}) {
  const id = combo.id;
  const codeId = `combo-code-${id}`;
  const isSinger = theme === "singer";
  const rowCls = isSinger ? "combo-row combo-row--gold" : "combo-row";
  const linkedGuide = combo.guideId && guideMap ? guideMap.get(combo.guideId) : null;
  const summary = combo.scenario || combo.summary || "";
  const note = combo.note || combo.notes || "";
  const metaParts = [combo.version, combo.updated].filter(Boolean);
  const filterTags = resolveComboTags(combo);
  const tagData = filterTags.join(",");

  const staggerAttr = Number(index) > 0 ? ` style="--stagger:${Math.min(Number(index), 5)}"` : "";

  return `<article class="${rowCls}" id="combo-${escapeAttr(id)}" data-filter-item data-tags="${escapeAttr(tagData)}" data-sheen data-reveal${staggerAttr}>
  <div class="combo-row__info">
    <div class="combo-row__head">
      <h3 class="combo-row__title">${escapeHtml(combo.title)}</h3>
      ${combo.status ? `<span class="meta-tag ${isSinger ? "meta-tag--gold" : "meta-tag--crimson"}">${escapeHtml(combo.status)}</span>` : ""}
    </div>
    ${summary ? `<p class="combo-row__summary">${escapeHtml(summary)}</p>` : ""}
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
    <div class="combo-row__code-wrap" role="region" aria-label="${escapeAttr(combo.title)} 导入码" tabindex="0">
      <code class="combo-row__code" id="${escapeAttr(codeId)}">${escapeHtml(combo.code)}</code>
    </div>
    <span class="copy-control">
      <button
        type="button"
        class="btn-copy${isSinger ? " btn-copy--gold" : ""}"
        data-copy-target="${escapeAttr(codeId)}"
        aria-label="复制连招码：${escapeAttr(combo.title)}"
      >
        ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
        ${icon("check", "btn-copy__icon btn-copy__icon--done")}
        <span>复制连招码</span>
      </button>
      <span class="copy-tip" role="status"></span>
    </span>
  </div>
</article>`;
}
