import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LEGACY_SINGER_COMBO_IDS, loadSiteModel } from "../lib/content.mjs";
import { BUDGETS, projectRoot } from "../lib/repository.mjs";
import {
  buildBreadcrumbJsonLd,
  buildCalculatorJsonLd,
  buildCanonicalUrl,
  buildCollectionJsonLd,
  buildGuideJsonLd,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildMechanicsJsonLd,
  buildRssFeedXml,
  buildSearchIndex,
  buildSeoHeadMeta,
  buildSiteJsonLd,
  buildSitemapXml,
  normalizeSearchText,
  parseChineseDateToIso,
  searchIndexItems,
  serializeSafeJsonLd,
} from "../lib/search-seo.mjs";
import { validateRobotsTxt, validateRenderedArtifacts } from "../lib/validators.mjs";
import { checkRepository } from "../lib/build.mjs";

test("buildSearchIndex covers all 4 entity types, preserves verbatim combo codes, and fits within 35 KB raw / 12 KB gzip budget", async () => {
  const model = await loadSiteModel(projectRoot);
  const index = buildSearchIndex(model);

  assert.match(index.relPath, /^static\/search-index\.[0-9a-f]{8}\.json$/);
  assert.equal(index.data.version, 1);
  assert.equal(index.data.counts.guide, model.allGuides.length);
  assert.equal(index.data.counts.combo, model.allCombos.length);
  assert.equal(index.data.counts.skill, model.demoness.mechanics.skills.length);
  assert.equal(index.data.counts.tool, 5);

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
  const demonessGvgKills = comboItems.get("demoness-gvg-ranged-kills");
  assert.ok(demonessGvgKills);
  assert.equal(demonessGvgKills.code, model.byId.combos.get("demoness-gvg-ranged-kills").code);
  assert.equal(demonessGvgKills.url, "combos.html#combo-demoness-gvg-ranged-kills");
  const demonessPvpRanged = comboItems.get("demoness-pvp-ranged");
  assert.ok(demonessPvpRanged);
  assert.equal(demonessPvpRanged.code, model.byId.combos.get("demoness-pvp-ranged").code);
  assert.equal(demonessPvpRanged.url, "combos.html#combo-demoness-pvp-ranged");
  const demonessPveMelee = comboItems.get("demoness-pve-melee");
  assert.ok(demonessPveMelee);
  assert.equal(demonessPveMelee.code, model.byId.combos.get("demoness-pve-melee").code);
  assert.equal(demonessPveMelee.url, "combos.html#combo-demoness-pve-melee");
  const demonessPveChouzhu = comboItems.get("demoness-pve-ranged-chouzhu");
  assert.ok(demonessPveChouzhu);
  assert.equal(demonessPveChouzhu.code, model.byId.combos.get("demoness-pve-ranged-chouzhu").code);
  assert.equal(demonessPveChouzhu.url, "combos.html#combo-demoness-pve-ranged-chouzhu");
  const demonessPveFurenShulin = comboItems.get("demoness-pve-ranged-furen-shulin");
  assert.ok(demonessPveFurenShulin);
  assert.equal(demonessPveFurenShulin.code, model.byId.combos.get("demoness-pve-ranged-furen-shulin").code);
  assert.equal(demonessPveFurenShulin.url, "combos.html#combo-demoness-pve-ranged-furen-shulin");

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

  const gvgDamageResults = searchIndexItems(index.data, "魔女 GVG 刷伤");
  assert.ok(gvgDamageResults.some((r) => r.type === "combo" && r.id === "demoness-gvg-ranged-manual-whip"));

  const gvgKillsResults = searchIndexItems(index.data, "魔女 GVG 人头");
  assert.ok(gvgKillsResults.some((r) => r.type === "combo" && r.id === "demoness-gvg-ranged-kills"));

  const pvpRangedResults = searchIndexItems(index.data, "魔女 PVP 远程");
  assert.ok(pvpRangedResults.some((r) => r.type === "combo" && r.id === "demoness-pvp-ranged"));

  const pveMeleeResults = searchIndexItems(index.data, "魔女 PVE 近战");
  assert.ok(pveMeleeResults.some((r) => r.type === "combo" && r.id === "demoness-pve-melee"));

  const pveChouzhuFullResults = searchIndexItems(index.data, "魔女 PVE 小丑放逐");
  assert.ok(pveChouzhuFullResults.some((r) => r.type === "combo" && r.id === "demoness-pve-ranged-chouzhu"));

  const pveChouzhuResults = searchIndexItems(index.data, "魔女 PVE 丑逐");
  assert.ok(pveChouzhuResults.some((r) => r.type === "combo" && r.id === "demoness-pve-ranged-chouzhu"));

  const pveFurenShulinResults = searchIndexItems(index.data, "魔女 PVE 夫人树林");
  assert.ok(pveFurenShulinResults.some((r) => r.type === "combo" && r.id === "demoness-pve-ranged-furen-shulin"));

  // Skill query hits mechanics skill item
  const skillResults = searchIndexItems(index.data, "痛苦鞭挞", { type: "skill" });
  assert.equal(skillResults.length, 1);
  assert.equal(skillResults[0].id, "sk-torment-whip");
  assert.equal(skillResults[0].url, "mechanics.html#sk-torment-whip");

  // Spectator combo queries: pure code indexed safely, preset-only 33 has empty code
  const spectatorPve = searchIndexItems(index.data, "观众 狒狒助阵", { type: "combo" });
  assert.equal(spectatorPve[0]?.id, "spectator-pve-heal");
  assert.equal(spectatorPve[0]?.code, model.byId.combos.get("spectator-pve-heal").code);
  const spectator33 = searchIndexItems(index.data, "观众 33", { type: "combo" });
  assert.equal(spectator33[0]?.id, "spectator-33-heal");
  assert.equal(spectator33[0]?.code, "", "preset-only Spectator scenario must not leak destructive code into search-index");

  // Seer combo queries: both verbatim codes indexed safely
  const seerFool = searchIndexItems(index.data, "占卜家 命运愚弄", { type: "combo" });
  assert.equal(seerFool[0]?.id, "seer-pve-2");
  assert.equal(seerFool[0]?.code, model.byId.combos.get("seer-pve-2").code);
  const seerAll = searchIndexItems(index.data, "占卜家 奏鸣", { type: "combo" });
  assert.ok(seerAll.some((r) => r.id === "seer-pve-1") && seerAll.some((r) => r.id === "seer-pve-2"));

  // Calculator dungeon keyword surfaces PVE tool entry
  const calcResults = searchIndexItems(index.data, "圣典 计算器");
  assert.ok(calcResults.some((r) => r.type === "tool" && r.url === "calculator.html?mode=pve"));

  // Spectator heal query surfaces dedicated calc-heal tool entry
  const healResults = searchIndexItems(index.data, "观众 治疗");
  assert.ok(
    healResults.some((r) => r.type === "tool" && r.id === "calc-heal" && r.url === "calculator.html?mode=heal&pathway=spectator"),
    "expected '观众 治疗' search to return calc-heal tool entry",
  );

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
  assert.ok(meta.headHtml.includes('<meta name="author" content="老洛MMO" />'));
  assert.ok(meta.headHtml.includes('<meta name="twitter:card" content="summary_large_image" />'));
  assert.ok(meta.headHtml.includes('type="text/markdown" title="LLMs Index" href="llms.txt"'));
  assert.ok(meta.headHtml.includes('type="application/rss+xml"'));
  assert.ok(meta.headHtml.includes('<script type="application/ld+json">'));

  // Array jsonLd emits one safe script per non-null object; discovery links can be disabled
  const breadcrumb = buildBreadcrumbJsonLd([
    { name: "首页", path: "index.html" },
    { name: "GVG", path: "gvg.html" },
  ], model.site.siteUrl);
  const multiMeta = buildSeoHeadMeta({
    siteUrl: model.site.siteUrl,
    pagePath: "gvg.html",
    title: "GVG",
    description: "GVG",
    jsonLd: [guideLd, null, breadcrumb],
    includeDiscoveryLinks: false,
  });
  assert.equal([...multiMeta.headHtml.matchAll(/<script type="application\/ld\+json">/g)].length, 2);
  assert.ok(multiMeta.headHtml.includes('<meta name="twitter:card" content="summary" />'));
  assert.ok(!multiMeta.headHtml.includes('href="llms.txt"'));
  assert.ok(!multiMeta.headHtml.includes('href="feed.xml"'));
});

