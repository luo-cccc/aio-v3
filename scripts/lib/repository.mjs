import { spawnSync } from "node:child_process";
import { copyFile, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  ALLOWED_ASSET_EXTENSIONS,
  MAX_ASSET_BYTES,
  bundleStaticCode,
  collectAndValidateAssets,
  readStaticEdgeFiles,
} from "./bundler.mjs";
import {
  LEGACY_SINGER_COMBO_IDS,
  LEGACY_SINGER_GUIDE_URLS,
  loadSiteModel,
} from "./content.mjs";
import { collectAssetImageDimensions } from "./image-dimensions.mjs";

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export const REQUIRED_CORE_PAGES = Object.freeze([
  "index.html",
  "gvg.html",
  "pve.html",
  "combos.html",
  "calculator.html",
  "singer.html",
  "videos.html",
  "about.html",
  "guides.html",
]);

const BUILT_ALLOWED_EXTENSIONS = new Set([
  ".html",
  ".css",
  ".js",
  ".json",
  ".txt",
  ...ALLOWED_ASSET_EXTENSIONS,
]);

const BUILT_SPECIAL_FILES = new Set(["_headers", "_redirects"]);

export function stripJsonComments(source) {
  let result = "";
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        result += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      result += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    result += ch;
  }
  return result;
}

export async function checkWranglerConfig(root = projectRoot) {
  const raw = await readFile(join(root, "wrangler.jsonc"), "utf8");
  const config = JSON.parse(stripJsonComments(raw));
  if (config.name !== "aio-v3") {
    throw new Error(`wrangler.jsonc name must remain 'aio-v3', got: ${config.name}`);
  }
  if (config.assets?.directory !== "./public") {
    throw new Error(`wrangler.jsonc assets.directory must remain './public', got: ${config.assets?.directory}`);
  }
  return config;
}

// Only generated directories may be recursively replaced by the build.
export async function resolveOutputDirectory(requested = "public", root = projectRoot) {
  const output = resolve(root, requested);
  const relativePath = relative(root, output).split(sep).join("/");
  if (relativePath !== "public" && !/^\.tmp\/releases\/[\w-]+$/.test(relativePath)) {
    throw new Error("Output must be public or .tmp/releases/<name> (letters, numbers, _ and -).");
  }
  let current = root;
  for (const part of relativePath.split("/")) {
    current = join(current, part);
    const info = await lstat(current).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (info && (!info.isDirectory() || info.isSymbolicLink())) {
      throw new Error(`Output path must contain only real directories: ${current}`);
    }
  }
  return output;
}

function requireHttpsUrl(value, label) {
  let url;
  try {
    url = new URL(String(value ?? ""));
  } catch {
    throw new Error(`Invalid ${label} URL: ${value}`);
  }
  if (url.protocol !== "https:") {
    throw new Error(`${label} URL must use HTTPS: ${value}`);
  }
}

function hasLocalPathLeak(text) {
  return /(?:[A-Za-z]:\\Users\\|file:\/\/)/i.test(text) || /(?<![:/\w])\/Users\//.test(text);
}

function assertNoLocalPathsInValue(value, label, seen = new WeakSet()) {
  if (!value) return;
  if (typeof value === "string") {
    if (hasLocalPathLeak(value)) {
      throw new Error(`Local filesystem path exposed in ${label}`);
    }
    return;
  }
  if (typeof value !== "object") return;
  if (value instanceof Map) {
    for (const v of value.values()) assertNoLocalPathsInValue(v, label, seen);
    return;
  }
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) assertNoLocalPathsInValue(item, label, seen);
    return;
  }
  for (const [key, val] of Object.entries(value)) {
    if (key === "sourcePath") continue;
    assertNoLocalPathsInValue(val, `${label}.${key}`, seen);
  }
}

