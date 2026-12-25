# 仓库维护指南

## 一、总体架构（曜石战殿 · Obsidian War-Codex）

本站是**零第三方运行时依赖**的原生 Node.js 20+ 静态站生成项目（SSG）：无需 `npm install`，无后端与数据库，**0 境外第三方请求**；构建时将 `content/`（Markdown v2 与 JSON）与 `src/`（模板、8 层 CSS、模块化 ESM 前端源码、边缘头配置）编译为确定性的纯静态 `public/` 发布包，托管于 Cloudflare Workers Static Assets（`aio-v3`）。

关键工程原则：
1. **攻略优先（Guide-First）**：首页聚焦实战攻略、一键连招与 S2 计算器，重型职业背景/双视频/完整天赋树/20 项技能表沉淀至独立技能与机制速查页（`mechanics.html`）。
2. **四大模式美学分治（AAA Mode Isolation）**：全屏电影 Canvas 粒子（`data-hero-atmosphere`）与桌面精度光标环（`.cursor-halo`）仅允许存在于首页（`index.html`）与机制档案页（`mechanics.html`）；`calculator.html` 与全部 `guide-*.html` 在模板、CSS、JS 三层实现物理隔离。
3. **严格安全与离线可用**：全站执行 Strict CSP（`script-src 'self'`、零内联可执行 `<script>`、零内联 `<style>`、零 `on*=` 事件属性、JS 零 `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`/`new Function`）；所有静态路径保持相对路径，支持 `file://` 本地直接打开且在禁用 JavaScript（No-JS）时完整可读。

```text
content/                           唯一事实内容源
  site.json                        创作者资料、siteUrl（无尾斜杠）、魔女概览、平台链接与页脚
  calculator/s2-data.json          S2 属性计算器 8 副本、7 途径与 PVP 攻防预设参数
  demoness/
    mechanics.json                 杀机（近战）/ 灾厄（远程）双流派、对人/对怪差异与 20 项技能倍率
    gvg/_section.json + *.md       魔女 GVG 栏目配置与 Frontmatter v2 实战攻略
    pve/_section.json + *.md       魔女 PVE 栏目配置与实战攻略
    combos.json                    魔女一键连招分支与条目
  spectator/combos.json            观众一键连招方案（5 套场景、11 组导入码）
  seer/combos.json                 占卜家一键连招方案（2 套 PVE 方案）
  archive/singer/
    _section.json                  歌颂者典藏馆配置
    guides/*.md                    6 篇歌颂者历史攻略（无损保留全部原 URL 与 34 处锚点）
    combos.json                    5 个分支与 5 条原样 [[...]] 连招码
src/                               前端源码
  templates/                       escape.mjs / icons.mjs / layout.mjs / pages.mjs
    partials/                      channels / cinema-plate / combo-card / creator-sigil / guide-ledger / pathway-mechanics
    pages/                         home / mechanics / combat-section / combos / calculator / singer-archive / article / compat
  styles/                          8 层 @layer（reset, tokens, base, layout, primitives, components, pages, utilities）
    core/                          00-fonts ~ 06-components → static/core.<hash>.css
    pages/                         home / sections / article / mechanics / calculator / compat → static/page-*.<hash>.css
  js/                              零依赖 ESM 源码（由 scripts/lib/js-bundler.mjs 拓扑编译为 Classic IIFE）
    core/                          dom / header / copy / lightbox / filters / search-launcher / index.entry → static/core.<hash>.js
    search/                        matcher / index.entry → 懒加载 static/search.<hash>.js
    effects/                       atmosphere / cinema-motion / curtain / media / mouse-parallax / scroll-sheen / tabs
    pages/                         home / sections / article / mechanics → 4 份隔离 static/page-*.<hash>.js
    calculator/
      engine/                      math / combat / solver / curves / compare / insights / scaling / heal / index
      state/                       schema / field-specs / codec / store / preset-query（?mode= 深链）
      ui/                          dom / banners / toolbar / inputs / heal-view / result-{kpi,table,ab,sim} / mobile-bar / importer-loader / app
      importer/                    constants / text-parser / ocr-core / dialog / index / index.entry → 懒加载 static/calc-importer.<hash>.js
      index.entry.mjs              计算器主入口 → static/calculator.<hash>.js
      ocr-ref.js                   本地 OCR 字模库 → 懒加载 static/calc-ocr-ref.<hash>.js
  static/                          _headers / _redirects / robots.txt
assets/                            黑白手绘头像（256×256）、魔女素材（assets/demoness/）、歌颂者配图与思源宋体 39 片 .woff2
scripts/                           零依赖构建、校验、单元测试、预览与工具链
  build-public.{mjs,ps1}           发布包构建入口（含 Windows PowerShell 封装）
  check.mjs / dev.mjs              只读全量校验入口 / 零依赖本地静态服务器（支持 .xml、Range 与自动重建）
  new-content.mjs                  Frontmatter v2 攻略与连招脚手架
  tools/build-ocr-ref.mjs          OCR 参考字模重生成脚本（直接复用 src/js/calculator/importer/ocr-core.mjs）
  lib/                             11 个解耦核心模块（见下文模块职责表）
  tests/                           8 套单元测试（共 83 项，全量覆盖构建/解析/计算器/前端交互）
wrangler.jsonc                     Cloudflare Workers 配置（name: aio-v3，assets.directory: ./public）
public/                            构建生成的静态发布包（不入 Git）
.tmp/ / .wrangler/ / .impeccable/  本地临时发布、预览与设计审校目录（不入 Git）
```

