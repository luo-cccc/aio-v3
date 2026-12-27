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
import { LEGACY_SINGER_COMBO_IDS, LEGACY_SINGER_GUIDE_URLS, loadSiteModel, sortGuides } from "../lib/content.mjs";
import { collectAssetImageDimensions } from "../lib/image-dimensions.mjs";
import {
  BUDGETS,
  BUILT_ALLOWED_EXTENSIONS,
  BUILT_SPECIAL_FILES,
  LEGACY_SINGER_GUIDE_ANCHORS,
  buildSite,
  checkRepository,
  checkWranglerConfig,
  projectRoot,
  resolveDeterministicBuildDate,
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

  const badGuideCalcPreset = structuredClone(model);
  badGuideCalcPreset.allGuides[0].calcPreset = { mode: "pve", pathway: "demoness", target: "no-such-dungeon" };
  assert.throws(() => validateSiteModel(badGuideCalcPreset), /unknown pve target/);

  const badGuideCalcLink = structuredClone(model);
  badGuideCalcLink.allGuides[0].calcLinks = [{ mode: "pvp-offense", pathway: "unknown-pw", target: "balanced" }];
  assert.throws(() => validateSiteModel(badGuideCalcLink), /unknown calculator pathway/);

  const badInlineCombo = structuredClone(model);
  badInlineCombo.allGuides[0].inlineComboIds = ["missing-inline-combo"];
  assert.throws(() => validateSiteModel(badInlineCombo), /:::combo references missing combos id/);

  const dupEntryKey = structuredClone(model);
  const multiCombo = dupEntryKey.allCombos.find((c) => c.id === "spectator-pve-heal");
  multiCombo.codeEntries.push({ ...multiCombo.codeEntries[0] });
  assert.throws(() => validateSiteModel(dupEntryKey), /duplicate codeEntries key/);

  const badEntryType = structuredClone(model);
  const multiCombo2 = badEntryType.allCombos.find((c) => c.id === "spectator-gvg-heal");
  multiCombo2.codeEntries[0].importType = "unknown";
  assert.throws(() => validateSiteModel(badEntryType), /Invalid codeEntries importType/);

  const badEntryCode = structuredClone(model);
  const multiCombo3 = badEntryCode.allCombos.find((c) => c.id === "spectator-gvg-heal");
  multiCombo3.codeEntries[0].code = "[[bad code]]";
  assert.throws(() => validateSiteModel(badEntryCode), /Invalid combo code format in spectator-gvg-heal/);
});

