import {
  DRAWER_TOGGLE_EVENT,
  bindDialogBackdropClose,
  clamp01,
  closeDialog,
  dispatchDrawerToggle,
  isReducedMotion,
  openDialog,
} from "../core/dom.mjs";
import { initHeroScrollParallax, initSurfaceSheen } from "../effects/scroll-sheen.mjs";

export function initArticleTocAndProgress() {
  const links = Array.from(document.querySelectorAll("[data-toc-link]"));
  const articleBody = document.querySelector(".article-body");
  const progressBars = Array.from(document.querySelectorAll("[data-toc-progress]"));
  const progressLabels = Array.from(
    document.querySelectorAll("[data-toc-progress-label], [data-mobile-toc-progress]"),
  );
  const cleanups = [];

  const seen = new Set();
  const sections = [];
  const add = (n) => {
    if (n && n.id && !seen.has(n)) {
      seen.add(n);
      sections.push(n);
    }
  };
  for (const s of document.querySelectorAll("[data-article-section]")) add(s);
  for (const l of links) {
    const id = l.getAttribute("data-toc-link");
    if (id) add(document.getElementById(id));
  }

  if (sections.length && links.length) {
    const activeSet = new Set();
    const setActive = (id) => {
      for (const l of links) {
        const on = l.getAttribute("data-toc-link") === id;
        l.classList.toggle("is-active", on);
        if (on) l.setAttribute("aria-current", "location");
        else l.removeAttribute("aria-current");
      }
    };
    setActive(sections[0].id);

    if (typeof IntersectionObserver === "function") {
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) activeSet.add(e.target);
            else activeSet.delete(e.target);
          }
          if (activeSet.size) {
            const top = sections.find((s) => activeSet.has(s));
            if (top) setActive(top.id);
          } else if ((window.scrollY || 0) < 140) {
            setActive(sections[0].id);
          }
        },
        { rootMargin: "-18% 0px -66% 0px", threshold: 0 },
      );
      for (const s of sections) io.observe(s);
      cleanups.push(() => io.disconnect());
    }
  }

  if (articleBody && (progressBars.length || progressLabels.length)) {
    let rafId = 0;
    const sync = () => {
      rafId = 0;
      const rect = articleBody.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const total = Math.max(1, (articleBody.offsetHeight || rect.height || 1) - vh * 0.6);
      const ratio = clamp01(Math.max(0, -rect.top + vh * 0.2) / total);
      const fmt = ratio.toFixed(4);
      const pct = `${Math.round(ratio * 100)}%`;
      for (const b of progressBars) b.style.setProperty("--toc-progress", fmt);
      for (const l of progressLabels) l.textContent = pct;
    };
    const req = () => {
      if (!rafId) rafId = requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener("scroll", req, { passive: true });
    window.addEventListener("resize", req, { passive: true });
    cleanups.push(() => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", req);
      window.removeEventListener("resize", req);
    });
  }

  const mobileDetails = document.querySelector(".mobile-toc__details");
  if (mobileDetails) {
    const onClick = (e) => {
      if (e.target?.closest?.("a")) mobileDetails.open = false;
    };
    mobileDetails.addEventListener("click", onClick);
    cleanups.push(() => mobileDetails.removeEventListener("click", onClick));
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}

export function initArticleMobileBarAndTocDialog() {
  const mobileBar = document.querySelector("[data-article-mobile-bar], .article-mobile-bar");
  const tocDialog = document.getElementById("article-toc-dialog");
  const openBtns = Array.from(document.querySelectorAll("[data-article-toc-open], [data-toc-dialog-open]"));
  const cleanups = [];

  if (mobileBar) {
    mobileBar.hidden = false;
    mobileBar.removeAttribute("hidden");
  }

  let lastTrigger = null;
  const setExpanded = (on) => {
    for (const b of openBtns) b.setAttribute("aria-expanded", String(on));
  };

  const openToc = (trigger = null) => {
    if (!tocDialog) return;
    lastTrigger = trigger || document.activeElement || null;
    dispatchDrawerToggle({ open: true, source: "article-toc" });
    setExpanded(true);
    openDialog(tocDialog);
  };

  const closeToc = ({ restoreFocus = false, silent = false } = {}) => {
    if (!tocDialog) return;
    const wasOpen = Boolean(tocDialog.open || tocDialog.hasAttribute?.("open"));
    if (wasOpen) closeDialog(tocDialog);
    setExpanded(false);
    if (restoreFocus) {
      lastTrigger?.focus?.();
      lastTrigger = null;
    }
    if (wasOpen && !silent) dispatchDrawerToggle({ open: false, source: "article-toc" });
  };

  const onDocClick = (e) => {
    const t = e.target;
    if (!t?.closest) return;
    const openBtn = t.closest("[data-article-toc-open], [data-toc-dialog-open]");
    if (openBtn) {
      e.preventDefault?.();
      if (tocDialog?.open) closeToc({ restoreFocus: true });
      else openToc(openBtn);
      return;
    }
    if (t.closest("[data-article-toc-close], [data-toc-dialog-close]")) {
      e.preventDefault?.();
      closeToc({ restoreFocus: true });
      return;
    }
    if (t.closest("[data-scroll-top]")) {
      e.preventDefault?.();
      window.scrollTo?.({ top: 0, behavior: isReducedMotion() ? "auto" : "smooth" });
    }
  };
  document.addEventListener("click", onDocClick);
  cleanups.push(() => document.removeEventListener("click", onDocClick));

  if (tocDialog) {
    const onDlgClick = (e) => {
      if (e.target?.closest?.("a")) closeToc();
    };
    const onDlgClose = () => {
      setExpanded(false);
      dispatchDrawerToggle({ open: false, source: "article-toc" });
    };
    const onDlgCancel = (e) => {
      e.preventDefault?.();
      closeToc({ restoreFocus: true });
    };
    tocDialog.addEventListener("click", onDlgClick);
    tocDialog.addEventListener("close", onDlgClose);
    tocDialog.addEventListener("cancel", onDlgCancel);
    bindDialogBackdropClose(tocDialog);
    cleanups.push(() => {
      tocDialog.removeEventListener("click", onDlgClick);
      tocDialog.removeEventListener("close", onDlgClose);
      tocDialog.removeEventListener("cancel", onDlgCancel);
    });
  }

  const onDrawer = (e) => {
    const d = e?.detail;
    if (!d || d.source === "article-toc") return;
    if (d.source === "mobile-nav") {
      if (d.open) {
        closeToc({ silent: true });
        if (mobileBar) {
          mobileBar.hidden = true;
          mobileBar.setAttribute("data-hidden-by-drawer", "true");
        }
      } else if (mobileBar?.getAttribute("data-hidden-by-drawer") === "true") {
        mobileBar.hidden = false;
        mobileBar.removeAttribute("hidden");
        mobileBar.removeAttribute("data-hidden-by-drawer");
      }
      return;
    }
    if (d.open) closeToc({ silent: true });
  };
  window.addEventListener(DRAWER_TOGGLE_EVENT, onDrawer);
  cleanups.push(() => window.removeEventListener(DRAWER_TOGGLE_EVENT, onDrawer));

  return {
    openTocDialog: openToc,
    closeTocDialog: closeToc,
    destroy() {
      for (const fn of cleanups) fn();
    },
  };
}

export function bootArticlePage() {
  initArticleTocAndProgress();
  initArticleMobileBarAndTocDialog();
  initHeroScrollParallax();
  initSurfaceSheen();
}

if (typeof document !== "undefined") {
  bootArticlePage();
}
