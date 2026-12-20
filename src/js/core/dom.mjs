export const DRAWER_TOGGLE_EVENT = "laoluo:drawer-toggle";

export const queryMedia = (q) =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(q)
    : { matches: false, addEventListener() {}, removeEventListener() {} };

export const isReducedMotion = () => Boolean(queryMedia("(prefers-reduced-motion: reduce)").matches);
export const isFinePointer = () => Boolean(queryMedia("(pointer: fine)").matches);
export const isHoverFine = () => Boolean(queryMedia("(hover: hover) and (pointer: fine)").matches);

export function onMediaChange(mql, fn) {
  if (!mql || typeof fn !== "function") return () => {};
  const add = mql.addEventListener ? "addEventListener" : mql.addListener ? "addListener" : "";
  if (add === "addEventListener") {
    mql.addEventListener("change", fn);
    return () => mql.removeEventListener("change", fn);
  }
  if (add) {
    mql.addListener(fn);
    return () => mql.removeListener(fn);
  }
  return () => {};
}

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const normalizeText = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

export function expandAncestorDetails(node) {
  let cur = node;
  let opened = false;
  while (cur && cur !== document.documentElement) {
    if (String(cur.tagName || "").toUpperCase() === "DETAILS" && !cur.open) {
      cur.open = true;
      opened = true;
    }
    cur = cur.parentElement || cur.parentNode;
  }
  return opened;
}

export function openDialog(dlg) {
  if (!dlg || dlg.open) return;
  if (typeof dlg.showModal === "function") dlg.showModal();
  else {
    dlg.open = true;
    dlg.setAttribute("open", "");
  }
}

export function closeDialog(dlg) {
  if (!dlg || (!dlg.open && !dlg.hasAttribute?.("open"))) return;
  if (typeof dlg.close === "function") dlg.close();
  else {
    dlg.open = false;
    dlg.removeAttribute("open");
    dlg.dispatchEvent?.(new Event("close"));
  }
}

export function bindDialogBackdropClose(dlg) {
  if (!dlg || (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype)) return;
  dlg.addEventListener("click", (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect?.();
    if (!r || e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) closeDialog(dlg);
  });
}

export function dispatchDrawerToggle(detail) {
  window?.dispatchEvent?.(
    typeof CustomEvent === "function" ? new CustomEvent(DRAWER_TOGGLE_EVENT, { detail }) : { type: DRAWER_TOGGLE_EVENT, detail },
  );
}
