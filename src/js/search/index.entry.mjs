import {
  GROUP_ORDER,
  OFFLINE_QUICK_LINKS,
  filterOfflineLinks,
  getDefaultBrowseItems,
  groupSearchResults,
  searchIndexItems,
} from "./matcher.mjs";

const R = "search-result";
const D = "search-dialog";
const SID = "site-search-dialog";
const AL = "aria-label";
const AP = "aria-pressed";
const DSF = "data-search-filter";
const DSL = "data-search-link";
const DC = "data-copied";
const DF = "data-failed";
const CL = "复制连招码";
const TABS = [{ id: "", label: "全部" }, ...GROUP_ORDER.map((g) => ({ id: g.type, label: g.label }))];
const win = () => (typeof window !== "undefined" ? window : 0);
const core = () => win()?.__LAOLUO_CORE__;
const on = (el, ev, fn) => el.addEventListener(ev, fn);
const ck = (el, fn) => on(el, "click", fn);
const sa = (el, k, v) => el.setAttribute(k, v);
const ra = (el, k) => el.removeAttribute(k);
const qa = (el, q) => Array.from(el.querySelectorAll(q));

function h(tag, cls, attrs, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) sa(n, k, v === true ? "" : v);
  for (const k of kids) if (k != null && k !== false) n.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
  return n;
}
const sp = (c, ...k) => h("span", `${R}__${c}`, 0, ...k);
const dv = (c, ...k) => h("div", c, 0, ...k);
const hp = (c, ...k) => h("p", c, 0, ...k);

function selectNode(node) {
  const c = core();
  if (c?.selectTargetText) return c.selectTargetText(node);
  try {
    const s = win()?.getSelection?.();
    if (!s || !document.createRange) return false;
    const r = document.createRange();
    r.selectNodeContents(node);
    s.removeAllRanges();
    s.addRange(r);
    return true;
  } catch { return false; }
}

