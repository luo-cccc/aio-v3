import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LEGACY_SINGER_COMBO_IDS, loadSiteModel } from "../lib/content.mjs";
import { BUDGETS, projectRoot } from "../lib/repository.mjs";
import {
  buildCanonicalUrl,
  buildGuideJsonLd,
  buildSearchIndex,
  buildSeoHeadMeta,
  buildSiteJsonLd,
  buildSitemapXml,
  normalizeSearchText,
  searchIndexItems,
  serializeSafeJsonLd,
} from "../lib/search-seo.mjs";
import { checkRepository } from "../lib/build.mjs";

test("buildSearchIndex covers all 4 entity types, preserves verbatim combo codes, and fits within 35 KB raw / 12 KB gzip budget", async () => {
  const model = await loadSiteModel(projectRoot);
  const index = buildSearchIndex(model);

  assert.match(index.relPath, /^static\/search-index\.[0-9a-f]{8}\.json$/);
  assert.equal(index.data.version, 1);
  assert.equal(index.data.counts.guide, model.allGuides.length);
  assert.equal(index.data.counts.combo, model.allCombos.length);
  assert.equal(index.data.counts.skill, model.demoness.mechanics.skills.length);
  assert.equal(index.data.counts.tool, 4);

  const types = new Set(index.data.items.map((item) => item.type));
  assert.deepEqual([...types].sort(), ["combo", "guide", "skill", "tool"]);

  assert.ok(
    index.bytes <= BUDGETS.searchIndexRawBytes,
    `search-index exceeds raw budget: ${index.bytes} B > ${BUDGETS.searchIndexRawBytes} B`,
  );
  assert.ok(
    index.gzipBytes <= BUDGETS.searchIndexGzipBytes,
    `search-index exceeds gzip budget: ${index.gzipBytes} B > ${BUDGETS.searchIndexGzipBytes} B`,
  );

  // All 5 Singer legacy combo codes + Demoness combos must be preserved byte-for-byte verbatim
  const comboItems = new Map(
    index.data.items.filter((i) => i.type === "combo").map((i) => [i.id, i]),
  );
  for (const comboId of LEGACY_SINGER_COMBO_IDS) {
    const sourceCombo = model.byId.combos.get(comboId);
    const indexedCombo = comboItems.get(comboId);
    assert.ok(indexedCombo, `Missing legacy Singer combo in search-index: ${comboId}`);
    assert.equal(indexedCombo.code, sourceCombo.code, `Combo code altered in search-index: ${comboId}`);
    assert.equal(indexedCombo.url, `combos.html#combo-${comboId}`);
  }
  const demonessCombo = comboItems.get("demoness-gvg-ranged-manual-whip");
  assert.ok(demonessCombo);
  assert.equal(demonessCombo.code, model.byId.combos.get("demoness-gvg-ranged-manual-whip").code);

  // Skills point to mechanics.html#<skill.id>
  const skillItems = index.data.items.filter((i) => i.type === "skill");
  assert.ok(skillItems.length >= 18);
  assert.ok(skillItems.every((s) => s.url === `mechanics.html#${s.id}`));
});

test("searchIndexItems performs NFKC normalization and weighted Chinese multi-term matching", async () => {
  const model = await loadSiteModel(projectRoot);
  const index = buildSearchIndex(model);

  assert.equal(normalizeSearchText("  ＧＶＧ　Ｓ２  "), "gvg s2");

  // Multi-word Chinese query ranks relevant Demoness GVG guide first
  const gvgResults = searchIndexItems(index.data, "魔女 远程 血之花");
  assert.ok(gvgResults.length > 0);
  assert.equal(gvgResults[0].id, "demoness-s2-gvg-12-20");

  // Fullwidth Latin query matches seamlessly
  const fwResults = searchIndexItems(index.data, "ＧＶＧ 远程 连招");
  assert.ok(fwResults.some((r) => r.type === "combo" && r.id === "demoness-gvg-ranged-manual-whip"));

  // Skill query hits mechanics skill item
  const skillResults = searchIndexItems(index.data, "痛苦鞭挞", { type: "skill" });
  assert.equal(skillResults.length, 1);
  assert.equal(skillResults[0].id, "sk-torment-whip");
  assert.equal(skillResults[0].url, "mechanics.html#sk-torment-whip");

  // Calculator dungeon keyword surfaces PVE tool entry
  const calcResults = searchIndexItems(index.data, "圣典 计算器");
  assert.ok(calcResults.some((r) => r.type === "tool" && r.url === "calculator.html?mode=pve"));

  // Empty or non-matching query returns empty list
  assert.deepEqual(searchIndexItems(index.data, "   "), []);
  assert.deepEqual(searchIndexItems(index.data, "不存在的神秘词条XYZ"), []);
});

