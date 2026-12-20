import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";

function renderShowcaseMediaBlock(showcase, { headingTag = "h3", idPrefix = "showcase-video" } = {}) {
  const id = showcase.id || "showcase";
  const title = showcase.title || "官方实机演示";
  const meta = showcase.sequence || showcase.badge || showcase.label || "";
  const desc = showcase.caption || showcase.description || showcase.summary || "";
  const note = showcase.note || "";
  const poster = safeHref(showcase.poster || "");
  const webm = safeHref(showcase.webm || "");
  const mp4 = safeHref(showcase.mp4 || "");
  const width = Number(showcase.width) || 960;
  const height = Number(showcase.height) || 540;
  const videoId = `${idPrefix}-${escapeAttr(id)}`;

  const sources = [
    mp4 ? `<source src="${escapeAttr(mp4)}" type="video/mp4" />` : "",
    webm ? `<source src="${escapeAttr(webm)}" type="video/webm" />` : "",
  ]
    .filter(Boolean)
    .join("");

  return `<div class="cinema-plate__media">
    <video
      id="${videoId}"
      class="cinema-plate__video"
      data-autoplay-video
      width="${width}"
      height="${height}"
      poster="${escapeAttr(poster)}"
      preload="none"
      controls
      muted
      playsinline
      loop
      aria-label="${escapeAttr(title)} 无声演示视频"
    >
      ${sources}
    </video>
    <button
      type="button"
      class="video-toggle"
      data-video-toggle="${videoId}"
      data-playing="false"
      aria-label="播放演示：${escapeAttr(title)}"
    >
      ${icon("play", "video-toggle__icon video-toggle__icon--play")}
      ${icon("pause", "video-toggle__icon video-toggle__icon--pause")}
      <span class="video-toggle__text">播放演示</span>
    </button>
  </div>
  <div class="cinema-plate__bar">
    <div class="cinema-plate__head">
      <${headingTag} class="cinema-plate__title">${escapeHtml(title)}</${headingTag}>
      ${meta ? `<span class="meta-tag meta-tag--crimson">${escapeHtml(meta)}</span>` : ""}
    </div>
    ${desc ? `<p class="cinema-plate__desc">${escapeHtml(desc)}</p>` : ""}
    ${note ? `<p class="cinema-plate__note">${escapeHtml(note)}</p>` : ""}
  </div>`;
}

/**
 * Uncropped 16:9 widescreen cinema video plate with static WebP poster,
 * viewport-gated muted loop, crisp Play/Pause button (WCAG 2.2.2),
 * and dedicated bottom metadata bar.
 */
export function renderShowcasePlate(showcase, { headingTag = "h3", extraClass = "" } = {}) {
  if (!showcase) return "";
  const cls = extraClass ? `cinema-plate ${escapeAttr(extraClass)}` : "cinema-plate";
  return `<article class="${cls}" data-showcase-card data-brackets>
  ${renderShowcaseMediaBlock(showcase, { headingTag })}
</article>`;
}

/**
 * Full-width 16:9 cinema theater with top dual-clip switcher bar (`[data-clip-theater]`).
 * Strictly scoped to `mechanics.html` (homepage carries zero video theater markup/JS).
 */
export function renderClipTheater(showcases, { reveal = false } = {}) {
  const list = asArray(showcases).filter(Boolean);
  if (!list.length) return "";

  const tabsHtml = list
    .map((sc, idx) => {
      const selected = idx === 0;
      const seqLabel = sc.sequence || "实机片段";
      const title = sc.title || "官方实机演示";
      return `<button
        type="button"
        class="clip-tab"
        role="tab"
        id="clip-tab-${idx}"
        aria-controls="clip-panel-${idx}"
        aria-selected="${selected ? "true" : "false"}"
        tabindex="${selected ? "0" : "-1"}"
        data-clip-tab="${idx}"
      >
        <span class="clip-tab__title">${escapeHtml(title)}</span>
        <span class="clip-tab__meta">${escapeHtml(seqLabel)}</span>
      </button>`;
    })
    .join("");

  const panelsHtml = list
    .map((sc, idx) => {
      const selected = idx === 0;
      return `<div
        class="clip-panel"
        role="tabpanel"
        id="clip-panel-${idx}"
        aria-labelledby="clip-tab-${idx}"
        data-clip-panel="${idx}"${selected ? "" : " hidden"}
      >
        <article class="cinema-plate cinema-plate--theater" data-showcase-card data-brackets>
          ${renderShowcaseMediaBlock(sc, { headingTag: "h3", idPrefix: "theater-video" })}
        </article>
      </div>`;
    })
    .join("");

  return `<div class="clip-theater"${reveal ? " data-reveal" : ""} data-clip-theater aria-label="官方实机演示">
  <div class="clip-theater__bar" role="tablist" aria-label="切换实机演示片段">
    ${tabsHtml}
  </div>
  <div class="clip-theater__stage">
    ${panelsHtml}
  </div>
</div>`;
}

