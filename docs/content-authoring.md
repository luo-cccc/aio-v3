# 内容录入指南（1 步新增攻略与连招码）

本站采用零依赖静态站生成架构：**无需修改任何 HTML、CSS、JavaScript 或发布清单**，新增或修改内容只需编辑 `content/` 下的单个 Markdown 或 JSON 文件，构建时会自动生成页面、目录、灯箱大图、关联入口、静态资源指纹与校验结果。

---

## 一、新增一篇魔女 GVG / PVE 攻略

### 方式 A：使用脚手架一键生成（推荐）

在仓库根目录执行一条命令即可创建带完整模板的 Markdown 文件：

```powershell
# 新增一篇魔女 GVG 攻略
npm run new -- guide --section gvg --slug demoness-s2-gvg-12-17 --title "魔女 S2 GVG 实测搭配攻略｜12月17日更新"

# 新增一篇魔女 PVE 攻略
npm run new -- guide --section pve --slug demoness-s2-pve-12-17 --title "魔女 S2 PVE 团本攻略｜12月17日更新"
```

可选参数：`--tags "GVG,序列7,12月17日"`、`--status "最新发布"`、`--applicability "S2 渎神者｜序列 7｜GVG"`。

生成位置：
- GVG 攻略：`content/demoness/gvg/<slug>.md`
- PVE 攻略：`content/demoness/pve/<slug>.md`
- 构建后的访问地址：`guide-<slug>.html`（自动出现在 `gvg.html` 或 `pve.html` 列表中，并更新首页计数）

### 方式 B：直接放入一个 `.md` 文件

也可以直接在 `content/demoness/gvg/` 或 `content/demoness/pve/` 新建任意 `.md` 文件（不以 `_` 开头），按以下格式填写：

```markdown
---
id: "demoness-s2-gvg-12-17"
slug: "demoness-s2-gvg-12-17"
title: "魔女 S2 GVG 实测搭配攻略｜12月17日更新"
summary: "一句话概括本篇攻略重点，将展示在栏目列表卡片中。"
tags:
  - "GVG"
  - "序列7"
  - "12月17日"
status: "最新发布"
published: "2026年12月17日"
updated: "2026年12月17日发布｜12月17日核验"
applicability: "S2 渎神者｜序列 7｜GVG"
featured: true
order: 1
comboIds:
  - "demoness-gvg-s2-main"
---

开篇导语：写明适用阶段、核心打法判断与本篇覆盖范围。

## 属性与装备思路 {#stats}

> 章节导语（单行 `>` 引用），会以高亮导语条显示在本节顶部。

![魔女 S2 GVG 属性面板参考](assets/demoness/s2-gvg-stats.webp "12月17日实测属性面板参考。")

### 核心结论标题

支持 **加粗**、*斜体*、`行内代码`、无序/有序列表与 Markdown 表格。
同一章节下连续写多张 `![alt](路径 "图注")` 会自动排成多图网格，点击均可打开大图灯箱。
```

#### 排序与关联字段说明
- `order`：越小越靠前（例如最新一篇填 `1`，旧攻略依次顺延；不填则按文件名排序）。
- `comboIds`：填入对应连招码的 `id`（见下文 `combos.json`），文章右侧目录自动生成跳转该连招的快捷链接（`combos.html#combo-...`），文末自动渲染对应连招卡片与一键复制按钮。
- `verified`：可选核验日期；若未显式填写 `updated` 而同时填写了 `published` 与 `verified`，会自动拼接为 `<published>发布｜<verified>核验`。
- `url`：通常无需填写，默认生成 `guide-<slug>.html`。

---

## 二、插入攻略配图

1. 将压缩后的图片（建议 `.webp`，单张建议 500 KB 以内，构建允许 `.webp/.jpg/.jpeg/.png/.svg/.avif/.mp4/.webm/.ico/.woff2`，且严禁达到或超过 `20 MiB`）放入 `assets/demoness/`。
2. 在 Markdown 章节内写入：
   ```markdown
   ![无障碍图片说明](assets/demoness/你的配图.webp "显示在图片下方的图注文字")
   ```
3. 构建会自动扫描并打包所有被引用的 `assets/...` 图片，**无需维护任何清单文件**；如果路径写错或文件缺失，`npm run check` 会立刻报错提醒。

---

## 三、新增一条魔女一键连招码

### 方式 A：脚手架命令（推荐）

```powershell
npm run new -- combo --branch demoness-gvg --id demoness-gvg-s2-main --title "魔女 GVG 一键连招码｜老洛方案" --code "[[替换为游戏内完整导入码]]" --scenario "一键辅助：填入技能组合说明。" --version "S2 渎神者｜序列 7" --guide-id "demoness-s2-gvg-12-17"
```

`--branch` 可选 `content/demoness/combos.json` 中定义的分支（目前为 `demoness-gvg` 或 `demoness-pve`）；常用可选参数包括 `--code`（可暂省略待开服后补充，若填写须匹配 `[[A-Za-z0-9]+]`）、`--scenario`、`--version`、`--note` 与 `--guide-id`（关联攻略 `id`）。

### 方式 B：直接编辑 `content/demoness/combos.json`

打开 `content/demoness/combos.json`，在 `"combos": [...]` 数组中添加一条对象：

```json
{
  "id": "demoness-gvg-s2-main",
  "branch": "demoness-gvg",
  "title": "魔女 GVG 一键连招码｜老洛方案",
  "scenario": "一键辅助：填入核心技能说明。",
  "version": "S2 渎神者｜序列 7",
  "updated": "2026年12月17日发布｜12月17日核验",
  "code": "[[游戏内导出的完整字母数字连招码]]",
  "note": "复制该消息，在一键辅助界面右下角点击【导入】即可使用。",
  "guideId": "demoness-s2-gvg-12-17"
}
```

- 导入码必须保留完整的 `[[...]]`（仅含英文字母与数字），校验脚本会自动核对格式与 `branch`/`guideId` 关联。
- 如果需要新增更多连招分类（例如 `demoness-seq9-pvp`），直接在 `content/demoness/combos.json` 的 `branches` 数组里加一项即可。

---

## 四、更新栏目提示与全站基础信息

- **修改 GVG / PVE 栏目副标题、状态徽章或开服前玩法要点**：编辑 `content/demoness/gvg/_section.json` 或 `content/demoness/pve/_section.json`（上线实测攻略后，可将 `badge` 改为 `"S2 实战更新"` 等）。
- **修改个人简介、微信号、抖音/B站链接或首页版本声明**：编辑 `content/site.json`。
- **历史歌颂者内容**：位于 `content/archive/singer/`，默认无需改动；如需补充或勘误，编辑后同样一键重建即可。

---

## 五、校验、本地预览与上线

每次编辑内容后，按顺序执行：

```powershell
npm run check   # 检查格式、连招码、图片路径与内部链接
npm test        # 修改模板或构建脚本时建议执行单元测试
npm run build   # 生成全新 public/ 发布目录
npm run dev     # 本地预览 http://127.0.0.1:4173/（可用 PORT 环境变量改端口）
```

确认桌面与手机端显示无误后，提交源码（`public/` 不进入 Git）并推送到 `master` 分支，Cloudflare Workers 会自动运行 `node scripts/build-public.mjs` 并部署上线。
