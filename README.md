# 老洛MMO攻略站

面向《诡秘之主》手游玩家的个人实战攻略静态站，当前围绕 **S2「渎神者」魔女（刺客途径）** 构建 **GVG**、**PVE**、**一键连招码** 三大核心栏目，同时在 **歌颂者** 栏目完整保留原有 6 篇图文攻略与 5 条连招码。

采用零第三方运行依赖的原生 Node.js 20+ 静态站生成架构（SSG）：无需 `npm install`，无后端与数据库，构建产物输出至 `public/` 并托管于 Cloudflare Workers Static Assets。

## 快速开始

```powershell
npm run check
npm test
npm run build
npm run dev
```

访问 <http://127.0.0.1:4173/>（可通过环境变量 `PORT` 或参数 `node scripts/dev.mjs --host 127.0.0.1 --port 4173 --build` 调整，缺少 `public/index.html` 时会自动构建；也可直接用浏览器打开 `public/index.html` 本地离线验收）。构建与预览均只需 Node.js 20+。

## 1 步新增内容

新增魔女 GVG / PVE 攻略或一键连招码不再需要手动编辑 HTML 或发布清单：

```powershell
# 新建一篇魔女 GVG 或 PVE 图文攻略（Markdown）
npm run new -- guide --section gvg --slug demoness-s2-gvg --title "魔女 S2 GVG 实测攻略"

# 新增一条魔女一键连招码（写入 content/demoness/combos.json）
npm run new -- combo --branch demoness-gvg --id demoness-gvg-main --title "魔女 GVG 连招码" --code "[[...]]"
```

详细 Markdown 写法、配图规范与连招 JSON 格式见 [内容录入指南](docs/content-authoring.md)。

## 最新更新

### 2026-12-17

- 升级 S2「渎神者」魔女（刺客途径）为**实装双流派 × 对人/对怪完整体系**（剔除肉鸽专属卡牌，聚焦常规 PVE / PVP / GVG 实战），并落地首篇魔女 GVG 实战攻略：
  - **新增首篇魔女 GVG 攻略**：`content/demoness/gvg/demoness-s2-melee-gvg.md`（生成 `guide-demoness-s2-melee-gvg.html`），结合实机技能页截图（`assets/demoness/demoness-skill-slots.jpg`）梳理普通技能 8 选 4 与特殊技能免装配规则、6 人范围覆盖、S2 防御封印物【血之花】保活联动与「拉扯脱战套 / 连突抢伤套」进出节奏。
  - **结构化机制数据源 `content/demoness/mechanics.json`**：收录序列 9→7 解锁脉络（明确 `鹰眼 / 教唆 / 魅惑之姿` 为 30 秒扮演技）、**杀机（近战）** 与 **灾厄（远程）** 双分支天赋树、4 技能装配方案、**对怪 PVE vs 对人 PVP/GVG** 2×2 矩阵与 6 项底层差异、4 类核心资源与 20 项技能倍率参考，去除内部拆包编号并校准为老洛MMO 实战口吻。
  - **首页（`index.html`）与 GVG / PVE 专区同步升级**：保持 5 栏贴顶导航不变，首页 Act III 升级为「双流派机制 + `#pvx-matrix` 对照台 + `#skill-ledger` 可筛选倍率表」；`gvg.html`（对人）与 `pve.html`（对怪）各自新增 `#dual-compare` 双流派分工对照与 4 点实战提醒；歌颂者留档（含全部 6 篇攻略与 5 条连招码）完整保留。
  - **全站审查与安全性能打磨**：补充图片真实宽高自动解析与打包 CSS 压缩、`assets/laoluo-avatar.jpg` 优化为 `256×256`；`_headers` 覆盖 `/` 与 Clean URL 并启用严格 CSP（移除兼容页内联脚本）；完善 `combos.html` 魔女筛选与禁用态、主题化 `#combo-*` 高亮（魔女绯红 / 歌颂者香槟金）、`.cursor-halo` 显隐与 GPU 缩放、局部符文破译与脚本边界防护，并清理失效模板与旧版冗余字段。

### 2026-12-13

- 全站升级为 **「曜石幕墙 · Obsidian Cinema Flagship」** 大厂旗舰级暗黑奇幻设计体系，并在首屏与核心交互中默认常驻电影级动效（无开关，自动遵守系统 `prefers-reduced-motion: reduce` 降级）：
  - **贴顶无遮挡导航与全屏首屏**：采用贴顶 `56px` 透明渐变压感顶栏（滚动收缩为 `52px` 磨砂曜石栏配 `2px` 底部进度束），完整呈现首屏魔女双眸与银刃；叠加「镜中丝裂」互动粒子与点击波纹画布（`data-hero-atmosphere`）、2.5D 鼠标视差、桌面精度光标环（`.cursor-halo`）与按键扩散波纹（`.btn-ripple`）；右下创作者名牌嵌入原版黑白手绘头像 `laoluo-avatar.jpg`（无反色、`#f4f2ed` 衬底）与 3D 阻尼微倾（`[data-tilt]`）。
  - **全幅动效章节（无嵌套圆角黑盒）**：首页涵盖完整 `16:9` `object-fit: contain` 不裁切官方主视觉（`.keyart-aperture` + 无框 3 列细线前瞻）、`IX / VIII / VII` 序列手札（符文破译 `[data-cipher]` + 罗马数字 SVG 描边 + `0px` 高度跳变 `hidden="until-found"`）与全宽双实机切换台（`[data-clip-theater]`）、三联全幅横向伸缩风琴帘墙（`GVG` / `PVE` / `一键连招码`，`flex: 2.6 / 0.78` + 暗化聚光 + 2.5D 景深视差）、细线频道表与歌颂者快捷入口。
  - **内页高频效率与阅读体验重塑**：`combos.html` 收紧页头并默认直接展开全部 5 条歌颂者完整 `[[...]]` 连招码（配分类筛选、实时检索、`#combo-*` 锚点高亮与复制失败自动选中回退）；`gvg.html` / `pve.html` 采用无框细线机制列表、Hero 粒子画布与单行开服状态条；`singer.html` 增设高对比金黑总览板与关键词检索；6 篇攻略页压薄顶部留档条、居中 `1120px` 阅读容器配右侧阅读进度目录联动，并统一正文插图 `<dialog>` 灯箱。
