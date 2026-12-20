import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Script } from "node:vm";
import { lstat, readFile } from "node:fs/promises";
import { extname, join, posix, resolve, relative, sep } from "node:path";

const LOCAL_PATH_LEAK_RE = /(?:[A-Za-z]:\\Users\\|file:\/\/)/i;
const POSIX_LOCAL_PATH_RE = /(?<![:/\w])\/Users\//;

function hasLocalPathLeak(text) {
  return LOCAL_PATH_LEAK_RE.test(text) || POSIX_LOCAL_PATH_RE.test(text);
}

export const STYLE_FILES = Object.freeze([
  "00-fonts.css",
  "00-tokens.css",
  "01-base.css",
  "02-layout.css",
  "03-primitives.css",
  "04-home.css",
  "05-sections.css",
  "06-article.css",
]);

export const STATIC_EDGE_FILES = Object.freeze([
  "_headers",
  "_redirects",
  "robots.txt",
]);

export const ALLOWED_ASSET_EXTENSIONS = new Set([
  ".webp",
  ".jpg",
  ".jpeg",
  ".png",
  ".svg",
  ".avif",
  ".mp4",
  ".webm",
  ".ico",
  ".woff2",
]);

export const MAX_ASSET_BYTES = 20 * 1024 * 1024; // 20 MiB safety margin under Cloudflare's 25 MiB limit.

function shortHash(content) {
  return createHash("sha256").update(content, "utf8").digest("hex").slice(0, 8);
}

