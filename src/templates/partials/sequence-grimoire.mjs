import { asArray, escapeHtml } from "../escape.mjs";

const ROMAN_NUMERALS = ["IX", "VIII", "VII"];

const ROMAN_GLYPH_SVG = {
  IX: `<svg class="grimoire-glyph" data-parallax-roman viewBox="0 0 180 96" aria-hidden="true" focusable="false">
    <line pathLength="100" x1="28" y1="12" x2="28" y2="84"></line>
    <line pathLength="100" x1="16" y1="12" x2="40" y2="12"></line>
    <line pathLength="100" x1="16" y1="84" x2="40" y2="84"></line>
    <line pathLength="100" x1="74" y1="12" x2="144" y2="84"></line>
    <line pathLength="100" x1="144" y1="12" x2="74" y2="84"></line>
    <line pathLength="100" x1="62" y1="12" x2="88" y2="12"></line>
    <line pathLength="100" x1="130" y1="12" x2="156" y2="12"></line>
    <line pathLength="100" x1="62" y1="84" x2="88" y2="84"></line>
    <line pathLength="100" x1="130" y1="84" x2="156" y2="84"></line>
  </svg>`,
  VIII: `<svg class="grimoire-glyph" data-parallax-roman viewBox="0 0 240 96" aria-hidden="true" focusable="false">
    <polyline pathLength="100" points="18,12 52,84 86,12"></polyline>
    <line pathLength="100" x1="10" y1="12" x2="30" y2="12"></line>
    <line pathLength="100" x1="74" y1="12" x2="94" y2="12"></line>
    <line pathLength="100" x1="120" y1="12" x2="120" y2="84"></line>
    <line pathLength="100" x1="158" y1="12" x2="158" y2="84"></line>
    <line pathLength="100" x1="196" y1="12" x2="196" y2="84"></line>
    <line pathLength="100" x1="108" y1="12" x2="208" y2="12"></line>
    <line pathLength="100" x1="108" y1="84" x2="208" y2="84"></line>
  </svg>`,
  VII: `<svg class="grimoire-glyph" data-parallax-roman viewBox="0 0 200 96" aria-hidden="true" focusable="false">
    <polyline pathLength="100" points="18,12 52,84 86,12"></polyline>
    <line pathLength="100" x1="10" y1="12" x2="30" y2="12"></line>
    <line pathLength="100" x1="74" y1="12" x2="94" y2="12"></line>
    <line pathLength="100" x1="122" y1="12" x2="122" y2="84"></line>
    <line pathLength="100" x1="164" y1="12" x2="164" y2="84"></line>
    <line pathLength="100" x1="110" y1="12" x2="176" y2="12"></line>
    <line pathLength="100" x1="110" y1="84" x2="176" y2="84"></line>
  </svg>`,
};

/**
 * Interactive Sequence IX -> VIII -> VII Frameless Architectural Stage.
 * Uses WAI-ARIA tabs with sliding crimson laser underline (`[data-tab-slider]`),
 * roving tabindex, and `hidden="until-found"` for Ctrl+F discoverability.
 */
export function renderSequenceGrimoire(sequences) {
  const seqList = asArray(sequences);
  if (!seqList.length) return "";

  const tabsHtml = seqList
    .map((seq, idx) => {
      const selected = idx === 0;
      const roman = ROMAN_NUMERALS[idx] || String(9 - idx);
      const tabId = `grimoire-tab-${idx}`;
      const panelId = `grimoire-panel-${idx}`;
      const seqLabel = seq.sequence || `序列 ${9 - idx}`;
      const weapon = seq.weapon ? ` · ${seq.weapon}` : "";

      return `<button
        type="button"
        class="grimoire-tab"
        role="tab"
        id="${tabId}"
        aria-controls="${panelId}"
        aria-selected="${selected ? "true" : "false"}"
        tabindex="${selected ? "0" : "-1"}"
        data-sequence-tab="${idx}"
      >
        <span class="grimoire-tab__roman" aria-hidden="true">${escapeHtml(roman)}</span>
        <span class="grimoire-tab__info">
          <span class="grimoire-tab__seq">${escapeHtml(seqLabel)}${escapeHtml(weapon)}</span>
          <span class="grimoire-tab__name">${escapeHtml(seq.name || "")}</span>
        </span>
      </button>`;
    })
    .join("");

  const panelsHtml = seqList
    .map((seq, idx) => {
      const selected = idx === 0;
      const roman = ROMAN_NUMERALS[idx] || String(9 - idx);
      const glyphSvg = ROMAN_GLYPH_SVG[roman] || "";
      const tabId = `grimoire-tab-${idx}`;
      const panelId = `grimoire-panel-${idx}`;
      const hiddenAttr = selected ? "" : ' hidden="until-found"';
      const skills = asArray(seq.skills);
      const motto = seq.motto ? `「${seq.motto.replace(/^[「“"]|[」”"]$/g, "")}」` : "";

      const skillsHtml = skills
        .map((sk, idx) => {
          const skName = typeof sk === "string" ? sk : sk.name || "";
          const skDesc = typeof sk === "string" ? "" : sk.description || sk.desc || "";
          return `<div class="grimoire-skill" data-sheen style="--skill-i:${idx}">
            <dt class="grimoire-skill__name">${escapeHtml(skName)}</dt>
            ${skDesc ? `<dd class="grimoire-skill__desc">${escapeHtml(skDesc)}</dd>` : ""}
          </div>`;
        })
        .join("");

      return `<section
        class="grimoire-panel"
        role="tabpanel"
        id="${panelId}"
        aria-labelledby="${tabId}"
        data-sequence-panel="${idx}"${hiddenAttr}
      >
        <div class="grimoire-layout">
          <div class="grimoire-profile">
            ${glyphSvg}
            <h3 class="grimoire-name" data-cipher>${escapeHtml(seq.name || "")}</h3>
            <div class="grimoire-meta">
              <span class="meta-tag meta-tag--crimson">
                <span class="meta-dot" aria-hidden="true"></span>
                <span>${escapeHtml(seq.sequence || "")}</span>
              </span>
              ${seq.weapon ? `<span class="meta-tag">武装 · ${escapeHtml(seq.weapon)}</span>` : ""}
            </div>
            ${motto ? `<blockquote class="grimoire-motto">${escapeHtml(motto)}</blockquote>` : ""}
            ${seq.summary ? `<p class="grimoire-summary">${escapeHtml(seq.summary)}</p>` : ""}
            ${seq.note ? `<p class="grimoire-rule">${escapeHtml(seq.note)}</p>` : ""}
          </div>
          <div class="grimoire-skills-wrap">
            <p class="grimoire-skills-label">官方已公开核心技能</p>
            ${skillsHtml ? `<dl class="grimoire-skills">${skillsHtml}</dl>` : ""}
          </div>
        </div>
      </section>`;
    })
    .join("");

  return `<div class="grimoire-stage" data-sequence-stage data-reveal>
  <div class="grimoire-track" role="tablist" aria-label="魔女途径序列晋升典籍">
    <span class="grimoire-track__slider" data-tab-slider aria-hidden="true"></span>
    ${tabsHtml}
  </div>
  <div class="grimoire-panels">
    ${panelsHtml}
  </div>
</div>`;
}
