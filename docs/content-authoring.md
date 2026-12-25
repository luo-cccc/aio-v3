# 内容录入指南（1 步新增战典攻略与连招码）

本站采用零依赖静态站生成架构：**无需修改任何 HTML、CSS、JavaScript、搜索索引或发布清单**，新增或修改内容只需编辑 `content/` 下的单个 Markdown 或 JSON 文件。构建时会自动生成独立页面、阅读目录、30 秒作战结论指挥台、破框大图灯箱、全站秒搜索引、`sitemap.xml`、JSON-LD 元数据、内容指纹与全量门禁校验结果。

> **红线原则**：所有数值、阈值与实机表现必须基于游戏实装机制或本人实测，严禁提前编造未实测数据；历史歌颂者 6 篇攻略（`content/archive/singer/guides/*.md`）与 5 条原样 `[[...]]` 连招码保持无损兼容，默认无需改动。

---

## 一、新增一篇魔女 GVG / PVE 攻略

### 方式 A：使用脚手架一键生成（推荐）

在仓库根目录执行一条命令即可创建带完整 Frontmatter v2 注释模板的 Markdown 文件：

```powershell
# 新增一篇魔女 GVG 攻略（附流派、版本与计算器默认视角）
npm run new -- guide --section gvg --slug demoness-s2-gvg-w3 --title "魔女 S2 第3周 GVG 混搭实测攻略" --playstyle "远近混搭" --patch "S2 第3周" --difficulty "中等" --calc-mode pvp-offense --calc-pathway demoness --calc-target balanced

# 新增一篇魔女 PVE 攻略
npm run new -- guide --section pve --slug demoness-s2-pve-sanctum --title "魔女 S2 圣典团本实测攻略" --playstyle "远程灾厄" --patch "S2 第2周" --calc-mode pve --calc-pathway demoness --calc-target sanctum-2-150
```

全部可用参数：
- 必填：`--section gvg|pve`、`--slug <lowercase-hyphen>`、`--title "<标题>"`
- 可选：`--tags "GVG,远近混搭"`、`--status "最新发布"`、`--applicability "S2「渎神者」｜序列 7｜GVG"`、`--playstyle "远程灾厄|近战杀机|远近混搭|双流派|通用"`、`--patch "S2 第1周"`、`--difficulty "易上手|中等|偏高"`、`--verdict "<一句话实战结论>"`、`--hero-image "assets/demoness/portal-gvg-art.webp"`、`--calc-mode pve|pvp-offense|pvp-defense`、`--calc-pathway demoness`、`--calc-target <预设ID>`、`--calc-label "<按钮文案>"`。

生成位置与访问路径：
- GVG 攻略：`content/demoness/gvg/<slug>.md` → 自动生成 `guide-<slug>.html`，进入 `gvg.html`、首页 `#guide-hub` 与全站秒搜。
- PVE 攻略：`content/demoness/pve/<slug>.md` → 自动生成 `guide-<slug>.html`，进入 `pve.html`、首页 `#guide-hub` 与全站秒搜。

### 方式 B：直接编写 Markdown 与 Frontmatter v2

在 `content/demoness/gvg/` 或 `content/demoness/pve/` 新建任意 `.md` 文件（不以 `_` 开头）。Frontmatter v2 完整示例：

