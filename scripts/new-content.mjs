import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ALLOWED_DIFFICULTIES, ALLOWED_PLAYSTYLES } from "./lib/content.mjs";
import { projectRoot } from "./lib/repository.mjs";

const USAGE = `Usage:
  npm run new -- guide --section gvg|pve --slug <slug> --title "<title>" [--tags "GVG,S2"] [--status "最新发布"] [--applicability "S2 渎神者｜GVG"] [--playstyle "双流派"] [--patch "S2 第1周"] [--difficulty "中等"] [--verdict "<一句话结论>"] [--hero-image "assets/demoness/..."] [--calc-mode pve|pvp-offense|pvp-defense] [--calc-pathway demoness] [--calc-target balanced]
  npm run new -- combo [--pathway demoness|spectator|seer] --branch demoness-gvg|demoness-pve|spectator-heal|spectator-dps|seer-pve --id <id> --title "<title>" [--tags "GVG,远程灾厄"] [--code "[[...]]"] [--scenario "<desc>"] [--version "S2 渎神者"] [--note "<note>"] [--guide-id "<guideId>"]
`;

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      throw new Error(`Unexpected argument: ${token}\n\n${USAGE}`);
    }
    const key = token.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}\n\n${USAGE}`);
    }
    flags[key] = value;
    i += 1;
  }
  return flags;
}

function formatChineseDate(date = new Date()) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatLocalTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function createGuide(flags) {
  const section = String(flags.section || "").trim().toLowerCase();
  if (section !== "gvg" && section !== "pve") {
    throw new Error(`--section must be 'gvg' or 'pve', got '${section || "(empty)"}'.`);
  }

  const slug = String(flags.slug || "").trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(`--slug must use lowercase letters, numbers, and hyphens (e.g. demoness-s2-gvg), got '${slug}'.`);
  }

  const title = String(flags.title || "").trim();
  if (!title) {
    throw new Error("--title is required.");
  }

  const playstyle = String(flags.playstyle || "").trim();
  if (playstyle && !ALLOWED_PLAYSTYLES.has(playstyle)) {
    throw new Error(`--playstyle must be one of: ${[...ALLOWED_PLAYSTYLES].join(" | ")}`);
  }

  const difficulty = String(flags.difficulty || "").trim();
  if (difficulty && !ALLOWED_DIFFICULTIES.has(difficulty)) {
    throw new Error(`--difficulty must be one of: ${[...ALLOWED_DIFFICULTIES].join(" | ")}`);
  }

  const calcMode = String(flags["calc-mode"] || "").trim();
  if (calcMode && !["pve", "pvp-offense", "pvp-defense"].includes(calcMode)) {
    throw new Error(`--calc-mode must be pve, pvp-offense, or pvp-defense, got '${calcMode}'.`);
  }

  const targetDir = join(projectRoot, "content/demoness", section);
  await mkdir(targetDir, { recursive: true });
  const targetPath = join(targetDir, `${slug}.md`);

  const alreadyExists = await access(targetPath)
    .then(() => true)
    .catch(() => false);
  if (alreadyExists) {
    throw new Error(`Guide already exists: content/demoness/${section}/${slug}.md`);
  }

  const existingMd = (await readdir(targetDir).catch(() => []))
    .filter((name) => name.endsWith(".md") && !name.startsWith("_"));
  const nextOrder = existingMd.length + 1;

  const now = new Date();
  const today = formatChineseDate(now);
  const nowTimestamp = formatLocalTimestamp(now);
  const defaultTag = section.toUpperCase();
  const tags = flags.tags
    ? flags.tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean)
    : [defaultTag, "魔女"];
  const status = String(flags.status || "最新发布").trim();
  const applicability = String(flags.applicability || `S2 渎神者｜${defaultTag}`).trim();
  const patch = String(flags.patch || "").trim();
  const verdict = String(flags.verdict || "").trim();
  const heroImage = String(flags["hero-image"] || "").trim();
  const calcPathway = String(flags["calc-pathway"] || "demoness").trim();
  const calcTarget = String(flags["calc-target"] || "").trim();
  const calcLabel = String(flags["calc-label"] || "").trim();

  const optionalLines = [];
  optionalLines.push(verdict ? `verdict: ${JSON.stringify(verdict)}` : `# verdict: "一句话实战结论，置顶展示在攻略顶部结论区"`);
  optionalLines.push(`# highlights:`);
  optionalLines.push(`#   - "推荐流派｜远程灾厄 / 近战杀机"`);
  optionalLines.push(`#   - "适用版本｜S2 第1周"`);
  optionalLines.push(playstyle ? `playstyle: ${JSON.stringify(playstyle)}` : `# playstyle: "双流派" # 可选: 远程灾厄 | 近战杀机 | 远近混搭 | 双流派 | 通用`);
  optionalLines.push(patch ? `patch: ${JSON.stringify(patch)}` : `# patch: "S2 第1周"`);
  optionalLines.push(difficulty ? `difficulty: ${JSON.stringify(difficulty)}` : `# difficulty: "中等" # 可选: 易上手 | 中等 | 偏高`);
  optionalLines.push(heroImage ? `heroImage: ${JSON.stringify(heroImage)}` : `# heroImage: "assets/demoness/portal-${section}-art.webp"`);
  optionalLines.push(`# tocDepth: 2 # 默认 2（仅 H2）；设为 3 时同步收录 H3 进目录`);
  optionalLines.push(`# stageCompare:`);
  optionalLines.push(`#   leftTitle: "过渡期方案"`);
  optionalLines.push(`#   leftMeta: "阶段一"`);
  optionalLines.push(`#   leftBody: "补充前期过渡核心思路与装配说明"`);
  optionalLines.push(`#   rightTitle: "成型期方案"`);
  optionalLines.push(`#   rightMeta: "完全体"`);
  optionalLines.push(`#   rightBody: "补充关键封印物/天赋到位后的上限打法"`);

  if (calcMode) {
    optionalLines.push(`calcPreset:`);
    optionalLines.push(`  mode: ${JSON.stringify(calcMode)}`);
    if (calcPathway) optionalLines.push(`  pathway: ${JSON.stringify(calcPathway)}`);
    if (calcTarget) optionalLines.push(`  target: ${JSON.stringify(calcTarget)}`);
    if (calcLabel) optionalLines.push(`  label: ${JSON.stringify(calcLabel)}`);
  } else {
    optionalLines.push(`# calcPreset:`);
    optionalLines.push(`#   mode: "${section === "pve" ? "pve" : "pvp-offense"}"`);
    optionalLines.push(`#   pathway: "demoness"`);
    optionalLines.push(`#   target: "${section === "pve" ? "sanctum-2-150" : "balanced"}"`);
    optionalLines.push(`#   label: "用 S2 计算器核验本篇面板词条收益"`);
  }

  const template = `---
id: ${slug}
slug: ${slug}
title: ${JSON.stringify(title)}
summary: "补充本篇攻略一句话摘要，将展示在栏目列表与首页卡片。"
tags: [${tags.map((t) => JSON.stringify(t)).join(", ")}]
status: ${JSON.stringify(status)}
published: ${JSON.stringify(today)}
publishedAt: ${JSON.stringify(nowTimestamp)}
updated: ${JSON.stringify(`${today}发布｜待实测核验`)}
applicability: ${JSON.stringify(applicability)}
# pinned: true # 仅需跨天强置顶版本总纲时取消注释
# order: ${nextOrder} # 仅同一发布时间并列时用于微调
comboIds: []
${optionalLines.join("\n")}
---
在这里填写开篇导语：说明这篇魔女 ${defaultTag} 攻略适用的场景、阶段与核心判断思路。

## 核心思路 {#overview}
> 可选章节导语（单行引用），用于概括这一节最核心的结论。

### 实战要点
在这里填写正文内容，支持 **加粗**、列表、表格（2–4 列自动移动端卡片堆叠，≥5 列自动横向滚动）与战典语义块（\`:::verdict\` / \`:::tip\` / \`:::warn\` / \`:::pending\` / \`:::stage-compare\` / \`:::loadout\` / \`:::chain\` / \`:::combo <id>\` / \`:::calc-link\`）；如需插图，将图片放入 \`assets/demoness/\` 后按 \`![图片说明](assets/demoness/你的图片.webp "图注文字")\` 写入即可，连续两行配图将自动合成双图破框对比板。
`;

  await writeFile(targetPath, template, "utf8");
  console.log(`Created guide: content/demoness/${section}/${slug}.md`);
  console.log(`Output URL on build: guide-${slug}.html`);
  console.log("Next steps: edit the Markdown file, then run `npm run check` and `npm run build`.");
}

