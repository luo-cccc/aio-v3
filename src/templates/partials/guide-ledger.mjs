import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";

/**
 * Architectural hairline guide ledger rows with filterable `data-tags` support.
 * Zero Eyebrow (title strictly first), zero hover row right-shift.
 */
export function renderGuideLedger(guides, { theme = "demoness", graph = null } = {}) {
  const list = asArray(guides);
  if (!list.length) return "";

  const isSinger = theme === "singer";

  const rows = list
    .map((guide, idx) => {
      const tags = asArray(guide.tags);
      const tagData = tags.join(",");
      const tagChips = tags.map((t) => `<li class="tag-chip">${escapeHtml(t)}</li>`).join("");
      const linkedCombos = graph?.combosByGuideId?.get(guide.id) || [];
      const firstComboId = linkedCombos[0]?.id || asArray(guide.comboIds)[0];
      const comboLink = firstComboId
        ? `<a class="${isSinger ? "btn-gold--outline btn-gold--sm" : "btn-outline btn-outline--sm"}" href="combos.html#combo-${escapeAttr(firstComboId)}">
            ${icon("code", "btn-icon")}
            <span>对应连招码</span>
          </a>`
        : "";
      const isHighlighted = guide.status === "最新发布" || guide.featured;
      const statusCls = isSinger
        ? "meta-tag meta-tag--gold"
        : isHighlighted
          ? "meta-tag meta-tag--crimson"
          : "meta-tag";

      const readBtnHtml = isSinger
        ? `<a class="btn-gold btn-gold--sm" href="${escapeAttr(safeHref(guide.url))}">
            <span>看攻略</span>
            ${icon("arrowRight", "btn-icon")}
          </a>`
        : `<a class="btn-primary btn-primary--sm" href="${escapeAttr(safeHref(guide.url))}">
            <span>看攻略</span>
            ${icon("arrowRight", "btn-icon")}
          </a>`;

      const readingMinText =
        Number.isFinite(guide.readingMinutes) && guide.readingMinutes > 0
          ? `约 ${guide.readingMinutes} 分钟阅读`
          : "";

      return `<article class="guide-row" id="guide-${escapeAttr(guide.id)}" data-filter-item data-guide-item data-tags="${escapeAttr(tagData)}" data-sheen style="--stagger:${Math.min(idx, 5)}">
        <div class="guide-row__main">
          <h3 class="guide-row__title">
            <a class="guide-row__link" href="${escapeAttr(safeHref(guide.url))}">${escapeHtml(guide.title)}</a>
          </h3>
          <div class="guide-row__meta">
            ${guide.status ? `<span class="${statusCls}">${escapeHtml(guide.status)}</span>` : ""}
            ${guide.playstyle ? `<span class="guide-row__pill">${escapeHtml(guide.playstyle)}</span>` : ""}
            ${guide.updated ? `<span class="guide-row__date">${escapeHtml(guide.updated)}</span>` : ""}
            ${readingMinText ? `<span class="guide-row__readtime tabular-nums">${escapeHtml(readingMinText)}</span>` : ""}
          </div>
          ${guide.verdict || guide.summary ? `<p class="guide-row__summary">${escapeHtml(guide.verdict || guide.summary)}</p>` : ""}
          ${tagChips ? `<ul class="tag-list" role="list" aria-label="内容标签">${tagChips}</ul>` : ""}
        </div>
        <div class="guide-row__actions">
          ${comboLink}
          ${readBtnHtml}
        </div>
      </article>`;
    })
    .join("");

  return `<div class="guide-ledger" data-guide-list>${rows}</div>`;
}
