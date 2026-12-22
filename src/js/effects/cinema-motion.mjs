import {
  clamp,
  clamp01,
  isFinePointer,
  isHoverFine,
  isReducedMotion,
  onMediaChange,
  queryMedia,
} from "../core/dom.mjs";
import { initHeroMouseParallax } from "./mouse-parallax.mjs";
import { createDamped2D, initHeroScrollParallax, initSurfaceSheen } from "./scroll-sheen.mjs";

export { initHeroMouseParallax, initHeroScrollParallax, initSurfaceSheen };

export function initApertureParallax({ enableRoman = false } = {}) {
  const apertures = Array.from(document.querySelectorAll("[data-scroll-aperture]"));
  const romans = enableRoman ? Array.from(document.querySelectorAll("[data-parallax-roman]")) : [];
  if (!apertures.length && !romans.length) return () => {};

  let ticking = false;
  const apCache = new WeakMap();
  const rmCache = new WeakMap();
  const setProp = (cache, el, prop, val) => {
    const f = val.toFixed(4);
    if (cache.get(el) === f) return;
    el.style.setProperty(prop, f);
    cache.set(el, f);
  };

  const sync = () => {
    ticking = false;
    const reduced = isReducedMotion();
    const vh = Math.max(1, window.innerHeight || 1);
    const tops = !reduced && apertures.length ? apertures.map((e) => e.getBoundingClientRect().top) : null;
    const rects = !reduced && romans.length ? romans.map((e) => e.getBoundingClientRect()) : null;

    for (let i = 0; i < apertures.length; i += 1) {
      setProp(apCache, apertures[i], "--aperture-p", reduced ? 1 : clamp01((vh - tops[i]) / Math.max(1, vh * 0.78)));
    }
    for (let i = 0; i < romans.length; i += 1) {
      if (reduced) setProp(rmCache, romans[i], "--parallax-p", 0);
      else if (rects[i].height > 0) {
        const half = Math.max(1, vh * 0.5);
        setProp(rmCache, romans[i], "--parallax-p", clamp((rects[i].top + rects[i].height * 0.5 - half) / half, -1, 1));
      }
    }
  };

  const requestSync = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(sync);
  };

  sync();
  window.addEventListener("scroll", requestSync, { passive: true });
  window.addEventListener("resize", requestSync, { passive: true });
  window.addEventListener("sequence:changed", requestSync);
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), requestSync);

  return () => {
    window.removeEventListener("scroll", requestSync);
    window.removeEventListener("resize", requestSync);
    window.removeEventListener("sequence:changed", requestSync);
    offR();
  };
}

export function initSurfaceTilt({ maxDeg = 4 } = {}) {
  const targets = Array.from(document.querySelectorAll("[data-tilt]"));
  if (!targets.length) return () => {};

  const MAX_DEG = clamp(Number(maxDeg) || 4, 0, 4);
  const eligible = () => isHoverFine() && !isReducedMotion() && !document.hidden;
  const resetters = [];
  const cleanups = [];

  for (const el of targets) {
    let left = 0;
    let docTop = 0;
    let w = 1;
    let h = 1;
    let lastRx = "";
    let lastRy = "";
    let measured = false;

    const measure = () => {
      const r = el.getBoundingClientRect();
      left = r.left;
      docTop = r.top + (window.scrollY || 0);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      measured = true;
    };

    const ctrl = createDamped2D(
      el,
      (rx, ry) => {
        const fx = rx === 0 ? "0deg" : `${clamp(rx, -MAX_DEG, MAX_DEG).toFixed(2)}deg`;
        const fy = ry === 0 ? "0deg" : `${clamp(ry, -MAX_DEG, MAX_DEG).toFixed(2)}deg`;
        if (fx !== lastRx) {
          el.style.setProperty("--rx", fx);
          lastRx = fx;
        }
        if (fy !== lastRy) {
          el.style.setProperty("--ry", fy);
          lastRy = fy;
        }
      },
      { lerp: 0.14, eps: 0.02, isEligible: eligible },
    );

    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el);
    else window.addEventListener("resize", measure, { passive: true });

    const onEnter = (e) => {
      if (eligible() && e.pointerType !== "touch") measure();
    };
    const onMove = (e) => {
      if (!eligible() || e.pointerType === "touch") return;
      if (!measured) measure();
      const nx = clamp(((e.clientX - left) / w - 0.5) * 2, -1, 1);
      const ny = clamp(((e.clientY + (window.scrollY || 0) - docTop) / h - 0.5) * 2, -1, 1);
      ctrl.setTarget(-ny * MAX_DEG, nx * MAX_DEG);
    };

    el.addEventListener("pointerenter", onEnter, { passive: true });
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", ctrl.springBack, { passive: true });
    el.addEventListener("pointercancel", ctrl.springBack, { passive: true });
    resetters.push(ctrl.reset);
    cleanups.push(() => {
      ctrl.reset();
      ro?.disconnect();
      if (!ro) window.removeEventListener("resize", measure);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", ctrl.springBack);
      el.removeEventListener("pointercancel", ctrl.springBack);
    });
  }

  const onCap = () => {
    if (!eligible()) for (const r of resetters) r();
  };
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), onCap);
  const offH = onMediaChange(queryMedia("(hover: hover) and (pointer: fine)"), onCap);
  document.addEventListener("visibilitychange", onCap);

  return () => {
    for (const fn of cleanups) fn();
    offR();
    offH();
    document.removeEventListener("visibilitychange", onCap);
  };
}

