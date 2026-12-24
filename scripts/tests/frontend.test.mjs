import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { projectRoot } from "../lib/config.mjs";
import { loadSiteModel } from "../lib/content.mjs";
import { assertJsCspSafe, bundleJsEntry, scanJsForCspViolations } from "../lib/js-bundler.mjs";
import { buildSearchIndex, searchIndexItems as serverSearch } from "../lib/search-seo.mjs";

import { copyFromTarget, initCopyControls } from "../../src/js/core/copy.mjs";
import { DRAWER_TOGGLE_EVENT } from "../../src/js/core/dom.mjs";
import { revealHashTarget } from "../../src/js/core/filters.mjs";
import { initMobileDrawer } from "../../src/js/core/header.mjs";
import { initLightbox } from "../../src/js/core/lightbox.mjs";
import { initSearchLauncher } from "../../src/js/core/search-launcher.mjs";
import { initHeroAtmosphere } from "../../src/js/effects/atmosphere.mjs";
import { initCinemaMotion, initMagneticCta, initSurfaceTilt } from "../../src/js/effects/cinema-motion.mjs";
import { initCurtainPortals } from "../../src/js/effects/curtain.mjs";
import { initSequenceTabs } from "../../src/js/effects/tabs.mjs";
import { initArticleMobileBarAndTocDialog, initArticleTocAndProgress } from "../../src/js/pages/article.entry.mjs";
import { createSearchController } from "../../src/js/search/index.entry.mjs";
import {
  OFFLINE_QUICK_LINKS,
  filterOfflineLinks,
  groupSearchResults,
  normalizeSearchText,
  searchIndexItems as clientSearch,
} from "../../src/js/search/matcher.mjs";

const BUNDLE_SPECS = [
  { prefix: "core", entryPath: "src/js/core/index.entry.mjs", maxRaw: 24 * 1024, maxGz: 7.5 * 1024 },
  { prefix: "search", entryPath: "src/js/search/index.entry.mjs", maxRaw: 15 * 1024, maxGz: 6 * 1024 },
  { prefix: "page-home", entryPath: "src/js/pages/home.entry.mjs", maxRaw: 52 * 1024, maxGz: 15 * 1024 },
  { prefix: "page-sections", entryPath: "src/js/pages/sections.entry.mjs", maxRaw: 30 * 1024, maxGz: 9 * 1024 },
  { prefix: "page-article", entryPath: "src/js/pages/article.entry.mjs", maxRaw: 16 * 1024, maxGz: 5.5 * 1024 },
  { prefix: "page-mechanics", entryPath: "src/js/pages/mechanics.entry.mjs", maxRaw: 52 * 1024, maxGz: 15 * 1024 },
];

const BANNED_NOISE_PATTERNS = [
  "data-cipher",
  "btn-ripple",
  "initTextCipher",
  "initButtonRipple",
  "initCipherDecode",
  "initButtonRipples",
  "translateX(8px)",
  "translateX(10px)",
];

async function listMjsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listMjsFiles(full)));
    else if (entry.isFile() && /\.m?js$/i.test(entry.name)) out.push(full);
  }
  return out;
}

/* --------------------------------------------------------------------------
   Minimal Zero-Dependency Fake DOM Harness for Browser Behavioral Unit Tests
   -------------------------------------------------------------------------- */