```yaml
---
id: "demoness-s2-gvg-12-20"
slug: "demoness-s2-gvg-12-20"
title: "魔女 S2 GVG 远近天赋玩法攻略｜12月20日实测"
summary: "一句话摘要，用于栏目列表卡片与列表检索。"
verdict: "30 秒实战结论：置顶渲染在正文顶部指挥台与首页精选战报。"
highlights:
  - "第 3 周前｜纯远程「灾厄」· 蛊惑/蛛丝/黑焰/痛苦鞭挞"
  - "第 3 周后｜远程 4 技能 + 近战「杀机」· 黑焰 +70% 增伤"
  - "过渡三件套｜公证书（缺暴换幸运草）+ 正义钱包 + 深红月冕"
playstyle: "双流派"       # 枚举：远程灾厄 | 近战杀机 | 远近混搭 | 双流派 | 通用
patch: "S2 第1周"
difficulty: "中等"        # 枚举：易上手 | 中等 | 偏高
heroImage: "assets/demoness/portal-gvg-art.webp"
tocDepth: 2               # 可选 2（默认仅 H2）或 3（同步收录显式 {#id} 的 H3）
stageCompare:             # 可选 1 级平铺对象（驱动首页精选战报双阶段对阵卡）
  leftTitle: "第 3 周前 · 纯远程「灾厄」"
  leftMeta: "现阶段过渡"
  leftBody: "大团带蛊惑+蛛丝+黑焰+痛苦鞭挞，穿插普攻暗刃切目标叠疫病。"
  rightTitle: "第 3 周后 · 远程技能 + 近战「杀机」"
  rightMeta: "完全体上限"
  rightBody: "防御位换【血之花】扛集火，吃近战黑焰砸蛛丝 +70% 增伤拿人头。"
calcPreset:               # 可选 1 级平铺对象（生成侧栏与首页直达计算器视图深链）
  mode: "pvp-offense"     # pve | pvp-offense | pvp-defense | heal
  pathway: "demoness"     # 须匹配 content/calculator/s2-data.json 中的 pathway.id
  target: "balanced"      # 须匹配对应模式的副本 / 对手预设 ID
  label: "用 S2 计算器验算魔女 PVP 输出收益"
tags:
  - "GVG"
  - "远程灾厄"
status: "最新发布"
published: "2026年12月20日"
publishedAt: "2026-12-20 12:00" # 精确发布时间（YYYY-MM-DD HH:mm，按 +08:00 自动倒序置顶；新发文章无需改动旧文件）
updated: "2026年12月20日发布｜12月20日实测"
applicability: "S2「渎神者」｜序列 7｜GVG 远近双天赋"
# pinned: true            # 可选：仅需跨天强置顶版本总纲时取消注释
# order: 1                # 可选：仅同一发布时间并列时用于微调
comboIds:
  - "demoness-gvg-ranged-manual-whip"
---
```

#### Frontmatter v2 约束与校验规则
- **仅支持 1 级缩进对象**：`stageCompare` 与 `calcPreset` 必须保持 1 级键值对，不支持 2 级及以上嵌套或子列表（构建期直接报错拦截）；支持行尾 `# 注释`。
- **已废弃 `tldr` 字段**：请统一使用 `verdict`（一句话作战结论）与 `highlights`（`"标签｜值"` 列表），填写 `tldr` 会被 `npm run check` 拒绝。
- **`heroImage` 选图原则**：仅填清晰 16:9 电影原画（如 `assets/demoness/portal-gvg-art.webp`）；不要把文字密集的 UI 截图或窄图（如 `1024×402`）填作头图。不填时魔女攻略自动回退对应专区电影图，歌颂者攻略回退暖金圣殿底图。
- **`calcPreset` 真实性校验**：`pathway` 与 `target` 必须在 `content/calculator/s2-data.json` 真实存在（PVE 目标见 `dungeons[].id`；PVP 输出目标为 `squishy` / `balanced` / `tank`；PVP 坦度目标为 `burst-demoness` / `balanced-dps` / `high-pierce-melee`；观众治疗模式 `heal` 目标为 `convert` / `direct`）。深链带入时**仅切换观察视角，永不覆写玩家 `localStorage` 面板数值**。
- **排序与关联**：全站统一按 **`pinned: true`（可选硬置顶）→ `publishedAt` / `published` 发布时间倒序 → `order` 升序 → 路径** 排序，发新文章时无需回头取消旧稿的 `featured`；`comboIds` 与正文 `:::combo` 会自动汇总进全站双向内容图谱（`siteModel.graph`），无需在连招 JSON 重复手工维护也能双向互指。

---

## 二、7 类战典 Markdown 语义块（`:::` 指令）

正文除标准 Markdown（**加粗**、*斜体*、`行内代码`、列表、引用导语、表格、代码块）外，支持 7 类零依赖战典语义块（严禁嵌套容器块，必须以独立行 `:::` 闭合）：

### 1. 结论 / 提示 / 避坑 / 待核验提示卡（`verdict` / `tip` / `warn` / `pending`）

```markdown
:::verdict S2 开服第 3 天实战判断
支持在内部使用 **加粗**、`行内代码`、列表与站内链接。
:::

:::tip 普攻「暗刃」切目标叠疫病细节
混战中打两下就切目标铺疫病。
:::

:::warn 避坑提醒：新版黄昏面具空窗期太长
CD 拉到 60 秒，不搭魔女长轴持续输出。
:::

:::pending 待第 3 周实测核验项
1. 核验【血之花】缓释跳伤与不可选中帧的互动。
:::
```

### 2. 双阶段 / 双方案对阵卡（`stage-compare`）

内部必须为**恰好 2 条** `- ` 列表项，每行以全角 `｜` 分隔 2 或 3 段（`标题｜状态标｜要点`）：