export function validateSiteModel(siteModel) {
  const { site, demoness, singer, allGuides, allCombos, byId } = siteModel;
  if (!site || typeof site !== "object") {
    throw new Error("Missing site configuration (content/site.json).");
  }
  if ("videos" in site) {
    throw new Error("Individual video entries are no longer supported; use platforms instead.");
  }
  if (!site.profile?.name || !site.profile?.avatar || !site.profile?.wechat) {
    throw new Error("site.json profile requires name, avatar, and wechat.");
  }
  if (!Array.isArray(site.platforms) || site.platforms.length === 0) {
    throw new Error("At least one platform link is required in content/site.json.");
  }

  assertNoLocalPathsInValue(siteModel, "siteModel");

  // Validate platforms
  const platformIds = new Set();
  for (const platform of site.platforms) {
    if (!platform?.id || platformIds.has(platform.id)) {
      throw new Error(`Missing or duplicate platform id: ${platform?.id}`);
    }
    platformIds.add(platform.id);
    if (!platform.name) throw new Error(`Missing platform name: ${platform.id}`);
    if (!platform.url) throw new Error(`Missing platform URL: ${platform.id}`);
    requireHttpsUrl(platform.url, `platform '${platform.name}'`);
  }

  // Validate showcases referenced by sections
  for (const [sectionLabel, section] of [
    ["demoness.gvg", demoness?.gvg?.section],
    ["demoness.pve", demoness?.pve?.section],
    ["singer", singer?.section],
  ]) {
    if (!section || typeof section !== "object") {
      throw new Error(`Missing section metadata for ${sectionLabel}`);
    }
    if (section.showcaseId && !byId.showcases.has(section.showcaseId)) {
      throw new Error(`Section ${sectionLabel} references unknown showcaseId: ${section.showcaseId}`);
    }
  }

  // Validate guides (unique IDs, unique URLs, unique section IDs, cross-refs)
  const guideIds = new Set();
  const guideUrls = new Set();
  for (const guide of allGuides) {
    if (!guide.id || guideIds.has(guide.id)) {
      throw new Error(`Missing or duplicate guides id: ${guide.id}`);
    }
    guideIds.add(guide.id);

    if (!guide.url || guideUrls.has(guide.url)) {
      throw new Error(`Missing or duplicate guide URL: ${guide.url}`);
    }
    guideUrls.add(guide.url);

    if (guide.videoIds?.length) {
      throw new Error(`${guide.id} must not reference individual videoIds`);
    }

    const sectionIds = new Set();
    for (const section of guide.sections || []) {
      if (!section.id || sectionIds.has(section.id)) {
        throw new Error(`Duplicate or missing section id in ${guide.id}`);
      }
      sectionIds.add(section.id);
    }
  }

  // Validate combo branches & combos
  const allBranchIds = new Set();
  const branchSetsByClass = new Map();
  for (const [classId, comboGroup] of [
    ["demoness", demoness?.combos],
    ["singer", singer?.combos],
  ]) {
    const classBranches = new Set();
    for (const branch of comboGroup?.branches || []) {
      if (!branch?.id || allBranchIds.has(branch.id)) {
        throw new Error(`Missing or duplicate combo branch id: ${branch?.id}`);
      }
      allBranchIds.add(branch.id);
      classBranches.add(branch.id);
    }
    branchSetsByClass.set(classId, classBranches);
  }

  const comboIds = new Set();
  for (const combo of allCombos) {
    if (!combo.id || comboIds.has(combo.id)) {
      throw new Error(`Missing or duplicate combos id: ${combo.id}`);
    }
    comboIds.add(combo.id);

    if (combo.videoId) {
      throw new Error(`${combo.id} must not reference individual videoId`);
    }

    const allowedBranches = branchSetsByClass.get(combo.classId) || allBranchIds;
    if (!combo.branch || !allowedBranches.has(combo.branch)) {
      throw new Error(`${combo.id} references missing combo branch id: ${combo.branch}`);
    }

    if (combo.guideId && !guideIds.has(combo.guideId)) {
      throw new Error(`${combo.id} references missing guides id: ${combo.guideId}`);
    }

    if (combo.code && !/^\[\[[A-Za-z0-9]+\]\]$/.test(combo.code)) {
      throw new Error(`Invalid combo code format: ${combo.id}`);
    }
  }

  // Cross-check guide.comboIds -> combos
  for (const guide of allGuides) {
    for (const comboId of guide.comboIds || []) {
      if (!comboIds.has(comboId)) {
        throw new Error(`${guide.id} references missing combos id: ${comboId}`);
      }
    }
  }

  // Validate Demoness dual-pathway mechanics (single source of truth)
  const mechanics = demoness?.mechanics;
  if (!mechanics || typeof mechanics !== "object") {
    throw new Error("Missing Demoness mechanics configuration (content/demoness/mechanics.json).");
  }
  for (const key of ["progression", "branches", "scenarios", "pvxDiffs", "resources", "skills", "pendingTests"]) {
    if (!Array.isArray(mechanics[key]) || mechanics[key].length === 0) {
      throw new Error(`Demoness mechanics requires non-empty '${key}' array.`);
    }
  }
  if (mechanics.branches.length < 2) {
    throw new Error("Demoness mechanics must define at least 2 pathway branches (melee & ranged).");
  }
  const branchIds = new Set();
  for (const branch of mechanics.branches) {
    if (!branch?.id || branchIds.has(branch.id)) {
      throw new Error(`Missing or duplicate mechanics branch id: ${branch?.id}`);
    }
    branchIds.add(branch.id);
    if (!branch.engine?.name || !Array.isArray(branch.spineNodes) || branch.spineNodes.length === 0) {
      throw new Error(`Mechanics branch '${branch.id}' requires engine and spineNodes.`);
    }
    if (!Array.isArray(branch.choices) || branch.choices.length === 0) {
      throw new Error(`Mechanics branch '${branch.id}' requires mutually exclusive choices.`);
    }
    if (Array.isArray(branch.loadouts)) {
      for (const loadout of branch.loadouts) {
        if (!Array.isArray(loadout?.slots) || loadout.slots.length !== 4) {
          throw new Error(`Mechanics branch '${branch.id}' loadout '${loadout?.name}' must define exactly 4 normal slots.`);
        }
      }
    }
    for (const choice of branch.choices) {
      if (!choice?.left?.name || !choice?.right?.name) {
        throw new Error(`Mechanics branch '${branch.id}' has incomplete choice entry.`);
      }
    }
  }
  const scenarioIds = new Set();
  for (const scenario of mechanics.scenarios) {
    if (!scenario?.id || scenarioIds.has(scenario.id)) {
      throw new Error(`Missing or duplicate mechanics scenario id: ${scenario?.id}`);
    }
    scenarioIds.add(scenario.id);
    if (!scenario.melee?.title || !scenario.ranged?.title) {
      throw new Error(`Mechanics scenario '${scenario.id}' requires melee and ranged comparison entries.`);
    }
  }
  const skillIds = new Set();
  for (const skill of mechanics.skills) {
    if (!skill?.id || skillIds.has(skill.id)) {
      throw new Error(`Missing or duplicate mechanics skill id: ${skill?.id}`);
    }
    skillIds.add(skill.id);
    if (!Array.isArray(skill.categories) || skill.categories.length === 0) {
      throw new Error(`Mechanics skill '${skill.id}' requires non-empty categories array.`);
    }
  }

  // Enforce legacy Singer guide URLs & combo IDs remain intact
  for (const legacyUrl of LEGACY_SINGER_GUIDE_URLS) {
    if (!guideUrls.has(legacyUrl)) {
      throw new Error(`Missing required legacy Singer guide URL: ${legacyUrl}`);
    }
  }
  for (const legacyComboId of LEGACY_SINGER_COMBO_IDS) {
    if (!comboIds.has(legacyComboId)) {
      throw new Error(`Missing required legacy Singer combo id: ${legacyComboId}`);
    }
  }

  // Validate S2 unified calculator configuration
  const calc = siteModel.calculator;
  if (!calc || typeof calc !== "object") {
    throw new Error("Missing S2 calculator configuration (content/calculator/s2-data.json).");
  }
  if (!Array.isArray(calc.combat) || calc.combat.length !== 151) {
    throw new Error("Calculator combat table must contain exactly 151 levels (0..150).");
  }
  if (!Array.isArray(calc.pathways) || calc.pathways.length !== 7) {
    throw new Error("Calculator pathways must contain exactly 7 entries.");
  }
  for (const pw of calc.pathways) {
    if (!pw?.id || !pw?.name || !Number.isFinite(pw.mul) || pw.mul <= 0) {
      throw new Error(`Invalid calculator pathway entry: ${JSON.stringify(pw)}`);
    }
  }
  if (!Array.isArray(calc.dungeons) || calc.dungeons.length !== 8) {
    throw new Error("Calculator dungeons must contain exactly 8 S2 dungeons.");
  }
  for (const dg of calc.dungeons) {
    if (!dg?.id || !dg?.name || !Number.isFinite(dg.combatLv) || !Number.isFinite(dg.def)) {
      throw new Error(`Invalid calculator dungeon entry: ${JSON.stringify(dg)}`);
    }
  }
  if (!Array.isArray(calc.pvpOffensePresets) || calc.pvpOffensePresets.length !== 3) {
    throw new Error("Calculator pvpOffensePresets must contain exactly 3 presets.");
  }
  if (!Array.isArray(calc.pvpDefensePresets) || calc.pvpDefensePresets.length !== 3) {
    throw new Error("Calculator pvpDefensePresets must contain exactly 3 presets.");
  }
  const calcRaw = JSON.stringify(calc);
  for (const banned of ["白沐", "baimu", "500 评分"]) {
    if (calcRaw.includes(banned)) {
      throw new Error(`Calculator data must not contain forbidden term: ${banned}`);
    }
  }
}

