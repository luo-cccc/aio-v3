import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, rmdir, symlink, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import {
  collectAndValidateAssets,
  extractAssetRefsFromCss,
  extractAssetRefsFromHtml,
  validateAssetRelPath,
} from "../lib/bundler.mjs";
import { LEGACY_SINGER_COMBO_IDS, LEGACY_SINGER_GUIDE_URLS, loadSiteModel } from "../lib/content.mjs";
import {
  buildSite,
  checkRepository,
  checkWranglerConfig,
  projectRoot,
  resolveOutputDirectory,
  stripJsonComments,
  validateRenderedArtifacts,
  validateSiteModel,
} from "../lib/repository.mjs";

test("Workers deploys only the generated public directory and JSONC comments parse safely", async () => {
  const config = await checkWranglerConfig(projectRoot);
  assert.equal(config.name, "aio-v3");
  assert.equal(config.assets.directory, "./public");

  const parsed = JSON.parse(
    stripJsonComments(`{
      // line comment with https://example.com
      "url": "https://zephyr-eyes.com/path", /* block comment */
      "ok": true
    }`)
  );
  assert.equal(parsed.url, "https://zephyr-eyes.com/path");
  assert.equal(parsed.ok, true);
});

test("content model validates cleanly and preserves all 6 Singer guides & 5 Singer combos", async () => {
  const model = await loadSiteModel(projectRoot);
  validateSiteModel(model);

  const guideUrls = new Set(model.allGuides.map((g) => g.url));
  for (const url of LEGACY_SINGER_GUIDE_URLS) {
    assert.ok(guideUrls.has(url), `Missing legacy Singer guide URL: ${url}`);
  }
  const comboIds = new Set(model.singer.combos.items.map((c) => c.id));
  for (const id of LEGACY_SINGER_COMBO_IDS) {
    assert.ok(comboIds.has(id), `Missing legacy Singer combo ID: ${id}`);
  }
});

test("validateSiteModel rejects duplicate IDs, broken cross-links, bad combo codes, non-HTTPS URLs and legacy video fields", async () => {
  const model = await loadSiteModel(projectRoot);

  const duplicateGuide = structuredClone(model);
  duplicateGuide.allGuides.push(structuredClone(duplicateGuide.allGuides[0]));
  assert.throws(() => validateSiteModel(duplicateGuide), /duplicate guides id/);

  const brokenComboRef = structuredClone(model);
  brokenComboRef.allCombos[0].guideId = "missing-guide";
  assert.throws(() => validateSiteModel(brokenComboRef), /missing guides id/);

  const brokenBranch = structuredClone(model);
  brokenBranch.allCombos[0].branch = "nonexistent-branch";
  assert.throws(() => validateSiteModel(brokenBranch), /missing combo branch id/);

  const badCode = structuredClone(model);
  badCode.allCombos[0].code = "[[broken code]]";
  assert.throws(() => validateSiteModel(badCode), /Invalid combo code format/);

  const badUrl = structuredClone(model);
  badUrl.site.platforms[0].url = "javascript:alert(1)";
  assert.throws(() => validateSiteModel(badUrl), /must use HTTPS/);

  const withVideos = structuredClone(model);
  withVideos.site.videos = [{ id: "legacy", url: "https://example.com/" }];
  assert.throws(() => validateSiteModel(withVideos), /Individual video entries are no longer supported/);

  const withGuideVideoIds = structuredClone(model);
  withGuideVideoIds.allGuides[0].videoIds = ["legacy"];
  assert.throws(() => validateSiteModel(withGuideVideoIds), /must not reference individual videoIds/);

  const withComboVideoId = structuredClone(model);
  withComboVideoId.allCombos[0].videoId = "legacy";
  assert.throws(() => validateSiteModel(withComboVideoId), /must not reference individual videoId/);

  const leakedPath = structuredClone(model);
  leakedPath.site.profile.shortBio = "C:\\Users\\secret\\notes.txt";
  assert.throws(() => validateSiteModel(leakedPath), /Local filesystem path exposed/);
});

test("asset validator blocks traversal, archived images, disallowed extensions and extracts srcset/poster/CSS refs", () => {
  assert.equal(validateAssetRelPath("assets/demoness/clip.webm"), "assets/demoness/clip.webm");
  assert.equal(validateAssetRelPath("assets/demoness/clip.mp4"), "assets/demoness/clip.mp4");
  assert.throws(() => validateAssetRelPath("../index.html"), /Path traversal|must reside/);
  assert.throws(() => validateAssetRelPath("assets/../package.json"), /Path traversal/);
  assert.throws(() => validateAssetRelPath("assets/archive/old.webp"), /Archived asset/);
  assert.throws(() => validateAssetRelPath("assets/notes.docx"), /Disallowed asset extension/);

  const htmlRefs = extractAssetRefsFromHtml(`
    <link rel="preload" as="image" href="assets/demoness/hero.webp" imagesrcset="assets/demoness/hero-sm.webp 960w, assets/demoness/hero.webp 1920w">
    <video poster="assets/demoness/poster.webp"><source src="assets/demoness/clip.webm"><source src="assets/demoness/clip.mp4"></video>
    <img src="assets/laoluo-avatar.jpg" data-lightbox-src="assets/singer-pve-marionettes.webp">
  `);
  assert.deepEqual([...htmlRefs].sort(), [
    "assets/demoness/clip.mp4",
    "assets/demoness/clip.webm",
    "assets/demoness/hero-sm.webp",
    "assets/demoness/hero.webp",
    "assets/demoness/poster.webp",
    "assets/laoluo-avatar.jpg",
    "assets/singer-pve-marionettes.webp",
  ]);

  const cssRefs = extractAssetRefsFromCss(`.hero { background: url("../assets/demoness/hero.webp"); }`);
  assert.deepEqual([...cssRefs], ["assets/demoness/hero.webp"]);
});

