import {
  clamp,
  clamp01,
  isFinePointer,
  isReducedMotion,
  onMediaChange,
  queryMedia,
} from "../core/dom.mjs";

export function createDamped2D(el, write, { lerp = 0.14, eps = 0.002, isEligible } = {}) {
  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let rafId = 0;

  const reset = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    tx = 0;
    ty = 0;
    cx = 0;
    cy = 0;
    write(0, 0);
  };

  const tick = () => {
    rafId = 0;
    if (isEligible && !isEligible()) return reset();
    cx += (tx - cx) * lerp;
    cy += (ty - cy) * lerp;
    if (Math.abs(tx - cx) < eps && Math.abs(ty - cy) < eps) {
      cx = tx;
      cy = ty;
      write(cx, cy);
      return;
    }
    write(cx, cy);
    rafId = requestAnimationFrame(tick);
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  return {
    setTarget(x, y) {
      tx = x;
      ty = y;
      schedule();
    },
    springBack() {
      tx = 0;
      ty = 0;
      if (isEligible && !isEligible()) return reset();
      if (Math.abs(cx) >= eps || Math.abs(cy) >= eps) schedule();
      else reset();
    },
    reset,
    el,
  };
}

export function initHeroScrollParallax(selector = "[data-scroll-hero], .article-cinema-hero") {
  const heroEl = document.querySelector(selector);
  if (!heroEl) return () => {};

  let ticking = false;
  let heroRange = 0;
  let lastHeroP = "";

  const measure = () => {
    const vh = Math.max(1, window.innerHeight || 1);
    heroRange = Math.max(1, (heroEl.offsetHeight || vh) * 0.9);
  };

  const sync = () => {
    ticking = false;
    if (heroRange <= 0) measure();
    const val = (isReducedMotion() ? 0 : clamp01((window.scrollY || 0) / heroRange)).toFixed(4);
    if (val !== lastHeroP) {
      heroEl.style.setProperty("--hero-p", val);
      lastHeroP = val;
    }
  };

  const requestSync = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(sync);
  };

  const onResize = () => {
    measure();
    requestSync();
  };

  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
  if (ro) {
    ro.observe(heroEl);
  } else {
    measure();
    sync();
    window.addEventListener("resize", onResize, { passive: true });
  }
  window.addEventListener("scroll", requestSync, { passive: true });
  const offReduced = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), requestSync);

  return () => {
    window.removeEventListener("scroll", requestSync);
    if (ro) ro.disconnect();
    else window.removeEventListener("resize", onResize);
    offReduced();
  };
}

export function initSurfaceSheen() {
  if (!document.querySelector("[data-sheen]")) return () => {};

  let rafId = 0;
  let pending = null;
  let px = 0;
  let py = 0;

  const cancel = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    pending = null;
  };

  const flush = () => {
    rafId = 0;
    const t = pending;
    pending = null;
    if (!t || !t.isConnected || !isFinePointer() || isReducedMotion()) return;
    const r = t.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    t.style.setProperty("--mx", `${clamp(px - r.left, 0, r.width).toFixed(1)}px`);
    t.style.setProperty("--my", `${clamp(py - r.top, 0, r.height).toFixed(1)}px`);
  };

  const onMove = (e) => {
    if (!isFinePointer() || isReducedMotion() || e.pointerType === "touch") return;
    const t = e.target?.closest?.("[data-sheen]");
    if (!t) return;
    pending = t;
    px = e.clientX;
    py = e.clientY;
    if (!rafId) rafId = requestAnimationFrame(flush);
  };

  const onStop = () => {
    if (document.hidden || isReducedMotion() || !isFinePointer()) cancel();
  };

  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("visibilitychange", onStop);
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), onStop);
  const offF = onMediaChange(queryMedia("(pointer: fine)"), onStop);

  return () => {
    cancel();
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("visibilitychange", onStop);
    offR();
    offF();
  };
}