const MATH_FN_RE = /(?:^|[^A-Za-z0-9_-])(?:calc|min|max|clamp)\($/i;
const COLLAPSE_PUNCT = new Set(["{", "}", ":", ";", ",", ">", "+", "~"]);
const MATH_KEEP_SPACE_PUNCT = new Set(["+", "-", "*", "/"]);
const NO_SPACE_AFTER = new Set(["{", "}", ":", ";", ",", ">", "~", "("]);

/**
 * Zero-dependency CSS minifier that strips comments and redundant whitespace around
 * `{ } : ; , > + ~` while preserving quoted strings, `url(...)`, math function
 * spacing (`calc`/`min`/`max`/`clamp`), and media query `and (` spacing.
 */
export function minifyCss(css) {
  const source = String(css ?? "");
  const len = source.length;
  const parenStack = [];
  let mathDepth = 0;
  let braceDepth = 0;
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
      const lookback = out.slice(-8) + "(";
      const isMathFn = MATH_FN_RE.test(lookback);
      parenStack.push(isMathFn);
      if (isMathFn) mathDepth += 1;
      if (pendingSpace) {
        out += " ";
        pendingSpace = false;
      }
      out += "(";
      continue;
    }

    if (ch === ")") {
      const poppedMath = parenStack.pop();
      if (poppedMath) mathDepth = Math.max(0, mathDepth - 1);
      pendingSpace = false;
      out += ")";
      continue;
    }

    if (ch === "{") {
      braceDepth += 1;
      pendingSpace = false;
      out += "{";
      continue;
    }

    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      pendingSpace = false;
      out += "}";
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

      if (ch === ":" && braceDepth === 0 && parenStack.length === 0) {
        // Keep descendant combinator space before `:` in selectors (e.g. `.card :hover`)
        if (pendingSpace) {
          out += " ";
        }
      }
      pendingSpace = false;
      out += ch;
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

export async function bundleStaticCode(root) {
  const cssParts = [];
  for (const filename of STYLE_FILES) {
    const filePath = join(root, "src/styles", filename);
    const source = await readFile(filePath, "utf8");
    if (/C:\\Users\\|file:\/\//i.test(source)) {
      throw new Error(`Local path exposed in src/styles/${filename}`);
    }
    cssParts.push(`/* === ${filename} === */\n${source.trimEnd()}`);
  }
  const cssContent = minifyCss(`${cssParts.join("\n\n")}\n`);
  const cssHash = shortHash(cssContent);
  const cssFile = `static/site.${cssHash}.css`;

  const jsSourcePath = join(root, "src/js/site.js");
  const jsContent = await readFile(jsSourcePath, "utf8");
  if (hasLocalPathLeak(jsContent)) {
    throw new Error("Local path exposed in src/js/site.js");
  }
  const syntaxCheck = spawnSync(process.execPath, ["--check", jsSourcePath], { encoding: "utf8" });
  if (syntaxCheck.status !== 0) {
    throw new Error(`JavaScript syntax error in src/js/site.js: ${syntaxCheck.stderr || syntaxCheck.stdout}`);
  }
  const jsHash = shortHash(jsContent);
  const jsFile = `static/site.${jsHash}.js`;

  // On-demand calculator bundle (zero bytes added to non-calculator pages)
  const calcCssPath = join(root, "src/styles/calculator.css");
  const calcCssRaw = await readFile(calcCssPath, "utf8");
  if (hasLocalPathLeak(calcCssRaw)) {
    throw new Error("Local path exposed in src/styles/calculator.css");
  }
  const calcCssContent = minifyCss(`/* === calculator.css === */\n${calcCssRaw.trimEnd()}\n`);
  const calcCssHash = shortHash(calcCssContent);
  const calcCssFile = `static/calculator.${calcCssHash}.css`;

  const calcDataPath = join(root, "content/calculator/s2-data.json");
  const calcEnginePath = join(root, "src/js/calculator/engine.js");
  const calcImporterPath = join(root, "src/js/calculator/importer.js");
  const calcUiPath = join(root, "src/js/calculator/ui.js");
  const calcOcrRefPath = join(root, "src/js/calculator/ocr-ref.js");
  const [calcDataRaw, calcEngineSrc, calcImporterSrc, calcUiSrc, calcOcrRefRaw] = await Promise.all([
    readFile(calcDataPath, "utf8"),
    readFile(calcEnginePath, "utf8"),
    readFile(calcImporterPath, "utf8"),
    readFile(calcUiPath, "utf8"),
    readFile(calcOcrRefPath, "utf8").catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }),
  ]);
  for (const [label, text] of [
    ["content/calculator/s2-data.json", calcDataRaw],
    ["src/js/calculator/engine.js", calcEngineSrc],
    ["src/js/calculator/importer.js", calcImporterSrc],
    ["src/js/calculator/ui.js", calcUiSrc],
  ]) {
    if (hasLocalPathLeak(text)) {
      throw new Error(`Local path exposed in ${label}`);
    }
  }
  const extraFiles = [];
  let calcOcrRefFile = "";
  let calcOcrRefHref = "";
  let calcOcrRefContent = "";
  if (calcOcrRefRaw !== null) {
    if (hasLocalPathLeak(calcOcrRefRaw)) {
      throw new Error("Local path exposed in src/js/calculator/ocr-ref.js");
    }
    try {
      new Script(calcOcrRefRaw, { filename: "static/calc-ocr-ref.js" });
    } catch (error) {
      throw new Error(`JavaScript syntax error in src/js/calculator/ocr-ref.js: ${error.message}`);
    }
    const ocrHash = shortHash(calcOcrRefRaw);
    calcOcrRefFile = `static/calc-ocr-ref.${ocrHash}.js`;
    calcOcrRefHref = calcOcrRefFile;
    calcOcrRefContent = calcOcrRefRaw;
    extraFiles.push({ relPath: calcOcrRefFile, content: calcOcrRefContent });
  }
  const calcDataObj = JSON.parse(calcDataRaw);
  const calcJsContent = `(function () {\n"use strict";\nconst CALC_DATA = ${JSON.stringify(calcDataObj)};\nconst CALC_ENGINE = (function () {\nconst module = { exports: {} };\nconst exports = module.exports;\n${calcEngineSrc}\nreturn module.exports;\n})();\nconst CALC_IMPORTER = (function () {\nconst module = { exports: {} };\nconst exports = module.exports;\n${calcImporterSrc}\nreturn module.exports;\n})();\nwindow.__LAOLUO_CALC_BOOTSTRAP__ = { data: CALC_DATA, engine: CALC_ENGINE, importer: CALC_IMPORTER, ocrRefHref: ${JSON.stringify(calcOcrRefHref)} };\n${calcUiSrc}\n})();\n`;
  try {
    // Verify combined classic-script syntax in memory before writing.
    new Script(calcJsContent, { filename: "static/calculator.js" });
  } catch (error) {
    throw new Error(`JavaScript syntax error in bundled calculator.js: ${error.message}`);
  }
  const calcJsHash = shortHash(calcJsContent);
  const calcJsFile = `static/calculator.${calcJsHash}.js`;
  extraFiles.unshift(
    { relPath: calcCssFile, content: calcCssContent },
    { relPath: calcJsFile, content: calcJsContent },
  );

  return {
    cssContent,
    cssFile,
    cssHref: cssFile,
    jsContent,
    jsFile,
    jsHref: jsFile,
    calcCssContent,
    calcCssFile,
    calcCssHref: calcCssFile,
    calcJsContent,
    calcJsFile,
    calcJsHref: calcJsFile,
    calcOcrRefContent,
    calcOcrRefFile,
    calcOcrRefHref,
    extraFiles,
  };
}

