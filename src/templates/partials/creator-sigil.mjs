import { escapeAttr, escapeHtml, safeHref } from "../escape.mjs";

/**
 * Obsidian hairline-silver creator signature plaque anchored in the Hero stage.
 * Renders crisp 88x88 laoluo-avatar.jpg without bulky white mat or duplicate WeChat bar.
 */
export function renderCreatorSigil(profile, activeClass) {
  const avatarSrc = safeHref(profile?.avatar || "assets/laoluo-avatar.jpg");
  const name = profile?.name || "老洛MMO";
  const specialty = profile?.specialty || "魔女 / 刺客途径 GVG / PVE 实战攻略";
  const season = activeClass?.season || "S2 赛季「渎神者」";

  return `<aside class="creator-sigil" data-sheen data-brackets data-tilt aria-label="创作者档案">
  <div class="creator-sigil__portrait">
    <img
      class="creator-sigil__img"
      src="${escapeAttr(avatarSrc)}"
      alt="${escapeAttr(name)} 黑白手绘头像"
      width="88"
      height="88"
      decoding="async"
      fetchpriority="high"
    />
  </div>
  <div class="creator-sigil__info">
    <p class="creator-sigil__name">${escapeHtml(name)}<span class="creator-sigil__role"> · 实战主理</span></p>
    <p class="creator-sigil__season">${escapeHtml(season)}</p>
    <p class="creator-sigil__specialty">${escapeHtml(specialty)}</p>
  </div>
</aside>`;
}
