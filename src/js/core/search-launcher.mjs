import { bindDialogBackdropClose, closeDialog, dispatchDrawerToggle, openDialog } from "./dom.mjs";

const NAV = [["首页", "index.html"], ["GVG", "gvg.html"], ["PVE", "pve.html"], ["连招库", "combos.html"], ["计算器", "calculator.html"], ["机制", "mechanics.html"], ["歌颂者", "singer.html"]];

function isEditable(t) {
  const tag = String(t?.tagName || "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(t?.isContentEditable || t?.closest?.('[contenteditable="true"]'));
}

export const getSearchJsHref = () =>
  String(document.body?.dataset?.searchJs || document.querySelector('meta[name="laoluo-search-chunk"]')?.getAttribute("content") || "").trim();

export const getSearchIndexHref = () =>
  String(document.body?.dataset?.searchIndex || document.querySelector('meta[name="laoluo-search-index"]')?.getAttribute("content") || "").trim();

function showFallback() {
  const dlg = document.getElementById("site-search-dialog");
  if (!dlg) return;
  const mk = (t, c, txt) => Object.assign(document.createElement(t), { className: c, textContent: txt || "" });
  const btn = Object.assign(mk("button", "search-dialog__close", "关闭"), { type: "button" });
  btn.addEventListener("click", () => closeDialog(dlg));
  const bar = mk("div", "search-dialog__bar");
  bar.append(mk("span", "search-dialog__title", "快捷直达"), btn);
  const ul = mk("ul", "search-result-list");
  for (const [label, href] of NAV) {
    const li = mk("li", "search-result");
    li.appendChild(Object.assign(mk("a", "search-result__link", label), { href }));
    ul.appendChild(li);
  }
  const sh = mk("div", "search-dialog__shell");
  sh.append(bar, ul);
  dlg.replaceChildren(sh);
  bindDialogBackdropClose(dlg);
  openDialog(dlg);
}

export function createSearchLoader({ getHref = getSearchJsHref } = {}) {
  let pending = null;
  const getApi = () => (typeof window?.__LAOLUO_SEARCH__?.open === "function" ? window.__LAOLUO_SEARCH__ : null);
  const load = () => {
    const ready = getApi();
    if (ready) return Promise.resolve(ready);
    const href = getHref();
    if (!href) return Promise.reject(new Error("Search bundle missing"));
    if (pending) return pending;
    pending = new Promise((res, rej) => {
      const s = Object.assign(document.createElement("script"), { src: href, async: true });
      s.addEventListener("load", () => {
        const api = getApi();
        api ? res(api) : ((pending = null), rej(new Error("Search API missing")));
      });
      s.addEventListener("error", () => {
        pending = null;
        rej(new Error("Search load failed"));
      });
      document.head.appendChild(s);
    });
    return pending;
  };
  return { getApi, load };
}

export function initSearchLauncher() {
  const triggers = Array.from(document.querySelectorAll("[data-search-open]"));
  if (!getSearchJsHref() && !document.getElementById("site-search-dialog") && !window?.__LAOLUO_SEARCH__) return null;
  for (const b of triggers) {
    b.hidden = false;
    b.removeAttribute("hidden");
  }
  const loader = createSearchLoader();
  const openSearch = async (trigger = null) => {
    dispatchDrawerToggle({ open: true, source: "site-search" });
    try {
      (await loader.load()).open({ trigger, indexHref: getSearchIndexHref() });
    } catch {
      showFallback();
    }
  };
  const onClick = (e) => {
    const btn = e.target?.closest?.("[data-search-open]");
    if (btn) {
      e.preventDefault?.();
      void openSearch(btn);
    }
  };
  const onKey = (e) => {
    if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && !e.altKey && String(e.key || "").toLowerCase() === "k" && !isEditable(e.target)) {
      e.preventDefault?.();
      void openSearch(document.activeElement);
    }
  };
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  return {
    openSearch,
    loader,
    destroy() {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    },
  };
}
