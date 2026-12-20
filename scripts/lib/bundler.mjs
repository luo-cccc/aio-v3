import { lstat, readFile } from "node:fs/promises";
import { extname, join, posix, relative, resolve, sep } from "node:path";
import {
  ALLOWED_ASSET_EXTENSIONS,
  MAX_ASSET_BYTES,
  STATIC_EDGE_FILES,
  STYLE_FILES,
  hasLocalPathLeak,
} from "./config.mjs";
import { bundleSiteCss, extractAssetRefsFromCss, minifyCss } from "./css-bundler.mjs";
import { bundleSiteJs } from "./js-bundler.mjs";

export {
  ALLOWED_ASSET_EXTENSIONS,
  MAX_ASSET_BYTES,
  STATIC_EDGE_FILES,
  STYLE_FILES,
  extractAssetRefsFromCss,
  minifyCss,
};

export async function bundleStaticCode(root, { siteModel = null } = {}) {
  let guidesMap = null;
  if (siteModel?.allGuides?.length) {
    guidesMap = {};
    for (const guide of siteModel.allGuides) {
      guidesMap[guide.id] = { title: guide.title, url: guide.url };
    }
  }

  const [cssBundle, jsBundle] = await Promise.all([
    bundleSiteCss(root),
    bundleSiteJs(root, { guidesMap }),
  ]);

  const extraFiles = [
    ...Object.values(cssBundle.pageCssBundles || {}).map((b) => ({
      relPath: b.relPath,
      content: b.content,
    })),
    ...Object.values(jsBundle.pageJsBundles || {}).map((b) => ({
      relPath: b.relPath,
      content: b.code,
    })),
    { relPath: jsBundle.calcJsFile, content: jsBundle.calcJsContent },
  ];
  if (jsBundle.searchJsFile) {
    extraFiles.push({ relPath: jsBundle.searchJsFile, content: jsBundle.searchJsContent });
  }
  if (jsBundle.calcImporterFile) {
    extraFiles.push({ relPath: jsBundle.calcImporterFile, content: jsBundle.calcImporterContent });
  }
  if (jsBundle.calcOcrRefFile) {
    extraFiles.push({ relPath: jsBundle.calcOcrRefFile, content: jsBundle.calcOcrRefContent });
  }

  return {
    ...cssBundle,
    ...jsBundle,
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
