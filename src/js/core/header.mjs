import {
  DRAWER_TOGGLE_EVENT,
  clamp01,
  dispatchDrawerToggle,
  isReducedMotion,
  onMediaChange,
  queryMedia,
} from "./dom.mjs";

export function initHeaderScroll() {
  const header = document.getElementById("site-header");
  const progress = document.querySelector(".scroll-progress");
  if (!header && !progress) return () => {};
  const native = typeof CSS?.supports === "function" && CSS.supports("animation-timeline", "scroll(root)");
  let ticking = false;
  const sync = () => {
    ticking = false;
    const y = window.scrollY || 0;
    if (header) header.classList.toggle("is-scrolled", y > 24);
    if (progress) {
      if (!native || isReducedMotion()) {
        const vh = Math.max(1, window.innerHeight || 1);
        const max = Math.max(1, (document.documentElement?.scrollHeight || vh) - vh);
        progress.style.setProperty("--scroll-progress", clamp01(y / max).toFixed(4));
      } else if (progress.style?.getPropertyValue?.("--scroll-progress")) {
        progress.style.removeProperty("--scroll-progress");
      }
    }
  };
  const req = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(sync);
    }
  };
  if (typeof requestAnimationFrame === "function") req();
  else sync();
  window.addEventListener("scroll", req, { passive: true });
  window.addEventListener("resize", req, { passive: true });
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), req);
  return () => {
    window.removeEventListener("scroll", req);
    window.removeEventListener("resize", req);
    offR();
  };
}

export function initMobileDrawer() {
  const toggle = document.querySelector("[data-menu-toggle]");
  const drawer = document.getElementById("mobile-nav-drawer");
  if (!toggle || !drawer) return null;
  const main = document.getElementById("main-content");
  const footer = document.getElementById("site-footer");
  let openState = toggle.getAttribute("aria-expanded") === "true" && !drawer.hidden;

  const setOpen = (next, { restoreFocus = false, silent = false } = {}) => {
    const open = Boolean(next);
    const changed = open !== openState;
    openState = open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "收起导航菜单" : "展开导航菜单");
    drawer.hidden = !open;
    if (main) main.inert = open;
    if (footer) footer.inert = open;
    if (open) drawer.querySelector("a, button")?.focus?.();
    else if (restoreFocus) toggle.focus?.();
    if (changed && !silent) dispatchDrawerToggle({ open, source: "mobile-nav" });
  };

  const onToggle = () => setOpen(!openState);
  const onDrawerClick = (e) => e.target?.closest?.("a") && setOpen(false);
  const onDocClick = (e) => {
    if (openState && e.target && !drawer.contains?.(e.target) && !toggle.contains?.(e.target)) setOpen(false);
  };
  const onKey = (e) => {
    if (e.key === "Escape" && openState) {
      e.preventDefault?.();
      setOpen(false, { restoreFocus: true });
    }
  };
  const onResize = () => window.innerWidth > 860 && openState && setOpen(false);
  const onExternal = (e) => {
    const d = e?.detail;
    if (d && d.source !== "mobile-nav" && d.open && openState) setOpen(false, { restoreFocus: false });
  };

  toggle.addEventListener("click", onToggle);
  drawer.addEventListener("click", onDrawerClick);
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener(DRAWER_TOGGLE_EVENT, onExternal);

  return {
    isOpen: () => openState,
    setOpen,
    destroy() {
      toggle.removeEventListener("click", onToggle);
      drawer.removeEventListener("click", onDrawerClick);
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener(DRAWER_TOGGLE_EVENT, onExternal);
    },
  };
}
