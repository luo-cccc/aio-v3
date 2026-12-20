import { escapeAttr, escapeHtml, safeHref } from "../escape.mjs";

/**
 * Obsidian hairline-silver creator signature plaque anchored in the Hero stage.
 * Renders crisp original monochrome ink laoluo-avatar.jpg (72x72 Desktop / 56x56 Mobile)
 * with subtle damped 3D tilt (<= ±4°) and etched silver corner brackets.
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
      width="72"
      height="72"
      decoding="async"
    />
  </div>
  <div class="creator-sigil__info">
    <p class="creator-sigil__name">${escapeHtml(name)}</p>
    <p class="creator-sigil__season">${escapeHtml(season)}</p>
    <p class="creator-sigil__specialty">${escapeHtml(specialty)}</p>
  </div>
</aside>`;
}
