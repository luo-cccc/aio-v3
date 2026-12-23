import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  buildContentGraph,
  getUnembeddedRelatedCombos,
  loadGuideDirectory,
  loadSiteModel,
  parseHighlightsList,
} from "../lib/content.mjs";
import {
  buildCalculatorHref,
  estimateReadingMinutes,
  parseFrontmatter,
  parseGuideMarkdown,
  renderInlineMarkdown,
} from "../lib/markdown.mjs";
import { projectRoot } from "../lib/repository.mjs";

test("parseFrontmatter supports strings, quotes, booleans, numbers, inline/multiline arrays, 1-level objects, inline comments, BOM and CRLF", () => {
  const source =
    "\uFEFF---\r\n" +
    "# comment line\r\n" +
    'id: "singer-test"\r\n' +
    "title: '歌颂者：\"实战\"与''连招'''\r\n" +
    "featured: true\r\n" +
    "draft: false\r\n" +
    "order: 3\r\n" +
    'playstyle: "双流派"   # inline comment\r\n' +
    "tocDepth: 3 # include H3\r\n" +
    'tags: [GVG, "序列 7", \'10月12日\']\r\n' +
    "comboIds:\r\n" +
    "  - pvp-combo-ready\r\n" +
    "  - pve-combo-ready\r\n" +
    "stageCompare: # 1-level map\r\n" +
    '  leftTitle: "第 3 周前 · 纯远程"\r\n' +
    '  leftMeta: "过渡期"\r\n' +
    '  leftBody: "普攻切人铺疫病"\r\n' +
    '  rightTitle: "第 3 周后 · 混搭"\r\n' +
    '  rightMeta: "完全体"\r\n' +
    '  rightBody: "血之花扛集火打黑焰"\r\n' +
    "calcPreset:\r\n" +
    '  mode: "pvp-offense"\r\n' +
    '  pathway: "demoness"\r\n' +
    '  target: "balanced"\r\n' +
    '  label: "测远程打同战"\r\n' +
    "emptyList: []\r\n" +
    "---\r\n" +
    "开篇导语。\r\n";

  const { data, body } = parseFrontmatter(source, "sample.md");
  assert.equal(data.id, "singer-test");
  assert.equal(data.title, "歌颂者：\"实战\"与'连招'");
  assert.equal(data.featured, true);
  assert.equal(data.draft, false);
  assert.equal(data.order, 3);
  assert.equal(data.playstyle, "双流派");
  assert.equal(data.tocDepth, 3);
  assert.deepEqual(data.tags, ["GVG", "序列 7", "10月12日"]);
  assert.deepEqual(data.comboIds, ["pvp-combo-ready", "pve-combo-ready"]);
  assert.deepEqual(data.stageCompare, {
    leftTitle: "第 3 周前 · 纯远程",
    leftMeta: "过渡期",
    leftBody: "普攻切人铺疫病",
    rightTitle: "第 3 周后 · 混搭",
    rightMeta: "完全体",
    rightBody: "血之花扛集火打黑焰",
  });
  assert.deepEqual(data.calcPreset, {
    mode: "pvp-offense",
    pathway: "demoness",
    target: "balanced",
    label: "测远程打同战",
  });
  assert.deepEqual(data.emptyList, []);
  assert.equal(body.trim(), "开篇导语。");
});

test("parseFrontmatter rejects missing delimiters, duplicate keys, malformed entries, and >= 2-level nesting", () => {
  assert.throws(() => parseFrontmatter("no frontmatter", "a.md"), /Missing opening/);
  assert.throws(() => parseFrontmatter("---\nid: test\n", "a.md"), /Missing closing/);
  assert.throws(() => parseFrontmatter("---\nid: a\nid: b\n---\n", "a.md"), /Duplicate frontmatter key/);
  assert.throws(() => parseFrontmatter("---\nnot-a-pair\n---\n", "a.md"), /Malformed frontmatter/);
  assert.throws(
    () =>
      parseFrontmatter(
        "---\ncalcPreset:\n  mode: pve\n  mode: pvp-offense\n---\n",
        "dup-sub.md",
      ),
    /Duplicate frontmatter key 'calcPreset\.mode'/,
  );
  assert.throws(
    () =>
      parseFrontmatter(
        "---\nstageCompare:\n  leftTitle: A\n  nested:\n    deep: B\n---\n",
        "nested.md",
      ),
    /Nested frontmatter object \(>= 2 levels\)/,
  );
  assert.throws(
    () =>
      parseFrontmatter(
        "---\ncalcPreset:\n  mode: pve\n  - badListItem\n---\n",
        "nested-list.md",
      ),
    /Nested list inside frontmatter object/,
  );
});