test("collectAndValidateAssets rejects missing files and oversized assets", async () => {
  const model = await loadSiteModel(projectRoot);
  const missing = structuredClone(model);
  missing.site.profile.avatar = "assets/does-not-exist.webp";
  await assert.rejects(
    () => collectAndValidateAssets({ root: projectRoot, siteModel: missing, pages: [] }),
    /Missing referenced asset file/
  );
  await assert.rejects(
    () => collectAndValidateAssets({ root: projectRoot, siteModel: model, pages: [], maxBytes: 1024 }),
    /exceeds 20 MiB safety limit/
  );
});

test("validateRenderedArtifacts rejects broken links, missing anchors and root-absolute paths", async () => {
  const model = await loadSiteModel(projectRoot);
  const { pages, bundle, assets, staticFiles } = await checkRepository({ root: projectRoot });

  const brokenLinkPages = pages.map((p) =>
    p.path === "gvg.html" ? { ...p, html: `${p.html}<a href="missing-page.html">x</a>` } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: brokenLinkPages, bundle, assets, staticFiles, siteModel: model }),
    /references missing emitted file/
  );

  const rootAbsPages = pages.map((p) =>
    p.path === "gvg.html" ? { ...p, html: `${p.html}<a href="/pve.html">x</a>` } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: rootAbsPages, bundle, assets, staticFiles, siteModel: model }),
    /root-absolute/
  );

  const brokenAnchorPages = pages.map((p) =>
    p.path === "pve.html" ? { ...p, html: `${p.html}<a href="combos.html#no-such-combo">x</a>` } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: brokenAnchorPages, bundle, assets, staticFiles, siteModel: model }),
    /references missing anchor/
  );
});

test("build output is limited to disposable directories", async () => {
  assert.equal(await resolveOutputDirectory(), join(projectRoot, "public"));
  assert.equal(await resolveOutputDirectory(".tmp/releases/preview"), join(projectRoot, ".tmp/releases/preview"));
  for (const path of [".", "..", ".git", "assets", "content", "src", "scripts", "local-source", ".tmp", ".tmp/releases", "public/../assets"]) {
    await assert.rejects(resolveOutputDirectory(path), /Output must be/);
  }
});

test("a junction or symbolic link cannot redirect the build output", async () => {
  await mkdir(join(projectRoot, ".tmp"), { recursive: true });
  const fixture = await mkdtemp(join(projectRoot, ".tmp/repository-test-"));
  try {
    const destination = join(fixture, "important-files");
    await mkdir(destination);
    await symlink(destination, join(fixture, "public"), process.platform === "win32" ? "junction" : "dir");
    await assert.rejects(resolveOutputDirectory("public", fixture), /real directories/);
  } finally {
    const path = relative(projectRoot, fixture).split(sep).join("/");
    assert.match(path, /^\.tmp\/repository-test-[\w-]+$/);
    await rm(fixture, { recursive: true, force: true });
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }
});

test("end-to-end buildSite generates validated static site into a disposable release folder", async () => {
  const releaseRel = `.tmp/releases/e2e-${Date.now()}`;
  const releaseAbs = join(projectRoot, releaseRel);
  try {
    const result = await buildSite({ root: projectRoot, requestedOutput: releaseRel });
    assert.ok(result.pageCount >= 14, `Expected at least 14 pages, got ${result.pageCount}`);
    assert.ok(result.assetCount >= 35, `Expected at least 35 referenced assets, got ${result.assetCount}`);
    const emitted = new Set(result.files.map((f) => f.relPath));
    for (const file of [
      "index.html",
      "gvg.html",
      "pve.html",
      "combos.html",
      "singer.html",
      "videos.html",
      "about.html",
      "guides.html",
      "_headers",
      "_redirects",
      "robots.txt",
      ...LEGACY_SINGER_GUIDE_URLS,
    ]) {
      assert.ok(emitted.has(file), `Expected built file missing: ${file}`);
    }
    assert.ok(emitted.has(result.bundle.cssFile));
    assert.ok(emitted.has(result.bundle.jsFile));
  } finally {
    await rm(releaseAbs, { recursive: true, force: true });
    // Remove .tmp/releases and .tmp if empty so repository stays spotless.
    await rmdir(join(projectRoot, ".tmp/releases")).catch(() => {});
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }
});