test("buildSitemapXml includes all indexable pages, excludes compat stubs and noindex pages, and matches robots.txt + site.json", async () => {
  const { siteModel, pages, staticFiles, buildDate } = await checkRepository({ root: projectRoot });

  assert.equal(siteModel.site.siteUrl, "https://zephyr-eyes.com");

  const robotsTxt = await readFile(join(projectRoot, "src/static/robots.txt"), "utf8");
  assert.match(robotsTxt, /^Sitemap:\s*https:\/\/zephyr-eyes\.com\/sitemap\.xml\s*$/m);

  const sitemapFile = staticFiles.find((f) => f.relPath === "sitemap.xml");
  assert.ok(sitemapFile, "checkRepository must generate sitemap.xml in staticFiles");

  const xml = sitemapFile.content;
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.ok(xml.includes("<loc>https://zephyr-eyes.com/</loc>"));
  assert.ok(xml.includes(`<lastmod>${buildDate}</lastmod>`));
  assert.ok(xml.includes("<loc>https://zephyr-eyes.com/gvg.html</loc>"));
  assert.ok(xml.includes("<loc>https://zephyr-eyes.com/calculator.html</loc>"));
  for (const guide of siteModel.allGuides) {
    assert.ok(xml.includes(`<loc>https://zephyr-eyes.com/${guide.url}</loc>`), `sitemap missing ${guide.url}`);
  }
  for (const excluded of ["videos.html", "about.html", "guides.html"]) {
    assert.ok(!xml.includes(`/${excluded}</loc>`), `sitemap must exclude compat page ${excluded}`);
  }

  // Synthetic noindex page is also excluded automatically
  const syntheticXml = buildSitemapXml({
    pages: [
      ...pages,
      { path: "draft-preview.html", html: '<head><meta name="robots" content="noindex, nofollow" /></head>' },
    ],
    siteUrl: "https://zephyr-eyes.com/",
    buildDate: "2026-12-20",
  });
  assert.ok(!syntheticXml.includes("draft-preview.html"));
});

test("buildSeoHeadMeta and serializeSafeJsonLd escape script breakouts cleanly and preserve JSON.parse round-trip", async () => {
  assert.equal(buildCanonicalUrl("https://zephyr-eyes.com/", "index.html"), "https://zephyr-eyes.com/");
  assert.equal(buildCanonicalUrl("https://zephyr-eyes.com", "gvg.html"), "https://zephyr-eyes.com/gvg.html");

  const dangerousPayload = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: 'Test </script><script>alert("xss")</script> & <!-- comment -->',
  };
  const safeJson = serializeSafeJsonLd(dangerousPayload);
  assert.ok(!safeJson.includes("<"), "Serialized JSON-LD must escape all '<' characters");
  assert.ok(!safeJson.includes("</script"), "Serialized JSON-LD must never contain </script");
  assert.deepEqual(JSON.parse(safeJson), dangerousPayload);

  const model = await loadSiteModel(projectRoot);
  const siteLd = buildSiteJsonLd(model.site, model.site.siteUrl);
  assert.equal(siteLd["@type"], "WebSite");
  assert.equal(siteLd.url, "https://zephyr-eyes.com/");

  const guide = model.allGuides[0];
  const guideLd = buildGuideJsonLd(guide, model.site, model.site.siteUrl);
  assert.equal(guideLd["@type"], "Article");
  assert.equal(guideLd.url, `https://zephyr-eyes.com/${guide.url}`);

  const meta = buildSeoHeadMeta({
    siteUrl: model.site.siteUrl,
    pagePath: guide.url,
    title: guide.title,
    description: guide.summary,
    type: "article",
    image: "assets/demoness/demoness-eyes-hero.webp",
    jsonLd: guideLd,
  });
  assert.equal(meta.canonicalHref, `https://zephyr-eyes.com/${guide.url}`);
  assert.ok(meta.headHtml.includes('property="og:type" content="article"'));
  assert.ok(meta.headHtml.includes('property="og:image" content="https://zephyr-eyes.com/assets/demoness/demoness-eyes-hero.webp"'));
  assert.ok(meta.headHtml.includes('<script type="application/ld+json">'));
});