test("parseGuideMarkdown splits intro, sections, sequential 图 01 figures, consecutive multi-figure breakout, 2K breakout, and table column routing", () => {
  const md = `---
id: demo-guide
title: 魔女机制观察
tags: [GVG, 魔女]
tocDepth: 3
---
这是开篇导语，说明 **序列 9** 与 \`镜像绞杀\` 的核心机制。

## 技能展示与站位 {#skills-overview}
> 先看 5 面哥特镜子展开范围，再结合实战节奏判断。

![镜刃截图一](assets/demoness/shot-1.webp "第一张图注")
![镜刃截图二](assets/demoness/shot-2.webp "第二张图注")

### 序列 9 机制
通过 **鹰眼** 侦察后接 *隐匿* 与 \`暗影突袭\`，可访问 [B站主页](https://b23.tv/qdxbCnM) 或查看 [连招页](combos.html#combo-pvp-combo-ready)。

- 第一要点
- 第二要点

1. 步骤一
2. 步骤二

| 序列 | 武器 | 核心关键词 |
| --- | --- | --- |
| 序列9 刺客 | 双匕 | 隐匿 / 镜像绞杀 |
| 序列7 女巫 | 长鞭 | 疫病 / 痛苦鞭挞 |

| 技能 | 距离 | 冷却 | 灾厄 | PVE倍率 | PVP倍率 |
| --- | --- | --- | --- | --- | --- |
| 黑焰 | 15m | 10s | +2 | 293.1% | 293.1% |

\`\`\`text
## Not a section heading inside code fence
\`\`\`

## 后续补充
正文单张 2K 宽图：

![2K宽幅截图](assets/demoness/wide-2k.webp "2K 实战图注")

正文连续双图合并：

![双图左](assets/demoness/pair-a.webp "左图注")
![双图右](assets/demoness/pair-b.webp "右图注")
`;

  const imageDimensions = new Map([
    ["assets/demoness/wide-2k.webp", { width: 1920, height: 1080 }],
    ["assets/demoness/pair-a.webp", { width: 1024, height: 640 }],
    ["assets/demoness/pair-b.webp", { width: 1024, height: 640 }],
  ]);

  const parsed = parseGuideMarkdown(md, "demo.md", { imageDimensions });
  assert.equal(parsed.intro, "这是开篇导语，说明 序列 9 与 镜像绞杀 的核心机制。");
  assert.match(parsed.introHtml, /<strong>序列 9<\/strong>/);
  assert.match(parsed.introHtml, /<code>镜像绞杀<\/code>/);
  assert.ok(parsed.readingMinutes >= 1);
  assert.equal(parsed.figureCount, 5);

  assert.equal(parsed.sections.length, 2);
  const [first, second] = parsed.sections;
  assert.equal(first.id, "skills-overview");
  assert.equal(first.title, "技能展示与站位");
  assert.equal(first.lead, "先看 5 面哥特镜子展开范围，再结合实战节奏判断。");
  assert.equal(first.figures.length, 2);
  assert.equal(first.figures[0].src, "assets/demoness/shot-1.webp");
  assert.equal(first.figures[0].index, 1);
  assert.equal(first.figures[0].indexLabel, "图 01");
  assert.equal(first.figures[1].index, 2);
  assert.equal(first.figures[1].indexLabel, "图 02");
  // tocDepth: 3 auto-registers H3 subsection
  assert.equal(first.subsections.length, 1);
  assert.equal(first.subsections[0].title, "序列 9 机制");
  assert.match(first.bodyHtml, /<h3 id="[^"]+">序列 9 机制<\/h3>/);
  assert.match(first.bodyHtml, /target="_blank" rel="noreferrer"/);
  assert.match(first.bodyHtml, /href="combos\.html#combo-pvp-combo-ready"/);
  assert.match(first.bodyHtml, /<ul><li>第一要点<\/li><li>第二要点<\/li><\/ul>/);
  assert.match(first.bodyHtml, /<ol><li>步骤一<\/li><li>步骤二<\/li><\/ol>/);
  // 3-column table -> stack with data-label
  assert.match(first.bodyHtml, /<div class="table-wrap table-wrap--stack"><table>/);
  assert.match(first.bodyHtml, /<td data-label="武器">双匕<\/td>/);
  // 6-column table -> scroll region
  assert.match(
    first.bodyHtml,
    /<div class="table-wrap table-wrap--scroll" role="region" tabindex="0" aria-label="宽幅数据对比表（可横向滑动）">/,
  );
  assert.match(first.bodyHtml, /## Not a section heading inside code fence/);

  assert.equal(second.id, "后续补充");
  assert.equal(second.figures.length, 0);
  // Single measured 2K figure gets .article-figure--breakout & 图 03
  assert.match(
    second.bodyHtml,
    /<figure class="article-figure article-figure--breakout"><div class="article-figure__frame"><img src="assets\/demoness\/wide-2k\.webp"[^>]*width="1920" height="1080"/,
  );
  assert.match(second.bodyHtml, /<span class="article-figure__index tabular-nums">图 03<\/span>/);
  // Consecutive 2 images auto-merge into .figure-grid--multi.figure-breakout with 图 04 / 图 05
  assert.match(second.bodyHtml, /<div class="figure-grid figure-grid--multi figure-breakout">/);
  assert.match(second.bodyHtml, /<span class="article-figure__index tabular-nums">图 04<\/span>/);
  assert.match(second.bodyHtml, /<span class="article-figure__index tabular-nums">图 05<\/span>/);

  assert.deepEqual(parsed.referencedAssets, [
    "assets/demoness/shot-1.webp",
    "assets/demoness/shot-2.webp",
    "assets/demoness/wide-2k.webp",
    "assets/demoness/pair-a.webp",
    "assets/demoness/pair-b.webp",
  ]);
});

test("parseGuideMarkdown compiles all 7 War-Codex ::: directives with Zero-Eyebrow ordering, deduped combo IDs, and calcLinks tracking", () => {
  const combosById = new Map([
    [
      "demoness-gvg-ranged-manual-whip",
      {
        id: "demoness-gvg-ranged-manual-whip",
        classId: "demoness",
        title: "魔女 GVG 远程连招码",
        status: "最新发布",
        scenario: "一键辅助：蛊惑、蛛丝、黑焰、鞭挞。",
        version: "S2 渎神者",
        updated: "2026年12月20日",
        code: "[[3catgN0000002OKbLB]]",
      },
    ],
  ]);

  const md = `---
id: demoness-s2-gvg-test
title: 战典语义块全检测试
---
## 综合测试 {#codex-all}

:::verdict 核心结论
先走 **纯远程灾厄**，拿到血之花再切混搭。
:::

:::tip 操作小贴士
混战多切目标铺疫病。
:::

:::warn 避坑提醒
不要先交鞭挞再挂疾病。
:::

:::pending 第 3 周待测
血之花缓释与不可选中帧联动。
:::

:::stage-compare GVG 两阶段对照
- 第 3 周前 · 纯远程「灾厄」｜过渡期｜15 米普攻切人铺疫病稳压总伤
- 第 3 周后 · 远程技能 + 近战「杀机」｜完全体｜拿血之花吃黑焰 +70% 增伤拿人头
:::

:::loadout 现阶段封印物过渡
- 攻击位｜公证书｜每层 +26.5 攻击 +5.3 技能增强
- 防御位｜正义钱包｜前期保活过渡
:::

:::chain 8 步输出轴
镜像绞杀 -> 人脉技能 -> 蛊惑｜补减益 -> 黑焰 -> 痛苦鞭挞
:::

:::combo demoness-gvg-ranged-manual-whip

:::combo demoness-gvg-ranged-manual-whip

:::calc-link mode=pvp-offense pathway=demoness target=balanced label="测远程打同战常规面板"
`;

  const parsed = parseGuideMarkdown(md, "codex.md", { combosById });
  const bodyHtml = parsed.sections[0].bodyHtml;

  // 1. 4 Callout types (verdict/tip/warn/pending)
  assert.match(bodyHtml, /<aside class="md-callout md-callout--verdict" role="note">/);
  assert.match(bodyHtml, /<aside class="md-callout md-callout--tip" role="note">/);
  assert.match(bodyHtml, /<aside class="md-callout md-callout--warn" role="note">/);
  assert.match(bodyHtml, /<aside class="md-callout md-callout--pending" role="note">/);
  assert.match(bodyHtml, /<span class="md-callout__badge">待实测核验<\/span>/);

  // 2. :::stage-compare — Zero-Eyebrow: title strictly before meta
  assert.match(bodyHtml, /<section class="stage-compare" aria-label="GVG 两阶段对照">/);
  const scTitleIdx = bodyHtml.indexOf("stage-compare__title");
  const scMetaIdx = bodyHtml.indexOf("stage-compare__meta");
  assert.ok(scTitleIdx > 0 && scMetaIdx > scTitleIdx, "stage-compare title must precede meta (zero eyebrow)");

  // 3. :::loadout — Zero-Eyebrow: item name strictly before slot label
  assert.match(bodyHtml, /<div class="loadout-grid">/);
  const nameIdx = bodyHtml.indexOf("loadout-item__name");
  const slotIdx = bodyHtml.indexOf("loadout-item__slot");
  assert.ok(nameIdx > 0 && slotIdx > nameIdx, "loadout item name must precede slot tag (zero eyebrow)");
  assert.match(bodyHtml, /<span class="loadout-item__name">公证书<\/span><span class="loadout-item__slot">攻击位<\/span>/);

  // 4. :::chain
  assert.match(bodyHtml, /<div class="skill-chain-box">.*<ol class="skill-chain">/);
  assert.match(bodyHtml, /<span class="skill-chain__name">蛊惑<\/span><span class="skill-chain__note">补减益<\/span>/);

  // 5. :::combo — first uses canonical id="combo-code-<id>", duplicate uses -2, never emits id="combo-<id>"
  assert.ok(bodyHtml.includes('id="combo-code-demoness-gvg-ranged-manual-whip"'));
  assert.ok(bodyHtml.includes('id="combo-code-demoness-gvg-ranged-manual-whip-2"'));
  assert.ok(!bodyHtml.includes('id="combo-demoness-gvg-ranged-manual-whip"'));
  assert.ok(bodyHtml.includes("[[3catgN0000002OKbLB]]"));
  assert.deepEqual(parsed.inlineComboIds, ["demoness-gvg-ranged-manual-whip"]);

  // 6. :::calc-link — auto-attaches from=<guideId> and records in calcLinks
  assert.equal(parsed.calcLinks.length, 1);
  assert.equal(parsed.calcLinks[0].mode, "pvp-offense");
  assert.equal(parsed.calcLinks[0].pathway, "demoness");
  assert.equal(parsed.calcLinks[0].target, "balanced");
  assert.equal(
    parsed.calcLinks[0].href,
    "calculator.html?mode=pvp-offense&pathway=demoness&target=balanced&from=demoness-s2-gvg-test",
  );
  assert.match(bodyHtml, /<aside class="calc-link-card" role="note">/);
});

test("directive parser rejects unclosed containers, unknown directives, bad stage-compare count, short chain, and bad calc-link", () => {
  assert.throws(
    () => parseGuideMarkdown("---\nid: a\ntitle: A\n---\n## S\n:::verdict\nUnclosed\n", "unclosed.md"),
    /Unclosed directive ':::verdict' opened at unclosed\.md:6/,
  );
  assert.throws(
    () => parseGuideMarkdown("---\nid: a\ntitle: A\n---\n## S\n:::unknown\nHi\n:::\n", "unk.md"),
    /Unknown markdown directive ':::unknown'/,
  );
  assert.throws(
    () =>
      parseGuideMarkdown(
        "---\nid: a\ntitle: A\n---\n## S\n:::stage-compare\n- 仅一行｜单｜内容\n:::\n",
        "sc.md",
      ),
    /requires exactly 2 comparison rows/,
  );
  assert.throws(
    () => parseGuideMarkdown("---\nid: a\ntitle: A\n---\n## S\n:::chain\n单步\n:::\n", "ch.md"),
    /requires at least 2 steps/,
  );
  assert.throws(
    () => parseGuideMarkdown("---\nid: a\ntitle: A\n---\n## S\n:::calc-link mode=invalid\n", "cl.md"),
    /requires mode in \{pve, pvp-offense, pvp-defense, heal\}/,
  );
  const healParsed = parseGuideMarkdown(
    '---\nid: h1\ntitle: H\n---\n## S\n:::calc-link mode=heal pathway=spectator target=direct label="观众治疗测算"\n',
    "heal.md",
  );
  assert.equal(healParsed.calcLinks.length, 1);
  assert.equal(healParsed.calcLinks[0].mode, "heal");
  assert.equal(
    healParsed.calcLinks[0].href,
    "calculator.html?mode=heal&pathway=spectator&target=direct&from=h1",
  );
  assert.ok(healParsed.sections[0].bodyHtml.includes("观众 · 治疗"));
});

test("markdown parser escapes raw HTML and blocks unsafe URLs and duplicate section IDs", () => {
  const escaped = renderInlineMarkdown('<script>alert(1)</script> **safe** `<img src=x>`', "xss.md");
  assert.equal(escaped, "&lt;script&gt;alert(1)&lt;/script&gt; <strong>safe</strong> <code>&lt;img src=x&gt;</code>");

  assert.throws(
    () => renderInlineMarkdown("[click](javascript:alert(1))", "bad.md"),
    /Disallowed link URL protocol/,
  );
  assert.throws(
    () => renderInlineMarkdown("[click](http://example.com/)", "bad.md"),
    /must use HTTPS/,
  );
  assert.throws(
    () =>
      parseGuideMarkdown(
        "---\nid: dup\ntitle: Dup\n---\n## A {#same}\nText\n## B {#same}\nText\n",
        "dup.md",
      ),
    /Duplicate section id/,
  );
});

test("parseGuideMarkdown emits leadHtml, handles escaped/code pipes in tables, demotes prose headings, and respects real vs fallback imageDimensions", () => {
  const md = `---
id: rich-features
title: 进阶测试
---
## 机制细节
> 先用 **镜刃** 触发 \`A | B\`，详见 [连招页](combos.html)。

# 一级标题降级

| 技能 | 条件 | 备注 |
| --- | --- | --- |
| 镜刃 | \`x | y\` 判定 | 含转义 \\| 竖线 |

![自定义尺寸图](assets/demoness/custom.webp "真实尺寸")

![默认尺寸图](assets/demoness/fallback.webp "默认尺寸")
`;

  const imageDimensions = new Map([["assets/demoness/custom.webp", { width: 1024, height: 402 }]]);
  const parsed = parseGuideMarkdown(md, "rich.md", { imageDimensions });
  assert.equal(parsed.sections.length, 1);

  const [sec] = parsed.sections;
  assert.equal(sec.lead, "先用 镜刃 触发 A | B，详见 连招页。");
  assert.equal(
    sec.leadHtml,
    '先用 <strong>镜刃</strong> 触发 <code>A | B</code>，详见 <a href="combos.html">连招页</a>。',
  );
  assert.match(sec.bodyHtml, /<h3>一级标题降级<\/h3>/);
  assert.match(sec.bodyHtml, /<td data-label="条件"><code>x \| y<\/code> 判定<\/td>/);
  assert.match(sec.bodyHtml, /<td data-label="备注">含转义 \| 竖线<\/td>/);
  // 1024x402 (< 1200) and unmeasured fallback must NOT be tagged --breakout
  assert.match(
    sec.bodyHtml,
    /<figure class="article-figure"><div class="article-figure__frame"><img src="assets\/demoness\/custom\.webp"[^>]*width="1024" height="402"/,
  );
  assert.match(
    sec.bodyHtml,
    /<figure class="article-figure"><div class="article-figure__frame"><img src="assets\/demoness\/fallback\.webp"[^>]*width="1280" height="720"/,
  );
});

test("estimateReadingMinutes, parseHighlightsList, buildCalculatorHref, and bidirectional siteModel.graph reconcile 04-pve-09-15 <-> pve-hammer-combo-ready", async () => {
  assert.equal(estimateReadingMinutes("短文"), 1);
  assert.equal(estimateReadingMinutes("测".repeat(901)), 3);

  assert.deepEqual(parseHighlightsList(["推荐流派｜远程灾厄", "纯文本结论"]), [
    { label: "推荐流派", value: "远程灾厄" },
    { label: "", value: "纯文本结论" },
  ]);

  assert.equal(
    buildCalculatorHref({ mode: "pve", pathway: "demoness", target: "sanctum-2-150", open: "import" }, "g1"),
    "calculator.html?mode=pve&pathway=demoness&target=sanctum-2-150&from=g1&open=import",
  );

  // Verify synthetic bidirectional merge
  const graph = buildContentGraph(
    [
      { id: "g1", comboIds: ["c1"], inlineComboIds: ["c2"] },
      { id: "g2", comboIds: [], inlineComboIds: [] },
    ],
    [
      { id: "c1" },
      { id: "c2", guideId: "g2" },
    ],
  );
  assert.deepEqual(graph.combosByGuideId.get("g1").map((c) => c.id), ["c1", "c2"]);
  assert.deepEqual(graph.combosByGuideId.get("g2").map((c) => c.id), ["c2"]);
  assert.deepEqual(graph.guidesByComboId.get("c1").map((g) => g.id), ["g1"]);
  assert.deepEqual(graph.guidesByComboId.get("c2").map((g) => g.id), ["g1", "g2"]);
  assert.equal(graph.canonicalCodeIdByCombo.get("c1"), "combo-code-c1");
  assert.deepEqual(
    getUnembeddedRelatedCombos({ id: "g1", inlineComboIds: ["c2"] }, graph).map((c) => c.id),
    ["c1"],
  );

  // Verify real repository model graph & readingMinutes across all 8 guides
  const model = await loadSiteModel(projectRoot);
  assert.ok(model.allGuides.every((g) => Number.isInteger(g.readingMinutes) && g.readingMinutes >= 1));
  const hammerGuides = model.graph.guidesByComboId.get("pve-hammer-combo-ready") || [];
  assert.ok(
    hammerGuides.some((g) => g.id === "singer-pve-09-15"),
    "siteModel.graph must bidirectionally link pve-hammer-combo-ready -> singer-pve-09-15",
  );
  const pve0915Combos = model.graph.combosByGuideId.get("singer-pve-09-15") || [];
  assert.ok(
    pve0915Combos.some((c) => c.id === "pve-hammer-combo-ready"),
    "siteModel.graph must link singer-pve-09-15 -> pve-hammer-combo-ready",
  );
});

test("tocDepth defaults to 2 (keeps explicit H3 anchor without polluting subsections), stem fallback populates :::calc-link from=, and tldr is rejected", async () => {
  // 1. Default tocDepth: 2 keeps <h3 id="explicit-h3"> anchor while keeping section.subsections empty
  const toc2Md = `---
id: toc-two-guide
title: 默认二级目录测试
---
## 主章节 {#main-sec}

### 显式锚点子节 {#explicit-h3}
正文内容。
`;
  const parsed2 = parseGuideMarkdown(toc2Md, "toc2.md");
  assert.match(parsed2.sections[0].bodyHtml, /<h3 id="explicit-h3">显式锚点子节<\/h3>/);
  assert.deepEqual(parsed2.sections[0].subsections, []);

  // When tocDepth: 3, explicit H3 is included in subsections
  const parsed3 = parseGuideMarkdown(toc2Md.replace("title: 默认二级目录测试", "title: 三级目录测试\ntocDepth: 3"), "toc3.md");
  assert.deepEqual(parsed3.sections[0].subsections, [{ id: "explicit-h3", title: "显式锚点子节" }]);

  // 2. loadGuideDirectory passes filename stem as fallback guideId to :::calc-link, and rejects deprecated tldr
  await mkdir(join(projectRoot, ".tmp"), { recursive: true });
  const fixtureDir = await mkdtemp(join(projectRoot, ".tmp/md-regression-"));
  try {
    const stemDir = join(fixtureDir, "stem-case");
    await mkdir(stemDir, { recursive: true });
    await writeFile(
      join(stemDir, "fallback-stem-guide.md"),
      `---\ntitle: 省略 id 和 slug 的攻略\n---\n## 测算\n:::calc-link mode=pve pathway=demoness target=sanctum-2-150 label="测圣典"\n`,
      "utf8",
    );
    const loaded = await loadGuideDirectory({
      dirPath: stemDir,
      root: fixtureDir,
      defaultClassId: "demoness",
      defaultCategory: "pve",
    });
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].id, "fallback-stem-guide");
    assert.equal(loaded[0].calcLinks.length, 1);
    assert.equal(
      loaded[0].calcLinks[0].href,
      "calculator.html?mode=pve&pathway=demoness&target=sanctum-2-150&from=fallback-stem-guide",
    );

    const tldrDir = join(fixtureDir, "tldr-case");
    await mkdir(tldrDir, { recursive: true });
    await writeFile(
      join(tldrDir, "legacy-tldr.md"),
      `---\nid: legacy-tldr\ntitle: 废弃字段测试\ntldr: "不允许的孤儿字段"\n---\n## 章节\n内容。\n`,
      "utf8",
    );
    await assert.rejects(
      () =>
        loadGuideDirectory({
          dirPath: tldrDir,
          root: fixtureDir,
          defaultClassId: "demoness",
          defaultCategory: "gvg",
        }),
      /Frontmatter field 'tldr' is deprecated\/removed/,
    );
  } finally {
    await rm(fixtureDir, { recursive: true, force: true });
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }
});