function extractHtmlIds(html) {
  const ids = new Set();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    ids.add(match[1]);
  }
  return ids;
}

function resolveLocalUrl(pagePath, rawUrl, emittedFiles, idsByPage, kind) {
  const url = rawUrl.replaceAll("&amp;", "&").trim();
  if (!url) return;

  if (/^(?:javascript|vbscript):/i.test(url)) {
    throw new Error(`${pagePath} contains disallowed ${kind} protocol: ${url}`);
  }
  if (/^(?:https?:|mailto:|tel:|data:|\/\/)/i.test(url)) {
    return;
  }
  if (url.startsWith("#")) {
    const fragment = decodeURIComponent(url.slice(1));
    const pageIds = idsByPage.get(pagePath);
    if (fragment && pageIds && !pageIds.has(fragment)) {
      throw new Error(`${pagePath} references missing same-page anchor #${fragment}`);
    }
    return;
  }
  if (url.startsWith("/")) {
    throw new Error(`${pagePath} uses root-absolute ${kind} '${url}'; use relative paths so file:// and preview work.`);
  }

  const [beforeHash, rawHash] = url.split("#");
  const targetPath = decodeURIComponent(beforeHash.split("?")[0]);
  const resolved = posix.normalize(posix.join(posix.dirname(pagePath) === "." ? "" : posix.dirname(pagePath), targetPath));
  if (resolved.startsWith("..") || !emittedFiles.has(resolved)) {
    throw new Error(`${pagePath} references missing emitted file (${kind}): ${rawUrl} -> ${resolved}`);
  }

  if (rawHash && resolved.endsWith(".html")) {
    const fragment = decodeURIComponent(rawHash);
    const targetIds = idsByPage.get(resolved);
    if (fragment && targetIds && !targetIds.has(fragment)) {
      throw new Error(`${pagePath} references missing anchor '${resolved}#${fragment}'`);
    }
  }
}