function createDomHarness({
  reducedMotion = false,
  hoverFine = true,
  finePointer = true,
  desktopCurtain = true,
  innerWidth = 1280,
  innerHeight = 800,
  devicePixelRatio = 2,
  protocol = "https:",
} = {}) {
  const mediaState = {
    "(prefers-reduced-motion: reduce)": reducedMotion,
    "(hover: hover) and (pointer: fine)": hoverFine,
    "(pointer: fine)": finePointer,
    "(min-width: 1025px)": desktopCurtain,
  };
  const mediaListeners = new Map();
  const winListeners = new Map();
  const docListeners = new Map();
  const rafQueue = [];
  let nextRafId = 1;
  const ioInstances = [];
  const appendedScripts = [];
  const selections = [];
  let ctxDrawCalls = 0;

  function matchesSimpleSelector(el, sel) {
    const parts = sel.split(",").map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (matchSingle(el, part)) return true;
    }
    return false;
  }

  function matchSingle(el, raw) {
    if (!el || el.nodeType !== 1) return false;
    let s = raw.trim();
    const tagMatch = s.match(/^([a-zA-Z0-9-]+)/);
    if (tagMatch) {
      if (el.tagName !== tagMatch[1].toUpperCase()) return false;
      s = s.slice(tagMatch[0].length);
    }
    const idMatches = [...s.matchAll(/#([a-zA-Z0-9_-]+)/g)];
    for (const m of idMatches) {
      if (el.id !== m[1]) return false;
    }
    s = s.replace(/#[a-zA-Z0-9_-]+/g, "");
    const clsMatches = [...s.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
    for (const m of clsMatches) {
      if (!el.classList.contains(m[1])) return false;
    }
    s = s.replace(/\.[a-zA-Z0-9_-]+/g, "");
    const attrMatches = [...s.matchAll(/\[([^\]=^$*]+)(?:(\^)?=["']?([^"'\]]*)["']?)?\]/g)];
    for (const m of attrMatches) {
      const attrName = m[1].trim();
      const op = m[2];
      const expected = m[3];
      const val = el.getAttribute(attrName);
      if (val === null) return false;
      if (expected !== undefined) {
        if (op === "^") {
          if (!val.startsWith(expected)) return false;
        } else if (val !== expected) {
          return false;
        }
      }
    }
    return true;
  }

  class FakeElement {
    constructor(tag) {
      this.nodeType = 1;
      this.tagName = String(tag).toUpperCase();
      this.id = "";
      this.className = "";
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.dataset = {};
      this.listeners = new Map();
      this._textContent = "";
      this._hidden = false;
      this.disabled = false;
      this.open = false;
      this.inert = false;
      this.value = "";
      this.src = "";
      this.href = "";
      this.alt = "";
      this.offsetWidth = 120;
      this.offsetHeight = 40;
      this.offsetLeft = 0;
      this.offsetTop = 0;
      this.clientWidth = 600;
      this.clientHeight = 400;
      this.scrollCalls = [];
      this.focused = false;
      this.rect = { left: 10, top: 10, right: 210, bottom: 90, width: 200, height: 80 };
      this.style = {
        _props: new Map(),
        setProperty(k, v) {
          this._props.set(k, String(v));
          this[k] = String(v);
        },
        getPropertyValue(k) {
          return this._props.get(k) || "";
        },
        removeProperty(k) {
          this._props.delete(k);
          delete this[k];
        },
      };
      this.classList = {
        add: (...names) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const n of names) if (n) cur.add(n);
          this.className = [...cur].join(" ");
        },
        remove: (...names) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const n of names) cur.delete(n);
          this.className = [...cur].join(" ");
        },
        toggle: (n, force) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          const on = force === undefined ? !cur.has(n) : Boolean(force);
          if (on) cur.add(n);
          else cur.delete(n);
          this.className = [...cur].join(" ");
          return on;
        },
        contains: (n) => this.className.split(/\s+/).includes(n),
      };
    }

    get parentElement() {
      return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
    }

    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc.documentElement) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    get hidden() {
      return this._hidden;
    }

    set hidden(val) {
      this._hidden = val === "until-found" ? "until-found" : Boolean(val);
      if (this._hidden === false) this.attributes.delete("hidden");
      else this.attributes.set("hidden", this._hidden === "until-found" ? "until-found" : "");
    }

    get nextElementSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 ? this.parentNode.children[idx + 1] || null : null;
    }

    get textContent() {
      if (this.children.length === 0) return this._textContent;
      return this._textContent + this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join("");
    }

    set textContent(v) {
      this._textContent = String(v ?? "");
      for (const c of this.children) if (c && typeof c === "object") c.parentNode = null;
      this.children = [];
    }

    get innerText() {
      return this.textContent;
    }

    appendChild(node) {
      if (!node) return node;
      if (node.tagName === "#FRAGMENT") {
        for (const c of [...node.children]) this.appendChild(c);
        node.children = [];
        return node;
      }
      if (typeof node === "string") {
        this._textContent += node;
        return node;
      }
      if (node.parentNode) node.remove();
      node.parentNode = this;
      this.children.push(node);
      if (this === head && node.tagName === "SCRIPT") appendedScripts.push(node);
      return node;
    }

    append(...nodes) {
      for (const n of nodes) this.appendChild(n);
    }

    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    }

    replaceChildren(...nodes) {
      for (const c of this.children) if (c && typeof c === "object") c.parentNode = null;
      this.children = [];
      this._textContent = "";
      this.append(...nodes);
    }

    setAttribute(k, v) {
      const str = String(v);
      this.attributes.set(k, str);
      if (k === "id") this.id = str;
      else if (k === "class") this.className = str;
      else if (k === "hidden") this._hidden = str === "until-found" ? "until-found" : true;
      else if (k === "open") this.open = true;
      else if (k === "src") this.src = str;
      else if (k === "href") this.href = str;
      else if (k === "alt") this.alt = str;
      else if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }

    getAttribute(k) {
      if (k === "id" && this.id) return this.id;
      if (k === "class" && this.className) return this.className;
      if (k === "src" && this.src) return this.src;
      if (k === "href" && this.href) return this.href;
      if (k === "alt" && this.alt) return this.alt;
      if (k === "hidden") return this._hidden ? (this._hidden === "until-found" ? "until-found" : "") : null;
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }

    hasAttribute(k) {
      return this.getAttribute(k) !== null;
    }

    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === "hidden") this._hidden = false;
      if (k === "open") this.open = false;
    }

    matches(sel) {
      return matchesSimpleSelector(this, sel);
    }

    closest(sel) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (!child || typeof child !== "object") continue;
          if (child.matches(sel)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }

    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }

    dispatchEvent(evOrType, extra = {}) {
      const ev =
        typeof evOrType === "string"
          ? { type: evOrType, target: this, currentTarget: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra }
          : { target: this, currentTarget: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...evOrType };
      const list = [...(this.listeners.get(ev.type) || [])];
      for (const fn of list) fn(ev);
      // Bubble click / keydown to document for delegated handlers
      if ((ev.type === "click" || ev.type === "keydown" || ev.type === "pointermove") && !ev._stopped) {
        const dList = [...(docListeners.get(ev.type) || [])];
        for (const fn of dList) fn(ev);
      }
      return true;
    }

    click() {
      this.dispatchEvent("click");
    }

    focus() {
      this.focused = true;
      doc.activeElement = this;
    }

    select() {}

    scrollIntoView(opts) {
      this.scrollCalls.push(opts || {});
    }

    getBoundingClientRect() {
      return { ...this.rect };
    }

    showModal() {
      this.open = true;
      this.attributes.set("open", "");
    }

    close() {
      const wasOpen = this.open;
      this.open = false;
      this.attributes.delete("open");
      if (wasOpen) this.dispatchEvent("close");
    }

    getContext(kind) {
      if (kind !== "2d") return null;
      return {
        globalAlpha: 1,
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 1,
        setTransform() {},
        clearRect() {},
        fillRect() {},
        drawImage() { ctxDrawCalls += 1; },
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        fill() { ctxDrawCalls += 1; },
        stroke() { ctxDrawCalls += 1; },
        createRadialGradient() {
          return { addColorStop() {} };
        },
      };
    }
  }

  const documentElement = new FakeElement("html");
  const head = new FakeElement("head");
  const body = new FakeElement("body");
  documentElement.append(head, body);

  const doc = {
    documentElement,
    head,
    body,
    hidden: false,
    activeElement: body,
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (t) => String(t),
    createDocumentFragment: () => new FakeElement("#FRAGMENT"),
    createRange: () => ({
      _target: null,
      selectNodeContents(node) { this._target = node; },
    }),
    getElementById(id) {
      const walk = (n) => {
        if (n.id === id) return n;
        for (const c of n.children) {
          if (c && typeof c === "object") {
            const hit = walk(c);
            if (hit) return hit;
          }
        }
        return null;
      };
      return walk(documentElement);
    },
    querySelector: (sel) => documentElement.querySelector(sel),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(ev) {
      const list = [...(docListeners.get(ev.type) || [])];
      for (const fn of list) fn(ev);
    },
  };

  const win = {
    innerWidth,
    innerHeight,
    scrollY: 0,
    devicePixelRatio,
    location: { protocol, hash: "", href: "https://zephyr-eyes.com/" },
    matchMedia(query) {
      return {
        media: query,
        get matches() { return Boolean(mediaState[query]); },
        addEventListener(type, fn) {
          if (type !== "change") return;
          if (!mediaListeners.has(query)) mediaListeners.set(query, []);
          mediaListeners.get(query).push(fn);
        },
        removeEventListener(type, fn) {
          const list = mediaListeners.get(query);
          if (!list) return;
          const idx = list.indexOf(fn);
          if (idx >= 0) list.splice(idx, 1);
        },
      };
    },
    getSelection() {
      return {
        removeAllRanges() { selections.length = 0; },
        addRange(range) { selections.push(range._target); },
      };
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(ev) {
      const list = [...(winListeners.get(ev.type) || [])];
      for (const fn of list) fn(ev);
      return true;
    },
    scrollTo() {},
  };

  class FakeIntersectionObserver {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      ioInstances.push(this);
    }
    observe(el) { this.observed.push(el); }
    disconnect() { this.observed.length = 0; }
    trigger(el, isIntersecting) { this.cb([{ target: el, isIntersecting }]); }
  }

  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    Element: globalThis.Element,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    IntersectionObserver: globalThis.IntersectionObserver,
  };

  globalThis.window = win;
  globalThis.document = doc;
  globalThis.Element = FakeElement;
  globalThis.requestAnimationFrame = (fn) => {
    const id = nextRafId++;
    rafQueue.push({ id, fn });
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    const idx = rafQueue.findIndex((r) => r.id === id);
    if (idx >= 0) rafQueue.splice(idx, 1);
  };
  globalThis.IntersectionObserver = FakeIntersectionObserver;

  return {
    window: win,
    document: doc,
    body,
    head,
    appendedScripts,
    selections,
    ioInstances,
    rafQueue,
    getCtxDrawCalls: () => ctxDrawCalls,
    setMedia(query, matches) {
      mediaState[query] = Boolean(matches);
      for (const fn of [...(mediaListeners.get(query) || [])]) fn({ matches: Boolean(matches) });
    },
    flushRaf(steps = 1, now = 16) {
      for (let i = 0; i < steps; i += 1) {
        const batch = rafQueue.splice(0, rafQueue.length);
        for (const item of batch) item.fn(now + i * 16);
      }
    },
    cleanup() {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    },
  };
}