```markdown
:::stage-compare GVG 双阶段过渡与完全体对照
- 第 3 周前 · 纯远程「灾厄」｜现阶段过渡｜大团带蛊惑 + 蛛丝 + 黑焰 + 痛苦鞭挞，稳打总伤与疫病。
- 第 3 周后 · 远程技能 + 近战「杀机」｜完全体上限｜换【血之花】扛集火，吃近战黑焰砸蛛丝 +70% 增伤。
:::
```

### 3. 技能与节奏链条（`chain`）

支持列表写法（`- 步骤名｜补充说明`）或单行箭头写法（`A -> B -> C`，至少 2 步）：

```markdown
:::chain PVP-远手动鞭 8 步一键循环
- 镜像绞杀｜起手
- 人脉技能
- 秘偶技能
- 蛊惑｜12v12 可换疾病
- 蛛丝
- 黑焰
- 镜像绞杀
- 痛苦鞭挞｜勾「继续上次进度」
:::
```

### 4. 封印物 / 装配对照卡（`loadout`）

采用「部位｜名称｜要点」输入格式；渲染时严格执行**名称置顶零眉标（Zero-Eyebrow）**排版，将核心装备/封印物名称置于首行：

```markdown
:::loadout 第 3 周前 GVG 过渡封印物装配
- 攻击位（默认）｜公证书｜每层常驻 26.5 攻击 + 5.3 技强，上限 50 层。
- 防御位（过渡）｜正义钱包｜第 3 周【血之花】开放前常规防御过渡。
:::
```

### 5. 正文原位嵌入一键连招卡（`combo`，单行自闭合）

```markdown
:::combo demoness-gvg-ranged-manual-whip
```

- 仅填 `content/{demoness,spectator,seer}/combos.json` 或 `content/archive/singer/combos.json` 中已存在的 `combo.id`，**不要写闭合 `:::`**。
- 首次出现自动绑定规范复制 ID `id="combo-code-<id>"`（卡片内附 `combos.html#combo-<id>` 连招库直链）；文章页底部的「本篇对应一键连招码」会自动去重跳过已内嵌的条目，确保右侧目录、移动端底栏和正文卡片全部指向同一份可见码源（0 重复 DOM ID）。

### 6. 计算器预设直通卡（`calc-link`，单行自闭合）

```markdown
:::calc-link mode=pvp-offense pathway=demoness target=balanced label="带入 S2 计算器：对比公证书与幸运草的 PVP 输出收益"
```

- **单行自闭合，不要写闭合 `:::`**。自动追加 `&from=<当前攻略id>` 并在计算器顶部显示返回来源攻略条。
- 支持属性：`mode`（必填：`pve` / `pvp-offense` / `pvp-defense` / `heal`）、`pathway`、`target`、`label`、`open="import"`（可选，直接唤起截图 OCR 导入弹窗）。

### 7. 表格与章节目录规范

- **章节标题**：二级标题 `## 章节名 {#anchor-id}` 必须提供唯一英文/数字锚点；单行 `> 导语` 置于 `##` 后会渲染为章节导语条。
- **响应式表格自动分流**：标准 Markdown 表格无需任何额外标记，2–4 列自动输出 `.table-wrap--stack`（移动端卡片堆叠并回填 `data-label`），≥5 列自动输出 `.table-wrap--scroll`（横向平滑滚动）。

---

## 三、插入攻略配图与 2K 破框影廊

1. 将压缩后的图片放入 `assets/demoness/`（建议 `.webp`，构建允许 `.webp/.jpg/.jpeg/.png/.svg/.avif/.mp4/.webm/.ico/.woff2`，单文件上限 `< 20 MiB`）。
2. 在章节内按标准语法写入：
   ```markdown
   ![无障碍图片说明](assets/demoness/你的配图.webp "显示在图片下方的图注文字")
   ```
3. **自动排版与灯箱能力**：
   - 构建时自动解析 PNG / JPEG / WebP 真实像素宽高写入 `<img>` 属性（0 CLS 抖动），并按正文顺序自动编号 `图 01`、`图 02`……
   - 单张高分横图（实测宽度 `>= 1200px` 且宽高比 `>= 1.55`，如 `1440×648` 2K 截图）自动应用 `.article-figure--breakout` 破框影廊；普通窄图（如 `1024×402`）保持在 `820px` 正文栏内不强行拉伸。
   - **连续两行及以上**写 `![...](...)` 会自动合成多图对比板（`.figure-grid--multi.figure-breakout`），点击任意图片均可打开原生 `<dialog>` 暗室灯箱。
   - 严禁给可见 `<img>` 写 `loading="lazy"`；路径拼错或文件缺失时 `npm run check` 会直接报错拦截。