---

## 二、`scripts/lib/` 构建与校验模块拆分

| 模块 | 核心职责 |
| --- | --- |
| `config.mjs` | 全站路径常量、核心/按页 CSS & JS 入口映射、34 处歌颂者锚点白名单、全量字节预算（`BUDGETS`）、禁用词/噪声明单（`BANNED_TERMS`）与门禁开关（`DEFAULT_PHASE_GATES`） |
| `image-dimensions.mjs` | 零依赖二进制头解析（PNG / JPEG / WebP），为全站 `<img>` 自动回填真实 `width`/`height` 并支撑 2K 破框判定 |
| `markdown.mjs` | Frontmatter v2 解析器（1 级平铺对象 + 严格拒斥 ≥2 级嵌套与重复键）、7 类 `:::` 战典语义块渲染、`图 01` 连续编号、2K 破框与按列数路由的响应式表格 |
| `content.mjs` | 全站内容加载、Frontmatter v2 校验、双向内容图谱 `siteModel.graph`（纯 `Map`，100% 可 `structuredClone`）与正文连招去重工具 |
| `css-bundler.mjs` | 8 层核心 CSS + 6 份按页 CSS 分包打包；禁用 `pages/*.css` 内的 `:root`；安全 `minifyCss()` 通过 `blockStack` + `parenStack` 准确区分 `@layer`/`@media`/`@supports`/`@container`/`@scope`/`@starting-style` 容器块与声明块，保护后代伪类选择器空格与 `calc()` 运算空格 |
| `js-bundler.mjs` | 零第三方依赖原生 ESM → Classic IIFE 拓扑打包器（零 `eval`、保留源码行、按 `import` 依赖图拓扑排序、自动校验 `new Function(code)` 语法与 Strict CSP 禁用 DOM Sink） |
| `bundler.mjs` | 资源聚合门面：编排 CSS/JS 分包、计算器与懒加载块（`search`、`calc-importer`、`calc-ocr-ref`）、静态搜索索引、`assets/` 媒体校验与边缘静态文件读取 |
| `search-seo.mjs` | 构建静态全站检索索引 `static/search-index.<hash>.json`（4 类实体、保留原样连招码）、`public/sitemap.xml`（排除 `noindex` 与兼容跳转页）、`llms.txt`、`llms-full.txt`、`feed.xml`、OpenGraph 与防注入 JSON-LD 序列化 |
| `validators.mjs` | 内容模型校验、渲染产物全量门禁（链接/锚点/34 歌颂者锚点/唯一 ID/单 canonical/Strict CSP/零 lazy 图/零境外请求/懒加载隔离/计算器预设合法性/AAA 模式隔离/7 项旧噪声禁令/包体预算红线） |
| `build.mjs` | 确定性原子构建器（按 `resolveDeterministicBuildDate()` 消除构建时间戳漂移，先全量校验再原子替换输出目录，拒绝符号链接/联接与受保护目录） |
| `repository.mjs` | 轻量兼容门面，统一 re-export `config` / `validators` / `build` 接口 |

