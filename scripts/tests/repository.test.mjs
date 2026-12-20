import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, rmdir, symlink, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import {
  collectAndValidateAssets,
  extractAssetRefsFromCss,
  extractAssetRefsFromHtml,
  minifyCss,
  readStaticEdgeFiles,
  validateAssetRelPath,
} from "../lib/bundler.mjs";
import { LEGACY_SINGER_COMBO_IDS, LEGACY_SINGER_GUIDE_URLS, loadSiteModel } from "../lib/content.mjs";
import { collectAssetImageDimensions } from "../lib/image-dimensions.mjs";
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
  assert.equal(model.demoness.mechanics.branches.length, 2, "Expected 2 Demoness pathway branches");
  assert.equal(model.demoness.mechanics.scenarios.length, 2, "Expected 2 PvE/PvP scenario comparisons");
  assert.ok(model.demoness.mechanics.skills.length >= 18, "Expected full regular Demoness skill ledger");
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

  const macLeakedPath = structuredClone(model);
  macLeakedPath.site.profile.shortBio = "/Users/secret/notes.txt";
  assert.throws(() => validateSiteModel(macLeakedPath), /Local filesystem path exposed/);

  const safeUrlProfile = structuredClone(model);
  safeUrlProfile.site.profile.shortBio = "https://example.com/Users/guide";
  assert.doesNotThrow(() => validateSiteModel(safeUrlProfile));

  const dupSkill = structuredClone(model);
  dupSkill.demoness.mechanics.skills.push(structuredClone(dupSkill.demoness.mechanics.skills[0]));
  assert.throws(() => validateSiteModel(dupSkill), /duplicate mechanics skill id/);

  const missingBranch = structuredClone(model);
  missingBranch.demoness.mechanics.branches = missingBranch.demoness.mechanics.branches.slice(0, 1);
  assert.throws(() => validateSiteModel(missingBranch), /at least 2 pathway branches/);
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

test("minifyCss strips comments and collapses whitespace while preserving calc/media/string/url syntax", () => {
  const input = `
    /* header comment */
    @media (min-width: 861px) and (hover: hover) {
      .sticky > .inner + .note ~ .tail {
        top: calc(var(--header-h) + 24px);
        width: min(100% - var(--gutter) * 2, 1120px);
        content: "keep /* spaces */ here";
        background: url(../assets/demoness/hero.webp);
      }
    }
  `;
  const output = minifyCss(input);
  assert.ok(!output.includes("header comment"), "Should strip CSS comments");
  assert.ok(output.includes("calc(var(--header-h) + 24px)"), "Should preserve calc() operator spacing");
  assert.ok(output.includes("min(100% - var(--gutter) * 2,1120px)"), "Should preserve min() operator spacing");
  assert.ok(output.includes("(min-width:861px) and (hover:hover)"), "Should preserve media query `and (` spacing");
  assert.ok(output.includes('.sticky>.inner+.note~.tail{'), "Should collapse combinator and brace whitespace");
  assert.ok(output.includes('content:"keep /* spaces */ here"'), "Should preserve string literals verbatim");
  assert.ok(output.includes("url(../assets/demoness/hero.webp)"), "Should preserve unquoted url()");
});

