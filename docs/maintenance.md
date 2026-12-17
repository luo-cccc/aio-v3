# 仓库维护指南

## 当前架构

本站是零第三方运行时依赖的静态站生成项目（SSG），使用 Node.js 20 或以上在构建时将 `content/`（Markdown 与 JSON）和 `src/`（模板、样式、渐进增强脚本）编译为纯静态 `public/` 发布包，无需 `npm install`，无后端与数据库；正式站点托管于 Cloudflare Workers Static Assets。

所有 HTML 页面均在构建时完整生成，**不再维护双份 `<noscript>` 静态副本**，也**不再需要手工维护 `site-content.js` 或 `publish-manifest.json`**，并已移除外部图标 CDN（所有界面图标采用内联 SVG）。

```text
content/                       唯一内容源
  site.json                    创作者资料、魔女 S2 前瞻与序列资料、平台链接、页脚
  demoness/
    mechanics.json             魔女杀机（近战）/ 灾厄（远程）双流派、对人/对怪差异、四类资源与 20 项技能倍率数据源
    gvg/_section.json + *.md   魔女 GVG 栏目配置（含对人双流派对照）与实战攻略 Markdown
    pve/_section.json + *.md   魔女 PVE 栏目配置（含对怪双流派对照）与实战攻略 Markdown
    combos.json                魔女一键连招分支与条目
  archive/singer/
    _section.json              歌颂者历史栏目配置
    guides/*.md                6 篇歌颂者历史攻略（保留全部原 URL 与章节锚点）
    combos.json                5 个歌颂者连招分支与 5 条原始连招码
src/                           前端源码（曜石幕墙 · Obsidian Cinema Flagship）
  templates/                   escape / icons / layout / pages.mjs
    partials/                  creator-sigil / cinema-plate / pathway-mechanics / combo-card / guide-ledger / channels
    pages/                     home / combat-section / combos / singer-archive / article / compat
  styles/                      00-fonts / 00-tokens / 01-base / 02-layout / 03-primitives / 04-home / 05-sections / 06-article
  js/site.js                   渐进增强交互（20 项默认常驻模块：镜中丝裂画布与波纹、Hero 2.5D 视差、桌面精度光标环、按键波纹、顶栏滚动与视窗进度、符文破译、3D 铭牌倾角、磁吸按钮、表面光泽、滚动编排、序列与双实机剧场、三幕帘墙景深、无障碍抽屉、复制回退、视口视频控制、原生灯箱、筛选检索、#combo 高亮与目录联动）
  static/                      _headers / _redirects / robots.txt
assets/                        头像、魔女优化素材（assets/demoness/）、歌颂者配图与自托管字体分片（assets/fonts/noto-serif-sc/）
scripts/                       构建、校验、单元测试、本地预览与内容脚手架
  build-public.{mjs,ps1}       静态站发布包构建脚本（含 Windows PowerShell 封装）
  check.mjs / dev.mjs          只读全库校验入口 / 零依赖本地静态预览服务器
  new-content.mjs              Markdown 攻略与连招 JSON 脚手架
  lib/                         image-dimensions.mjs / markdown.mjs / content.mjs / bundler.mjs / repository.mjs
  tests/                       markdown.test.mjs / repository.test.mjs
wrangler.jsonc                 Workers 部署配置，静态目录固定为 ./public
docs/                          内容录入指南、维护指南与更新记录
public/                        自动生成的发布包；不纳入 Git
.tmp/ / .wrangler/ / .impeccable/  本地构建缓存与设计评审工作目录；不纳入 Git
local-source/                  本机历史 Word、原始 PNG 与早期方案；不纳入 Git
PRODUCT.md / DESIGN.md         本机产品与设计规范；不纳入 Git
```

## 常用命令

无需 `npm install`，无第三方 npm 依赖。

```powershell
npm run check   # 校验全部内容、Markdown 解析、模板渲染、资产引用与链接锚点（只读）
npm test        # 运行 Node 内置单元测试（Markdown 解析、校验边界、路径与符号链接防护）
npm run build   # 构建并校验 public/ 发布包（支持 --output .tmp/releases/<name>）
npm run dev     # 启动本地预览服务器 http://127.0.0.1:4173/（支持 PORT 环境变量及 --host/--port/--build）
npm run new     # 一键创建新魔女攻略 Markdown 或新连招 JSON 条目
```

Windows 也可通过 `powershell -ExecutionPolicy Bypass -File .\scripts\build-public.ps1 [-OutputDirectory ...]` 触发构建。

## 内容更新位置