---

## 三、常用命令与测试体系

无需 `npm install`，直接运行：

```powershell
npm run check   # 只读全量静态门禁（23 页 + 124 资产 + 预算 + 安全 + 锚点）
npm test        # 运行 8 套共 83 项 Node 原生单元测试
npm run build   # 构建并校验 public/ 发布包（支持 --output .tmp/releases/<name>）
npm run dev     # 本地静态预览 http://127.0.0.1:4173/（支持 PORT 与 --host/--port/--build）
npm run new     # 新建 Frontmatter v2 攻略或连招 JSON 条目
```

Windows 兼容封装：`powershell -ExecutionPolicy Bypass -File .\scripts\build-public.ps1 [-OutputDirectory ...]`。

### 8 套单元测试覆盖矩阵（`scripts/tests/`）

1. `markdown.test.mjs`：Frontmatter v2、7 类 `:::` 语义块、连续多图/2K 破框、按列数表格路由、`tocDepth` 门控与双向图谱去重。
2. `repository.test.mjs`：`wrangler.jsonc`、内容模型、资产路径防穿越、`minifyCss` `@layer` 容器栈、34 歌颂者锚点与全部安全/预算/AAA 隔离门禁、临时发布目录端到端构建。
3. `js-bundler.test.mjs`：零依赖 ESM 拓扑打包、重复/循环依赖、Strict CSP 禁令拦截与按页隔离构建校验。
4. `search-seo.test.mjs`：4 类实体搜索索引体积预算、歌颂者原样连招码逐字节比对、NFKC 中文多词打分、`sitemap.xml` 排除规则与 JSON-LD 转义。
5. `calculator.test.mjs`：S2 伤害与防御公式、三档期望、Shapley 换装归因、盲区/上限求解与词条建议无回归。
6. `importer.test.mjs`：文本面板解析、OCR 裁剪与核心识别管线、禁用样式与隐私卫生校验。
7. `calc-preset.test.mjs`：启动优先级铁律（`#v2=`/`#v1=` > `?mode=` > `localStorage`）、只切视角不改用户面板数值、非法参数防御与 `open=import` 懒加载。
8. `frontend.test.mjs`：核心拷贝/选中回退、灯箱、移动端抽屉与文章目录弹窗互斥、搜索弹窗键盘导航、离屏暂停画布、双生镜廊与 AAA 物理隔离。

---

## 四、自动化门禁与包体预算红线

`npm run check` 与 `npm run build` 强制执行以下门禁（任一越线立即阻断构建）：