---

## 四、新增一条魔女一键连招码

### 方式 A：脚手架命令（推荐）

```powershell
# 魔女连招码（默认）
npm run new -- combo --branch demoness-gvg --id demoness-gvg-s2-main --title "魔女 GVG 一键连招码｜老洛方案" --tags "GVG,远程灾厄" --code "[[替换为游戏内完整导入码]]" --scenario "一键辅助：填入技能组合说明。" --version "S2 渎神者｜序列 7" --guide-id "demoness-s2-gvg-12-20"

# 观众连招码（写入 content/spectator/combos.json）
npm run new -- combo --pathway spectator --branch spectator-heal --id spectator-custom-heal --title "观众治疗连招码｜方案名" --tags "GVG,治疗形态" --code "[[替换为游戏内完整导入码]]"

# 占卜家连招码（写入 content/seer/combos.json）
npm run new -- combo --pathway seer --branch seer-pve --id seer-custom-pve --title "占卜家 PVE 连招码｜方案名" --tags "PVE,占卜家" --code "[[替换为游戏内完整导入码]]"
```

### 方式 B：直接编辑 `content/demoness/combos.json`、`content/spectator/combos.json` 或 `content/seer/combos.json`

单码条目使用 `"code"` 字段；如观众等方案需要同时收录「安全纯连招码（多密偶变体）」与「全套分享码（覆盖加点预警）」，可使用 `"codes": [{ "key", "importType": "combo"|"preset", "label", "importPath", "overwriteWarning", "code" }]`，构建会自动将首个 `importType: "combo"` 派生为搜索索引安全直抄码（无纯码方案派生为 `""`，不绕过覆盖预警）。

```json
{
  "id": "demoness-gvg-s2-main",
  "branch": "demoness-gvg",
  "title": "魔女 GVG 一键连招码｜老洛方案",
  "tags": ["GVG", "远程灾厄"],
  "status": "最新发布",
  "scenario": "一键辅助：填入核心技能说明。",
  "version": "S2 渎神者｜序列 7",
  "updated": "2026年12月20日发布｜12月20日实测",
  "code": "[[游戏内导出的完整字母数字连招码]]",
  "note": "复制该消息，在一键辅助界面右下角点击【导入】即可使用。",
  "guideId": "demoness-s2-gvg-12-20"
}
```

- 导入码必须完整保留 `[[A-Za-z0-9]+]` 格式（未实测暂未录入时可留空字符串 `""`，界面会自动呈现禁用态占位）。
- 新增或修改后会自动同步至 `combos.html`、对应攻略页以及全站秒搜索引 `static/search-index.<hash>.json`。

---

## 五、更新栏目配置、机制百科与计算器数据

- **栏目文案与双流派对照**：编辑 `content/demoness/gvg/_section.json` 或 `content/demoness/pve/_section.json`（注意：仅放途径实装机制，不要把单篇攻略的封印物/战力号型结论写进全局机制 JSON）。
- **魔女双流派机制与 20 项技能表**：编辑 `content/demoness/mechanics.json`（驱动 `mechanics.html` 完整档案与首页 `#pathway-ref` 速览）。
- **S2 属性计算器数值**：编辑 `content/calculator/s2-data.json`（修改 `dungeons` / `pathways` / `pvpOffensePresets` / `pvpDefensePresets` 后请同步运行 `npm test` 校验公式与深链预设）。
- **创作者资料、微信号、平台主页与 `siteUrl`**：编辑 `content/site.json`（`siteUrl` 不可带末尾斜杠，例如 `"https://zephyr-eyes.com"`）。

---

## 六、校验、本地预览与上线

每次编辑内容后，按顺序执行：

```powershell
npm run check   # 全量静态门禁（Frontmatter/语义块/连招码/图片/外链/CSP/包体预算）
npm test        # 8 套共 83 项单元测试
npm run build   # 生成全新 public/ 发布目录（含 sitemap.xml 与 search-index）
npm run dev     # 本地预览 http://127.0.0.1:4173/（可用 PORT 环境变量改端口）
```

确认桌面与手机宽度排版、搜索弹窗、复制按钮与计算器深链无误后，提交源码（`public/` 不进入 Git）并推送至 `master` 分支，Cloudflare Workers 会自动执行 `node scripts/build-public.mjs` 并部署上线。
