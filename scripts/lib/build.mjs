import { randomBytes } from "node:crypto";
import { copyFile, lstat, mkdir, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { bundleStaticCode, collectAndValidateAssets, readStaticEdgeFiles } from "./bundler.mjs";
import { DEFAULT_PHASE_GATES, projectRoot } from "./config.mjs";
import { loadSiteModel } from "./content.mjs";
import { collectAssetImageDimensions } from "./image-dimensions.mjs";
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRssFeedXml,
  buildSearchIndex,
  buildSitemapXml,
} from "./search-seo.mjs";
import {
  checkWranglerConfig,
  validateBuiltOutput,
  validateRenderedArtifacts,
  validateSiteModel,
} from "./validators.mjs";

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

/**
 * Deterministic build date (YYYY-MM-DD):
 * 1. Explicit SOURCE_DATE_EPOCH (seconds) if set;
 * 2. Otherwise derived from the newest content date across guides & combos;
 * 3. Fallback "2026-12-20" so identical source inputs always emit identical HTML & hashes.
 */
export function resolveDeterministicBuildDate(siteModel) {
  const envEpoch = process.env.SOURCE_DATE_EPOCH;
  if (envEpoch !== undefined && envEpoch !== "") {
    const sec = Number(envEpoch);
    if (Number.isFinite(sec) && sec >= 0) {
      return new Date(sec * 1000).toISOString().slice(0, 10);
    }
  }

  let latest = "";
  const scanText = (text) => {
    const str = String(text ?? "");
    for (const m of str.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日/g)) {
      const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
      if (iso > latest) latest = iso;
    }
    for (const m of str.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
      const iso = `${m[1]}-${m[2]}-${m[3]}`;
      if (iso > latest) latest = iso;
    }
  };

  for (const guide of siteModel?.allGuides || []) {
    scanText(guide.publishedAt);
    scanText(guide.published);
    scanText(guide.updated);
  }
  for (const combo of siteModel?.allCombos || []) {
    scanText(combo.updated);
  }
  scanText(siteModel?.site?.activeClass?.releaseDate);

  return latest || "2026-12-20";
}

async function loadDefaultRenderer(root) {
  const rendererPath = join(root, "src/templates/pages.mjs");
  const mod = await import(`${pathToFileURL(rendererPath).href}?t=${Date.now()}`);
  if (typeof mod.renderPages !== "function") {
    throw new Error("src/templates/pages.mjs must export renderPages(siteModel, buildMeta).");
  }
  return mod.renderPages;
}

export async function checkRepository({ root = projectRoot, renderPages, gates = DEFAULT_PHASE_GATES } = {}) {
  await checkWranglerConfig(root);
  const imageDimensions = await collectAssetImageDimensions(root);
  const siteModel = await loadSiteModel(root, { imageDimensions });
  validateSiteModel(siteModel);
  const bundle = await bundleStaticCode(root, { siteModel });
  const searchIndex = buildSearchIndex(siteModel);
  bundle.searchIndexFile = searchIndex.relPath;
  bundle.searchIndexHref = searchIndex.href;
  bundle.searchIndexContent = searchIndex.json;
  bundle.extraFiles = [
    ...(bundle.extraFiles || []),
    { relPath: searchIndex.relPath, content: searchIndex.json },
  ];

  const staticFiles = await readStaticEdgeFiles(root);

  const renderer = renderPages || (await loadDefaultRenderer(root));
  const buildDate = resolveDeterministicBuildDate(siteModel);
  const pages = renderer(siteModel, {
    cssHref: bundle.cssHref,
    coreCssHref: bundle.coreCssHref,
    pageCssMap: bundle.pageCssMap,
    jsHref: bundle.jsHref,
    coreJsHref: bundle.coreJsHref,
    pageJsMap: bundle.pageJsMap,
    calcCssHref: bundle.calcCssHref,
    calcJsHref: bundle.calcJsHref,
    calcImporterHref: bundle.calcImporterHref || "",
    compatCssHref: bundle.compatCssHref,
    searchJsHref: bundle.searchJsHref || "",
    searchIndexHref: bundle.searchIndexHref,
    buildDate,
    imageDimensions,
  });

  const siteUrl = siteModel.site?.siteUrl;
  const sitemapXml = buildSitemapXml({
    pages,
    siteUrl,
    buildDate,
    siteModel,
  });
  const llmsTxt = buildLlmsTxt(siteModel, { siteUrl, buildDate });
  const llmsFullTxt = buildLlmsFullTxt(siteModel, { siteUrl, buildDate });
  const feedXml = buildRssFeedXml(siteModel, { siteUrl, buildDate });
  staticFiles.push(
    { relPath: "sitemap.xml", content: sitemapXml },
    { relPath: "llms.txt", content: llmsTxt },
    { relPath: "llms-full.txt", content: llmsFullTxt },
    { relPath: "feed.xml", content: feedXml },
  );
  const assets = await collectAndValidateAssets({
    root,
    siteModel,
    pages,
    cssContent: bundle.allCssContent || `${bundle.cssContent}\n${bundle.calcCssContent || ""}\n${bundle.compatCssContent || ""}`,
  });

  validateRenderedArtifacts({
    pages,
    bundle,
    assets,
    staticFiles,
    siteModel,
    gates,
  });

  return { siteModel, bundle, pages, assets, staticFiles, buildDate };
}