async function createCombo(flags) {
  const branch = String(flags.branch || "").trim();
  if (!branch) {
    throw new Error("--branch is required (e.g. demoness-gvg or demoness-pve).");
  }

  const id = String(flags.id || "").trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    throw new Error(`--id must use lowercase letters, numbers, and hyphens, got '${id}'.`);
  }

  const title = String(flags.title || "").trim();
  if (!title) {
    throw new Error("--title is required.");
  }

  const code = String(flags.code || "").trim();
  if (code && !/^\[\[[A-Za-z0-9]+\]\]$/.test(code)) {
    throw new Error("--code must match [[A-Za-z0-9]+] (or omit it to fill in later).");
  }

  const pathway = String(flags.pathway || "demoness").trim().toLowerCase();
  if (pathway !== "demoness" && pathway !== "spectator" && pathway !== "seer") {
    throw new Error(`--pathway must be 'demoness', 'spectator', or 'seer', got '${pathway}'.`);
  }
  const relFile =
    pathway === "spectator"
      ? "content/spectator/combos.json"
      : pathway === "seer"
        ? "content/seer/combos.json"
        : "content/demoness/combos.json";
  const pathwayLabel = pathway === "spectator" ? "观众" : pathway === "seer" ? "占卜家" : "魔女";

  const combosPath = join(projectRoot, relFile);
  const data = JSON.parse(await readFile(combosPath, "utf8"));
  if (!Array.isArray(data.branches) || !data.branches.some((b) => b.id === branch)) {
    const valid = (data.branches || []).map((b) => b.id).join(", ");
    throw new Error(`Unknown ${pathwayLabel} combo branch '${branch}'. Valid branches: ${valid}`);
  }
  if ((data.combos || []).some((item) => item.id === id)) {
    throw new Error(`Combo id '${id}' already exists in ${relFile}.`);
  }

  const today = formatChineseDate();
  const entry = {
    id,
    branch,
    title,
    scenario: String(flags.scenario || "一键辅助：填入核心技能与适用场景说明。").trim(),
    version: String(flags.version || `S2 渎神者｜${pathwayLabel}`).trim(),
    updated: `${today}发布｜待实测核验`,
    code,
    note: String(flags.note || "复制该消息，在一键辅助界面右下角点击【导入】即可使用。").trim(),
  };
  if (flags.tags) {
    entry.tags = flags.tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean);
  }
  if (flags["guide-id"]) {
    entry.guideId = String(flags["guide-id"]).trim();
  }

  data.combos.push(entry);
  await writeFile(combosPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  console.log(`Added combo '${id}' to ${relFile} (branch: ${branch}).`);
  console.log("Next steps: run `npm run check` and `npm run build`.");
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h") {
    console.log(USAGE);
    return;
  }
  const flags = parseFlags(rest);
  if (command === "guide") {
    await createGuide(flags);
  } else if (command === "combo") {
    await createCombo(flags);
  } else {
    throw new Error(`Unknown subcommand '${command}'.\n\n${USAGE}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
