import { initCopyControls, selectTargetText, writeClipboard } from "./copy.mjs";
import { bindDialogBackdropClose, closeDialog, openDialog } from "./dom.mjs";
import { initFilters, initHashReveal } from "./filters.mjs";
import { initHeaderScroll, initMobileDrawer } from "./header.mjs";
import { initLightbox } from "./lightbox.mjs";
import { initSearchLauncher } from "./search-launcher.mjs";

export function bootCore() {
  if (typeof window !== "undefined") {
    window.__LAOLUO_CORE__ = Object.freeze({
      writeClipboard,
      selectTargetText,
      openDialog,
      closeDialog,
      bindDialogBackdropClose,
    });
  }
  initHeaderScroll();
  initMobileDrawer();
  initCopyControls();
  initLightbox();
  initFilters();
  initHashReveal();
  initSearchLauncher();
}

if (typeof document !== "undefined") {
  bootCore();
}
