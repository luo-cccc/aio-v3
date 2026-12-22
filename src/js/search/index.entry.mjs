import {
  GROUP_ORDER,
  OFFLINE_QUICK_LINKS,
  filterOfflineLinks,
  getDefaultBrowseItems,
  groupSearchResults,
  searchIndexItems,
} from "./matcher.mjs";

const TABS = Object.freeze([{ id: "", label: "全部" }, ...GROUP_ORDER.map((g) => ({ id: g.type, label: g.label }))]);
const R = "search-result";
const D = "search-dialog";
const core = () => (typeof window !== "undefined" ? window.__LAOLUO_CORE__ : null);

function h(tag, cls, attrs, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, v === true ? "" : String(v));
  for (const k of kids) if (k != null && k !== false) n.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
  return n;
}

function selectNode(node) {
  if (core()?.selectTargetText) return core().selectTargetText(node);
  try {
    const sel = window?.getSelection?.();
    if (!sel || !document.createRange) return false;
    const r = document.createRange();
    r.selectNodeContents(node);
    sel.removeAllRanges();
    sel.addRange(r);
    return true;
  } catch { return false; }
}

async function copyText(text) {
  if (core()?.writeClipboard) return core().writeClipboard(text);
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

const getIndexHref = (o = "") =>
  String(o || document.body?.dataset?.searchIndex || document.querySelector('meta[name="laoluo-search-index"]')?.getAttribute("content") || "").trim();

export function createSearchController({
  fetchFn = typeof fetch === "function" ? fetch : null,
  writeClipboardFn = copyText,
  getProtocol = () => (typeof window !== "undefined" ? window.location?.protocol || "" : ""),
} = {}) {
  let dlg, inputEl, tabsWrap, statusEl, resultsEl, indexData, loading, lastTrigger;
  let offline = false;
  let activeType = "";
  let selIdx = -1;

  const getLinks = () => (resultsEl ? Array.from(resultsEl.querySelectorAll("[data-search-link]")) : []);

  const syncSel = () => {
    const links = getLinks();
    if (!links.length) return (selIdx = -1);
    if (selIdx >= links.length) selIdx = links.length - 1;
    links.forEach((a, i) => {
      const on = i === selIdx;
      a.classList.toggle("is-selected", on);
      a.setAttribute("aria-selected", String(on));
      if (on) a.scrollIntoView?.({ block: "nearest" });
    });
  };

  const close = () => {
    if (!dlg) return;
    if (core()?.closeDialog) core().closeDialog(dlg);
    else if (dlg.open && typeof dlg.close === "function") dlg.close();
    else ((dlg.open = false), dlg.removeAttribute("open"));
    lastTrigger?.focus?.();
    lastTrigger = null;
  };

  const buildRow = (item, withCopy) => {
    const tags = Array.isArray(item.tags) && item.tags.length
      ? h("span", `${R}__tags`, 0, ...item.tags.slice(0, 3).map((t) => h("span", `${R}__tag`, 0, t)))
      : null;
    const a = h(
      "a",
      `${R}__link`,
      { href: item.url, "data-search-link": "true" },
      h("span", `${R}__head`, 0, h("span", `${R}__title`, 0, item.title), tags),
      item.summary ? h("span", `${R}__summary`, 0, item.summary) : null,
    );
    a.addEventListener("click", close);
    const main = h("div", `${R}__main`, 0, a);
    const li = h("li", item.type ? `${R} ${R}--${item.type}` : R, 0, main);

    if (withCopy && item.type === "combo" && item.code) {
      let fb = null;
      const btn = h("button", "search-copy-btn", { type: "button", "aria-label": `复制连招码：${item.title}` }, "复制连招码");
      btn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (await writeClipboardFn(item.code)) {
          btn.removeAttribute("data-failed");
          btn.setAttribute("data-copied", "");
          btn.textContent = "已复制";
          statusEl.textContent = `已复制连招码：${item.title}`;
          return setTimeout(() => { btn.removeAttribute("data-copied"); btn.textContent = "复制连招码"; }, 2000);
        }
        btn.setAttribute("data-failed", "");
        btn.textContent = "请手动复制";
        statusEl.textContent = `剪贴板受限，已选中「${item.title}」连招码，请 Ctrl+C 复制`;
        if (!fb) {
          const codeEl = h("code", `${R}__code`, 0, item.code);
          const link = h("a", `${R}__open-combo`, { href: item.url }, "打开连招页 →");
          link.addEventListener("click", close);
          fb = h("div", `${R}__fallback`, 0, h("p", `${R}__fallback-tip`, 0, "剪贴板受限，请 Ctrl+C / 长按复制："), codeEl, link);
          li.appendChild(fb);
          selectNode(codeEl);
        } else { fb.hidden = false; selectNode(fb.querySelector("code")); }
      });
      main.appendChild(btn);
    }
    return li;
  };

  const render = () => {
    if (!resultsEl || !statusEl) return;
    const q = inputEl ? inputEl.value.trim() : "";

    if (offline) {
      const links = filterOfflineLinks(q);
      if (tabsWrap) tabsWrap.hidden = true;
      statusEl.textContent = links.length ? `本地离线快捷直达 · 共 ${links.length} 项` : "未找到匹配栏目";
      if (!links.length) {
        resultsEl.replaceChildren(h("p", "search-empty", 0, "清空关键词浏览全部快捷入口。"));
        return (selIdx = -1);
      }
      resultsEl.replaceChildren(
        h("p", "search-offline-note", 0, "本地离线预览模式：已切换全站快捷直达。"),
        h("ul", `${R}-list`, { role: "listbox", "aria-label": "本地离线快捷直达" }, ...links.map((i) => buildRow(i, false))),
      );
      selIdx = 0;
      return syncSel();
    }

    if (!indexData) return (statusEl.textContent = "正在加载全站检索索引…");
    if (tabsWrap) {
      tabsWrap.hidden = false;
      for (const b of tabsWrap.querySelectorAll("[data-search-filter]")) {
        b.setAttribute("aria-pressed", String((b.getAttribute("data-search-filter") || "") === activeType));
      }
    }

    const items = q ? searchIndexItems(indexData, q, { limit: 24, type: activeType }) : getDefaultBrowseItems(indexData, activeType);
    if (!items.length) {
      statusEl.textContent = `未找到与「${q}」匹配的条目`;
      resultsEl.replaceChildren(h("p", "search-empty", 0, "可尝试 GVG、鞭挞、连招、圣典 等关键词或切换分类。"));
      return (selIdx = -1);
    }

    statusEl.textContent = q ? `找到 ${items.length} 条结果` : `全站精选直达（共 ${indexData.items?.length || items.length} 条索引）`;
    const frag = document.createDocumentFragment();
    for (const g of groupSearchResults(items)) {
      frag.appendChild(h("section", "search-group", 0, h("h3", "search-group__title", 0, `${g.label}（${g.items.length}）`), h("ul", `${R}-list`, { role: "listbox", "aria-label": g.label }, ...g.items.map((i) => buildRow(i, true)))));
    }
    resultsEl.replaceChildren(frag);
    selIdx = 0;
    syncSel();
  };

  const ensureLoaded = async (override = "") => {
    if (indexData || offline) return;
    if (loading) return loading;
    const href = getIndexHref(override);
    if (getProtocol() === "file:" || !href || typeof fetchFn !== "function") {
      offline = true;
      return render();
    }
    loading = (async () => {
      try {
        const res = await fetchFn(href, { credentials: "same-origin" });
        const parsed = res?.ok ? await res.json() : null;
        if (!Array.isArray(parsed?.items)) throw new Error("bad");
        indexData = parsed;
      } catch { offline = true; }
      finally { loading = null; render(); }
    })();
    return loading;
  };

  const mount = () => {
    if (dlg?.dataset?.searchMounted === "true") return dlg;
    dlg = document.getElementById("site-search-dialog") || document.body.appendChild(h("dialog", D, { id: "site-search-dialog", closedby: "any", "aria-label": "全站检索" }));
    dlg.classList.add(D);
    inputEl = h("input", `${D}__input`, { id: "site-search-input", name: "siteSearch", type: "search", placeholder: "搜攻略、连招码、技能倍率或 S2 副本…", autocomplete: "off", spellcheck: "false", "aria-label": "全站搜索关键词" });
    const closeBtn = h("button", `${D}__close`, { type: "button", "aria-label": "关闭搜索" }, "Esc");
    closeBtn.addEventListener("click", close);
    tabsWrap = h("div", `${D}__tabs`, { role: "group", "aria-label": "按分类筛选" }, ...TABS.map((t) => {
      const b = h("button", "search-filter-btn", { type: "button", "data-search-filter": t.id, "aria-pressed": String(t.id === activeType) }, t.label);
      b.addEventListener("click", () => { activeType = t.id; render(); inputEl?.focus?.(); });
      return b;
    }));
    statusEl = h("p", `${D}__status`, { role: "status", "aria-live": "polite" }, "准备检索…");
    resultsEl = h("div", `${D}__results`);
    dlg.replaceChildren(h("div", `${D}__shell`, 0, h("div", `${D}__bar`, 0, inputEl, closeBtn), tabsWrap, statusEl, resultsEl, h("div", `${D}__foot`, 0, h("span", "", 0, "↑↓ 选择 · Enter 直达 · Esc 关闭"))));
    dlg.dataset.searchMounted = "true";
    inputEl.addEventListener("input", render);
    inputEl.addEventListener("keydown", (e) => {
      const links = getLinks();
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && links.length) {
        e.preventDefault();
        selIdx = (selIdx + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
        syncSel();
      } else if (e.key === "Enter" && links[selIdx]) {
        e.preventDefault();
        links[selIdx].click();
      }
    });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
    core()?.bindDialogBackdropClose?.(dlg);
    return dlg;
  };

  const open = async ({ trigger = null, indexHref = "", initialQuery = "" } = {}) => {
    lastTrigger = trigger || document.activeElement || null;
    const d = mount();
    if (initialQuery && inputEl) inputEl.value = initialQuery;
    if (core()?.openDialog) core().openDialog(d);
    else if (!d.open) typeof d.showModal === "function" ? d.showModal() : ((d.open = true), d.setAttribute("open", ""));
    inputEl?.focus?.();
    render();
    await ensureLoaded(indexHref);
    return d;
  };

  return {
    open,
    close,
    search: (q, opts = {}) => (offline || !indexData ? filterOfflineLinks(q) : searchIndexItems(indexData, q, opts)),
    getOfflineLinks: () => [...OFFLINE_QUICK_LINKS],
    isOffline: () => offline,
    setIndexData(data) { indexData = data; offline = false; },
  };
}

const ctrl = createSearchController();
if (typeof window !== "undefined") {
  window.__LAOLUO_SEARCH__ = Object.freeze({ open: ctrl.open, close: ctrl.close, search: ctrl.search, getOfflineLinks: ctrl.getOfflineLinks });
}