test("enriched JSON-LD builders and parseChineseDateToIso produce valid compact schemas", async () => {
  assert.equal(parseChineseDateToIso("2026年12月20日发布｜12月20日实测"), "2026-12-20");
  assert.equal(parseChineseDateToIso("2026年9月7日"), "2026-09-07");
  assert.equal(parseChineseDateToIso("2026-12-17"), "2026-12-17");
  assert.equal(parseChineseDateToIso("暂无日期"), "");

  const model = await loadSiteModel(projectRoot);
  const siteLd = buildSiteJsonLd(model.site, model.site.siteUrl);
  assert.equal(siteLd["@type"], "WebSite");
  assert.deepEqual(siteLd.alternateName, ["老洛MMO攻略站", "诡秘之主老洛攻略"]);
  assert.deepEqual(siteLd.about, { "@type": "VideoGame", name: "诡秘之主" });
  assert.equal(siteLd.publisher.url, "https://zephyr-eyes.com/");
  assert.ok(Array.isArray(siteLd.publisher.sameAs) && siteLd.publisher.sameAs.length === 2);
  assert.equal(siteLd.publisher.knowsAbout.length, 6);
  assert.ok(Buffer.byteLength(serializeSafeJsonLd(siteLd), "utf8") <= 750);

  const demonessGuide = model.demoness.gvg.guides[0];
  const singerGuide = model.singer.guides[0];
  const dLd = buildGuideJsonLd(demonessGuide, model.site, model.site.siteUrl);
  const sLd = buildGuideJsonLd(singerGuide, model.site, model.site.siteUrl);
  assert.equal(dLd.articleSection, "魔女 GVG");
  assert.equal(sLd.articleSection, "歌颂者留档");
  assert.deepEqual(dLd.mainEntityOfPage, { "@type": "WebPage", "@id": `https://zephyr-eyes.com/${demonessGuide.url}` });
  assert.equal(dLd.isPartOf["@type"], "WebSite");
  assert.ok(dLd.abstract);
  assert.ok(Array.isArray(dLd.author.sameAs) && dLd.author.sameAs.length === 2);

  const bc = buildBreadcrumbJsonLd([
    { name: "首页", path: "index.html" },
    { name: "歌颂者", path: "singer.html" },
  ], model.site.siteUrl);
  assert.equal(bc["@type"], "BreadcrumbList");
  assert.equal(bc.itemListElement[0].item, "https://zephyr-eyes.com/");
  assert.equal(bc.itemListElement[1].position, 2);
  assert.equal(buildBreadcrumbJsonLd([]), null);

  const coll = buildCollectionJsonLd({
    name: "歌颂者经典留档",
    description: "6 篇留档",
    pagePath: "singer.html",
    items: model.singer.guides.map((g) => ({ name: g.title, url: g.url })),
    site: model.site,
    siteUrl: model.site.siteUrl,
  });
  assert.equal(coll["@type"], "CollectionPage");
  assert.equal(coll.mainEntity["@type"], "ItemList");
  assert.equal(coll.mainEntity.numberOfItems, 6);

  const calcLd = buildCalculatorJsonLd(model, model.site.siteUrl);
  assert.equal(calcLd["@type"], "WebApplication");
  assert.equal(calcLd.applicationCategory, "GameApplication");
  assert.equal(calcLd.isAccessibleForFree, true);
  assert.deepEqual(calcLd.offers, { "@type": "Offer", price: "0", priceCurrency: "CNY" });
  assert.ok(calcLd.featureList.length >= 4);

  const mechLd = buildMechanicsJsonLd(model, model.site.siteUrl);
  assert.equal(mechLd["@type"], "TechArticle");
  assert.equal(mechLd.url, "https://zephyr-eyes.com/mechanics.html");
  assert.ok(Buffer.byteLength(serializeSafeJsonLd(mechLd), "utf8") <= 900);
});

