import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { lstat, readFile } from "node:fs/promises";
import { extname, join, posix, resolve, relative, sep } from "node:path";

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
  const cssContent = `${cssParts.join("\n\n")}\n`;
  const cssHash = shortHash(cssContent);
  const cssFile = `static/site.${cssHash}.css`;

  const jsSourcePath = join(root, "src/js/site.js");
  const jsContent = await readFile(jsSourcePath, "utf8");
  if (/C:\\Users\\|file:\/\//i.test(jsContent)) {
    throw new Error("Local path exposed in src/js/site.js");
  }
  const syntaxCheck = spawnSync(process.execPath, ["--check", jsSourcePath], { encoding: "utf8" });
  if (syntaxCheck.status !== 0) {
    throw new Error(`JavaScript syntax error in src/js/site.js: ${syntaxCheck.stderr || syntaxCheck.stdout}`);
  }
  const jsHash = shortHash(jsContent);
  const jsFile = `static/site.${jsHash}.js`;

  return {
    cssContent,
    cssFile,
    cssHref: cssFile,
    jsContent,
    jsFile,
    jsHref: jsFile,
  };
}

export async function readStaticEdgeFiles(root) {
  const results = [];
  for (const filename of STATIC_EDGE_FILES) {
    const filePath = join(root, "src/static", filename);
    const content = await readFile(filePath, "utf8");
    if (/C:\\Users\\|file:\/\//i.test(content)) {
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