test("spectator combo column validates all 5 scenarios / 11 verbatim codes and renders subnav + prep guardrail", async () => {
  const { siteModel, pages, staticFiles } = await checkRepository({ root: projectRoot });
  assert.equal(siteModel.spectator.combos.items.length, 5);
  const allSpectatorCodes = siteModel.spectator.combos.items.flatMap((c) =>
    c.codeEntries.filter((e) => Boolean(e.code)),
  );
  assert.equal(allSpectatorCodes.length, 11);

  const combosHtml = pages.find((p) => p.path === "combos.html")?.html || "";
  const llmsFullTxt = staticFiles.find((f) => f.relPath === "llms-full.txt")?.content || "";
  assert.ok(combosHtml.includes('id="spectator-combos"'));
  assert.ok(combosHtml.includes('class="combos-subnav"'));
  assert.ok(combosHtml.includes('class="spectator-prep"'));
  assert.ok(combosHtml.includes("https://v.douyin.com/N8-XyPcy0PI/"));
  assert.ok(combosHtml.includes("https://my.feishu.cn/wiki/UTzxw153BiZRuhkuESfcWHVE65b"));
  const amberBtns = combosHtml.match(/<button\b[^>]*btn-copy--amber[^>]*>/g) || [];
  assert.equal(amberBtns.length, 5);
  for (const tag of amberBtns) {
    assert.ok(tag.includes('aria-label="复制全套码（覆盖加点）：'), `WCAG 2.5.3 mismatch on preset button: ${tag}`);
  }
  assert.ok(Buffer.byteLength(combosHtml, "utf8") <= BUDGETS.combosHtmlRawBytes);
  assert.ok(gzipSync(combosHtml).length <= 18 * 1024);
  for (const entry of allSpectatorCodes) {
    assert.ok(combosHtml.includes(entry.code), "combos.html missing verbatim Spectator code");
    assert.ok(llmsFullTxt.includes(entry.code), "llms-full.txt missing verbatim Spectator code");
  }
  const indexHtml = pages.find((p) => p.path === "index.html")?.html || "";
  assert.ok(indexHtml.includes('href="combos.html#spectator-combos"'));
  assert.ok(indexHtml.includes("armory-astral-bridge"));

  assert.equal(siteModel.seer.combos.items.length, 2);
  assert.ok(combosHtml.includes('id="seer-combos"'));
  assert.ok(combosHtml.includes('href="#seer-combos"'));
  assert.ok(combosHtml.includes('id="combo-seer-pve-1"'));
  assert.ok(combosHtml.includes('id="combo-seer-pve-2"'));
  for (const seerCode of [
    "[[0JNBuC0000002OMVtL1WhXgw280Q321rXk1t1YplMu1mfkny1dVJeH1r7F8b1eXiTf000000]]",
    "[[35NZRk0000002OMVtL1WhXgw280Q321rXk1t1YplMu1mfknz1Fd5Nd1r7F8b1eXiTg000000]]",
  ]) {
    assert.ok(combosHtml.includes(seerCode), "combos.html missing verbatim Seer code");
    assert.ok(llmsFullTxt.includes(seerCode), "llms-full.txt missing verbatim Seer code");
  }
  assert.ok(llmsFullTxt.includes("- 职业 / 分支：占卜家 / seer-pve"), "llms-full.txt missing Seer pathway/branch label");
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

  const layeredInput = `
    @layer reset, pages;
    @layer pages {
      .card :focus-visible { outline : 1px solid red; }
      .card:focus-visible { outline: 2px solid gold; }
      @media (min-width : 640px) {
        .prose :is(h2, h3) { color : red; }
        .list :has(.item :focus-visible) { border-color: gold; }
      }
      @supports (display : grid) {
        .grid :not(.disabled) { display: grid; }
      }
      @container card (min-width : 400px) {
        .inner ::before { content: ""; }
      }
      @scope (.prose) to (.aside) {
        .body :where(a, button) { color: inherit; }
      }
      @starting-style {
        .dialog :focus-visible { opacity: 0; }
      }
      @font-face {
        font-family : "Test";
        src : url(../assets/font.woff2);
      }
    }
  `;
  const layeredOutput = minifyCss(layeredInput);
  assert.ok(layeredOutput.includes(".card :focus-visible{outline:1px solid red;}"), "Must preserve descendant space before :focus-visible inside @layer while collapsing declaration colon");
  assert.ok(layeredOutput.includes(".card:focus-visible{outline:2px solid gold;}"), "Must keep direct pseudo-class compact");
  assert.ok(layeredOutput.includes("@media (min-width:640px){.prose :is(h2,h3){color:red;}"), "Must preserve descendant space before :is() inside @layer + @media");
  assert.ok(layeredOutput.includes(".list :has(.item :focus-visible){border-color:gold;}"), "Must preserve descendant space inside :has()");
  assert.ok(layeredOutput.includes("@supports (display:grid){.grid :not(.disabled){display:grid;}}"), "Must preserve descendant space inside @supports");
  assert.ok(layeredOutput.includes('@container card (min-width:400px){.inner ::before{content:"";}}'), "Must preserve descendant space before ::before inside @container");
  assert.ok(layeredOutput.includes("@scope (.prose) to (.aside){.body :where(a,button){color:inherit;}}"), "Must preserve descendant space inside @scope");
  assert.ok(layeredOutput.includes("@starting-style{.dialog :focus-visible{opacity:0;}}"), "Must preserve descendant space inside @starting-style");
  assert.ok(layeredOutput.includes('@font-face{font-family:"Test";src:url(../assets/font.woff2);}'), "Must still collapse descriptor colons inside @font-face");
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

test("Phase 0 gates enforce 34 Singer anchors, unique IDs, single canonical, Strict HTML CSP, no lazy img, zero external resources, lazy chunk isolation, and forward AAA/noise gates", async () => {
  const model = await loadSiteModel(projectRoot);
  const { pages, bundle, assets, staticFiles } = await checkRepository({ root: projectRoot });

  // 1. Exact count of whitelisted Singer anchors = 34 (7+6+4+4+8+5)
  const totalSingerAnchors = Object.values(LEGACY_SINGER_GUIDE_ANCHORS).reduce((n, list) => n + list.length, 0);
  assert.equal(totalSingerAnchors, 34);

  // Removing any single legacy Singer anchor (even when TOC links are updated too) fails validation
  const missingSingerAnchor = pages.map((p) =>
    p.path === "guide-singer-pve.html" ? { ...p, html: p.html.replaceAll("thresholds", "renamed-thresholds") } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: missingSingerAnchor, bundle, assets, staticFiles, siteModel: model }),
    /missing required anchor id="thresholds"/
  );

  // 2. Single-page duplicate HTML id fails validation
  const dupIdPages = pages.map((p) =>
    p.path === "gvg.html" ? { ...p, html: `${p.html}<div id="dup-x"></div><div id="dup-x"></div>` } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: dupIdPages, bundle, assets, staticFiles, siteModel: model }),
    /duplicate HTML id\(s\): dup-x/
  );

  // 3. Multiple <link rel="canonical"> fails validation
  const dupCanonicalPages = pages.map((p) =>
    p.path === "about.html"
      ? { ...p, html: p.html.replace("</head>", '<link rel="canonical" href="https://zephyr-eyes.com/about.html" /></head>') }
      : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: dupCanonicalPages, bundle, assets, staticFiles, siteModel: model }),
    /2 <link rel="canonical"> tags/
  );

  // 4. Strict HTML CSP: rejects inline <script>, inline <style>, inline onclick=, bad JSON-LD; allows valid JSON-LD
  const inlineScriptPages = pages.map((p) =>
    p.path === "pve.html" ? { ...p, html: p.html.replace("</body>", "<script>alert(1)</script></body>") } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: inlineScriptPages, bundle, assets, staticFiles, siteModel: model }),
    /disallowed inline <script>/
  );

  const inlineStylePages = pages.map((p) =>
    p.path === "pve.html" ? { ...p, html: p.html.replace("</head>", "<style>body{color:red}</style></head>") } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: inlineStylePages, bundle, assets, staticFiles, siteModel: model }),
    /disallowed inline <style>/
  );

  const inlineEventPages = pages.map((p) =>
    p.path === "pve.html" ? { ...p, html: p.html.replace("</body>", '<button onclick="x()">x</button></body>') } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: inlineEventPages, bundle, assets, staticFiles, siteModel: model }),
    /disallowed inline event attribute 'onclick'/
  );

  const validJsonLdPages = pages.map((p) =>
    p.path === "pve.html"
      ? { ...p, html: p.html.replace("</head>", '<script type="application/ld+json">{"@context":"https://schema.org"}</script></head>') }
      : p
  );
  assert.doesNotThrow(() =>
    validateRenderedArtifacts({ pages: validJsonLdPages, bundle, assets, staticFiles, siteModel: model })
  );

  // 5. No loading="lazy" on visible <img>
  const lazyImgPages = pages.map((p) =>
    p.path === "gvg.html" ? { ...p, html: p.html.replace("<img ", '<img loading="lazy" ') } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: lazyImgPages, bundle, assets, staticFiles, siteModel: model }),
    /disallowed loading="lazy"/
  );

  // 6. Zero external resources (while allowing external canonical and <a href>)
  const externalImgPages = pages.map((p) =>
    p.path === "gvg.html" ? { ...p, html: `${p.html}<img src="https://cdn.example.com/a.webp" alt="x" />` } : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: externalImgPages, bundle, assets, staticFiles, siteModel: model }),
    /disallowed external img\[src\]/
  );

  // 7. Lazy chunk isolation: eager <script src="static/calc-ocr-ref|calc-importer|search..."> must fail
  for (const lazyFile of [bundle.calcOcrRefFile, bundle.calcImporterFile, bundle.searchJsFile].filter(Boolean)) {
    const eagerPages = pages.map((p) =>
      p.path === "calculator.html"
        ? { ...p, html: p.html.replace("</head>", `<script defer src="${lazyFile}"></script></head>`) }
        : p
    );
    assert.throws(
      () => validateRenderedArtifacts({ pages: eagerPages, bundle, assets, staticFiles, siteModel: model }),
      /eagerly loads lazy chunk/,
    );
  }

  // 8. Phase 2 active gates: missing mechanics.html, AAA mode isolation violation, and legacy noise all rejected
  const withoutMechanics = pages.filter((p) => p.path !== "mechanics.html");
  assert.throws(
    () =>
      validateRenderedArtifacts({
        pages: withoutMechanics,
        bundle,
        assets,
        staticFiles,
        siteModel: model,
      }),
    /Missing required generated page: mechanics\.html/,
  );

  const calcWithCanvas = pages.map((p) =>
    p.path === "calculator.html"
      ? { ...p, html: p.html.replace("</main>", '<canvas data-hero-atmosphere></canvas></main>') }
      : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: calcWithCanvas, bundle, assets, staticFiles, siteModel: model }),
    /calculator\.html must not contain <canvas data-hero-atmosphere>/,
  );

  const guideWithCanvas = pages.map((p) =>
    p.path === "guide-demoness-s2-gvg-12-20.html"
      ? { ...p, html: p.html.replace("</main>", '<canvas data-hero-atmosphere></canvas></main>') }
      : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: guideWithCanvas, bundle, assets, staticFiles, siteModel: model }),
    /must not contain <canvas data-hero-atmosphere>/,
  );

  const noisyHtmlPages = pages.map((p) =>
    p.path === "index.html"
      ? { ...p, html: p.html.replace("</h1>", "</h1><span data-cipher></span>") }
      : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: noisyHtmlPages, bundle, assets, staticFiles, siteModel: model }),
    /banned legacy noise/,
  );

  // 9. XML extension & sitemap.xml whitelisted, compat stubs use external page-compat CSS + noindex + single canonical
  assert.ok(BUILT_ALLOWED_EXTENSIONS.has(".xml"), "BUILT_ALLOWED_EXTENSIONS must allow .xml");
  assert.ok(BUILT_SPECIAL_FILES.has("sitemap.xml"), "BUILT_SPECIAL_FILES must allow sitemap.xml");
  assert.ok(BUILT_SPECIAL_FILES.has("llms.txt"), "BUILT_SPECIAL_FILES must allow llms.txt");
  assert.ok(BUILT_SPECIAL_FILES.has("llms-full.txt"), "BUILT_SPECIAL_FILES must allow llms-full.txt");
  assert.ok(BUILT_SPECIAL_FILES.has("feed.xml"), "BUILT_SPECIAL_FILES must allow feed.xml");
  assert.ok(bundle.compatCssFile?.startsWith("static/page-compat."), "Expected static/page-compat.<hash>.css bundle");
  for (const stub of ["videos.html", "about.html", "guides.html"]) {
    const html = pages.find((p) => p.path === stub)?.html || "";
    assert.ok(!/<style\b/i.test(html), `${stub} must have zero inline <style>`);
    assert.ok(html.includes(bundle.compatCssHref), `${stub} must link ${bundle.compatCssHref}`);
    assert.ok(html.includes('<meta name="robots" content="noindex, follow" />'), `${stub} must set noindex, follow`);
    assert.equal([...html.matchAll(/<link\b[^>]*\brel="canonical"/gi)].length, 1, `${stub} must emit exactly 1 canonical`);
  }

  // 10. Deterministic buildDate does not drift with wall clock
  assert.match(resolveDeterministicBuildDate(model), /^\d{4}-\d{2}-\d{2}$/);

  // 11. Phase 1 gates: calculator query link validation, search-index verbatim combo code, sitemap exclusion
  const badCalcHrefPages = pages.map((p) =>
    p.path === "gvg.html"
      ? { ...p, html: `${p.html}<a href="calculator.html?mode=pvp-offense&amp;target=no-such-preset">x</a>` }
      : p
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages: badCalcHrefPages, bundle, assets, staticFiles, siteModel: model }),
    /unknown pvp-offense target/,
  );

  const tamperedSearchBundle = {
    ...bundle,
    searchIndexContent: bundle.searchIndexContent.replace(
      model.singer.combos.items[0].code,
      "[[TAMPERED000]]",
    ),
  };
  assert.throws(
    () => validateRenderedArtifacts({ pages, bundle: tamperedSearchBundle, assets, staticFiles, siteModel: model }),
    /altered verbatim Singer combo code/,
  );

  const leakySitemapFiles = staticFiles.map((f) =>
    f.relPath === "sitemap.xml"
      ? { ...f, content: f.content.replace("</urlset>", "<url><loc>https://zephyr-eyes.com/videos.html</loc></url></urlset>") }
      : f
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages, bundle, assets, staticFiles: leakySitemapFiles, siteModel: model }),
    /must exclude compat redirect page: videos\.html/,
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
    assert.ok(result.pageCount >= 18, `Expected at least 18 pages (including mechanics.html), got ${result.pageCount}`);
    assert.ok(result.assetCount >= 35, `Expected at least 35 referenced assets, got ${result.assetCount}`);
    const emitted = new Set(result.files.map((f) => f.relPath));
    const gvgGuides = result.siteModel.demoness.gvg.guides;
    const pveGuides = result.siteModel.demoness.pve.guides;
    const demonessGuides = [...gvgGuides, ...pveGuides];
    for (const file of [
      "index.html",
      "mechanics.html",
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
      "sitemap.xml",
      "llms.txt",
      "llms-full.txt",
      "feed.xml",
      ...LEGACY_SINGER_GUIDE_URLS,
      ...demonessGuides.map((g) => g.url),
    ]) {
      assert.ok(emitted.has(file), `Expected built file missing: ${file}`);
    }
    assert.ok(result.bundle.cssFile.startsWith("static/core."), "Expected core.<hash>.css");
    assert.ok(result.bundle.jsFile.startsWith("static/core."), "Expected core.<hash>.js");
    assert.ok(emitted.has(result.bundle.cssFile));
    assert.ok(emitted.has(result.bundle.jsFile));
    assert.ok(emitted.has(result.bundle.searchJsFile));
    assert.ok(emitted.has(result.bundle.calcCssFile));
    assert.ok(emitted.has(result.bundle.calcJsFile));
    assert.ok(emitted.has(result.bundle.compatCssFile));
    assert.ok(emitted.has(result.bundle.searchIndexFile));
    for (const href of Object.values(result.bundle.pageCssMap || {})) {
      assert.ok(emitted.has(href), `Missing emitted page CSS bundle: ${href}`);
    }
    for (const href of Object.values(result.bundle.pageJsMap || {})) {
      assert.ok(emitted.has(href), `Missing emitted page JS bundle: ${href}`);
    }

    const { readFile } = await import("node:fs/promises");
    const [indexHtml, mechanicsHtml, gvgHtml, pveHtml, combosHtml, calcHtml, calcJs, dims] = await Promise.all([
      readFile(join(releaseAbs, "index.html"), "utf8"),
      readFile(join(releaseAbs, "mechanics.html"), "utf8"),
      readFile(join(releaseAbs, "gvg.html"), "utf8"),
      readFile(join(releaseAbs, "pve.html"), "utf8"),
      readFile(join(releaseAbs, "combos.html"), "utf8"),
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

    for (const marker of ['id="guide-hub"', 'id="tactical-desk"', 'id="pathway-ref"', 'id="sequence-grimoire"', 'id="pvx-matrix"', 'id="skill-ledger"', "杀机", "灾厄", "特殊技能"]) {
      assert.ok(indexHtml.includes(marker), `index.html missing ${marker}`);
    }
    assert.ok(!indexHtml.includes("<video"), "index.html must not embed dual video theater (belongs to mechanics.html)");
    for (const marker of ['id="keyart-theater"', 'id="upcoming-patch"', "12/23【刺客】技改已实装", "镜像袭杀", "瘟疫肆虐", "456.3%", "547.5%", "409.4%", 'id="sequence-grimoire"', 'id="clip-theater"', 'id="pvx-matrix"', 'id="skill-ledger"', "<video"]) {
      assert.ok(mechanicsHtml.includes(marker), `mechanics.html missing ${marker}`);
    }
    for (const obsolete of ["预计最晚 12月23日前生效", "3 层疫病仍只算 1 种"]) {
      assert.ok(!mechanicsHtml.includes(obsolete), `mechanics.html must not contain obsolete copy: ${obsolete}`);
    }
    assert.ok(gvgHtml.includes("mechanics.html#upcoming-patch"), "gvg.html missing upcoming-patch banner link");
    assert.ok(pveHtml.includes("mechanics.html#upcoming-patch"), "pve.html missing upcoming-patch banner link");
    assert.ok(combosHtml.includes("mechanics.html#upcoming-patch"), "combos.html missing upcoming-patch banner link");
    assert.ok(combosHtml.includes('id="branch-demoness-pve"'), "combos.html missing #branch-demoness-pve");
    assert.ok(combosHtml.includes('id="combo-demoness-pve-melee"'), "combos.html missing #combo-demoness-pve-melee");
    assert.ok(
      combosHtml.includes("[[2WkefO0000002OKbLB1LBl3J2DsBgz2AGeKD1oikri1TL2q31LOa9w22XN4N22TVQ3000000]]"),
      "combos.html missing verbatim Demoness PVE melee combo code",
    );
    const newestGuide = sortGuides([...gvgGuides, ...pveGuides])[0];
    const newestLinkedCombos = newestGuide
      ? result.siteModel.graph?.combosByGuideId?.get(newestGuide.id) || []
      : [];
    const expectedHomeCombo = newestLinkedCombos[0] || result.siteModel.demoness.combos.items[0];
    assert.ok(
      combosHtml.includes("[[0H2U2B0000002OKbLB1LBl3J2DvF5J2AGeKD1oikri1UMJcR1LOa9w22XN4N22TVQ3000000]]"),
      "combos.html missing updated verbatim Demoness GVG ranged (GVG 刷伤) combo code",
    );
    assert.ok(
      expectedHomeCombo?.code && indexHtml.includes(expectedHomeCombo.code),
      `index.html missing expected spotlight/fallback combo code (${expectedHomeCombo?.id})`,
    );
    assert.ok(
      combosHtml.includes('id="combo-demoness-gvg-ranged-kills"') &&
        combosHtml.includes("[[45aTBt0000002OKbLB1LBl3J2DvF5O1s6K051oikri1UMJgZ1LOa9w22XN4N22TVQ3000000]]"),
      "combos.html missing Demoness GVG ranged (GVG 人头) combo code",
    );
    assert.ok(
      combosHtml.includes('id="combo-demoness-pvp-ranged"') &&
        combosHtml.includes("[[2bJinW0000002OKbLB1LBl3J2DvEsx1T7cYP1oikri1UMJLv1LOa9w22XN4N22TVQ3000000]]"),
      "combos.html missing Demoness PVP ranged combo code",
    );
    assert.ok(
      combosHtml.includes('id="combo-demoness-pve-ranged-chouzhu"') &&
        combosHtml.includes("[[193Ywm0000002OKbLB1LBl3J2DvEpF1k9YMH1oikri1UMJDf1LOa9w22XN4N22TVQ3000000]]"),
      "combos.html missing Demoness PVE ranged 小丑放逐 combo code",
    );
    assert.ok(
      combosHtml.includes('id="combo-demoness-pve-ranged-furen-shulin"') &&
        combosHtml.includes("[[2caWuU0000002OKbLB1LBl3J2DvEYJ2AGeKD1oikri1UM3lj1LOa9w22XN4N22TVQ3000000]]"),
      "combos.html missing Demoness PVE ranged 夫人树林 combo code",
    );
    assert.ok(
      !combosHtml.includes("封狼") && !indexHtml.includes("封狼"),
      "combos.html and index.html must not contain unreplaced source author name",
    );
    assert.ok(
      pveHtml.includes('href="combos.html#combo-demoness-pve-ranged-chouzhu"') ||
        pveHtml.includes('href="combos.html#branch-demoness-pve"'),
      "pve.html missing direct link to PVE combo anchor",
    );
    assert.ok(gvgHtml.includes('id="section-guides"'), "gvg.html missing #section-guides");
    assert.ok(gvgHtml.includes('id="dual-compare"'), "gvg.html missing #dual-compare");
    assert.ok(
      gvgHtml.indexOf('id="section-guides"') < gvgHtml.indexOf('id="dual-compare"'),
      "gvg.html must place #section-guides ABOVE #dual-compare (Guide-First layout)",
    );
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

    // Scoped mechanics isolation: guide-level terms must NEVER leak into mechanics shells,
    // mechanics.html, homepage Act IV #pathway-ref, gvg.html #dual-compare, or 0-guide pve.html,
    // while published guides are legitimately showcased on index.html #guide-hub and gvg.html #section-guides.
    const pathwayRefStart = indexHtml.indexOf('id="pathway-ref"');
    const singerPortalStart = indexHtml.indexOf('id="singer-portal"');
    const indexPathwayRefHtml =
      pathwayRefStart !== -1 && singerPortalStart > pathwayRefStart
        ? indexHtml.slice(pathwayRefStart, singerPortalStart)
        : "";
    assert.ok(indexPathwayRefHtml.length > 200, "Failed to extract index.html #pathway-ref section");
    const gvgMechDrawerHtml = gvgHtml.slice(gvgHtml.indexOf('id="dual-compare"'));
    const mechanicsJson = JSON.stringify(result.siteModel.demoness.mechanics);
    const gvgSectionJson = JSON.stringify(result.siteModel.demoness.gvg.section);
    for (const leaked of ["血之花", "拉扯脱战套", "连突抢伤套", "中高战", "小号友好", "低面板小号", "侧翼搅局"]) {
      assert.ok(!indexPathwayRefHtml.includes(leaked), `index.html #pathway-ref must not leak ${leaked}`);
      assert.ok(!mechanicsHtml.includes(leaked), `mechanics.html must not leak ${leaked}`);
      assert.ok(!pveHtml.includes(leaked), `pve.html must not leak ${leaked}`);
      assert.ok(!gvgMechDrawerHtml.includes(leaked), `gvg.html #dual-compare must not leak ${leaked}`);
      assert.ok(!mechanicsJson.includes(leaked), `demoness.mechanics must not leak ${leaked}`);
      assert.ok(!gvgSectionJson.includes(leaked), `demoness.gvg.section must not leak ${leaked}`);
    }

    for (const forbidden of ["白沐", "敛息藏锋", "镜面召唤", "80111", "80211", "断层第一", "贴身核爆", "801 杀机"]) {
      assert.ok(!indexHtml.includes(forbidden), `index.html must not contain ${forbidden}`);
      assert.ok(!mechanicsHtml.includes(forbidden), `mechanics.html must not contain ${forbidden}`);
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
      calcRawBytes <= BUDGETS.calcJsRawBytes,
      `${result.bundle.calcJsFile} exceeds raw budget (${calcRawBytes} > ${BUDGETS.calcJsRawBytes} bytes)`,
    );
    assert.ok(
      calcGzipBytes <= BUDGETS.calcJsGzipBytes,
      `${result.bundle.calcJsFile} exceeds gzip budget (${calcGzipBytes} > ${BUDGETS.calcJsGzipBytes} bytes)`,
    );
    assert.ok(
      combosHtml.includes("calculator.html?mode=heal&amp;pathway=spectator&amp;from=combos"),
      "combos.html must link Spectator calculator to heal mode deep-link",
    );
    assert.ok(!calcJs.includes("parsePanelText"), `${result.bundle.calcJsFile} must not bundle lazy importer parser`);
    assert.ok(!calcJs.includes("calc-import-dialog"), `${result.bundle.calcJsFile} must not bundle lazy import dialog`);

    // Lazy calc-importer bundle assertions
    assert.ok(result.bundle.calcImporterFile, "Expected fingerprinted lazy calc-importer bundle");
    assert.ok(emitted.has(result.bundle.calcImporterFile), "Missing emitted calc-importer bundle");
    const siteJs = await readFile(join(releaseAbs, result.bundle.jsFile), "utf8");
    const calcImporterJs = await readFile(join(releaseAbs, result.bundle.calcImporterFile), "utf8");
    const importerRawBytes = Buffer.byteLength(calcImporterJs, "utf8");
    const importerGzipBytes = gzipSync(calcImporterJs).length;
    assert.ok(
      importerRawBytes <= BUDGETS.calcImporterRawBytes,
      `${result.bundle.calcImporterFile} exceeds raw budget (${importerRawBytes} > ${BUDGETS.calcImporterRawBytes} bytes)`,
    );
    assert.ok(
      importerGzipBytes <= BUDGETS.calcImporterGzipBytes,
      `${result.bundle.calcImporterFile} exceeds gzip budget (${importerGzipBytes} > ${BUDGETS.calcImporterGzipBytes} bytes)`,
    );
    for (const banned of ["白沐", "baimu", "500 评分", "抖音白沐"]) {
      assert.ok(!calcImporterJs.includes(banned), `${result.bundle.calcImporterFile} must not contain ${banned}`);
    }
    assert.ok(!/\bocrRef\b/.test(calcImporterJs), `${result.bundle.calcImporterFile} must not contain standalone ocrRef`);
    for (const [label, text] of [
      ["calculator.html", calcHtml],
      ["index.html", indexHtml],
      ["gvg.html", gvgHtml],
      ["pve.html", pveHtml],
      [result.bundle.jsFile, siteJs],
    ]) {
      assert.ok(
        !text.includes(result.bundle.calcImporterFile),
        `${label} must not eagerly reference lazy calc-importer chunk`,
      );
    }

    if (result.bundle.calcOcrRefFile) {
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
        ["calculator.html", calcHtml],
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

test("sortGuides prioritizes pinned then newest publishedAt/published, keeps Singer order, and homepage avoids mismatched combo button", async () => {
  const sample = [
    { id: "old-featured", published: "2026年12月17日", featured: true, order: 1, sourcePath: "a.md" },
    { id: "day-early", published: "2026年12月20日", publishedAt: "2026-12-20 12:00", order: 1, sourcePath: "b.md" },
    { id: "day-untimed", published: "2026年12月20日", order: 0, sourcePath: "c.md" },
    { id: "day-late", published: "2026年12月20日", publishedAt: "2026-12-20 23:45", order: 9, sourcePath: "d.md" },
    { id: "pinned-evergreen", published: "2026年12月01日", pinned: true, order: 99, sourcePath: "e.md" },
  ];
  const sorted = sortGuides(sample).map((g) => g.id);
  assert.deepEqual(sorted, [
    "pinned-evergreen",
    "day-late",
    "day-early",
    "day-untimed",
    "old-featured",
  ]);

  const { siteModel, pages } = await checkRepository({ root: projectRoot });
  assert.deepEqual(
    siteModel.singer.guides.map((g) => g.url),
    LEGACY_SINGER_GUIDE_URLS,
    "All 6 Singer legacy guides must preserve exact chronological order",
  );
  assert.ok(
    siteModel.demoness.gvg.guides.some((g) => g.id === "singer-s2-gvg-seq7"),
    "Singer S2 GVG seq7 guide must remain published in Demoness GVG guides",
  );
  assert.ok(
    siteModel.demoness.pve.guides.some((g) => g.id === "demoness-s2-pve-12-26"),
    "Dec 26 Demoness PVE guide must remain published in Demoness PVE guides",
  );
  assert.ok(
    siteModel.demoness.gvg.guides.some((g) => g.id === "demoness-s2-gvg-12-26-builds"),
    "Dec 26 Demoness GVG builds guide must remain published in Demoness GVG guides",
  );
  assert.ok(
    siteModel.demoness.gvg.guides.some((g) => g.id === "s2-gvg-skills-imprints"),
    "S2 GVG skills/imprints guide must remain published in Demoness GVG guides",
  );
  assert.ok(
    siteModel.demoness.gvg.guides.some((g) => g.id === "s2-secret-partner-ranking"),
    "S2 secret partner ranking guide must remain published in Demoness GVG guides",
  );
  assert.ok(
    siteModel.demoness.gvg.guides.some((g) => g.id === "demoness-s2-gvg-12-24-melee"),
    "Dec 24 melee guide must remain published in Demoness GVG guides",
  );
  assert.ok(
    siteModel.demoness.gvg.guides.some((g) => g.id === "demoness-s2-gvg-12-23-live"),
    "Merged 12/23 live guide must remain published in Demoness GVG guides",
  );

  const newestGuide = sortGuides([
    ...siteModel.demoness.gvg.guides,
    ...siteModel.demoness.pve.guides,
  ])[0];
  assert.ok(newestGuide, "Expected at least one published guide for homepage spotlight");
  const newestLinkedCombos = siteModel.graph?.combosByGuideId?.get(newestGuide.id) || [];
  const newestDirectCombo = newestLinkedCombos[0] || null;
  if (newestGuide.comboIds?.length > 0) {
    assert.ok(
      newestDirectCombo?.code,
      `Newest guide ${newestGuide.id} declares comboIds but resolved no linked combo code`,
    );
  }

  const indexHtml = pages.find((p) => p.path === "index.html")?.html || "";
  assert.ok(
    indexHtml.includes('id="featured-dossier-title"') &&
      indexHtml.includes(`href="${newestGuide.url}"`),
    `Homepage spotlight must auto-select newest guide (${newestGuide.id})`,
  );
  if (newestDirectCombo?.code) {
    assert.ok(
      indexHtml.includes("直抄本篇连招码") && indexHtml.includes(newestDirectCombo.code),
      `Homepage Act II must render 直抄本篇连招码 and first linked combo code when newest guide (${newestGuide.id}) links combos`,
    );
    assert.equal(
      (indexHtml.match(new RegExp(`id="combo-code-${newestDirectCombo.id}"`, "g")) || []).length,
      1,
      `Homepage must keep exactly one canonical combo-code-${newestDirectCombo.id} ID`,
    );
  } else {
    const expectedCalcLabel = newestGuide.calcPreset?.label || "带入 S2 计算器验算面板";
    assert.ok(
      !indexHtml.includes("直抄本篇连招码") && indexHtml.includes(expectedCalcLabel),
      `Homepage Act II must omit 直抄本篇连招码 when newest guide (${newestGuide.id}) has no comboIds and render its calcPreset CTA`,
    );
    assert.equal(
      (indexHtml.match(/id="combo-code-demoness-gvg-ranged-manual-whip"/g) || []).length,
      1,
      "Homepage must keep exactly one canonical combo-code-demoness-gvg-ranged-manual-whip ID",
    );
    assert.ok(
      indexHtml.includes("GVG 刷伤"),
      "Homepage Act III must continue showing GVG 刷伤",
    );
  }
  assert.ok(
    !pages.some((p) => p.path === "guide-demoness-s2-6v6-dual.html"),
    "Merged 6v6 guide must no longer emit standalone guide-demoness-s2-6v6-dual.html",
  );

  const liveGuideHtml = pages.find((p) => p.path === "guide-demoness-s2-gvg-12-23-live.html")?.html || "";
  for (const img of [
    "demoness-1223-live-walk-a-settings.webp",
    "demoness-1223-live-combo-overview.webp",
    "demoness-1223-live-gvg-damage-rank.webp",
    "demoness-1223-live-gvg-kills-rank.webp",
    "demoness-1223-live-pvp-252w.webp",
    "demoness-1223-live-pvp-176w.webp",
    "demoness-1223-live-clover.webp",
    "demoness-1223-live-build-panel.webp",
    "demoness-1223-live-pve-meters.webp",
    "demoness-6v6-ranged-result.webp",
    "demoness-6v6-melee-control-result.webp",
    "demoness-6v6-melee-mvp.webp",
    "demoness-6v6-melee-steal-config.webp",
    "demoness-6v6-defense-artifacts.webp",
  ]) {
    assert.ok(liveGuideHtml.includes(img), `Merged 12/23 live guide missing image: ${img}`);
  }
  assert.ok(
    liveGuideHtml.includes('id="combo-code-demoness-gvg-ranged-manual-whip"') &&
      liveGuideHtml.includes("总是从头开始") &&
      liveGuideHtml.includes("不可打断") &&
      liveGuideHtml.includes("2,489 万") &&
      liveGuideHtml.includes("窃取") &&
      liveGuideHtml.includes("暗影突袭") &&
      liveGuideHtml.includes("343.8 万") &&
      !liveGuideHtml.includes("[蛊惑不处于冷却中]") &&
      !liveGuideHtml.includes("{#live1223-"),
    "Merged 12/23 live guide must render canonical combo ID, GVG/6v6 key metrics, no obsolete wait condition, and no raw heading anchor",
  );
  for (const banned of ["封狼", "白沐", "baimu", "80111", "80211", "断层第一"]) {
    assert.ok(!liveGuideHtml.includes(banned), `Merged 12/23 live guide must not contain banned term: ${banned}`);
  }
  assert.ok(
    !/\b\d{12,15}\b/.test(liveGuideHtml) && !/ID\s*[:：]?\s*\d{8,}/i.test(liveGuideHtml),
    "Merged 12/23 live guide must not leak numeric account UID",
  );

  const patchGuideHtml = pages.find((p) => p.path === "guide-demoness-s2-gvg-patch-12-23.html")?.html || "";
  assert.ok(
    patchGuideHtml &&
      patchGuideHtml.includes("demoness-gvg-1223-doom-stack.webp") &&
      patchGuideHtml.includes("demoness-gvg-1223-blackflame-talent.webp") &&
      patchGuideHtml.includes("demoness-gvg-1223-auto-meter.webp") &&
      patchGuideHtml.includes('id="combo-code-demoness-gvg-ranged-manual-whip"'),
    "New 12/23 patch GVG guide must render all 3 WebP assets and canonical inline combo ID",
  );
});

test("core.css gzip and search.js raw retain >= 1024 B headroom under original budgets and keep all search exports", async () => {
  assert.equal(BUDGETS.coreCssGzipBytes, 21 * 1024);
  assert.equal(BUDGETS.searchJsRawBytes, 15 * 1024);

  const { bundle } = await checkRepository({ root: projectRoot });
  const coreCssGzip = gzipSync(bundle.cssContent).length;
  const searchJsRaw = Buffer.byteLength(bundle.searchJsContent, "utf8");
  assert.ok(
    BUDGETS.coreCssGzipBytes - coreCssGzip >= 1024,
    `core.css gzip headroom too small: ${coreCssGzip} / ${BUDGETS.coreCssGzipBytes} B`,
  );
  assert.ok(
    BUDGETS.searchJsRawBytes - searchJsRaw >= 1024,
    `search.js raw headroom too small: ${searchJsRaw} / ${BUDGETS.searchJsRawBytes} B`,
  );

  // Verify search matcher & controller exports and core behavior remain intact
  const matcher = await import("../../src/js/search/matcher.mjs");
  const entry = await import("../../src/js/search/index.entry.mjs");
  for (const name of [
    "ENTITY_TYPE_BOOST",
    "GROUP_ORDER",
    "OFFLINE_QUICK_LINKS",
    "normalizeSearchText",
    "tokenizeSearchQuery",
    "scoreSearchItem",
    "searchIndexItems",
    "getDefaultBrowseItems",
    "groupSearchResults",
    "filterOfflineLinks",
  ]) {
    assert.ok(name in matcher, `Missing matcher export: ${name}`);
  }
  assert.equal(typeof entry.createSearchController, "function");
  assert.equal(matcher.normalizeSearchText("  ＧＶＧ　Ｓ２ "), "gvg s2");
  assert.deepEqual(matcher.tokenizeSearchQuery("魔女 远程"), ["魔女", "远程"]);
  assert.ok(matcher.filterOfflineLinks("gvg").length >= 1);
  const sampleIdx = {
    items: [
      { id: "g1", type: "guide", title: "魔女 GVG 远程", tags: ["GVG"], summary: "实战", keywords: "灾厄" },
      { id: "c1", type: "combo", title: "GVG 刷伤", tags: ["连招"], summary: "远程", keywords: "魔女", code: "[[ABC]]" },
    ],
  };
  const found = matcher.searchIndexItems(sampleIdx, "gvg");
  assert.equal(found.length, 2);
  assert.equal(matcher.groupSearchResults(found).length, 2);
  assert.equal(matcher.getDefaultBrowseItems(sampleIdx).length, 2);
  assert.ok(matcher.scoreSearchItem(sampleIdx.items[0], ["gvg"]) > 0);
});

test("non-archive content/singer-s2/gvg fixture loads, renders, indexes, and leaves legacy singer.guides untouched", async () => {
  const { cp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const fixture = await mkdtemp(join(tmpdir(), "gonglue-singer-s2-"));
  const TINY_WEBP = Buffer.from("UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=", "base64");
  try {
    for (const entry of ["wrangler.jsonc", "content", "src", "assets", "scripts"]) {
      await cp(join(projectRoot, entry), join(fixture, entry), { recursive: true });
    }
    const guideDir = join(fixture, "content/singer-s2/gvg");
    const assetDir = join(fixture, "assets/singer-s2");
    await mkdir(guideDir, { recursive: true });
    await mkdir(assetDir, { recursive: true });
    await writeFile(join(assetDir, "singer-s2-shot.webp"), TINY_WEBP);
    await writeFile(
      join(guideDir, "singer-s2-gvg-fixture.md"),
      `---
id: "singer-s2-gvg-fixture"
slug: "singer-s2-gvg-fixture"
url: "guide-singer-s2-gvg-fixture.html"
title: "歌颂者 S2 GVG 夹具测试"
summary: "验证非归档 content/singer-s2/gvg 目录加载与全站收录。"
verdict: "非归档 S2 歌颂者攻略按现行页面渲染且不污染历史留档。"
highlights:
  - "途径｜歌颂者 S2 太阳神官"
playstyle: "通用"
patch: "S2 测试"
difficulty: "易上手"
heroImage: "assets/demoness/portal-gvg-art.webp"
tocDepth: 2
tags:
  - "GVG"
  - "歌颂者"
status: "最新发布"
published: "2026年12月27日"
publishedAt: "2026-12-27 12:00"
updated: "12月27日实测"
applicability: "S2｜歌颂者"
featured: false
order: 99
---

## 实战要点 {#s2-singer-main}

测试配图如下：

![歌颂者 S2 测试图](assets/singer-s2/singer-s2-shot.webp "歌颂者 S2 配图")
`,
      "utf8",
    );

    const model = await loadSiteModel(fixture);
    assert.ok(model.demoness.gvg.guides.some((g) => g.id === "singer-s2-gvg-fixture" && g.classId === "singer-s2"));
    assert.deepEqual(
      model.singer.guides.map((g) => g.url),
      LEGACY_SINGER_GUIDE_URLS,
      "singer-s2 fixture must never pollute legacy 6-guide singer.guides",
    );

    const { pages, bundle, staticFiles, assets } = await checkRepository({ root: fixture });
    assert.ok(assets.some((a) => a.relPath === "assets/singer-s2/singer-s2-shot.webp"));

    const guideHtml = pages.find((p) => p.path === "guide-singer-s2-gvg-fixture.html")?.html || "";
    assert.ok(guideHtml.includes("S2「渎神者」· 歌颂者实战攻略"));
    assert.ok(!guideHtml.includes("过往职业留档 · 歌颂者"));
    assert.ok(guideHtml.includes('href="gvg.html"'));
    assert.ok(guideHtml.includes("pathway=singer"));
    assert.ok(guideHtml.includes("assets/singer-s2/singer-s2-shot.webp"));

    const gvgHtml = pages.find((p) => p.path === "gvg.html")?.html || "";
    assert.ok(gvgHtml.includes("guide-singer-s2-gvg-fixture.html"));

    const searchIndex = JSON.parse(bundle.searchIndexContent);
    const indexed = searchIndex.items.find((i) => i.id === "singer-s2-gvg-fixture");
    assert.ok(indexed, "search-index must include singer-s2 guide");
    assert.ok(indexed.keywords.includes("歌颂者 S2 太阳神官"));

    const sitemapXml = staticFiles.find((f) => f.relPath === "sitemap.xml")?.content || "";
    const feedXml = staticFiles.find((f) => f.relPath === "feed.xml")?.content || "";
    assert.ok(sitemapXml.includes("/guide-singer-s2-gvg-fixture.html</loc>"));
    assert.ok(feedXml.includes("<category>歌颂者 S2 GVG</category>"));
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
