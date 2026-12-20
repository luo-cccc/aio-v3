import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CORE_STYLE_FILES,
  PAGE_STYLE_ENTRIES,
  hasLocalPathLeak,
  shortHash,
} from "./config.mjs";

const MATH_FN_RE = /(?:^|[^A-Za-z0-9_-])(?:calc|min|max|clamp)\($/i;
const SELECTOR_FN_RE = /(?:(?::(?:is|where|not|has))|(?:^|[^A-Za-z0-9_-])selector)\($/i;
const RULE_CONTAINER_AT_RULE_RE =
  /^@(?:layer|media|supports|container|scope|starting-style|document|(?:-[a-z]+-)?keyframes)(?=$|[\s.(])/i;
const COLLAPSE_PUNCT = new Set(["{", "}", ":", ";", ",", ">", "+", "~"]);
const MATH_KEEP_SPACE_PUNCT = new Set(["+", "-", "*", "/"]);
const NO_SPACE_AFTER = new Set(["{", "}", ":", ";", ",", ">", "~", "("]);

/**
 * Zero-dependency CSS minifier that strips comments and redundant whitespace around
 * `{ } : ; , > + ~` while preserving quoted strings, `url(...)`, math function
 * spacing (`calc`/`min`/`max`/`clamp`), media query `and (` spacing, and descendant
 * combinator spaces before `:` in selectors (including inside `@layer`/`@media`/
 * `@supports`/`@container`/`@scope`/`@starting-style` and `:is()`/`:not()`/`:has()`).
 */
export function minifyCss(css) {
  const source = String(css ?? "");
  const len = source.length;
  const parenStack = [];
  const blockStack = [];
  let mathDepth = 0;
  let preludeStart = 0;
  let out = "";
  let pendingSpace = false;

  const isIdentChar = (ch) => /[A-Za-z0-9_%.\-)#]/.test(ch);
  const isIdentStart = (ch) => /[A-Za-z0-9_\-.#(]/.test(ch);

  for (let i = 0; i < len; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    // Strip /* ... */ comments outside strings and unquoted url(...)
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const afterIdx = end === -1 ? len : end + 2;
      if (!pendingSpace && out.length > 0 && afterIdx < len) {
        const prevChar = out[out.length - 1];
        const nextChar = source[afterIdx];
        if (isIdentChar(prevChar) && isIdentStart(nextChar)) {
          pendingSpace = true;
        }
      }
      if (end === -1) break;
      i = end + 1;
      continue;
    }

    // Preserve quoted string literals verbatim
    if (ch === '"' || ch === "'") {
      if (pendingSpace) {
        out += " ";
        pendingSpace = false;
      }
      const quote = ch;
      out += quote;
      i += 1;
      while (i < len) {
        const sCh = source[i];
        out += sCh;
        if (sCh === "\\" && i + 1 < len) {
          i += 1;
          out += source[i];
        } else if (sCh === quote) {
          break;
        }
        i += 1;
      }
      continue;
    }

    // Preserve unquoted url(...) verbatim
    if (
      (ch === "u" || ch === "U") &&
      source.slice(i, i + 4).toLowerCase() === "url(" &&
      (i === 0 || !/[A-Za-z0-9_-]/.test(source[i - 1]))
    ) {
      let probe = i + 4;
      while (probe < len && /\s/.test(source[probe])) probe += 1;
      if (source[probe] !== '"' && source[probe] !== "'") {
        if (pendingSpace) {
          out += " ";
          pendingSpace = false;
        }
        out += "url(";
        i = probe;
        let urlContent = "";
        while (i < len && source[i] !== ")") {
          urlContent += source[i];
          i += 1;
        }
        out += urlContent.trimEnd();
        if (i < len && source[i] === ")") {
          out += ")";
        }
        continue;
      }
    }

    // Collapse whitespace runs
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f") {
      if (out.length > 0) {
        const last = out[out.length - 1];
        if (!NO_SPACE_AFTER.has(last) && !(last === "+" && mathDepth === 0)) {
          pendingSpace = true;
        }
      }
      continue;
    }

    if (ch === "(") {
      const lookback = out.slice(-12) + "(";
      const isMathFn = MATH_FN_RE.test(lookback);
      const isSelectorFn = !isMathFn && SELECTOR_FN_RE.test(lookback);
      parenStack.push(isMathFn ? "math" : isSelectorFn ? "selector" : "other");
      if (isMathFn) mathDepth += 1;
      if (pendingSpace) {
        out += " ";
        pendingSpace = false;
      }
      out += "(";
      continue;
    }

    if (ch === ")") {
      const popped = parenStack.pop();
      if (popped === "math") mathDepth = Math.max(0, mathDepth - 1);
      pendingSpace = false;
      out += ")";
      continue;
    }

    if (ch === "{") {
      const prelude = out.slice(preludeStart).trim();
      blockStack.push(RULE_CONTAINER_AT_RULE_RE.test(prelude) ? "rule" : "decl");
      pendingSpace = false;
      out += "{";
      preludeStart = out.length;
      continue;
    }

    if (ch === "}") {
      blockStack.pop();
      pendingSpace = false;
      out += "}";
      preludeStart = out.length;
      continue;
    }

    if (COLLAPSE_PUNCT.has(ch)) {
      if (mathDepth > 0 && MATH_KEEP_SPACE_PUNCT.has(ch)) {
        if (pendingSpace) {
          out += " ";
          pendingSpace = false;
        }
        out += ch;
        continue;
      }

      const inRuleContext =
        blockStack.length === 0 || blockStack[blockStack.length - 1] === "rule";
      const inSelectorParen =
        parenStack.length > 0 && parenStack[parenStack.length - 1] === "selector";
      if (ch === ":" && ((inRuleContext && parenStack.length === 0) || inSelectorParen)) {
        // Keep descendant combinator space before `:` in selectors (e.g. `.card :hover`,
        // `@layer pages { .card :focus-visible }`, `.prose :is(h2, .x :focus)`).
        if (pendingSpace) {
          out += " ";
        }
      }
      pendingSpace = false;
      out += ch;
      if (ch === ";" && parenStack.length === 0) {
        preludeStart = out.length;
      }
      while (
        i + 1 < len &&
        (source[i + 1] === " " ||
          source[i + 1] === "\t" ||
          source[i + 1] === "\r" ||
          source[i + 1] === "\n" ||
          source[i + 1] === "\f")
      ) {
        i += 1;
      }
      continue;
    }

    if (pendingSpace) {
      out += " ";
      pendingSpace = false;
    }
    out += ch;
  }

  return out.trim();
}

function normalizeAssetCandidate(raw) {
  const cleaned = String(raw ?? "")
    .replaceAll("&amp;", "&")
    .trim()
    .split(/[?#]/)[0];
  if (!cleaned) return "";
  try {
    return decodeURIComponent(cleaned);
  } catch {
    return cleaned;
  }
}

export function extractAssetRefsFromCss(css) {
  const refs = new Set();
  const source = String(css ?? "");
  for (const match of source.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
    const raw = normalizeAssetCandidate(match[1]);
    if (!raw || /^(?:data:|https?:|#)/i.test(raw)) continue;
    // CSS lives in public/static/<name>.<hash>.css, so ../assets/... resolves to assets/...
    const resolved = raw.startsWith("../assets/")
      ? raw.slice(3)
      : raw.startsWith("assets/")
        ? raw
        : "";
    if (resolved) refs.add(resolved);
  }
  return refs;
}

/**
 * Generic page/core CSS bundle helper (reused across Phase 0 & Phase 2 per-page splitting).
 */
export async function bundleCssGroup({ root, relPaths, outputPrefix }) {
  const cssParts = [];
  for (const relPath of relPaths) {
    const fullPath = join(root, relPath);
    const source = await readFile(fullPath, "utf8");
    if (hasLocalPathLeak(source)) {
      throw new Error(`Local path exposed in ${relPath}`);
    }
    cssParts.push(`/* === ${relPath} === */\n${source.trimEnd()}`);
  }
  const content = minifyCss(`${cssParts.join("\n\n")}\n`);
  const hash = shortHash(content);
  const relFile = `static/${outputPrefix}.${hash}.css`;
  return { content, hash, relPath: relFile, href: relFile };
}

function stripCssComments(source) {
  return String(source ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * Phase 2 8-layer CSS split bundler:
 * - static/core.<hash>.css (CORE_STYLE_FILES: 00-fonts .. 06-components, starts with `@layer reset,...`)
 * - static/page-{home,sections,article,mechanics,calculator,compat}.<hash>.css
 * Enforces zero `:root` declarations inside `src/styles/pages/*.css`.
 */
export async function bundleSiteCss(root) {
  const coreCss = await bundleCssGroup({
    root,
    relPaths: CORE_STYLE_FILES,
    outputPrefix: "core",
  });

  if (!/^@layer\s+reset\s*,\s*tokens\s*,\s*base\s*,\s*layout\s*,\s*primitives\s*,\s*components\s*,\s*pages\s*,\s*utilities\s*;/.test(coreCss.content)) {
    throw new Error(
      "static/core.<hash>.css must declare `@layer reset, tokens, base, layout, primitives, components, pages, utilities;` as its first rule.",
    );
  }

  const pageEntries = Object.entries(PAGE_STYLE_ENTRIES);
  const pageResults = await Promise.all(
    pageEntries.map(async ([pageKey, relPath]) => {
      const rawSource = await readFile(join(root, relPath), "utf8");
      const commentFree = stripCssComments(rawSource);
      if (/:root\b/i.test(commentFree)) {
        throw new Error(`${relPath} must not declare :root rules (centralize all tokens in src/styles/core/02-tokens.css).`);
      }
      const bundled = await bundleCssGroup({
        root,
        relPaths: [relPath],
        outputPrefix: `page-${pageKey}`,
      });
      return [pageKey, bundled];
    }),
  );

  const pageCssMap = {};
  const pageCssBundles = {};
  const allParts = [coreCss.content];
  for (const [pageKey, bundled] of pageResults) {
    pageCssMap[pageKey] = bundled.href;
    pageCssBundles[pageKey] = bundled;
    allParts.push(bundled.content);
  }

  const calcCss = pageCssBundles.calculator;
  const compatCss = pageCssBundles.compat;

  return {
    cssContent: coreCss.content,
    cssFile: coreCss.relPath,
    cssHref: coreCss.href,
    coreCssContent: coreCss.content,
    coreCssFile: coreCss.relPath,
    coreCssHref: coreCss.href,
    pageCssMap,
    pageCssBundles,
    calcCssContent: calcCss.content,
    calcCssFile: calcCss.relPath,
    calcCssHref: calcCss.href,
    compatCssContent: compatCss.content,
    compatCssFile: compatCss.relPath,
    compatCssHref: compatCss.href,
    allCssContent: allParts.join("\n"),
  };
}