日常新增攻略或连招码的详细教程请直接查看 [内容录入指南](content-authoring.md)。

| 要修改的内容 | 文件位置 | 说明 |
| --- | --- | --- |
| 创作者资料、微信号、平台主页 | `content/site.json` | 修改后自动同步首页、全站页脚与兼容跳转页 |
| 魔女 S2 前瞻资料与演示片段 | `content/site.json` (`activeClass`) | 保持仅收录官方已公开信息或本人实测结论 |
| 魔女 S2 双流派与技能倍率 | `content/demoness/mechanics.json` | 含杀机（近战） / 灾厄（远程）天赋树、对人对怪差异、4 类资源与 20 项倍率 |
| 魔女 GVG / PVE 栏目说明 | `content/demoness/{gvg,pve}/_section.json` | 含栏目徽章、场景专属机制要点、双流派对照与空态文案 |
| 新增 / 修改魔女图文攻略 | `content/demoness/{gvg,pve}/*.md` | 1 个文件 = 1 篇独立攻略，自动生成目录与列表卡片 |
| 新增 / 修改魔女一键连招码 | `content/demoness/combos.json` | 校验器自动检查 `[[A-Za-z0-9]+]` 格式与关联 ID |
| 歌颂者历史攻略与连招码 | `content/archive/singer/` | 保留全部 6 个原 `guide-singer-*.html` 与 5 个 `#combo-*` 锚点 |
| 页面结构与视觉样式 | `src/templates/`、`src/styles/`、`src/js/site.js` | 构建时自动拼接、压缩 CSS（`minifyCss`）并生成内容哈希文件名 `static/site.<hash>.{css,js}` |

### 内容与关联约束

- 所有攻略 ID、URL、连招分支 ID、连招 ID 全局唯一。
- 攻略通过 `comboIds` 关联连招，连招通过 `guideId` 关联攻略；外链平台统一读取 `content/site.json` 的 `platforms`，不再维护单期视频链接。
- 未实测的数据不得提前编造；S2 魔女构筑与数值以 2026 年 12 月 17 日上线实测为准。

## 自动校验覆盖范围

`npm run check` 与 `npm run build` 自动检查：
1. `wrangler.jsonc` 保持 `name: "aio-v3"` 与 `assets.directory: "./public"`。
2. 所有 JSON 合法性、Markdown frontmatter 与章节 ID 唯一性、HTTPS 外链与无 `javascript:` 协议。
3. 全部 6 个歌颂者历史 URL（`guide-singer-*.html`）、5 条歌颂者原始连招码与 `#combo-*` 锚点完整无缺。
4. 全部构建页面内的相对 `href`、`src`、`poster`、`srcset` 与跨页 `#anchor` 全部可解析至真实产物文件或元素 ID。
5. 被引用的 `assets/` 媒体文件均存在、扩展名合法、无路径穿越、且单个文件 `< 20 MiB`（Cloudflare 单文件上限为 25 MiB）；构建时自动解析 PNG / JPEG / WebP 真实宽高写入 `<img>` 属性，并对打包 CSS 执行安全去注释压缩（`minifyCss`）。
6. 生成的 `public/` 产物内无 JavaScript 语法错误、无 `C:\Users\` / `/Users/` 或 `file://` 本机路径泄漏，且 `src/static/_headers` 通过 `/*` + `! Cache-Control` 覆盖 `/` 与无后缀 Clean URL 路由并下发严格 CSP（`script-src 'self'`，无内联脚本）。

注：自动校验不替代浏览器对复制按钮、视频播放、灯箱交互和手机端视觉排版的实测。

## 日常维护流程

1. 编辑 `content/` 内容或使用 `npm run new` 生成新条目，将优化后的配图放入 `assets/demoness/`。
2. 执行 `npm run check`（改过脚本或模板时同步执行 `npm test`）。
3. 执行 `npm run build` 并运行 `npm run dev` 在桌面与手机宽度验收。
4. 用户可见变更合并记录到 `docs/releases/release-notes.md` 当天条目，同步更新 `README.md` 最新更新。
5. 提交源码并推送到 `master`，核对 Cloudflare Workers Builds 日志与线上站点（详见 [Cloudflare 发布说明](../DEPLOYMENT.md)）。

## 构建输出边界

默认输出为 `public/`；临时预览构建仅允许 `--output .tmp/releases/<name>`（名称仅限字母、数字、`_`、`-`）。构建器拒绝将仓库根目录、源码目录、上级目录或符号链接/目录联接作为输出目标，并在替换前完成全部源码与渲染校验。
