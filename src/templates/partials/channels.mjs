import { icon } from "../icons.mjs";
import { asArray, escapeAttr, escapeHtml, safeHref } from "../escape.mjs";

/**
 * Architectural 1px-hairline Creator Channels (Douyin & Bilibili) & WeChat Contact Row.
 * Zero neon brand blobs or nested rounded cards.
 */
export function renderChannelsBand(site) {
  const profile = site?.profile || {};
  const wechat = profile.wechat || "Zephyrus1122";
  const platforms = asArray(site?.platforms);
  const contactNote = profile.contactNote || "交流玩法、进群开荒或商务合作，点击一键复制微信。";

  const platformRows = platforms
    .map((p, idx) => {
      const iconName = p.id === "douyin" ? "douyin" : p.id === "bilibili" ? "bilibili" : "external";
      return `<a class="channel-row" data-sheen data-reveal style="--stagger:${Math.min(idx, 5)}" href="${escapeAttr(safeHref(p.url))}" target="_blank" rel="noopener noreferrer">
        <span class="channel-row__brand">
          ${icon(iconName, "channel-row__icon")}
          <span class="channel-row__name">${escapeHtml(p.name)}主页</span>
        </span>
        ${p.description ? `<span class="channel-row__desc">${escapeHtml(p.description)}</span>` : "<span></span>"}
        <span class="channel-row__cta">
          <span>直达主页</span>
          ${icon("arrowRight", "channel-row__arrow")}
        </span>
      </a>`;
    })
    .join("");

  return `<section class="stage-band" id="channels" aria-labelledby="channels-heading">
  <div class="container">
    <div class="band-head">
      <h2 class="band-title" id="channels-heading">关注频道与联系</h2>
      <p class="band-lead">图文分析与一键连招留在站内，完整实战录屏与开服实测直达老洛MMO 视频主页。</p>
    </div>
    <div class="channel-ledger" aria-label="视频平台主页">
      ${platformRows}
    </div>
    <div class="wechat-row" id="contact" data-sheen data-reveal style="--stagger:${Math.min(platforms.length, 5)}" aria-labelledby="contact-heading">
      <div class="wechat-row__copy">
        <h3 class="wechat-row__title" id="contact-heading">微信交流与合作</h3>
        <p class="wechat-row__desc">${escapeHtml(contactNote)}</p>
      </div>
      <div class="wechat-row__action">
        <span class="wechat-row__handle">
          ${icon("wechat", "wechat-row__icon")}
          <code class="wechat-row__id" id="home-wechat-id">${escapeHtml(wechat)}</code>
        </span>
        <span class="copy-control">
          <button
            type="button"
            class="btn-copy"
            data-copy-target="home-wechat-id"
            aria-label="复制微信号 ${escapeAttr(wechat)}"
          >
            ${icon("copy", "btn-copy__icon btn-copy__icon--default")}
            ${icon("check", "btn-copy__icon btn-copy__icon--done")}
            <span>复制微信号</span>
          </button>
          <span class="copy-tip" role="status"></span>
        </span>
      </div>
    </div>
  </div>
</section>`;
}
