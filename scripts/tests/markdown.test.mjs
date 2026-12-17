import test from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter, parseGuideMarkdown, renderInlineMarkdown } from "../lib/markdown.mjs";

test("parseFrontmatter supports strings, quotes, booleans, numbers, inline and multiline arrays, BOM and CRLF", () => {
  const source =
    "\uFEFF---\r\n" +
    "# comment line\r\n" +
    'id: "singer-test"\r\n' +
    "title: '歌颂者：\"实战\"与''连招'''\r\n" +
    "featured: true\r\n" +
    "draft: false\r\n" +
    "order: 3\r\n" +
    'tags: [GVG, "序列 7", \'10月12日\']\r\n' +
    "comboIds:\r\n" +
    "  - pvp-combo-ready\r\n" +
    "  - pve-combo-ready\r\n" +
    "emptyList: []\r\n" +
    "---\r\n" +
    "开篇导语。\r\n";

  const { data, body } = parseFrontmatter(source, "sample.md");
  assert.equal(data.id, "singer-test");
  assert.equal(data.title, "歌颂者：\"实战\"与'连招'");
  assert.equal(data.featured, true);
  assert.equal(data.draft, false);
  assert.equal(data.order, 3);
  assert.deepEqual(data.tags, ["GVG", "序列 7", "10月12日"]);
  assert.deepEqual(data.comboIds, ["pvp-combo-ready", "pve-combo-ready"]);
  assert.deepEqual(data.emptyList, []);
  assert.equal(body.trim(), "开篇导语。");
});

test("parseFrontmatter rejects missing delimiters, duplicate keys and malformed entries", () => {
  assert.throws(() => parseFrontmatter("no frontmatter", "a.md"), /Missing opening/);
  assert.throws(() => parseFrontmatter("---\nid: test\n", "a.md"), /Missing closing/);
  assert.throws(() => parseFrontmatter("---\nid: a\nid: b\n---\n", "a.md"), /Duplicate frontmatter key/);
  assert.throws(() => parseFrontmatter("---\nnot-a-pair\n---\n", "a.md"), /Malformed frontmatter/);
});

test("parseGuideMarkdown splits intro, sections with custom IDs, lead, consecutive figures, lists, tables and code", () => {
  const md = `---
id: demo-guide
title: 魔女机制观察
tags: [GVG, 魔女]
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

\`\`\`text
## Not a section heading inside code fence
\`\`\`

## 后续补充
正文段落包含中段配图：

![中段截图](assets/demoness/shot-3.webp "中段图注")
`;

  const parsed = parseGuideMarkdown(md, "demo.md");
  assert.equal(parsed.intro, "这是开篇导语，说明 序列 9 与 镜像绞杀 的核心机制。");
  assert.match(parsed.introHtml, /<strong>序列 9<\/strong>/);
  assert.match(parsed.introHtml, /<code>镜像绞杀<\/code>/);

  assert.equal(parsed.sections.length, 2);
  const [first, second] = parsed.sections;
  assert.equal(first.id, "skills-overview");
  assert.equal(first.title, "技能展示与站位");
  assert.equal(first.lead, "先看 5 面哥特镜子展开范围，再结合实战节奏判断。");
  assert.equal(first.figures.length, 2);
  assert.deepEqual(first.figures[0], {
    src: "assets/demoness/shot-1.webp",
    alt: "镜刃截图一",
    caption: "第一张图注",
  });
  assert.match(first.bodyHtml, /<h3>序列 9 机制<\/h3>/);
  assert.match(first.bodyHtml, /target="_blank" rel="noreferrer"/);
  assert.match(first.bodyHtml, /href="combos\.html#combo-pvp-combo-ready"/);
  assert.match(first.bodyHtml, /<ul><li>第一要点<\/li><li>第二要点<\/li><\/ul>/);
  assert.match(first.bodyHtml, /<ol><li>步骤一<\/li><li>步骤二<\/li><\/ol>/);
  assert.match(first.bodyHtml, /<table><thead><tr><th>序列<\/th>/);
  assert.match(first.bodyHtml, /## Not a section heading inside code fence/);

  assert.equal(second.id, "后续补充");
  assert.equal(second.figures.length, 0);
  assert.match(second.bodyHtml, /<figure class="article-figure"><div class="article-figure__frame"><img src="assets\/demoness\/shot-3\.webp"/);

  assert.deepEqual(parsed.referencedAssets, [
    "assets/demoness/shot-1.webp",
    "assets/demoness/shot-2.webp",
    "assets/demoness/shot-3.webp",
  ]);
});

test("markdown parser escapes raw HTML and blocks unsafe URLs and duplicate section IDs", () => {
  const escaped = renderInlineMarkdown('<script>alert(1)</script> **safe** `<img src=x>`', "xss.md");
  assert.equal(escaped, "&lt;script&gt;alert(1)&lt;/script&gt; <strong>safe</strong> <code>&lt;img src=x&gt;</code>");

  assert.throws(
    () => renderInlineMarkdown("[click](javascript:alert(1))", "bad.md"),
    /Disallowed link URL protocol/
  );
  assert.throws(
    () => renderInlineMarkdown("[click](http://example.com/)", "bad.md"),
    /must use HTTPS/
  );
  assert.throws(
    () =>
      parseGuideMarkdown(
        "---\nid: dup\ntitle: Dup\n---\n## A {#same}\nText\n## B {#same}\nText\n",
        "dup.md"
      ),
    /Duplicate section id/
  );
});

test("parseGuideMarkdown emits leadHtml, handles escaped/code pipes in tables, demotes prose headings, and uses imageDimensions", () => {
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
    '先用 <strong>镜刃</strong> 触发 <code>A | B</code>，详见 <a href="combos.html">连招页</a>。'
  );
  assert.match(sec.bodyHtml, /<h3>一级标题降级<\/h3>/);
  assert.match(sec.bodyHtml, /<td><code>x \| y<\/code> 判定<\/td>/);
  assert.match(sec.bodyHtml, /<td>含转义 \| 竖线<\/td>/);
  assert.match(
    sec.bodyHtml,
    /<figure class="article-figure"><div class="article-figure__frame"><img src="assets\/demoness\/custom\.webp"[^>]*width="1024" height="402"/
  );
  assert.match(
    sec.bodyHtml,
    /<figure class="article-figure"><div class="article-figure__frame"><img src="assets\/demoness\/fallback\.webp"[^>]*width="1280" height="720"/
  );
});
