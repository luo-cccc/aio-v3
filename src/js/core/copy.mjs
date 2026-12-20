import { expandAncestorDetails, isReducedMotion } from "./dom.mjs";

let lastMsg = "";
const timers = new WeakMap();

export function isElementInViewport(el) {
  if (!el?.getBoundingClientRect) return true;
  const r = el.getBoundingClientRect();
  const vh = (typeof window !== "undefined" && window.innerHeight) || document.documentElement?.clientHeight || 0;
  const vw = (typeof window !== "undefined" && window.innerWidth) || document.documentElement?.clientWidth || 0;
  if (vh <= 0 || vw <= 0) return true;
  return r.width || r.height ? r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw : false;
}

export function selectTargetText(target) {
  if (!target) return false;
  const tag = String(target.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA") {
    target.focus?.({ preventScroll: true });
    target.select?.();
    return true;
  }
  const sel = typeof window !== "undefined" ? window.getSelection?.() : null;
  if (!sel || typeof document.createRange !== "function") return false;
  try {
    const r = document.createRange();
    r.selectNodeContents(target);
    sel.removeAllRanges();
    sel.addRange(r);
    return true;
  } catch {
    return false;
  }
}

export function revealAndSelectTarget(target) {
  if (!target) return { scrolled: false, selected: false };
  expandAncestorDetails(target);
  let scrolled = false;
  if (!isElementInViewport(target) && typeof target.scrollIntoView === "function") {
    target.scrollIntoView({ behavior: isReducedMotion() ? "auto" : "smooth", block: "center" });
    scrolled = true;
  }
  return { scrolled, selected: selectTargetText(target) };
}

export function legacyCopy(text) {
  if (typeof document?.execCommand !== "function") return false;
  const prev = document.activeElement;
  const ta = Object.assign(document.createElement("textarea"), { value: text });
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none;";
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange?.(0, text.length);
  try {
    return Boolean(document.execCommand("copy"));
  } catch {
    return false;
  } finally {
    ta.remove();
    prev?.focus?.({ preventScroll: true });
  }
}

export async function writeClipboard(text) {
  try {
    if (typeof navigator?.clipboard?.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
  }
  return legacyCopy(text);
}

export const findCopyTip = (btn) =>
  btn?.nextElementSibling?.matches?.(".copy-tip")
    ? btn.nextElementSibling
    : btn?.closest?.(".copy-control")?.querySelector(".copy-tip") || null;

export function reportCopy(btn, ok, customMsg = "") {
  if (!btn) return;
  const tip = findCopyTip(btn);
  clearTimeout(timers.get(btn));
  btn.removeAttribute("data-copied");
  btn.removeAttribute("data-failed");
  let msg = customMsg || (ok ? "已复制" : "剪贴板受限，已选中请 Ctrl+C / 长按复制");
  if (msg === lastMsg) msg += "\u00A0";
  lastMsg = msg;
  if (tip) tip.textContent = "";
  void btn.offsetWidth;
  btn.setAttribute(ok ? "data-copied" : "data-failed", "");
  if (tip) {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => (tip.textContent = msg));
    else tip.textContent = msg;
  }
  timers.set(
    btn,
    setTimeout(() => {
      btn.removeAttribute("data-copied");
      btn.removeAttribute("data-failed");
      if (tip) tip.textContent = "";
    }, ok ? 2200 : 4200),
  );
}

export async function copyFromTarget(btn, target, { writeFn = writeClipboard } = {}) {
  if (!target) return { ok: false, scrolled: false, selected: false };
  const tag = String(target.tagName || "").toUpperCase();
  const text = tag === "INPUT" || tag === "TEXTAREA" ? String(target.value || "") : String(target.innerText || target.textContent || "").trim();
  if (!text) return { ok: false, scrolled: false, selected: false };
  const ok = await writeFn(text);
  const fb = ok ? { scrolled: false, selected: false } : revealAndSelectTarget(target);
  reportCopy(btn, ok);
  return { ok, ...fb };
}

export function initCopyControls({ writeFn = writeClipboard } = {}) {
  const onClick = (e) => {
    if (e.defaultPrevented || !e.target?.closest) return;
    const btn = e.target.closest("[data-copy-target], [data-copy-text], button[command^='--copy']");
    if (!btn || btn.disabled || btn.getAttribute("aria-disabled") === "true") return;
    const id = btn.getAttribute("data-copy-target") || btn.getAttribute("commandfor") || "";
    if (id) {
      const target = document.getElementById(id);
      if (target) void copyFromTarget(btn, target, { writeFn });
      return;
    }
    const lit = btn.getAttribute("data-copy-text") || "";
    if (lit) writeFn(lit).then((ok) => reportCopy(btn, ok));
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}