test("sitemap per-page lastmod, llms.txt, llms-full.txt, feed.xml, and robots.txt validator gates", async () => {
  const { siteModel, pages, bundle, assets, staticFiles, buildDate } = await checkRepository({ root: projectRoot });
  const staticMap = new Map(staticFiles.map((f) => [f.relPath, f.content]));

  // 1. Per-page lastmod in sitemap.xml
  const sitemapXml = staticMap.get("sitemap.xml");
  assert.ok(sitemapXml);
  assert.match(sitemapXml, /<loc>https:\/\/zephyr-eyes\.com\/guide-singer-pve\.html<\/loc>\s*<lastmod>2026-09-07<\/lastmod>/);
  assert.match(sitemapXml, /<loc>https:\/\/zephyr-eyes\.com\/guide-demoness-s2-gvg-12-20\.html<\/loc>\s*<lastmod>2026-12-20<\/lastmod>/);
  assert.match(sitemapXml, /<loc>https:\/\/zephyr-eyes\.com\/<\/loc>\s*<lastmod>/);

  // 2. llms.txt deterministic & llmstxt.org compliant
  const llmsTxt = staticMap.get("llms.txt");
  assert.ok(llmsTxt && llmsTxt.startsWith("# "));
  assert.equal(llmsTxt, buildLlmsTxt(siteModel, { siteUrl: siteModel.site.siteUrl, buildDate }));
  for (const ref of ["llms-full.txt", "sitemap.xml", "feed.xml", "https://zephyr-eyes.com/calculator.html", "https://zephyr-eyes.com/mechanics.html"]) {
    assert.ok(llmsTxt.includes(ref), `llms.txt missing ${ref}`);
  }
  for (const combo of siteModel.allCombos) {
    assert.ok(llmsTxt.includes(`combos.html#combo-${combo.id}`), `llms.txt missing combo deep link ${combo.id}`);
  }

  // 3. llms-full.txt clean Markdown, zero HTML tags, all verbatim combo codes (including multi-code entries) & 34 Singer anchors
  const llmsFullTxt = staticMap.get("llms-full.txt");
  assert.ok(llmsFullTxt);
  assert.equal(llmsFullTxt, buildLlmsFullTxt(siteModel, { siteUrl: siteModel.site.siteUrl, buildDate }));
  assert.ok(!/<\/?[a-z][a-z0-9:-]*(?:\s+[^>]*)?>/i.test(llmsFullTxt), "llms-full.txt must contain zero HTML tags");
  for (const combo of siteModel.allCombos) {
    const entries = Array.isArray(combo.codeEntries) && combo.codeEntries.length
      ? combo.codeEntries
      : combo.code ? [{ key: "main", code: combo.code }] : [];
    for (const entry of entries) {
      if (entry.code) {
        assert.ok(llmsFullTxt.includes(entry.code), `llms-full.txt missing verbatim combo code ${combo.id}.${entry.key}`);
      }
    }
  }
  assert.ok(llmsTxt.includes("（观众）"), "llms.txt must label Spectator combos as （观众）");
  assert.ok(llmsTxt.includes("（占卜家）"), "llms.txt must label Seer combos as （占卜家）");
  assert.ok(!llmsTxt.includes("观众副本治疗｜萧逸方案](https://zephyr-eyes.com/combos.html#combo-spectator-pve-heal)（歌颂者）"));
  assert.ok(llmsFullTxt.includes("观众途径导入前必看与战斗设置"));
  assert.ok(llmsFullTxt.includes("https://v.douyin.com/N8-XyPcy0PI/"));
  assert.ok(llmsFullTxt.includes("12月23日前【刺客】调整预告"));
  assert.ok(llmsFullTxt.includes("镜像袭杀"));
  for (const guide of siteModel.allGuides) {
    assert.ok(llmsFullTxt.includes(`https://zephyr-eyes.com/${guide.url}`), `llms-full.txt missing guide URL ${guide.url}`);
  }
  for (const banned of ["80111", "80211", "801 杀机", "白沐", "敛息藏锋", "镜面召唤"]) {
    assert.ok(!llmsFullTxt.includes(banned), `llms-full.txt must not contain banned term ${banned}`);
  }

  // 4. RSS 2.0 feed.xml deterministic & newest-first
  const feedXml = staticMap.get("feed.xml");
  assert.ok(feedXml);
  assert.equal(feedXml, buildRssFeedXml(siteModel, { siteUrl: siteModel.site.siteUrl, buildDate }));
  assert.ok(feedXml.includes('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">'));
  assert.equal((feedXml.match(/<item>/g) || []).length, siteModel.allGuides.length);
  assert.ok(feedXml.indexOf("guide-demoness-s2-gvg-12-20.html") < feedXml.indexOf("guide-singer-pve.html"));

  // 5. robots.txt RFC 9309 validator rejects Disallow: / for required search crawlers
  assert.doesNotThrow(() => validateRobotsTxt(staticMap.get("robots.txt")));
  assert.throws(
    () => validateRobotsTxt("User-agent: OAI-SearchBot\nDisallow: /\nSitemap: https://zephyr-eyes.com/sitemap.xml\n"),
    /must not Disallow: \/ for OAI-SearchBot/,
  );
  assert.throws(
    () => validateRobotsTxt("User-agent: Bytespider\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: https://zephyr-eyes.com/sitemap.xml\n"),
    /must not Disallow: \/ for Bytespider/,
  );
  assert.throws(
    () => validateRobotsTxt("User-agent: *\nDisallow: /\nSitemap: https://zephyr-eyes.com/sitemap.xml\n"),
    /must not Disallow: \//,
  );
  assert.doesNotThrow(
    () => validateRobotsTxt("User-agent: OAI-SearchBot\nAllow: /\nDisallow: /videos.html\n\nUser-agent: *\nAllow: /\nSitemap: https://zephyr-eyes.com/sitemap.xml\n"),
  );
  assert.throws(
    () => validateRobotsTxt("User-agent: *\nAllow: /\n"),
    /Sitemap:/,
  );

  // 6. validateRenderedArtifacts catches tampered llms-full.txt & feed.xml
  const badLlmsFull = staticFiles.map((f) =>
    f.relPath === "llms-full.txt"
      ? { ...f, content: f.content.replace(siteModel.singer.combos.items[0].code, "[[BROKEN]]") }
      : f,
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages, bundle, assets, staticFiles: badLlmsFull, siteModel }),
    /llms-full\.txt is missing verbatim combo code/,
  );
  const badFeed = staticFiles.map((f) =>
    f.relPath === "feed.xml" ? { ...f, content: f.content.replace(/<item>[\s\S]*?<\/item>/, "") } : f,
  );
  assert.throws(
    () => validateRenderedArtifacts({ pages, bundle, assets, staticFiles: badFeed, siteModel }),
    /feed\.xml has/,
  );
});