export function initMagneticCta({ maxX = 4, maxY = 4 } = {}) {
  const targets = Array.from(document.querySelectorAll("[data-magnetic]"));
  if (!targets.length) return () => {};

  const MAX_X = clamp(Number(maxX) || 4, 0, 4);
  const MAX_Y = clamp(Number(maxY) || 4, 0, 4);
  const eligible = () => isFinePointer() && !isReducedMotion() && !document.hidden;
  const resetters = [];
  const cleanups = [];

  for (const el of targets) {
    const ctrl = createDamped2D(
      el,
      (x, y) => {
        const cx = clamp(x, -MAX_X, MAX_X);
        const cy = clamp(y, -MAX_Y, MAX_Y);
        el.style.setProperty("--mag-x", cx === 0 ? "0px" : `${cx.toFixed(2)}px`);
        el.style.setProperty("--mag-y", cy === 0 ? "0px" : `${cy.toFixed(2)}px`);
      },
      { lerp: 0.18, eps: 0.05, isEligible: eligible },
    );

    const onMove = (e) => {
      if (!eligible() || e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      ctrl.setTarget(
        clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1) * MAX_X,
        clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1) * MAX_Y,
      );
    };

    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", ctrl.springBack, { passive: true });
    el.addEventListener("pointercancel", ctrl.springBack, { passive: true });
    resetters.push(ctrl.reset);
    cleanups.push(() => {
      ctrl.reset();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", ctrl.springBack);
      el.removeEventListener("pointercancel", ctrl.springBack);
    });
  }

  const onCap = () => {
    if (!eligible()) for (const r of resetters) r();
  };
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), onCap);
  const offF = onMediaChange(queryMedia("(pointer: fine)"), onCap);
  document.addEventListener("visibilitychange", onCap);

  return () => {
    for (const fn of cleanups) fn();
    offR();
    offF();
    document.removeEventListener("visibilitychange", onCap);
  };
}

export function initCursorHalo() {
  if (!isHoverFine() || isReducedMotion() || document.querySelector(".cursor-halo")) return () => {};

  const halo = document.createElement("div");
  halo.className = "cursor-halo";
  halo.setAttribute("aria-hidden", "true");
  halo.style.transform = "translate3d(-100px, -100px, 0)";
  document.body.append(halo);

  const INTERACTIVE = 'a, button, [role="tab"], [data-magnetic], .curtain-panel';
  let hasPtr = false;
  let tx = -100;
  let ty = -100;
  let cx = -100;
  let cy = -100;
  let rafId = 0;

  const eligible = () => isHoverFine() && !isReducedMotion() && !document.hidden;
  const hide = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    halo.classList.remove("is-visible", "is-hovering", "is-pressed");
    hasPtr = false;
  };

  const tick = () => {
    rafId = 0;
    if (!eligible() || !hasPtr) return hide();
    cx += (tx - cx) * 0.24;
    cy += (ty - cy) * 0.24;
    const settled = Math.abs(tx - cx) < 0.2 && Math.abs(ty - cy) < 0.2;
    if (settled) {
      cx = tx;
      cy = ty;
    }
    halo.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
    if (!settled) rafId = requestAnimationFrame(tick);
  };

  const onMove = (e) => {
    if (!eligible() || e.pointerType === "touch") return;
    tx = e.clientX;
    ty = e.clientY;
    if (!hasPtr) {
      hasPtr = true;
      cx = tx;
      cy = ty;
      halo.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
    }
    halo.classList.add("is-visible");
    halo.classList.toggle("is-hovering", Boolean(e.target?.closest?.(INTERACTIVE)));
    if (!rafId) rafId = requestAnimationFrame(tick);
  };
  const onDown = (e) => {
    if (eligible() && e.pointerType !== "touch") halo.classList.add("is-pressed");
  };
  const onUp = () => halo.classList.remove("is-pressed");
  const onCap = () => {
    if (!eligible()) hide();
  };

  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerdown", onDown, { passive: true });
  document.addEventListener("pointerup", onUp, { passive: true });
  document.addEventListener("pointercancel", onUp, { passive: true });
  document.documentElement?.addEventListener("pointerleave", hide, { passive: true });
  window.addEventListener("blur", hide);
  document.addEventListener("visibilitychange", onCap);
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), onCap);
  const offH = onMediaChange(queryMedia("(hover: hover) and (pointer: fine)"), onCap);

  return () => {
    hide();
    halo.remove();
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerdown", onDown);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onUp);
    document.documentElement?.removeEventListener("pointerleave", hide);
    window.removeEventListener("blur", hide);
    document.removeEventListener("visibilitychange", onCap);
    offR();
    offH();
  };
}

export function initCinemaMotion({
  enableMouseParallax = true,
  enableScrollParallax = true,
  enableAperture = false,
  enableRoman = false,
  enableTilt = true,
  enableMagnetic = true,
  enableSheen = true,
  enableCursorHalo = false,
} = {}) {
  const cleanups = [];
  if (enableMouseParallax) cleanups.push(initHeroMouseParallax());
  if (enableScrollParallax) cleanups.push(initHeroScrollParallax());
  if (enableAperture || enableRoman) cleanups.push(initApertureParallax({ enableRoman }));
  if (enableTilt) cleanups.push(initSurfaceTilt({ maxDeg: 4 }));
  if (enableMagnetic) cleanups.push(initMagneticCta({ maxX: 4, maxY: 4 }));
  if (enableSheen) cleanups.push(initSurfaceSheen());
  if (enableCursorHalo === true) cleanups.push(initCursorHalo());
  return () => {
    for (const fn of cleanups) fn();
  };
}