test("collectAssetImageDimensions parses real asset dimensions and _headers configures CSP and cache detach", async () => {
  const dims = await collectAssetImageDimensions(projectRoot);
  assert.ok(dims.size > 0, "Expected non-empty asset dimensions map");
  for (const [relPath, dim] of dims) {
    assert.ok(Number.isInteger(dim?.width) && dim.width > 0, `Expected positive integer width for ${relPath}`);
    assert.ok(Number.isInteger(dim?.height) && dim.height > 0, `Expected positive integer height for ${relPath}`);
  }
  assert.deepEqual(dims.get("assets/demoness/demoness-eyes-hero.webp"), { width: 1920, height: 950 });
  if (dims.has("assets/demoness/demoness-skill-slots.jpg")) {
    assert.deepEqual(dims.get("assets/demoness/demoness-skill-slots.jpg"), { width: 1024, height: 402 });
  }

  const edgeFiles = await readStaticEdgeFiles(projectRoot);
  const headersFile = edgeFiles.find((file) => file.relPath === "_headers");
  assert.ok(headersFile, "Missing src/static/_headers");
  assert.match(headersFile.content, /^\/\*\r?\n[\s\S]*Cache-Control:\s*public,\s*max-age=0,\s*must-revalidate/m);
  assert.ok(headersFile.content.includes("! Cache-Control"), "Expected Cloudflare ! Cache-Control detach directive");
  assert.ok(headersFile.content.includes("Content-Security-Policy:"), "Expected Content-Security-Policy header");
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
    assert.ok(result.pageCount >= 15, `Expected at least 15 pages, got ${result.pageCount}`);
    assert.ok(result.assetCount >= 35, `Expected at least 35 referenced assets, got ${result.assetCount}`);
    const emitted = new Set(result.files.map((f) => f.relPath));
    const gvgGuides = result.siteModel.demoness.gvg.guides;
    const pveGuides = result.siteModel.demoness.pve.guides;
    const demonessGuides = [...gvgGuides, ...pveGuides];
    for (const file of [
      "index.html",
      "gvg.html",
      "pve.html",
      "combos.html",
      "calculator.html",
      "singer.html",
      "videos.html",
      "about.html",
      "guides.html",
      "_headers",
      "_redirects",
      "robots.txt",
      ...LEGACY_SINGER_GUIDE_URLS,
      ...demonessGuides.map((g) => g.url),
    ]) {
      assert.ok(emitted.has(file), `Expected built file missing: ${file}`);
    }
    assert.ok(emitted.has(result.bundle.cssFile));
    assert.ok(emitted.has(result.bundle.jsFile));
    assert.ok(emitted.has(result.bundle.calcCssFile));
    assert.ok(emitted.has(result.bundle.calcJsFile));

    const { readFile } = await import("node:fs/promises");
    const [indexHtml, gvgHtml, pveHtml, calcHtml, calcJs, dims] = await Promise.all([
      readFile(join(releaseAbs, "index.html"), "utf8"),
      readFile(join(releaseAbs, "gvg.html"), "utf8"),
      readFile(join(releaseAbs, "pve.html"), "utf8"),
      readFile(join(releaseAbs, "calculator.html"), "utf8"),
      readFile(join(releaseAbs, result.bundle.calcJsFile), "utf8"),
      collectAssetImageDimensions(projectRoot),
    ]);
    const demonessGuideHtmls = await Promise.all(
      demonessGuides.map(async (g) => ({
        url: g.url,
        html: await readFile(join(releaseAbs, g.url), "utf8"),
      }))
    );

    for (const marker of ['id="sequence-grimoire"', 'id="pvx-matrix"', 'id="skill-ledger"', "杀机", "灾厄", "特殊技能"]) {
      assert.ok(indexHtml.includes(marker), `index.html missing ${marker}`);
    }
    assert.ok(gvgHtml.includes('id="dual-compare"'), "gvg.html missing #dual-compare");
    assert.ok(gvgHtml.includes('id="section-guides"'), "gvg.html missing #section-guides");
    for (const guide of gvgGuides) {
      assert.ok(gvgHtml.includes(guide.url), `gvg.html missing link to ${guide.url}`);
    }
    assert.ok(pveHtml.includes('id="dual-compare"'), "pve.html missing #dual-compare");
    for (const guide of pveGuides) {
      assert.ok(pveHtml.includes(guide.url), `pve.html missing link to ${guide.url}`);
    }

    for (const { url, html } of demonessGuideHtmls) {
      for (const match of html.matchAll(/<img\b([^>]*)>/gi)) {
        const attrs = match[1];
        const srcMatch = attrs.match(/\bsrc="(assets\/[^"]+)"/i);
        if (!srcMatch) continue;
        const assetPath = srcMatch[1];
        const expected = dims.get(assetPath);
        if (/\.(?:png|jpe?g|webp)$/i.test(assetPath)) {
          assert.ok(expected, `${url} missing collected dimensions for ${assetPath}`);
        }
        if (expected) {
          assert.match(attrs, new RegExp(`\\bwidth="${expected.width}"`), `${url} missing width="${expected.width}" on ${assetPath}`);
          assert.match(attrs, new RegExp(`\\bheight="${expected.height}"`), `${url} missing height="${expected.height}" on ${assetPath}`);
        }
      }
    }

    const gvgShellHtml = gvgHtml.split('id="section-guides"')[0];
    const mechanicsJson = JSON.stringify(result.siteModel.demoness.mechanics);
    const gvgSectionJson = JSON.stringify(result.siteModel.demoness.gvg.section);
    for (const leaked of ["血之花", "拉扯脱战套", "连突抢伤套", "中高战", "小号友好", "低面板小号", "侧翼搅局"]) {
      assert.ok(!indexHtml.includes(leaked), `index.html must not leak ${leaked}`);
      assert.ok(!pveHtml.includes(leaked), `pve.html must not leak ${leaked}`);
      assert.ok(!gvgShellHtml.includes(leaked), `gvg.html shell must not leak ${leaked}`);
      assert.ok(!mechanicsJson.includes(leaked), `demoness.mechanics must not leak ${leaked}`);
      assert.ok(!gvgSectionJson.includes(leaked), `demoness.gvg.section must not leak ${leaked}`);
    }

    for (const forbidden of ["白沐", "敛息藏锋", "镜面召唤", "80111", "80211", "断层第一", "贴身核爆", "801 杀机"]) {
      assert.ok(!indexHtml.includes(forbidden), `index.html must not contain ${forbidden}`);
      assert.ok(!gvgHtml.includes(forbidden), `gvg.html must not contain ${forbidden}`);
      assert.ok(!pveHtml.includes(forbidden), `pve.html must not contain ${forbidden}`);
      assert.ok(!calcHtml.includes(forbidden), `calculator.html must not contain ${forbidden}`);
      assert.ok(!calcJs.includes(forbidden), `${result.bundle.calcJsFile} must not contain ${forbidden}`);
      for (const { url, html } of demonessGuideHtmls) {
        assert.ok(!html.includes(forbidden), `${url} must not contain ${forbidden}`);
      }
    }
    for (const calcBanned of ["baimu", "500 评分", "抖音白沐"]) {
      assert.ok(!calcHtml.includes(calcBanned), `calculator.html must not contain ${calcBanned}`);
      assert.ok(!calcJs.includes(calcBanned), `${result.bundle.calcJsFile} must not contain ${calcBanned}`);
    }
    assert.ok(!/\bocrRef\b/.test(calcHtml), "calculator.html must not contain standalone ocrRef");
    assert.ok(!/\bocrRef\b/.test(calcJs), `${result.bundle.calcJsFile} must not contain standalone ocrRef`);
    const calcRawBytes = Buffer.byteLength(calcJs, "utf8");
    const calcGzipBytes = gzipSync(calcJs).length;
    assert.ok(
      calcRawBytes <= 340 * 1024,
      `${result.bundle.calcJsFile} exceeds 340 KB raw budget (${calcRawBytes} bytes)`,
    );
    assert.ok(
      calcGzipBytes <= 96 * 1024,
      `${result.bundle.calcJsFile} exceeds 96 KB gzip budget (${calcGzipBytes} bytes)`,
    );
    if (result.bundle.calcOcrRefFile) {
      const siteJs = await readFile(join(releaseAbs, result.bundle.jsFile), "utf8");
      const ocrRefJs = await readFile(join(releaseAbs, result.bundle.calcOcrRefFile), "utf8");
      assert.ok(emitted.has(result.bundle.calcOcrRefFile));
      assert.ok(
        Buffer.byteLength(ocrRefJs, "utf8") <= 120 * 1024,
        `${result.bundle.calcOcrRefFile} exceeds 120 KB lazy budget`,
      );
      for (const banned of ["白沐", "baimu", "500 评分", "抖音白沐"]) {
        assert.ok(!ocrRefJs.includes(banned), `${result.bundle.calcOcrRefFile} must not contain ${banned}`);
      }
      assert.ok(!/\bocrRef\b/.test(ocrRefJs), `${result.bundle.calcOcrRefFile} must not contain standalone ocrRef`);
      assert.ok(!/(?:[A-Za-z]:\\Users\\|file:\/\/)/i.test(ocrRefJs) && !/(?<![:/\w])\/Users\//.test(ocrRefJs));
      for (const [label, text] of [
        ["index.html", indexHtml],
        ["gvg.html", gvgHtml],
        ["pve.html", pveHtml],
        [result.bundle.jsFile, siteJs],
      ]) {
        assert.ok(!text.includes(result.bundle.calcOcrRefFile), `${label} must not reference lazy OCR ref`);
      }
    }
  } finally {
    await rm(releaseAbs, { recursive: true, force: true });
    // Remove .tmp/releases and .tmp if empty so repository stays spotless.
    await rmdir(join(projectRoot, ".tmp/releases")).catch(() => {});
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }
});
