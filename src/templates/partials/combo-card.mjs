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

function resolveTagToneClass(tag) {
  const t = String(tag || "").trim();
  if (t === "GVG" || t === "PVP") return "tag-chip tag-chip--gvg";
  if (t === "PVE") return "tag-chip tag-chip--pve";
  if (t.includes("远程") || t.includes("灾厄")) return "tag-chip tag-chip--ranged";
  if (t.includes("近战") || t.includes("杀机")) return "tag-chip tag-chip--melee";
  return "tag-chip";
}

/**
 * High-efficiency compact recessed-well ledger row for one-click combo import strings.
 * Preserves verbatim `combo.code` and legacy `id="combo-${id}"` anchor.
 * Zero hover row displacement so copy button stays rock-steady under cursor.
 */
export function renderComboCard(
  combo,
  { theme = "demoness", guideMap = null, guidesByComboId = null, index = 0, headingTag = "h3" } = {},
) {
  const id = combo.id;
  const codeId = `combo-code-${id}`;
  const safeHeadingTag = headingTag === "h4" ? "h4" : "h3";
  const isSinger = theme === "singer";
  const hasCode = Boolean(String(combo.code || "").trim());
  const rowCls = isSinger ? "combo-row combo-row--gold" : "combo-row";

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
  const tagChipsHtml = explicitTags.length
    ? `<ul class="tag-list" role="list" aria-label="流派标签">${explicitTags.map((t) => `<li class="${resolveTagToneClass(t)}">${escapeHtml(t)}</li>`).join("")}</ul>`
    : "";

  return `<article class="${rowCls}" id="combo-${escapeAttr(id)}" data-filter-item data-tags="${escapeAttr(tagData)}" data-sheen${staggerAttr}>
  <div class="combo-row__info">
    <div class="combo-row__head">
      <${safeHeadingTag} class="combo-row__title">${escapeHtml(combo.title)}</${safeHeadingTag}>
      ${combo.status ? `<span class="meta-tag ${isSinger ? "meta-tag--gold" : "meta-tag--crimson"}">${escapeHtml(combo.status)}</span>` : ""}
    </div>
    ${summary ? `<p class="combo-row__summary">${escapeHtml(summary)}</p>` : ""}
    ${tagChipsHtml}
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
        ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
        ${icon("check", "btn-copy__icon btn-copy__icon--done")}
        <span>复制连招码</span>
      </button>`
          : `<button
        type="button"
        class="btn-copy${isSinger ? " btn-copy--gold" : ""}"
        disabled
        aria-disabled="true"
        aria-label="暂未录入连招码：${escapeAttr(combo.title)}"
      >
        ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
        ${icon("check", "btn-copy__icon btn-copy__icon--done")}
        <span>暂未录入</span>
      </button>`
      }
      <span class="copy-tip" role="status"></span>
    </span>
  </div>
</article>`;
}