async function copyText(text) {
  const c = core();
  if (c?.writeClipboard) return c.writeClipboard(text);
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

const getIndexHref = (o = "") =>
  String(o || document.body?.dataset?.searchIndex || document.querySelector('meta[name="laoluo-search-index"]')?.getAttribute("content") || "").trim();

export function createSearchController({
  fetchFn = typeof fetch === "function" ? fetch : null,
  writeClipboardFn = copyText,
  getProtocol = () => win()?.location?.protocol || "",
} = {}) {
  let dlg, inp, tabs, stEl, resEl, idx, load, trig;
  let off = false;
  let type = "";
  let sel = -1;

  const msg = (t) => (stEl.textContent = t);
  const links = () => (resEl ? qa(resEl, `[${DSL}]`) : []);

  const sync = () => {
    const ls = links();
    if (!ls.length) return (sel = -1);
    if (sel >= ls.length) sel = ls.length - 1;
    ls.forEach((a, i) => {
      const hit = i === sel;
      a.classList.toggle("is-selected", hit);
      sa(a, "aria-selected", String(hit));
      if (hit) a.scrollIntoView?.({ block: "nearest" });
    });
  };

  const close = () => {
    if (!dlg) return;
    const c = core();
    if (c?.closeDialog) c.closeDialog(dlg);
    else if (dlg.open && typeof dlg.close === "function") dlg.close();
    else ((dlg.open = false), ra(dlg, "open"));
    trig?.focus?.();
    trig = null;
  };

  const buildRow = (it, withCopy) => {
    const tags = Array.isArray(it.tags) && it.tags.length && sp("tags", ...it.tags.slice(0, 3).map((t) => sp("tag", t)));
    const a = h("a", `${R}__link`, { href: it.url, [DSL]: "true" }, sp("head", sp("title", it.title), tags), it.summary && sp("summary", it.summary));
    ck(a, close);
    const main = dv(`${R}__main`, a);
    const li = h("li", it.type ? `${R} ${R}--${it.type}` : R, 0, main);

    if (withCopy && it.type === "combo" && it.code) {
      let fb;
      const btn = h("button", "search-copy-btn", { type: "button", [AL]: `${CL}：${it.title}` }, CL);
      ck(btn, async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (await writeClipboardFn(it.code)) {
          ra(btn, DF);
          sa(btn, DC, "");
          btn.textContent = "已复制";
          msg(`已复制连招码：${it.title}`);
          return setTimeout(() => { ra(btn, DC); btn.textContent = CL; }, 2000);
        }
        sa(btn, DF, "");
        btn.textContent = "请手动复制";
        msg(`剪贴板受限，已选中「${it.title}」连招码，请 Ctrl+C 复制`);
        if (!fb) {
          const codeEl = h("code", `${R}__code`, 0, it.code);
          const link = h("a", `${R}__open-combo`, { href: it.url }, "打开连招页 →");
          ck(link, close);
          fb = dv(`${R}__fallback`, hp(`${R}__fallback-tip`, "剪贴板受限，请 Ctrl+C / 长按复制："), codeEl, link);
          li.appendChild(fb);
          selectNode(codeEl);
        } else { fb.hidden = false; selectNode(fb.querySelector("code")); }
      });
      main.appendChild(btn);
    }
    return li;
  };

  const render = () => {
    if (!resEl || !stEl) return;
    const q = inp ? inp.value.trim() : "";
    const empty = (t) => (resEl.replaceChildren(hp("search-empty", t)), (sel = -1));
    const list = (label, rows) => h("ul", `${R}-list`, { role: "listbox", [AL]: label }, ...rows.map((i) => buildRow(i, !off)));

    if (off) {
      const ls = filterOfflineLinks(q);
      if (tabs) tabs.hidden = true;
      if (!ls.length) { msg("未找到匹配栏目"); return empty("清空关键词浏览全部快捷入口。"); }
      msg(`本地离线快捷直达 · 共 ${ls.length} 项`);
      resEl.replaceChildren(hp("search-offline-note", "本地离线预览模式：已切换全站快捷直达。"), list("本地离线快捷直达", ls));
      sel = 0;
      return sync();
    }

    if (!idx) return msg("正在加载全站检索索引…");
    if (tabs) {
      tabs.hidden = false;
      for (const b of qa(tabs, `[${DSF}]`)) sa(b, AP, String((b.getAttribute(DSF) || "") === type));
    }

    const items = q ? searchIndexItems(idx, q, { limit: 24, type }) : getDefaultBrowseItems(idx, type);
    if (!items.length) { msg(`未找到与「${q}」匹配的条目`); return empty("可尝试 GVG、鞭挞、连招、圣典 等关键词或切换分类。"); }

    msg(q ? `找到 ${items.length} 条结果` : `全站精选直达（共 ${idx.items?.length || items.length} 条索引）`);
    const frag = document.createDocumentFragment();
    for (const g of groupSearchResults(items)) {
      frag.appendChild(h("section", "search-group", 0, h("h3", "search-group__title", 0, `${g.label}（${g.items.length}）`), list(g.label, g.items)));
    }
    resEl.replaceChildren(frag);
    sel = 0;
    sync();
  };

  const ensureLoaded = (o = "") => {
    if (idx || off) return;
    if (load) return load;
    const href = getIndexHref(o);
    if (getProtocol() === "file:" || !href || typeof fetchFn !== "function") {
      off = true;
      return render();
    }
    load = (async () => {
      try {
        const res = await fetchFn(href, { credentials: "same-origin" });
        const data = res?.ok && (await res.json());
        if (!Array.isArray(data?.items)) throw 0;
        idx = data;
      } catch { off = true; }
      finally { load = null; render(); }
    })();
    return load;
  };

  const mount = () => {
    if (dlg?.dataset?.searchMounted === "true") return dlg;
    dlg = document.getElementById(SID) || document.body.appendChild(h("dialog", D, { id: SID, closedby: "any", [AL]: "全站检索" }));
    dlg.classList.add(D);
    inp = h("input", `${D}__input`, { id: "site-search-input", name: "siteSearch", type: "search", placeholder: "搜攻略、连招码、技能倍率或 S2 副本…", autocomplete: "off", spellcheck: "false", [AL]: "全站搜索关键词" });
    const closeBtn = h("button", `${D}__close`, { type: "button", [AL]: "关闭搜索" }, "Esc");
    ck(closeBtn, close);
    tabs = h("div", `${D}__tabs`, { role: "group", [AL]: "按分类筛选" }, ...TABS.map((t) => {
      const b = h("button", "search-filter-btn", { type: "button", [DSF]: t.id, [AP]: String(t.id === type) }, t.label);
      ck(b, () => { type = t.id; render(); inp?.focus?.(); });
      return b;
    }));
    stEl = h("p", `${D}__status`, { role: "status", "aria-live": "polite" }, "准备检索…");
    resEl = dv(`${D}__results`);
    dlg.replaceChildren(dv(`${D}__shell`, dv(`${D}__bar`, inp, closeBtn), tabs, stEl, resEl, dv(`${D}__foot`, h("span", 0, 0, "↑↓ 选择 · Enter 直达 · Esc 关闭"))));
    dlg.dataset.searchMounted = "true";
    on(inp, "input", render);
    on(inp, "keydown", (e) => {
      const ls = links();
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && ls.length) {
        e.preventDefault();
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + ls.length) % ls.length;
        sync();
      } else if (e.key === "Enter" && ls[sel]) {
        e.preventDefault();
        ls[sel].click();
      }
    });
    on(dlg, "cancel", (e) => { e.preventDefault(); close(); });
    core()?.bindDialogBackdropClose?.(dlg);
    return dlg;
  };

  const open = async ({ trigger = null, indexHref = "", initialQuery = "" } = {}) => {
    trig = trigger || document.activeElement || null;
    const d = mount();
    if (initialQuery && inp) inp.value = initialQuery;
    const c = core();
    if (c?.openDialog) c.openDialog(d);
    else if (!d.open) typeof d.showModal === "function" ? d.showModal() : ((d.open = true), sa(d, "open", ""));
    inp?.focus?.();
    render();
    await ensureLoaded(indexHref);
    return d;
  };

  return {
    open,
    close,
    search: (q, opts = {}) => (off || !idx ? filterOfflineLinks(q) : searchIndexItems(idx, q, opts)),
    getOfflineLinks: () => [...OFFLINE_QUICK_LINKS],
    isOffline: () => off,
    setIndexData(data) { idx = data; off = false; },
  };
}

const ctrl = createSearchController();
if (win()) win().__LAOLUO_SEARCH__ = Object.freeze({ open: ctrl.open, close: ctrl.close, search: ctrl.search, getOfflineLinks: ctrl.getOfflineLinks });