export function validateRenderedArtifacts({ pages, bundle, assets, staticFiles, siteModel }) {
  const pageMap = new Map();
  for (const page of pages) {
    if (!page?.path || typeof page.html !== "string") {
      throw new Error(`Invalid rendered page entry: ${JSON.stringify(page?.path)}`);
    }
    if (!/^[\w./-]+\.html$/i.test(page.path) || page.path.startsWith("/") || page.path.includes("..")) {
      throw new Error(`Invalid rendered page path: ${page.path}`);
    }
    if (pageMap.has(page.path)) {
      throw new Error(`Duplicate rendered page path: ${page.path}`);
    }
    pageMap.set(page.path, page.html);
  }

  const emittedFiles = new Set([
    ...pageMap.keys(),
    bundle.cssFile,
    bundle.jsFile,
    ...(bundle.extraFiles || []).map((file) => file.relPath),
    ...assets.map((asset) => asset.relPath),
    ...staticFiles.map((file) => file.relPath),
  ]);

  // Verify core pages, compat stubs, and every guide URL are emitted
  for (const requiredPage of REQUIRED_CORE_PAGES) {
    if (!pageMap.has(requiredPage)) {
      throw new Error(`Missing required generated page: ${requiredPage}`);
    }
  }
  for (const guide of siteModel.allGuides) {
    if (!pageMap.has(guide.url)) {
      throw new Error(`Missing generated guide page for '${guide.id}': ${guide.url}`);
    }
  }

  const idsByPage = new Map();
  for (const [pagePath, html] of pageMap) {
    if (hasLocalPathLeak(html)) {
      throw new Error(`Local filesystem path exposed in rendered HTML: ${pagePath}`);
    }
    idsByPage.set(pagePath, extractHtmlIds(html));
  }

  // Validate all links, images, posters, srcsets, and meta refreshes across all HTML pages
  for (const [pagePath, html] of pageMap) {
    for (const match of html.matchAll(/\b(href|src|poster|data-lightbox-src|data-src)="([^"]+)"/gi)) {
      resolveLocalUrl(pagePath, match[2], emittedFiles, idsByPage, match[1]);
    }
    for (const match of html.matchAll(/\b(srcset|imagesrcset)="([^"]+)"/gi)) {
      for (const candidate of match[2].split(",")) {
        const token = candidate.trim().split(/\s+/)[0];
        if (token) resolveLocalUrl(pagePath, token, emittedFiles, idsByPage, match[1]);
      }
    }
    for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = match[0];
      if (!/\bhttp-equiv="refresh"/i.test(tag)) continue;
      const contentMatch = tag.match(/\bcontent="[^"]*url=([^";\s]+)"/i);
      if (contentMatch) resolveLocalUrl(pagePath, contentMatch[1], emittedFiles, idsByPage, "meta-refresh");
    }
  }

  // Verify Singer legacy combo codes and #combo-* anchors are preserved verbatim
  const combosHtml = pageMap.get("combos.html");
  const combosIds = idsByPage.get("combos.html");
  const singerHtml = pageMap.get("singer.html");
  for (const combo of siteModel.singer.combos.items) {
    if (combo.code) {
      if (!combosHtml.includes(combo.code)) {
        throw new Error(`combos.html is missing verbatim Singer combo code: ${combo.id}`);
      }
      if (!singerHtml.includes(combo.code)) {
        throw new Error(`singer.html is missing verbatim Singer combo code: ${combo.id}`);
      }
    }
    if (!combosIds.has(`combo-${combo.id}`)) {
      throw new Error(`combos.html is missing legacy anchor id="combo-${combo.id}"`);
    }
  }

  // Verify WeChat contact and external platform URLs appear on index.html
  const indexHtml = pageMap.get("index.html");
  if (!indexHtml.includes(siteModel.site.profile.wechat)) {
    throw new Error(`index.html is missing creator WeChat ID: ${siteModel.site.profile.wechat}`);
  }
  for (const platform of siteModel.site.platforms) {
    const escapedUrl = platform.url.replaceAll("&", "&amp;");
    if (!indexHtml.includes(platform.url) && !indexHtml.includes(escapedUrl)) {
      throw new Error(`index.html is missing platform link: ${platform.id}`);
    }
  }

  return { emittedFiles, pageMap, idsByPage };
}