async function writeArtifactsToDir(targetDir, { bundle, staticFiles, pages, assets }) {
  await mkdir(targetDir, { recursive: true });

  // Write fingerprinted CSS & JS bundles (including page-scoped extra bundles)
  for (const [relPath, content] of [
    [bundle.cssFile, bundle.cssContent],
    [bundle.jsFile, bundle.jsContent],
    ...(bundle.extraFiles || []).map((file) => [file.relPath, file.content]),
  ]) {
    const dest = join(targetDir, relPath);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, content, "utf8");
  }

  // Write static edge files (_headers, _redirects, robots.txt, and future sitemap.xml)
  for (const file of staticFiles) {
    const dest = join(targetDir, file.relPath);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, file.content, "utf8");
  }

  // Write rendered HTML pages
  for (const page of pages) {
    const dest = join(targetDir, page.path);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, page.html, "utf8");
  }

  // Copy strictly referenced & validated assets
  for (const asset of assets) {
    const dest = join(targetDir, asset.relPath);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(asset.sourcePath, dest);
  }
}

async function cleanupEmptyDir(dirPath) {
  try {
    const entries = await readdir(dirPath);
    if (entries.length === 0) {
      await rmdir(dirPath);
    }
  } catch {
    // Ignore non-existent or non-empty dirs
  }
}

async function swapStagedDirectory(stageDir, outputDir, backupDir) {
  await mkdir(dirname(outputDir), { recursive: true });

  const existing = await lstat(outputDir).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });

  if (!existing) {
    await rename(stageDir, outputDir);
    return;
  }

  // Preferred atomic directory swap: output -> backup, stage -> output, rm backup
  try {
    await rename(outputDir, backupDir);
    try {
      await rename(stageDir, outputDir);
    } catch (swapErr) {
      // Restore backup if second rename fails
      await rename(backupDir, outputDir).catch(() => {});
      throw swapErr;
    }
    await rm(backupDir, { recursive: true, force: true });
    return;
  } catch (error) {
    // Windows fallback when a local preview server or AV briefly holds a handle on `outputDir`
    if (error?.code !== "EPERM" && error?.code !== "EBUSY" && error?.code !== "EACCES") {
      throw error;
    }
    await rm(outputDir, { recursive: true, force: true });
    await rename(stageDir, outputDir);
  }
}

export async function buildSite({ root = projectRoot, requestedOutput = "public", renderPages, gates = DEFAULT_PHASE_GATES } = {}) {
  const output = await resolveOutputDirectory(requestedOutput, root);
  const { siteModel, bundle, pages, assets, staticFiles } = await checkRepository({ root, renderPages, gates });

  const tmpRoot = join(root, ".tmp");
  const stageRoot = join(tmpRoot, ".staging");
  const token = `${process.pid}-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const stageDir = join(stageRoot, `stage-${token}`);
  const backupDir = join(stageRoot, `backup-${token}`);

  await mkdir(stageRoot, { recursive: true });
  try {
    // 1. Write full site into isolated staging directory
    await writeArtifactsToDir(stageDir, { bundle, staticFiles, pages, assets });

    // 2. Validate built output on disk BEFORE touching target `output`
    const verified = await validateBuiltOutput(stageDir, siteModel, gates);

    // 3. Atomically swap verified staging directory into `output`
    await swapStagedDirectory(stageDir, output, backupDir);

    return {
      output,
      siteModel,
      bundle,
      ...verified,
    };
  } finally {
    await rm(stageDir, { recursive: true, force: true }).catch(() => {});
    await rm(backupDir, { recursive: true, force: true }).catch(() => {});
    await cleanupEmptyDir(stageRoot);
    await cleanupEmptyDir(tmpRoot);
  }
}