/* --------------------------------------------------------------------------
   1. ESM Bundling, Syntax, Strict CSP & Budget Verification for All 6 Entries
   -------------------------------------------------------------------------- */
test("all 6 modular frontend entries bundle cleanly, pass node --check, Strict CSP, and raw/gzip budgets", async () => {
  await mkdir(join(projectRoot, ".tmp"), { recursive: true });
  const tmpDir = await mkdtemp(join(projectRoot, ".tmp/frontend-test-"));
  const bundles = new Map();

  try {
    for (const spec of BUNDLE_SPECS) {
      const bundled = await bundleJsEntry({
        entryPath: spec.entryPath,
        root: projectRoot,
        outputPrefix: spec.prefix,
        checkSyntax: true,
        checkCsp: true,
      });

      assert.match(bundled.relPath, new RegExp(`^static/${spec.prefix}\\.[0-9a-f]{8}\\.js$`));
      assertJsCspSafe(bundled.code, bundled.relPath);

      const outFile = join(tmpDir, `${spec.prefix}.js`);
      await writeFile(outFile, bundled.code, "utf8");
      const syn = spawnSync(process.execPath, ["--check", outFile], { encoding: "utf8" });
      assert.equal(syn.status, 0, `node --check failed for ${spec.prefix}: ${syn.stderr}`);

      const gzBytes = gzipSync(bundled.code).length;
      assert.ok(
        bundled.bytes <= spec.maxRaw,
        `${spec.prefix} raw bytes ${bundled.bytes} exceed budget ${spec.maxRaw}`,
      );
      assert.ok(
        gzBytes <= spec.maxGz,
        `${spec.prefix} gzip bytes ${gzBytes} exceed budget ${spec.maxGz}`,
      );

      bundles.set(spec.prefix, bundled);
    }

    // Strict AAA physical bundle isolation assertions
    const coreCode = bundles.get("core").code;
    const homeCode = bundles.get("page-home").code;
    const sectionsCode = bundles.get("page-sections").code;
    const articleCode = bundles.get("page-article").code;
    const mechanicsCode = bundles.get("page-mechanics").code;

    assert.ok(!coreCode.includes("cursor-halo"), "core must not include cursor-halo");
    assert.ok(!coreCode.includes("data-hero-atmosphere"), "core must not include atmosphere canvas");
    assert.ok(!coreCode.includes("data-clip-theater"), "core must not include video theater");

    assert.ok(homeCode.includes("data-hero-atmosphere"), "page-home must include atmosphere");
    assert.ok(homeCode.includes("cursor-halo"), "page-home must include cursor-halo");
    assert.ok(homeCode.includes("data-curtain-group"), "page-home must include curtain");
    assert.ok(homeCode.includes("data-sequence-stage"), "page-home must include tabs");
    assert.ok(!homeCode.includes("data-clip-theater"), "page-home must NOT include media.mjs video theater");
    assert.ok(!homeCode.includes("data-autoplay-video"), "page-home must NOT include autoplay video logic");

    assert.ok(sectionsCode.includes("data-hero-atmosphere"), "page-sections must include atmosphere");
    assert.ok(sectionsCode.includes("data-sheen"), "page-sections must include sheen");
    assert.ok(!sectionsCode.includes("cursor-halo"), "page-sections must NOT include cursor-halo");
    assert.ok(!sectionsCode.includes("data-curtain-group"), "page-sections must NOT include curtain");
    assert.ok(!sectionsCode.includes("data-tilt"), "page-sections must NOT include tilt");
    assert.ok(!sectionsCode.includes("data-magnetic"), "page-sections must NOT include magnetic");

    assert.ok(!articleCode.includes("data-hero-atmosphere"), "page-article must NOT include atmosphere canvas");
    assert.ok(!articleCode.includes("cursor-halo"), "page-article must NOT include cursor-halo");
    assert.ok(!articleCode.includes("data-curtain-group"), "page-article must NOT include curtain");
    assert.ok(!articleCode.includes("data-clip-theater"), "page-article must NOT include video theater");
    assert.ok(articleCode.includes("article-toc-dialog"), "page-article must drive #article-toc-dialog");
    assert.ok(articleCode.includes("laoluo:drawer-toggle"), "page-article must coordinate drawer mutex");

    assert.ok(mechanicsCode.includes("data-hero-atmosphere"), "page-mechanics must include atmosphere");
    assert.ok(mechanicsCode.includes("cursor-halo"), "page-mechanics must include cursor-halo");
    assert.ok(mechanicsCode.includes("--aperture-p"), "page-mechanics must include aperture parallax");
    assert.ok(mechanicsCode.includes("data-clip-theater"), "page-mechanics must include media.mjs theater");
    assert.ok(!mechanicsCode.includes("data-curtain-group"), "page-mechanics must NOT include home curtain");

    // 7-item legacy noise ban + Strict CSP across all new source files and all 6 bundles
    const newDirs = ["core", "search", "effects", "pages"];
    for (const dir of newDirs) {
      const files = await listMjsFiles(join(projectRoot, "src/js", dir));
      assert.ok(files.length > 0, `Expected modules under src/js/${dir}`);
      for (const file of files) {
        const rel = relative(projectRoot, file).split(sep).join("/");
        const src = await readFile(file, "utf8");
        const csp = scanJsForCspViolations(src, rel);
        assert.equal(csp.ok, true, `${rel} CSP violation: ${JSON.stringify(csp.violations)}`);
        for (const banned of BANNED_NOISE_PATTERNS) {
          assert.ok(!src.includes(banned), `${rel} contains banned legacy noise '${banned}'`);
        }
      }
    }
    for (const [prefix, b] of bundles) {
      for (const banned of BANNED_NOISE_PATTERNS) {
        assert.ok(!b.code.includes(banned), `bundle ${prefix} contains banned legacy noise '${banned}'`);
      }
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }
});

/* --------------------------------------------------------------------------
   2. Client Search Ranking Parity + Combo Direct Copy Fallback + Offline Mode
   -------------------------------------------------------------------------- */
test("client search matcher aligns with search-seo.mjs NFKC weighted ranking and groups all 4 categories", async () => {
  const model = await loadSiteModel(projectRoot);
  const { data } = buildSearchIndex(model);

  assert.equal(normalizeSearchText("　ＧＶＧ　Ｓ２  "), "gvg s2");

  for (const q of ["魔女 远程 血之花", "ＧＶＧ 远程 连招", "痛苦鞭挞", "圣典 计算器", "歌颂者 锤子"]) {
    const expected = serverSearch(data, q, { limit: 20 }).map((r) => `${r.type}:${r.id}:${r.score}`);
    const actual = clientSearch(data, q, { limit: 20 }).map((r) => `${r.type}:${r.id}:${r.score}`);
    assert.deepEqual(actual, expected, `Ranking mismatch for query '${q}'`);
  }

  const grouped = groupSearchResults(data.items);
  assert.deepEqual(
    grouped.map((g) => g.type),
    ["guide", "combo", "skill", "tool"],
  );
  assert.ok(filterOfflineLinks("计算器").some((l) => l.url === "calculator.html"));
  assert.equal(OFFLINE_QUICK_LINKS.length, 7);
});

test("search dialog supports online fetch, combo 1-click copy, clipboard-restricted inline fallback, and local file offline degradation", async () => {
  const model = await loadSiteModel(projectRoot);
  const { data } = buildSearchIndex(model);

  // Case A: Online search + combo copy success + clipboard restricted fallback
  const env = createDomHarness({ protocol: "https:" });
  try {
    const dlg = env.document.createElement("dialog");
    dlg.id = "site-search-dialog";
    env.body.append(dlg);
    env.body.setAttribute("data-search-index", "static/search-index.test.json");

    let allowCopy = true;
    const copiedTexts = [];
    const ctrl = createSearchController({
      fetchFn: async () => ({ ok: true, json: async () => data }),
      writeClipboardFn: async (txt) => {
        if (!allowCopy) return false;
        copiedTexts.push(txt);
        return true;
      },
      getProtocol: () => "https:",
    });

    await ctrl.open({ initialQuery: "GVG 刷伤 连招" });
    assert.equal(dlg.open, true);
    assert.equal(ctrl.isOffline(), false);

    const copyBtn = dlg.querySelector(".search-copy-btn");
    assert.ok(copyBtn, "combo search result must expose 1-click copy button");

    // 1. Copy succeeds
    copyBtn.click();
    await new Promise((r) => setImmediate(r));
    assert.equal(copiedTexts.length, 1);
    assert.equal(copiedTexts[0], model.byId.combos.get("demoness-gvg-ranged-manual-whip").code);
    assert.ok(copyBtn.hasAttribute("data-copied"));

    // 2. Copy restricted -> inline selectable <code> + link to combos.html#combo-...
    allowCopy = false;
    copyBtn.click();
    await new Promise((r) => setImmediate(r));
    assert.ok(copyBtn.hasAttribute("data-failed"));
    const fbCode = dlg.querySelector(".search-result__code");
    const fbLink = dlg.querySelector(".search-result__open-combo");
    assert.ok(fbCode, "restricted clipboard must reveal inline selectable <code>");
    assert.equal(fbCode.textContent, model.byId.combos.get("demoness-gvg-ranged-manual-whip").code);
    assert.equal(env.selections[0], fbCode, "inline fallback code must be selected for manual Ctrl+C");
    assert.ok(fbLink && fbLink.getAttribute("href") === "combos.html#combo-demoness-gvg-ranged-manual-whip");
  } finally {
    env.cleanup();
  }

  // Case B: Local file protocol -> immediate graceful offline quick links without throwing
  const envFile = createDomHarness({ protocol: "file:" });
  try {
    const dlg = envFile.document.createElement("dialog");
    dlg.id = "site-search-dialog";
    envFile.body.append(dlg);
    let fetchCalled = false;
    const ctrl = createSearchController({
      fetchFn: async () => { fetchCalled = true; throw new Error("blocked"); },
      getProtocol: () => "file:",
    });

    await ctrl.open();
    assert.equal(fetchCalled, false, "file: protocol must degrade cleanly without failing fetch");
    assert.equal(ctrl.isOffline(), true);
    const links = dlg.querySelectorAll("[data-search-link]");
    assert.equal(links.length, 7, "offline fallback must show all 7 site quick links");
  } finally {
    envFile.cleanup();
  }

  // Case C: Fetch network failure -> graceful offline fallback
  const envNetErr = createDomHarness({ protocol: "https:" });
  try {
    const dlg = envNetErr.document.createElement("dialog");
    dlg.id = "site-search-dialog";
    envNetErr.body.append(dlg);
    envNetErr.body.setAttribute("data-search-index", "static/missing.json");
    const ctrl = createSearchController({
      fetchFn: async () => { throw new Error("network down"); },
      getProtocol: () => "https:",
    });
    await ctrl.open();
    assert.equal(ctrl.isOffline(), true);
    assert.equal(dlg.querySelectorAll("[data-search-link]").length, 7);
  } finally {
    envNetErr.cleanup();
  }
});

/* --------------------------------------------------------------------------
   3. Search Launcher No-JS Reveal, Ctrl+K Input Guard & Lazy Script Load
   -------------------------------------------------------------------------- */
test("search launcher reveals static-hidden trigger, ignores Ctrl+K in inputs, and lazy-loads Classic <script>", async () => {
  const env = createDomHarness();
  try {
    env.body.setAttribute("data-search-js", "static/search.deadbeef.js");
    env.body.setAttribute("data-search-index", "static/search-index.cafebabe.json");
    const btn = env.document.createElement("button");
    btn.setAttribute("data-search-open", "");
    btn.hidden = true;
    const input = env.document.createElement("input");
    env.body.append(btn, input);

    const launcher = initSearchLauncher();
    assert.ok(launcher);
    assert.equal(btn.hidden, false, "JS boot must unhide static-hidden [data-search-open]");

    // Ctrl+K inside <input> must NOT trigger search
    input.dispatchEvent("keydown", { key: "k", ctrlKey: true, metaKey: false, altKey: false });
    assert.equal(env.appendedScripts.length, 0, "Ctrl+K inside input must be ignored");

    // Ctrl+K on body triggers Classic <script> lazy load
    const openCalls = [];
    env.body.dispatchEvent("keydown", { key: "k", ctrlKey: true, metaKey: false, altKey: false });
    assert.equal(env.appendedScripts.length, 1);
    assert.equal(env.appendedScripts[0].src, "static/search.deadbeef.js");

    env.window.__LAOLUO_SEARCH__ = { open: (opts) => openCalls.push(opts) };
    env.appendedScripts[0].dispatchEvent("load");
    await new Promise((r) => setImmediate(r));
    assert.equal(openCalls.length, 1);
    assert.equal(openCalls[0].indexHref, "static/search-index.cafebabe.json");
    launcher.destroy();
  } finally {
    env.cleanup();
  }
});

/* --------------------------------------------------------------------------
   4. Copy Fallback (Offscreen scrollIntoView + Selection) & Hash Details Reveal
   -------------------------------------------------------------------------- */
test("copy fallback scrolls offscreen target into center view before selection and honors prefers-reduced-motion", async () => {
  const env = createDomHarness({ reducedMotion: false, innerHeight: 800 });
  try {
    const details = env.document.createElement("details");
    details.open = false;
    const code = env.document.createElement("code");
    code.id = "combo-code-demo";
    code.textContent = "[[DemoComboCode123]]";
    code.rect = { left: 20, top: 1600, right: 320, bottom: 1640, width: 300, height: 40 }; // offscreen
    details.append(code);

    const control = env.document.createElement("span");
    control.className = "copy-control";
    const btn = env.document.createElement("button");
    btn.setAttribute("data-copy-target", "combo-code-demo");
    const tip = env.document.createElement("span");
    tip.className = "copy-tip";
    control.append(btn, tip);
    env.body.append(details, control);

    // Clipboard restricted + offscreen -> expands <details>, scrolls smoothly, selects code
    const res = await copyFromTarget(btn, code, { writeFn: async () => false });
    assert.equal(res.ok, false);
    assert.equal(res.scrolled, true);
    assert.equal(res.selected, true);
    assert.equal(details.open, true, "collapsed ancestor <details> must auto-open on fallback");
    assert.deepEqual(code.scrollCalls[0], { behavior: "smooth", block: "center" });
    assert.equal(env.selections[0], code);
    assert.ok(btn.hasAttribute("data-failed"));

    // Reduced motion -> uses behavior: "auto"
    env.setMedia("(prefers-reduced-motion: reduce)", true);
    code.scrollCalls.length = 0;
    await copyFromTarget(btn, code, { writeFn: async () => false });
    assert.deepEqual(code.scrollCalls[0], { behavior: "auto", block: "center" });

    // In-viewport target -> no unnecessary scrollIntoView, still selects
    code.rect = { left: 20, top: 100, right: 320, bottom: 140, width: 300, height: 40 };
    code.scrollCalls.length = 0;
    const resInView = await copyFromTarget(btn, code, { writeFn: async () => false });
    assert.equal(resInView.scrolled, false);
    assert.equal(resInView.selected, true);
    assert.equal(code.scrollCalls.length, 0);

    // Delegated click handler success path -> sets [data-copied]
    const offCopy = initCopyControls({ writeFn: async () => true });
    btn.click();
    await new Promise((r) => setImmediate(r));
    assert.ok(btn.hasAttribute("data-copied"));
    offCopy();
  } finally {
    env.cleanup();
  }
});

test("revealHashTarget auto-opens collapsed <details> for legacy bookmarks and highlights #combo-* anchors", () => {
  const env = createDomHarness();
  try {
    const details = env.document.createElement("details");
    details.open = false;
    const innerSection = env.document.createElement("div");
    innerSection.id = "legacy-anchor-section";
    details.append(innerSection);

    const comboRow = env.document.createElement("article");
    comboRow.id = "combo-singer-pvp";
    comboRow.className = "combo-row";
    env.body.append(details, comboRow);

    const r1 = revealHashTarget("#legacy-anchor-section");
    assert.equal(r1.openedDetails, true);
    assert.equal(details.open, true);

    const r2 = revealHashTarget("#combo-singer-pvp");
    assert.equal(r2.isComboTarget, true);
    assert.ok(comboRow.classList.contains("is-highlighted"));
  } finally {
    env.cleanup();
  }
});

/* --------------------------------------------------------------------------
   5. Drawer / Article Mobile Bar / TOC Dialog Mutual Exclusion + Lightbox
   -------------------------------------------------------------------------- */
test("mobile nav drawer, .article-mobile-bar, and #article-toc-dialog coordinate mutual exclusion via laoluo:drawer-toggle", () => {
  const env = createDomHarness({ innerWidth: 390 });
  try {
    const toggle = env.document.createElement("button");
    toggle.setAttribute("data-menu-toggle", "");
    toggle.setAttribute("aria-expanded", "false");
    const drawer = env.document.createElement("div");
    drawer.id = "mobile-nav-drawer";
    drawer.hidden = true;
    const drawerLink = env.document.createElement("a");
    drawerLink.href = "gvg.html";
    drawer.append(drawerLink);

    const mobileBar = env.document.createElement("div");
    mobileBar.className = "article-mobile-bar";
    mobileBar.setAttribute("data-article-mobile-bar", "");
    mobileBar.hidden = true;
    const tocBtn = env.document.createElement("button");
    tocBtn.setAttribute("data-article-toc-open", "");
    const mobilePct = env.document.createElement("span");
    mobilePct.setAttribute("data-mobile-toc-progress", "");
    mobileBar.append(tocBtn, mobilePct);

    const tocDialog = env.document.createElement("dialog");
    tocDialog.id = "article-toc-dialog";
    const tocClose = env.document.createElement("button");
    tocClose.setAttribute("data-article-toc-close", "");
    tocDialog.append(tocClose);

    const outside = env.document.createElement("div");
    const bodyArt = env.document.createElement("article");
    bodyArt.className = "article-body";
    bodyArt.offsetHeight = 2000;
    const sec1 = env.document.createElement("section");
    sec1.id = "sec-1";
    sec1.setAttribute("data-article-section", "");
    bodyArt.append(sec1);
    env.body.append(toggle, drawer, mobileBar, tocDialog, outside, bodyArt);

    const events = [];
    env.window.addEventListener(DRAWER_TOGGLE_EVENT, (e) => events.push(e.detail));

    const navDrawer = initMobileDrawer();
    const articleCtrl = initArticleMobileBarAndTocDialog();
    const stopToc = initArticleTocAndProgress();

    // 1. JS boot unhides .article-mobile-bar
    assert.equal(mobileBar.hidden, false, ".article-mobile-bar must be revealed on JS boot");
    assert.match(mobilePct.textContent, /^\d+%$/, "[data-mobile-toc-progress] must sync reading percentage");

    // 2. Open TOC dialog, then open mobile nav drawer -> TOC closes & mobile bar hides
    tocBtn.click();
    assert.equal(tocDialog.open, true);
    toggle.click();
    assert.equal(navDrawer.isOpen(), true);
    assert.equal(tocDialog.open, false, "opening mobile nav drawer must close #article-toc-dialog");
    assert.equal(mobileBar.hidden, true, "opening mobile nav drawer must hide .article-mobile-bar");

    // 3. Outside click closes mobile nav drawer & restores .article-mobile-bar
    outside.click();
    assert.equal(navDrawer.isOpen(), false, "outside click must close mobile nav drawer");
    assert.equal(mobileBar.hidden, false, "closing mobile nav drawer must restore .article-mobile-bar");

    // 4. Open mobile nav drawer, then open TOC dialog -> mobile nav drawer auto-closes
    toggle.click();
    assert.equal(navDrawer.isOpen(), true);
    articleCtrl.openTocDialog(tocBtn);
    assert.equal(tocDialog.open, true);
    assert.equal(navDrawer.isOpen(), false, "opening #article-toc-dialog must close #mobile-nav-drawer");
    assert.equal(mobileBar.hidden, false, "mobile bar must not stay stuck hidden after drawer auto-closes");

    // 5. ESC closes mobile nav drawer
    tocClose.click();
    assert.equal(tocDialog.open, false);
    toggle.click();
    assert.equal(navDrawer.isOpen(), true);
    env.body.dispatchEvent("keydown", { key: "Escape" });
    assert.equal(navDrawer.isOpen(), false, "ESC must close mobile nav drawer");
    assert.ok(events.length >= 4);

    stopToc();
    articleCtrl.destroy();
    navDrawer.destroy();
  } finally {
    env.cleanup();
  }
});

test("lightbox opens when clicking either [data-lightbox-src] or images inside .article-figure / .figure-breakout", () => {
  const env = createDomHarness();
  try {
    const dlg = env.document.createElement("dialog");
    dlg.id = "image-lightbox";
    const stage = env.document.createElement("div");
    stage.setAttribute("data-lightbox-stage", "");
    const cap = env.document.createElement("span");
    cap.id = "lightbox-caption";
    const closeBtn = env.document.createElement("button");
    closeBtn.setAttribute("data-lightbox-close", "");
    dlg.append(stage, cap, closeBtn);

    const fig = env.document.createElement("figure");
    fig.className = "article-figure figure-breakout";
    const img = env.document.createElement("img");
    img.setAttribute("src", "assets/demoness/demo.webp");
    img.setAttribute("alt", "实战截图");
    const capSpan = env.document.createElement("span");
    capSpan.className = "article-figure__caption";
    capSpan.textContent = "图 01 技能面板";
    fig.append(img, capSpan);
    env.body.append(dlg, fig);

    const stop = initLightbox();
    img.click();
    assert.equal(dlg.open, true);
    assert.equal(cap.textContent, "图 01 技能面板");
    assert.equal(stage.querySelector("img")?.getAttribute("src"), "assets/demoness/demo.webp");

    closeBtn.click();
    assert.equal(dlg.open, false);
    assert.equal(stage.children.length, 0);
    stop();
  } finally {
    env.cleanup();
  }
});

/* --------------------------------------------------------------------------
   6. AAA Isolated Effects Guardrails (Atmosphere, Cursor Halo, Tilt/Magnetic Clamps, Curtain, Tabs)
   -------------------------------------------------------------------------- */
test("atmosphere enforces DPR <= 1.5, stops offscreen/hidden, and draws zero frames under prefers-reduced-motion", () => {
  const env = createDomHarness({ reducedMotion: true, devicePixelRatio: 3 });
  try {
    const hero = env.document.createElement("section");
    hero.className = "hero-cinema";
    hero.clientWidth = 1000;
    hero.clientHeight = 500;
    const canvas = env.document.createElement("canvas");
    canvas.setAttribute("data-hero-atmosphere", "");
    canvas.setAttribute("data-atmosphere-theme", "crimson");
    hero.append(canvas);
    env.body.append(hero);

    const stop = initHeroAtmosphere();
    assert.equal(canvas.width, 1500, "canvas backing width must clamp DPR <= 1.5 (1000 * 1.5)");
    assert.equal(canvas.height, 750, "canvas backing height must clamp DPR <= 1.5 (500 * 1.5)");
    assert.equal(env.rafQueue.length, 0, "prefers-reduced-motion: reduce must schedule zero RAF frames");
    assert.equal(env.getCtxDrawCalls(), 0, "prefers-reduced-motion: reduce must draw zero frames");

    // Switch reduced motion off -> schedules RAF; offscreen IO -> pauses immediately
    env.setMedia("(prefers-reduced-motion: reduce)", false);
    assert.equal(env.rafQueue.length, 1);
    env.ioInstances[0].trigger(hero, false);
    assert.equal(env.rafQueue.length, 0, "offscreen IntersectionObserver must pause atmosphere RAF");
    stop();
  } finally {
    env.cleanup();
  }
});

test("cinema-motion opts into .cursor-halo strictly on fine hover pointer and clamps tilt <= ±4deg / magnetic <= ±4px", () => {
  // 1. Default enableCursorHalo=false -> never creates .cursor-halo
  const envOff = createDomHarness({ hoverFine: true, finePointer: true });
  try {
    const stop = initCinemaMotion();
    assert.equal(envOff.document.querySelector(".cursor-halo"), null);
    stop();
  } finally {
    envOff.cleanup();
  }

  // 2. Touch device (hoverFine=false) even with enableCursorHalo=true -> never creates .cursor-halo
  const envTouch = createDomHarness({ hoverFine: false, finePointer: false });
  try {
    const stop = initCinemaMotion({ enableCursorHalo: true });
    assert.equal(envTouch.document.querySelector(".cursor-halo"), null);
    stop();
  } finally {
    envTouch.cleanup();
  }

  // 3. Desktop fine pointer + enableCursorHalo=true + tilt/magnetic extreme clamps
  const envDesk = createDomHarness({ hoverFine: true, finePointer: true });
  try {
    const sigil = envDesk.document.createElement("div");
    sigil.setAttribute("data-tilt", "");
    sigil.rect = { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
    const cta = envDesk.document.createElement("a");
    cta.setAttribute("data-magnetic", "");
    cta.rect = { left: 0, top: 0, right: 100, bottom: 44, width: 100, height: 44 };
    envDesk.body.append(sigil, cta);

    const stopMotion = initCinemaMotion({ enableCursorHalo: true, enableTilt: false, enableMagnetic: false });
    const stopTilt = initSurfaceTilt({ maxDeg: 25 }); // deliberately excessive -> must clamp to <= 4
    const stopMag = initMagneticCta({ maxX: 25, maxY: 25 }); // deliberately excessive -> must clamp to <= 4

    assert.ok(envDesk.document.querySelector(".cursor-halo"), "explicit enableCursorHalo on fine pointer must mount halo");

    sigil.dispatchEvent("pointermove", { pointerType: "mouse", clientX: 100, clientY: 0 });
    cta.dispatchEvent("pointermove", { pointerType: "mouse", clientX: 100, clientY: 44 });
    envDesk.flushRaf(60);

    const rx = parseFloat(sigil.style.getPropertyValue("--rx"));
    const ry = parseFloat(sigil.style.getPropertyValue("--ry"));
    const mx = parseFloat(cta.style.getPropertyValue("--mag-x"));
    const my = parseFloat(cta.style.getPropertyValue("--mag-y"));

    assert.ok(Math.abs(rx) <= 4.01 && Math.abs(ry) <= 4.01, `tilt exceeded ±4deg: rx=${rx}, ry=${ry}`);
    assert.ok(Math.abs(mx) <= 4.01 && Math.abs(my) <= 4.01, `magnetic exceeded ±4px: mx=${mx}, my=${my}`);

    stopTilt();
    stopMag();
    stopMotion();
  } finally {
    envDesk.cleanup();
  }
});

test("curtain supports >1024px expansion & keyboard switching, and tabs sync laser slider + hidden=until-found + SVG replay", () => {
  const env = createDomHarness({ desktopCurtain: true, hoverFine: true });
  try {
    // Curtain 4 wings
    const group = env.document.createElement("nav");
    group.setAttribute("data-curtain-group", "");
    const wings = [0, 1, 2, 3].map(() => {
      const a = env.document.createElement("a");
      a.setAttribute("data-curtain-item", "");
      group.append(a);
      return a;
    });

    // Dual-mirror tabs stage
    const stage = env.document.createElement("div");
    stage.setAttribute("data-sequence-stage", "");
    const slider = env.document.createElement("span");
    slider.setAttribute("data-tab-slider", "");
    const tab0 = env.document.createElement("button");
    tab0.setAttribute("data-sequence-tab", "0");
    tab0.setAttribute("aria-selected", "true");
    tab0.offsetLeft = 0;
    tab0.offsetWidth = 180;
    tab0.offsetHeight = 44;
    const tab1 = env.document.createElement("button");
    tab1.setAttribute("data-sequence-tab", "1");
    tab1.setAttribute("aria-selected", "false");
    tab1.offsetLeft = 190;
    tab1.offsetWidth = 180;
    tab1.offsetHeight = 44;
    const panel0 = env.document.createElement("section");
    panel0.setAttribute("data-sequence-panel", "0");
    const panel1 = env.document.createElement("section");
    panel1.setAttribute("data-sequence-panel", "1");
    panel1.setAttribute("hidden", "until-found");
    const glyph1 = env.document.createElement("svg");
    glyph1.className = "grimoire-glyph";
    panel1.append(glyph1);
    stage.append(slider, tab0, tab1, panel0, panel1);
    env.body.append(group, stage);

    const stopCurtain = initCurtainPortals();
    const stopTabs = initSequenceTabs();

    // Curtain keyboard ArrowRight switches wing 0 -> wing 1
    wings[0].dispatchEvent("focusin");
    assert.equal(group.getAttribute("data-has-active"), "true");
    assert.equal(wings[0].getAttribute("data-active"), "true");
    wings[0].dispatchEvent("keydown", { key: "ArrowRight" });
    assert.equal(wings[1].getAttribute("data-active"), "true");
    wings[1].dispatchEvent("keydown", { key: "Escape" });
    assert.equal(group.getAttribute("data-has-active"), null);

    // Tabs keyboard ArrowRight switches tab 0 -> tab 1, updates slider, hidden="until-found", SVG .is-drawing
    assert.equal(slider.style.getPropertyValue("--tab-x"), "0px");
    tab0.dispatchEvent("keydown", { key: "ArrowRight" });
    assert.equal(tab1.getAttribute("aria-selected"), "true");
    assert.equal(panel1.hidden, false);
    assert.equal(panel0.getAttribute("hidden"), "until-found");
    assert.equal(slider.style.getPropertyValue("--tab-x"), "190px");
    assert.equal(slider.style.getPropertyValue("--tab-w"), "180px");
    assert.ok(glyph1.classList.contains("is-drawing"), "switching tab must replay SVG stroke draw");

    // Ctrl+F beforematch on hidden panel0 reactivates tab0
    panel0.dispatchEvent("beforematch");
    assert.equal(tab0.getAttribute("aria-selected"), "true");
    assert.equal(panel0.hidden, false);

    stopTabs();
    stopCurtain();
  } finally {
    env.cleanup();
  }
});

test("all 6 bundled Classic IIFE scripts execute cleanly in isolated VM sandbox without runtime errors", async () => {
  const env = createDomHarness({ hoverFine: true, finePointer: true, desktopCurtain: true });
  try {
    const searchBtn = env.document.createElement("button");
    searchBtn.setAttribute("data-search-open", "");
    searchBtn.hidden = true;
    const searchDlg = env.document.createElement("dialog");
    searchDlg.id = "site-search-dialog";
    const mobileBar = env.document.createElement("div");
    mobileBar.className = "article-mobile-bar";
    mobileBar.setAttribute("data-article-mobile-bar", "");
    mobileBar.hidden = true;
    env.body.setAttribute("data-search-js", "static/search.test.js");
    env.body.setAttribute("data-search-index", "static/search-index.test.json");
    env.body.append(searchBtn, searchDlg, mobileBar);

    const sandbox = {
      window: env.window,
      document: env.document,
      Element: globalThis.Element,
      navigator: { clipboard: { writeText: async () => true } },
      requestAnimationFrame: globalThis.requestAnimationFrame,
      cancelAnimationFrame: globalThis.cancelAnimationFrame,
      IntersectionObserver: globalThis.IntersectionObserver,
      CustomEvent: class CustomEvent { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } },
      Event: class Event { constructor(type) { this.type = type; } },
      setTimeout,
      clearTimeout,
      queueMicrotask,
      performance: { now: () => 100 },
      CSS: { supports: () => false, escape: (s) => s },
    };
    sandbox.globalThis = sandbox;

    for (const spec of BUNDLE_SPECS) {
      const bundled = await bundleJsEntry({
        entryPath: spec.entryPath,
        root: projectRoot,
        outputPrefix: spec.prefix,
      });
      vm.runInNewContext(bundled.code, sandbox, { filename: bundled.relPath });
    }

    assert.equal(searchBtn.hidden, false, "bundled core IIFE must unhide [data-search-open]");
    assert.equal(mobileBar.hidden, false, "bundled page-article IIFE must unhide .article-mobile-bar");
    assert.equal(typeof env.window.__LAOLUO_CORE__?.writeClipboard, "function", "bundled core must expose __LAOLUO_CORE__");
    assert.equal(typeof env.window.__LAOLUO_SEARCH__?.open, "function", "bundled search must register __LAOLUO_SEARCH__");
    assert.equal(env.window.__LAOLUO_SEARCH__.getOfflineLinks().length, 7);
  } finally {
    env.cleanup();
  }
});