- 保持零第三方运行依赖 Node 20+ SSG 架构并实现 **0 境外第三方请求**：`Noto Serif SC` 大标题通过 39 片高频 `unicode-range` `.woff2` 自托管于 `assets/fonts/noto-serif-sc/`（国内按需加载且享 1 年缓存），正文使用原生系统黑体；全部 6 篇 `guide-singer-*.html`（含 34 处章节锚点）、5 条 `#combo-*` 连招码原文与 86 项构建资产完整兼容，通过 `npm run check`、`npm test`（13/13）、`impeccable detect` 零主告警及 `1920×950` / `1440×900` / `390×844` 全站 14 页 Chrome DevTools 实机验收。

完整记录见 [更新记录](docs/releases/release-notes.md)。

## 维护入口

| 任务 | 位置 / 命令 |
| --- | --- |
| 新增或编辑魔女 GVG / PVE 攻略 | `content/demoness/gvg/*.md`、`content/demoness/pve/*.md`（或 `npm run new -- guide`） |
| 新增或编辑魔女一键连招码 | `content/demoness/combos.json`（或 `npm run new -- combo`） |
| 修改魔女双流派机制与技能倍率 | `content/demoness/mechanics.json` |
| 修改栏目介绍、双流派对照与机制要点 | `content/demoness/{gvg,pve}/_section.json` |
| 修改创作者资料、微信号、抖音/B站主页 | `content/site.json` |
| 查看或维护歌颂者历史攻略与连招码 | `content/archive/singer/` |
| 修改页面模板、样式与前端交互 | `src/templates/`、`src/styles/`、`src/js/site.js` |
| 记录用户可见更新 | `docs/releases/release-notes.md` 与本页最新更新 |

完整架构与校验边界见 [仓库维护指南](docs/maintenance.md)。

## 目录职责

```text
content/               全站内容源（唯一事实来源）
  site.json            创作者资料、魔女前瞻信息、平台链接与页脚文案
  demoness/            魔女 GVG/PVE 栏目配置、双流派机制与倍率 JSON（mechanics.json）、攻略 Markdown 与连招 JSON
  archive/singer/      歌颂者 6 篇历史攻略 Markdown 与 5 条连招 JSON
src/                   页面模板、曜石幕墙（Obsidian Cinema Flagship）CSS 设计系统、渐进增强脚本与边缘配置
  templates/           escape / icons（统一 1.5px 单色线性 SVG 图标库）/ layout（贴顶渐变导航、移动抽屉与页脚）/ pages.mjs
    partials/          creator-sigil / cinema-plate / pathway-mechanics / combo-card / guide-ledger / channels
    pages/             home / combat-section / combos / singer-archive / article / compat
  styles/              00-fonts ~ 06-article 八层模块化样式源码（含自托管思源宋体字面规则）
  js/site.js           渐进增强交互（20 项默认常驻模块：镜中丝裂画布与点击波纹、Hero 2.5D 视差、桌面精度光标环、按键扩散波纹、顶栏滚动与视窗进度、符文破译、3D 铭牌倾角、磁吸按钮、表面光泽、滚动编排、序列手札与双实机剧场、三幕帘墙景深、无障碍抽屉、一键复制与选中回退、视口视频控制、原生灯箱、筛选检索、#combo 锚点高亮与目录联动）
  static/              _headers、_redirects、robots.txt
assets/                头像、魔女官方与专属原画素材（assets/demoness/）、歌颂者配图与自托管字体分片（assets/fonts/noto-serif-sc/）
scripts/               零依赖构建、校验、单元测试、本地预览与脚手架（build-public.{mjs,ps1} / check.mjs / dev.mjs / new-content.mjs / lib / tests）
wrangler.jsonc         Workers 部署配置（name: aio-v3，assets.directory: ./public）
docs/                  内容录入指南、维护指南与更新记录
public/                自动生成的发布包，不进入 Git
local-source/          本机原始文档与未压缩底稿，不进入 Git
```

## 发布到 Cloudflare Workers

正式网站：<https://zephyr-eyes.com/>。当前使用 Cloudflare Workers Static Assets，Worker 名称为 `aio-v3`。

Git 仓库：<https://github.com/luo-cccc/aio-v3.git>，生产分支为 `master`。

- 构建命令：`node scripts/build-public.mjs`
- 部署命令：`npx wrangler deploy`
- 静态资源目录：由 `wrangler.jsonc` 明确指定 `./public`
- 根目录：仓库根目录 `/`

Windows 原有构建入口仍可用：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-public.ps1
```

部署设置和上线验收见 [Cloudflare 发布说明](DEPLOYMENT.md)。