### 安全、兼容与架构门禁
- **Wrangler 配置**：锁定 `name: "aio-v3"`、`assets.directory: "./public"`。
- **歌颂者无损承诺**：6 篇 `guide-singer-*.html`、精确 34 处章节锚点、5 条原样 `[[...]]` 连招码（在 `combos.html`、`singer.html` 与 `search-index.<hash>.json` 中逐字节一致）。
- **Strict HTML & JS CSP**：禁止任意可执行内联 `<script>`（仅允许 `JSON.parse` 合法的 `application/ld+json`）、禁止内联 `<style>`、禁止 `on*=` 内联事件；禁止打包 JS 出现 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `document.write` / `eval(` / `new Function`。
- **零境外请求与离线友好**：禁止外部脚本/样式/图片/字体资源（仅允许导航 `<a href>` 与 `<link rel="canonical">`）；禁止根绝对路径 `/...` 与可见 `<img>` 上的 `loading="lazy"`；禁止 `C:\Users\`、`/Users/`、`file://` 本机路径泄漏。
- **懒加载 chunk 隔离**：`search.<hash>.js`、`calc-importer.<hash>.js`、`calc-ocr-ref.<hash>.js` 严禁以 `<script src>` 同步预加载在任意 HTML 中。
- **AAA 模式隔离与旧噪声禁令**：`calculator.html` 与所有 `guide-*.html` 严禁出现 `<canvas data-hero-atmosphere>` 或 `.cursor-halo`；全站严禁回流 `data-cipher`、`btn-ripple`、`initCipherDecode`、`hero-cinema-breath` 等已清退噪声。
- **边缘头策略**：`src/static/_headers` 通过 `/*` + `! Cache-Control` 覆盖根路径与 Clean URL，下发 `Content-Security-Policy`、`X-Content-Type-Options`、`Referrer-Policy` 等响应头，指纹化 `/static/*` 与自托管字体享 1 年 `immutable` 缓存。

### 资产与包体预算（`scripts/lib/config.mjs`）

| 产物类别 | Raw 上限 | Gzip 上限 |
| --- | --- | --- |
| `index.html` | ≤ 58 KB | ≤ 16 KB |
| `mechanics.html` | ≤ 85 KB | — |
| `combos.html`（含魔女 / 观众多码 / 占卜家 / 歌颂者） | ≤ 100 KB | ≤ 18 KB |
| 其余内页 HTML（`gvg`/`pve`/`calculator`/`singer`） | ≤ 48 KB | — |
| `static/core.<hash>.css` | ≤ 98 KB | ≤ 21 KB |
| `static/page-*.<hash>.css`（`compat` ≤ 4 KB，`page-calculator` ≤ 58 KB） | ≤ 48 KB | — |
| `static/core.<hash>.js` | ≤ 24 KB | ≤ 7.5 KB |
| `static/search.<hash>.js`（懒加载） | ≤ 15 KB | — |
| `static/page-{home,mechanics}.<hash>.js` | ≤ 52 KB | ≤ 15 KB |
| `static/page-sections.<hash>.js` | ≤ 30 KB | ≤ 9 KB |
| `static/page-article.<hash>.js` | ≤ 16 KB | ≤ 5.5 KB |
| `static/calculator.<hash>.js` | ≤ 424 KB | ≤ 108 KB |
| `static/calc-importer.<hash>.js`（懒加载） | ≤ 100 KB | ≤ 29 KB |
| `static/calc-ocr-ref.<hash>.js`（懒加载） | ≤ 120 KB | — |
| `static/search-index.<hash>.json`（懒加载） | ≤ 40 KB | ≤ 12 KB |
| 首屏桌面 / 移动 Hero 图 | ≤ 180 KB / ≤ 60 KB | — |

---

## 五、日常维护与发布边界

1. 编辑 `content/` 或 `src/`，新增媒体放入 `assets/demoness/`（单文件 `< 20 MiB`）。
2. 按序执行 `npm run check`、`npm test`、`npm run build`，并用 `npm run dev` 在桌面（`1440px` / `1280px`）与手机（`390px`）视口实机验收复制、搜索、计算器深链、灯箱与 No-JS 可读性。
3. 用户可见变更合并写入 `docs/releases/release-notes.md` 当天条目并同步 `README.md`。
4. **输出目录红线**：默认输出为 `public/`；临时预览仅允许 `--output .tmp/releases/<name>`（名称仅限 `[A-Za-z0-9_-]`），构建器拒绝仓库根目录、源码目录、上级目录以及任何符号链接或目录联接。
5. 提交源码并推送至 `master`，核对 Cloudflare Workers Builds 日志与线上站点（详见 [Cloudflare 发布说明](../DEPLOYMENT.md)）。
