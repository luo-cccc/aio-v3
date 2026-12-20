/* ==========================================================================
   calculator/index.entry.mjs — S2 Calculator Main Bundle Entry
   Output target: static/calculator.<hash>.js (<= 290 KB raw / <= 72 KB gz)
   Reads window.__LAOLUO_CALC_BOOTSTRAP__ ({ data, importerHref, ocrRefHref, guides? })
   and deletes the global immediately after reading.
   ========================================================================== */

import { mountCalculatorApp } from "./ui/app.mjs";

const rootEl = typeof document !== "undefined" ? document.getElementById("calc-app") : null;
const bootstrap = typeof window !== "undefined" ? window.__LAOLUO_CALC_BOOTSTRAP__ : null;

if (typeof window !== "undefined" && bootstrap) {
  try {
    delete window.__LAOLUO_CALC_BOOTSTRAP__;
  } catch {
    window.__LAOLUO_CALC_BOOTSTRAP__ = undefined;
  }
}

if (rootEl && bootstrap && bootstrap.data) {
  mountCalculatorApp(rootEl, bootstrap);
}
