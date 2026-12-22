import { clamp, isHoverFine, isReducedMotion, onMediaChange, queryMedia } from "../core/dom.mjs";
import { createDamped2D } from "./scroll-sheen.mjs";

export function initCurtainPortals(root = document) {
  const groups = Array.from(root.querySelectorAll("[data-curtain-group]"));
  if (!groups.length) return () => {};

  const desktopMql = queryMedia("(min-width: 1025px)");
  const isDesktop = () =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? Boolean(desktopMql.matches)
      : (typeof window !== "undefined" ? window.innerWidth : 1280) > 1024;
  const eligible = () => isDesktop() && isHoverFine() && !isReducedMotion() && !document.hidden;

  const resetters = [];
  const groupResets = [];
  const cleanups = [];

  for (const group of groups) {
    const items = Array.from(group.querySelectorAll("[data-curtain-item]"));
    if (!items.length) continue;

    const ctrls = new Map();
    const setActive = (active) => {
      if (!active || !isDesktop()) {
        group.removeAttribute("data-has-active");
        for (const it of items) {
          it.removeAttribute("data-active");
          ctrls.get(it)?.springBack();
        }
        return;
      }
      group.setAttribute("data-has-active", "true");
      for (const it of items) {
        if (it === active) it.setAttribute("data-active", "true");
        else {
          it.removeAttribute("data-active");
          ctrls.get(it)?.springBack();
        }
      }
    };
    groupResets.push(() => setActive(null));

    items.forEach((item, idx) => {
      let left = 0;
      let docTop = 0;
      let w = 1;
      let h = 1;
      let lastX = "";
      let lastY = "";
      let measured = false;

      const measure = () => {
        const r = item.getBoundingClientRect();
        left = r.left;
        docTop = r.top + (window.scrollY || 0);
        w = Math.max(1, r.width);
        h = Math.max(1, r.height);
        measured = true;
      };

      const ctrl = createDamped2D(
        item,
        (x, y) => {
          const fx = x === 0 ? "0" : x.toFixed(4);
          const fy = y === 0 ? "0" : y.toFixed(4);
          if (fx !== lastX) {
            item.style.setProperty("--cx", fx);
            lastX = fx;
          }
          if (fy !== lastY) {
            item.style.setProperty("--cy", fy);
            lastY = fy;
          }
        },
        { lerp: 0.12, eps: 0.002, isEligible: eligible },
      );

      const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
      if (ro) ro.observe(item);
      else window.addEventListener("resize", measure, { passive: true });
      ctrls.set(item, ctrl);
      resetters.push(ctrl.reset);

      const onEnter = (e) => {
        if (e.pointerType === "touch" || !isDesktop()) return;
        measure();
        setActive(item);
      };
      const onFocus = () => {
        if (isDesktop()) setActive(item);
      };
      const onMove = (e) => {
        if (!eligible() || e.pointerType === "touch") return;
        if (!measured) measure();
        ctrl.setTarget(
          clamp(((e.clientX - left) / w - 0.5) * 2, -1, 1),
          clamp(((e.clientY + (window.scrollY || 0) - docTop) / h - 0.5) * 2, -1, 1),
        );
      };
      const onKey = (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = (idx + 1) % items.length;
        else if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = items.length - 1;
        else if (e.key === "Escape") return setActive(null);
        if (next !== null) {
          e.preventDefault();
          items[next].focus?.();
          if (isDesktop()) setActive(items[next]);
        }
      };

      item.addEventListener("pointerenter", onEnter);
      item.addEventListener("focusin", onFocus);
      item.addEventListener("pointermove", onMove, { passive: true });
      item.addEventListener("pointerleave", ctrl.springBack, { passive: true });
      item.addEventListener("pointercancel", ctrl.springBack, { passive: true });
      item.addEventListener("keydown", onKey);
      cleanups.push(() => {
        ctrl.reset();
        ro?.disconnect();
        if (!ro) window.removeEventListener("resize", measure);
        item.removeEventListener("pointerenter", onEnter);
        item.removeEventListener("focusin", onFocus);
        item.removeEventListener("pointermove", onMove);
        item.removeEventListener("pointerleave", ctrl.springBack);
        item.removeEventListener("pointercancel", ctrl.springBack);
        item.removeEventListener("keydown", onKey);
      });
    });

    const onLeave = () => {
      if (!group.contains(document.activeElement)) setActive(null);
    };
    const onFocusOut = () => queueMicrotask(onLeave);
    group.addEventListener("pointerleave", onLeave);
    group.addEventListener("focusout", onFocusOut);
    cleanups.push(() => {
      group.removeEventListener("pointerleave", onLeave);
      group.removeEventListener("focusout", onFocusOut);
    });
  }

  const onCap = () => {
    if (!isDesktop()) for (const g of groupResets) g();
    if (!eligible()) for (const r of resetters) r();
  };
  const offD = onMediaChange(desktopMql, onCap);
  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), onCap);
  const offH = onMediaChange(queryMedia("(hover: hover) and (pointer: fine)"), onCap);
  document.addEventListener("visibilitychange", onCap);

  return () => {
    for (const fn of cleanups) fn();
    offD();
    offR();
    offH();
    document.removeEventListener("visibilitychange", onCap);
  };
}