/**
 * Uncropped zoomable image plate for official keyart or War-Codex 2K reference screenshots.
 * Keeps zoom button in the dedicated bar BELOW the artwork (zero overlays on art).
 * Intentionally omits `loading="lazy"` so keyart and guide figures decode eagerly.
 */
export function renderFigurePlate({
  src,
  alt,
  title = "",
  meta = "",
  desc = "",
  caption = "",
  indexLabel = "",
  breakout = false,
  width,
  height,
  imageDimensions = null,
  variant = "cinema",
  extraClass = "",
}) {
  if (!src) return "";
  const safeSrc = safeHref(src);
  const measured = imageDimensions?.get?.(safeSrc) ?? imageDimensions?.[safeSrc];
  const resolvedWidth = Number(width) || Number(measured?.width) || 1280;
  const resolvedHeight = Number(height) || Number(measured?.height) || 720;
  const resolvedAlt = alt || caption || title || "实机截图";
  const resolvedCaption = caption || title || resolvedAlt;

  const zoomBtnHtml = `<button
      type="button"
      class="figure-zoom-btn"
      data-lightbox-src="${escapeAttr(safeSrc)}"
      data-lightbox-alt="${escapeAttr(resolvedAlt)}"
      data-lightbox-caption="${escapeAttr(resolvedCaption)}"
      aria-label="查看大图：${escapeAttr(resolvedCaption)}"
    >
      ${icon("zoom", "figure-zoom-btn__icon")}
      <span>查看大图</span>
    </button>`;

  if (variant === "article") {
    const classes = ["article-figure"];
    if (breakout) classes.push("article-figure--breakout");
    if (extraClass) classes.push(extraClass);
    return `<figure class="${escapeAttr(classes.join(" "))}" data-brackets>
  <div class="article-figure__frame">
    <img
      class="article-figure__img"
      src="${escapeAttr(safeSrc)}"
      alt="${escapeAttr(resolvedAlt)}"
      width="${resolvedWidth}"
      height="${resolvedHeight}"
      decoding="async"
    />
  </div>
  <figcaption class="article-figure__bar">
    ${indexLabel ? `<span class="article-figure__index tabular-nums">${escapeHtml(indexLabel)}</span>` : ""}
    ${caption ? `<span class="article-figure__caption">${escapeHtml(caption)}</span>` : '<span class="article-figure__caption"></span>'}
    ${zoomBtnHtml}
  </figcaption>
</figure>`;
  }

  return `<figure class="cinema-plate${extraClass ? ` ${escapeAttr(extraClass)}` : ""}" data-brackets>
  <div class="cinema-plate__media">
    <img
      class="cinema-plate__img"
      src="${escapeAttr(safeSrc)}"
      alt="${escapeAttr(resolvedAlt)}"
      width="${resolvedWidth}"
      height="${resolvedHeight}"
      decoding="async"
    />
  </div>
  <figcaption class="cinema-plate__bar cinema-plate__bar--figure">
    <div class="cinema-plate__bar-copy">
      ${title ? `<span class="cinema-plate__title">${escapeHtml(title)}</span>` : ""}
      ${meta ? `<span class="cinema-plate__meta">${escapeHtml(meta)}</span>` : ""}
    </div>
    ${zoomBtnHtml}
    ${desc ? `<p class="cinema-plate__desc">${escapeHtml(desc)}</p>` : ""}
  </figcaption>
</figure>`;
}