async function listFilesRecursive(dir, baseDir = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    const relPath = relative(baseDir, fullPath).split(sep).join("/");
    const info = await lstat(fullPath);
    if (info.isSymbolicLink()) {
      throw new Error(`Symbolic link is not allowed in built output: ${relPath}`);
    }
    if (info.isDirectory()) {
      files.push(...(await listFilesRecursive(fullPath, baseDir)));
    } else if (info.isFile()) {
      files.push({ relPath, fullPath, size: info.size });
    }
  }
  return files;
}

export async function validateBuiltOutput(outputDir, siteModel) {
  const files = await listFilesRecursive(outputDir);
  const fileSet = new Set(files.map((f) => f.relPath));
  const pages = [];
  let cssFile = null;
  let jsFile = null;
  const extraFiles = [];
  const assets = [];
  const staticFiles = [];

  for (const file of files) {
    if (file.size >= MAX_ASSET_BYTES) {
      const mib = (file.size / 1024 / 1024).toFixed(2);
      throw new Error(`Built file exceeds 20 MiB safety limit (${mib} MiB): ${file.relPath}`);
    }

    const ext = extname(file.relPath).toLowerCase();
    if (!BUILT_SPECIAL_FILES.has(file.relPath) && !BUILT_ALLOWED_EXTENSIONS.has(ext)) {
      throw new Error(`Unexpected non-deployable file in built output: ${file.relPath}`);
    }

    if (/\.(html|css|js|json|svg)$/i.test(file.relPath) || BUILT_SPECIAL_FILES.has(file.relPath)) {
      const text = await readFile(file.fullPath, "utf8");
      if (hasLocalPathLeak(text)) {
        throw new Error(`Local path exposed in built file: ${file.relPath}`);
      }
      if (ext === ".html") pages.push({ path: file.relPath, html: text });
      if (ext === ".json") JSON.parse(text);
    }

    if (ext === ".js") {
      const syntax = spawnSync(process.execPath, ["--check", file.fullPath], { encoding: "utf8" });
      if (syntax.status !== 0) {
        throw new Error(`JavaScript syntax error in built ${file.relPath}: ${syntax.stderr}`);
      }
      if (file.relPath.startsWith("static/site.")) jsFile = file.relPath;
      else extraFiles.push({ relPath: file.relPath });
    } else if (ext === ".css") {
      if (file.relPath.startsWith("static/site.")) cssFile = file.relPath;
      else extraFiles.push({ relPath: file.relPath });
    } else if (file.relPath.startsWith("assets/")) {
      assets.push({ relPath: file.relPath, size: file.size });
    } else if (BUILT_SPECIAL_FILES.has(file.relPath) || file.relPath === "robots.txt") {
      staticFiles.push({ relPath: file.relPath });
    }
  }

  for (const requiredStatic of ["_headers", "_redirects", "robots.txt"]) {
    if (!fileSet.has(requiredStatic)) {
      throw new Error(`Missing required edge static file in built output: ${requiredStatic}`);
    }
  }
  if (!cssFile || !jsFile) {
    throw new Error("Missing fingerprinted static CSS or JS bundle in built output.");
  }

  validateRenderedArtifacts({
    pages,
    bundle: { cssFile, jsFile, extraFiles },
    assets,
    staticFiles,
    siteModel,
  });

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  return { files, totalBytes, pageCount: pages.length, assetCount: assets.length };
}

