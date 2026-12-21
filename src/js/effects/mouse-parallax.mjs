import { clamp, isHoverFine, isReducedMotion, onMediaChange, queryMedia } from "../core/dom.mjs";
import { createDamped2D } from "./scroll-sheen.mjs";

export function initHeroMouseParallax(selector = ".hero-cinema, .section-cinema-hero") {
  const heroes = Array.from(document.querySelectorAll(selector));
  if (!heroes.length) return () => {};

  const eligible = () => isHoverFine() && !isReducedMotion() && !document.hidden;
  const resetters = [];
  const cleanups = [];

  for (const hero of heroes) {
    let left = 0;
    let docTop = 0;
    let w = 1;
    let h = 1;
    let lastPx = "";
    let lastPy = "";

    const measure = () => {
      const r = hero.getBoundingClientRect();
      left = r.left;
      docTop = r.top + (window.scrollY || 0);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
    };

    const ctrl = createDamped2D(
      hero,
      (x, y) => {
        const fx = x === 0 ? "0" : x.toFixed(4);
        const fy = y === 0 ? "0" : y.toFixed(4);
        if (fx !== lastPx) {
          hero.style.setProperty("--px", fx);
          lastPx = fx;
        }
        if (fy !== lastPy) {
          hero.style.setProperty("--py", fy);
          lastPy = fy;
        }
      },
      { lerp: 0.085, eps: 0.001, isEligible: eligible },
    );

    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(hero);
    else {
      measure();
      window.addEventListener("resize", measure, { passive: true });
    }

    const onMove = (e) => {
      if (!eligible() || e.pointerType === "touch") return;
      if (w <= 1) measure();
      ctrl.setTarget(
        clamp(((e.clientX - left) / w - 0.5) * 2, -1, 1),
        clamp(((e.clientY + (window.scrollY || 0) - docTop) / h - 0.5) * 2, -1, 1),
      );
    };

    hero.addEventListener("pointermove", onMove, { passive: true });
    hero.addEventListener("pointerleave", ctrl.springBack, { passive: true });
    hero.addEventListener("pointercancel", ctrl.springBack, { passive: true });
    resetters.push(ctrl.reset);
    cleanups.push(() => {
      ctrl.reset();
      ro?.disconnect();
      if (!ro) window.removeEventListener("resize", measure);
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", ctrl.springBack);
      hero.removeEventListener("pointercancel", ctrl.springBack);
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