export async function readStaticEdgeFiles(root) {
  const results = [];
  for (const filename of STATIC_EDGE_FILES) {
    const filePath = join(root, "src/static", filename);
    const content = await readFile(filePath, "utf8");
    if (hasLocalPathLeak(content)) {
      throw new Error(`Local path exposed in src/static/${filename}`);
    }
    results.push({ relPath: filename, content });
  }
  return results;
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

export function extractAssetRefsFromModel(siteModel) {
  const refs = new Set();
  const seen = new WeakSet();

  const walk = (value) => {
    if (!value) return;
    if (typeof value === "string") {
      if (value.startsWith("assets/")) {
        refs.add(normalizeAssetCandidate(value));
      }
      return;
    }
    if (typeof value !== "object") return;
    if (value instanceof Map) {
      for (const entry of value.values()) walk(entry);
      return;
    }
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    for (const key of Object.keys(value)) {
      if (key === "sourcePath") continue;
      walk(value[key]);
    }
  };

  walk(siteModel);
  return refs;
}

export function extractAssetRefsFromHtml(html) {
  const refs = new Set();
  const source = String(html ?? "");

  // href, src, poster, data-lightbox-src, data-src
  for (const match of source.matchAll(/\b(?:href|src|poster|data-lightbox-src|data-src)="([^"]+)"/gi)) {
    const candidate = normalizeAssetCandidate(match[1]);
    if (candidate.startsWith("assets/")) refs.add(candidate);
  }

  // srcset & imagesrcset comma-separated candidates
  for (const match of source.matchAll(/\b(?:srcset|imagesrcset)="([^"]+)"/gi)) {
    for (const part of match[1].split(",")) {
      const token = part.trim().split(/\s+/)[0];
      const candidate = normalizeAssetCandidate(token);
      if (candidate.startsWith("assets/")) refs.add(candidate);
    }
  }

  return refs;
}

export function extractAssetRefsFromCss(css) {
  const refs = new Set();
  const source = String(css ?? "");
  for (const match of source.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
    const raw = normalizeAssetCandidate(match[1]);
    if (!raw || /^(?:data:|https?:|#)/i.test(raw)) continue;
    // CSS lives in public/static/site.<hash>.css, so ../assets/... resolves to assets/...
    const resolved = raw.startsWith("../assets/")
      ? raw.slice(3)
      : raw.startsWith("assets/")
        ? raw
        : "";
    if (resolved) refs.add(resolved);
  }
  return refs;
}

export function validateAssetRelPath(relPath) {
  const raw = String(relPath ?? "");
  if (!raw || raw.includes("\\") || raw.startsWith("/")) {
    throw new Error(`Invalid asset path: ${raw}`);
  }
  const segments = raw.split("/");
  if (segments.some((part) => !part || part === "." || part === "..")) {
    throw new Error(`Path traversal or malformed asset path rejected: ${raw}`);
  }
  const normalized = posix.normalize(raw);
  if (!normalized.startsWith("assets/")) {
    throw new Error(`Referenced asset must reside inside assets/: ${raw}`);
  }
  if (normalized === "assets/archive" || normalized.startsWith("assets/archive/")) {
    throw new Error(`Archived asset must not be published: ${raw}`);
  }
  if (!/^[\w./-]+$/.test(normalized)) {
    throw new Error(`Asset path contains unsupported characters: ${raw}`);
  }
  const ext = extname(normalized).toLowerCase();
  if (!ALLOWED_ASSET_EXTENSIONS.has(ext)) {
    throw new Error(`Disallowed asset extension '${ext || "(none)"}' for ${raw}`);
  }
  return normalized;
}

export async function collectAndValidateAssets({
  root,
  siteModel,
  pages = [],
  cssContent = "",
  maxBytes = MAX_ASSET_BYTES,
}) {
  const allRefs = new Set();
  for (const ref of extractAssetRefsFromModel(siteModel)) allRefs.add(ref);
  for (const page of pages) {
    for (const ref of extractAssetRefsFromHtml(page.html)) allRefs.add(ref);
  }
  for (const ref of extractAssetRefsFromCss(cssContent)) allRefs.add(ref);

  const assetsRoot = resolve(root, "assets");
  const validated = [];

  for (const rawRef of [...allRefs].sort((a, b) => a.localeCompare(b, "en"))) {
    const relPath = validateAssetRelPath(rawRef);
    const sourcePath = resolve(root, relPath);
    const relCheck = relative(assetsRoot, sourcePath).split(sep).join("/");
    if (!relCheck || relCheck.startsWith("..") || relCheck.startsWith("/")) {
      throw new Error(`Asset escapes assets/ directory: ${rawRef}`);
    }

    const info = await lstat(sourcePath).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!info) {
      throw new Error(`Missing referenced asset file: ${relPath}`);
    }
    if (!info.isFile() || info.isSymbolicLink()) {
      throw new Error(`Referenced asset must be a regular file (no symlinks): ${relPath}`);
    }
    if (info.size >= maxBytes) {
      const mib = (info.size / 1024 / 1024).toFixed(2);
      throw new Error(`Asset exceeds 20 MiB safety limit (${mib} MiB): ${relPath}`);
    }

    if (extname(relPath).toLowerCase() === ".svg") {
      const svgText = await readFile(sourcePath, "utf8");
      if (/C:\\Users\\|file:\/\//i.test(svgText)) {
        throw new Error(`Local path exposed in SVG asset: ${relPath}`);
      }
    }

    validated.push({
      relPath,
      sourcePath,
      size: info.size,
    });
  }

  return validated;
}