async function loadDefaultRenderer(root) {
  const rendererPath = join(root, "src/templates/pages.mjs");
  const mod = await import(`${pathToFileURL(rendererPath).href}?t=${Date.now()}`);
  if (typeof mod.renderPages !== "function") {
    throw new Error("src/templates/pages.mjs must export renderPages(siteModel, buildMeta).");
  }
  return mod.renderPages;
}

export async function checkRepository({ root = projectRoot, renderPages } = {}) {
  await checkWranglerConfig(root);
  const imageDimensions = await collectAssetImageDimensions(root);
  const siteModel = await loadSiteModel(root, { imageDimensions });
  validateSiteModel(siteModel);
  const bundle = await bundleStaticCode(root);
  const staticFiles = await readStaticEdgeFiles(root);

  const renderer = renderPages || (await loadDefaultRenderer(root));
  const buildDate = new Date().toISOString().slice(0, 10);
  const pages = renderer(siteModel, {
    cssHref: bundle.cssHref,
    jsHref: bundle.jsHref,
    calcCssHref: bundle.calcCssHref,
    calcJsHref: bundle.calcJsHref,
    buildDate,
    imageDimensions,
  });
  const assets = await collectAndValidateAssets({
    root,
    siteModel,
    pages,
    cssContent: `${bundle.cssContent}\n${bundle.calcCssContent || ""}`,
  });

  validateRenderedArtifacts({
    pages,
    bundle,
    assets,
    staticFiles,
    siteModel,
  });

  return { siteModel, bundle, pages, assets, staticFiles };
}

export async function buildSite({ root = projectRoot, requestedOutput = "public", renderPages } = {}) {
  const output = await resolveOutputDirectory(requestedOutput, root);
  const { siteModel, bundle, pages, assets, staticFiles } = await checkRepository({ root, renderPages });

  // Output path is strictly guarded; all sources and rendered artifacts are validated before replacement.
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });

  // Write fingerprinted CSS & JS bundles (including page-scoped extra bundles)
  for (const [relPath, content] of [
    [bundle.cssFile, bundle.cssContent],
    [bundle.jsFile, bundle.jsContent],
    ...(bundle.extraFiles || []).map((file) => [file.relPath, file.content]),
  ]) {
    const dest = join(output, relPath);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, content, "utf8");
  }

  // Write static edge files (_headers, _redirects, robots.txt)
  for (const file of staticFiles) {
    const dest = join(output, file.relPath);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, file.content, "utf8");
  }

  // Write rendered HTML pages
  for (const page of pages) {
    const dest = join(output, page.path);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, page.html, "utf8");
  }

  // Copy strictly referenced & validated assets
  for (const asset of assets) {
    const dest = join(output, asset.relPath);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(asset.sourcePath, dest);
  }

  const verified = await validateBuiltOutput(output, siteModel);
  return {
    output,
    siteModel,
    bundle,
    ...verified,
  };
}
