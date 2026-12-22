/**
 * Crisp 1.5px Linear Monochrome Gothic SVG Icon System (zero external dependencies).
 * Every icon carries `.ui-icon` and inherits `currentColor` cleanly.
 */

const ICON_PATHS = {
  mirrorPrism: `
    <polygon points="12 2.5 19 12 12 21.5 5 12"></polygon>
    <polygon points="12 7.5 15.25 12 12 16.5 8.75 12"></polygon>
    <line x1="12" y1="2.5" x2="12" y2="7.5"></line>
    <line x1="12" y1="16.5" x2="12" y2="21.5"></line>
  `,
  sunMark: `
    <circle cx="12" cy="12" r="4"></circle>
    <line x1="12" y1="2.5" x2="12" y2="5.5"></line>
    <line x1="12" y1="18.5" x2="12" y2="21.5"></line>
    <line x1="2.5" y1="12" x2="5.5" y2="12"></line>
    <line x1="18.5" y1="12" x2="21.5" y2="12"></line>
    <line x1="5.3" y1="5.3" x2="7.4" y2="7.4"></line>
    <line x1="16.6" y1="16.6" x2="18.7" y2="18.7"></line>
    <line x1="18.7" y1="5.3" x2="16.6" y2="7.4"></line>
    <line x1="7.4" y1="16.6" x2="5.3" y2="18.7"></line>
  `,
  swords: `
    <polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"></polyline>
    <line x1="13" y1="19" x2="19" y2="13"></line>
    <line x1="16" y1="16" x2="20" y2="20"></line>
    <polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"></polyline>
    <line x1="5" y1="14" x2="9" y2="18"></line>
    <line x1="7" y1="17" x2="4" y2="20"></line>
  `,
  compass: `
    <circle cx="12" cy="12" r="9"></circle>
    <polygon points="15.8 8.2 13.8 13.8 8.2 15.8 10.2 10.2"></polygon>
  `,
  code: `
    <polyline points="8 6 2.5 12 8 18"></polyline>
    <polyline points="16 6 21.5 12 16 18"></polyline>
    <line x1="14" y1="4.5" x2="10" y2="19.5"></line>
  `,
  signal: `
    <circle cx="12" cy="12" r="2"></circle>
    <path d="M8.5 8.5a5 5 0 0 0 0 7"></path>
    <path d="M15.5 8.5a5 5 0 0 1 0 7"></path>
    <path d="M5.5 5.5a9.2 9.2 0 0 0 0 13"></path>
    <path d="M18.5 5.5a9.2 9.2 0 0 1 0 13"></path>
  `,
  spark: `
    <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"></path>
  `,
  douyin: `
    <path d="M14.5 3.5v11.2a3.8 3.8 0 1 1-3.1-3.7"></path>
    <path d="M14.5 3.5a5.5 5.5 0 0 0 5 4.2"></path>
  `,
  bilibili: `
    <rect x="3" y="6.5" width="18" height="12.5" rx="2.5"></rect>
    <line x1="8" y1="3.5" x2="10.5" y2="6.5"></line>
    <line x1="16" y1="3.5" x2="13.5" y2="6.5"></line>
    <line x1="8.5" y1="11.5" x2="8.5" y2="14"></line>
    <line x1="15.5" y1="11.5" x2="15.5" y2="14"></line>
  `,
  wechat: `
    <path d="M9.5 15c-3.3 0-6-2.1-6-4.8s2.7-4.7 6-4.7 6 2.1 6 4.7c0 .8-.2 1.5-.6 2.2l.8 2-2.2-.8c-1.2.4-2.6.6-4 .6z"></path>
    <path d="M15.2 10.8c2.9 0 5.3 1.8 5.3 4.1 0 1-.4 1.9-1.2 2.6l.7 1.7-2-.7c-.9.3-1.8.4-2.8.4-2.8 0-5.1-1.7-5.3-3.9"></path>
    <line x1="7.5" y1="9.5" x2="7.51" y2="9.5"></line>
    <line x1="11" y1="9.5" x2="11.01" y2="9.5"></line>
  `,
  copy: `
    <rect x="9" y="9" width="11" height="11" rx="2"></rect>
    <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5V4.5A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"></path>
  `,
  check: `
    <polyline points="5 12.5 9.5 17 19 7.5"></polyline>
  `,
  arrowRight: `
    <line x1="4.5" y1="12" x2="19" y2="12"></line>
    <polyline points="13.5 6.5 19 12 13.5 17.5"></polyline>
  `,
  external: `
    <path d="M15 4h5v5"></path>
    <line x1="10" y1="14" x2="20" y2="4"></line>
    <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"></path>
  `,
  menu: `
    <line x1="4" y1="6.5" x2="20" y2="6.5"></line>
    <line x1="4" y1="12" x2="20" y2="12"></line>
    <line x1="4" y1="17.5" x2="20" y2="17.5"></line>
  `,
  close: `
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  `,
  play: `
    <polygon points="7 4.5 19 12 7 19.5"></polygon>
  `,
  pause: `
    <rect x="6.5" y="4.5" width="3.5" height="15" rx="1"></rect>
    <rect x="14" y="4.5" width="3.5" height="15" rx="1"></rect>
  `,
  zoom: `
    <circle cx="11" cy="11" r="6.5"></circle>
    <line x1="20" y1="20" x2="15.6" y2="15.6"></line>
    <line x1="11" y1="8.2" x2="11" y2="13.8"></line>
    <line x1="8.2" y1="11" x2="13.8" y2="11"></line>
  `,
  list: `
    <line x1="8" y1="6.5" x2="20" y2="6.5"></line>
    <line x1="8" y1="12" x2="20" y2="12"></line>
    <line x1="8" y1="17.5" x2="20" y2="17.5"></line>
    <line x1="4" y1="6.5" x2="4.01" y2="6.5"></line>
    <line x1="4" y1="12" x2="4.01" y2="12"></line>
    <line x1="4" y1="17.5" x2="4.01" y2="17.5"></line>
  `,
  chevronDown: `
    <polyline points="6 9 12 15 18 9"></polyline>
  `,
  search: `
    <circle cx="11" cy="11" r="6.5"></circle>
    <line x1="20" y1="20" x2="15.6" y2="15.6"></line>
  `,
  book: `
    <path d="M5 4.5A2 2 0 0 1 7 2.5h12v19H7a2 2 0 0 1-2-2z"></path>
    <polyline points="14.5 2.5 14.5 10 12.25 8.5 10 10 10 2.5"></polyline>
    <line x1="8.5" y1="15.5" x2="15.5" y2="15.5"></line>
  `,
  alert: `
    <circle cx="12" cy="12" r="9"></circle>
    <line x1="12" y1="8" x2="12" y2="12.5"></line>
    <line x1="12" y1="16" x2="12.01" y2="16"></line>
  `,
  sliders: `
    <line x1="4" y1="6" x2="20" y2="6"></line>
    <line x1="4" y1="12" x2="20" y2="12"></line>
    <line x1="4" y1="18" x2="20" y2="18"></line>
    <circle cx="9" cy="6" r="2"></circle>
    <circle cx="15" cy="12" r="2"></circle>
    <circle cx="10" cy="18" r="2"></circle>
  `,
  shield: `
    <path d="M12 3l8 3.5v5.5c0 4.8-3.4 8-8 9.5-4.6-1.5-8-4.7-8-9.5V6.5L12 3z"></path>
  `,
  swap: `
    <polyline points="17 3 21 7 17 11"></polyline>
    <line x1="3" y1="7" x2="21" y2="7"></line>
    <polyline points="7 21 3 17 7 13"></polyline>
    <line x1="21" y1="17" x2="3" y2="17"></line>
  `,
  share: `
    <circle cx="18" cy="5" r="2.5"></circle>
    <circle cx="6" cy="12" r="2.5"></circle>
    <circle cx="18" cy="19" r="2.5"></circle>
    <line x1="8.2" y1="10.8" x2="15.8" y2="6.2"></line>
    <line x1="8.2" y1="13.2" x2="15.8" y2="17.8"></line>
  `,
  rotateCcw: `
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path>
    <polyline points="3 3 3 8 8 8"></polyline>
  `,
  arrowUp: `
    <line x1="12" y1="19.5" x2="12" y2="5"></line>
    <polyline points="6.5 10.5 12 5 17.5 10.5"></polyline>
  `,
  target: `
    <circle cx="12" cy="12" r="8.5"></circle>
    <circle cx="12" cy="12" r="4"></circle>
    <line x1="12" y1="2" x2="12" y2="5"></line>
    <line x1="12" y1="19" x2="12" y2="22"></line>
    <line x1="2" y1="12" x2="5" y2="12"></line>
    <line x1="19" y1="12" x2="22" y2="12"></line>
  `,
  scan: `
    <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8"></path>
    <path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8"></path>
    <path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16"></path>
    <path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"></path>
    <line x1="6" y1="12" x2="18" y2="12"></line>
  `,
  spectatorEye: `
    <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5-9.5-6.5-9.5-6.5z"></path>
    <circle cx="12" cy="12" r="3.2"></circle>
    <line x1="12" y1="12" x2="12.01" y2="12"></line>
  `,
  seerCard: `
    <rect x="5" y="2.5" width="14" height="19" rx="1.75"></rect>
    <polygon points="12 7.5 13.3 10.7 16.5 12 13.3 13.3 12 16.5 10.7 13.3 7.5 12 10.7 10.7"></polygon>
  `,
};

function getIconBody(name) {
  return (ICON_PATHS[name] ?? ICON_PATHS.mirrorPrism)
    .replace(/>\s+</g, "><")
    .replace(/><\/(?:line|path|circle|rect|polygon|polyline)>/g, "/>")
    .trim();
}

export function icon(name, className = "", attrs = "") {
  const body = getIconBody(name);
  const clsList = className
    ? className.split(/\s+/).includes("ui-icon")
      ? className
      : `ui-icon ${className}`
    : "ui-icon";
  const extra = attrs ? ` ${attrs}` : "";
  return `<svg class="${clsList}" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${extra}>${body}</svg>`;
}

export function iconUse(name, className = "") {
  const clsList = className
    ? className.split(/\s+/).includes("ui-icon")
      ? className
      : `ui-icon ${className}`
    : "ui-icon";
  return `<svg class="${clsList}" width="18" height="18" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
}

export function renderIconSprite(names = []) {
  const symbols = names
    .filter((name) => Boolean(ICON_PATHS[name]))
    .map((name) => `<symbol id="ic-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${getIconBody(name)}</symbol>`)
    .join("");
  return symbols ? `<svg class="sr-only" aria-hidden="true" focusable="false">${symbols}</svg>` : "";
}
