# Cloudflare 发布说明

正式网站：<https://zephyr-eyes.com/>。当前实际部署为 **Cloudflare Workers Static Assets**，Worker 名称 `aio-v3`，通过 GitHub 的 `master` 分支自动部署。Pages 配置仅作为另建 Pages 项目时的参考。

## 当前项目结构

| 目录 / 文件 | 用途 | 是否上传 |
| --- | --- | --- |
| `content/`、`src/`、`assets/` | 内容源（Markdown/JSON）、模板样式脚本与已优化媒体素材 | 否，先构建 |
| `scripts/build-public.mjs` | 跨平台静态站构建、资源打包与产物校验 | Git 集成时由 Cloudflare 运行 |
| `src/static/` | `_headers`、`_redirects` 与 `robots.txt` 边缘配置源 | 构建时复制至 `public/` |
| `wrangler.jsonc` | Workers 名称、兼容日期与 `./public` 资源目录 | 仅部署使用 |
| `public/` | 已验证、可直接部署的完整静态产物（含哈希指纹 CSS/JS） | 是，仅上传此目录 |
| `local-source/`、`.tmp/`、`.wrangler/`、`.impeccable/`、`DESIGN.md`、`PRODUCT.md` | 本机原始底稿、临时缓存、评审证据与本地设计文档 | 否 |

`public/` 只包含渲染生成的全部 `.html` 页面、内容哈希静态包（`static/core.<hash>.{css,js}`、按页 `static/page-*.<hash>.{css,js}`、`static/calculator.<hash>.js`、懒加载 `static/search.<hash>.js` / `static/calc-importer.<hash>.js` / `static/calc-ocr-ref.<hash>.js`、`static/search-index.<hash>.json`）、`sitemap.xml`、`llms.txt`、`llms-full.txt`、`feed.xml`、被实际引用的 `assets/` 媒体文件，以及 `_headers`、`_redirects`、`robots.txt`。构建会自动发现并校验资源引用，拒绝路径穿越、未引用历史归档图片、本机绝对路径暴露及单文件 `>= 20 MiB`（为 Cloudflare 25 MiB 上限留出安全余量）。

## 构建与本地验收

需要 Node.js 20 或以上，无需执行 `npm install`。

Windows 本地：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-public.ps1
```

跨平台标准命令（Cloudflare Git 构建直接执行 `node scripts/build-public.mjs`）：

```powershell
npm run check
npm test
npm run build
npm run dev
```

`npm run dev`（等同 `node scripts/dev.mjs [--host 127.0.0.1] [--port 4173] [--build]`，支持 `PORT` 环境变量）在 `http://127.0.0.1:4173/` 启动零依赖本地预览服务器：缺少 `public/index.html` 时自动构建，并支持无后缀路由、`_redirects` 301 跳转与 `Range`（`206`）视频分段播放。所有页面均使用相对路径，也支持直接双击 `public/index.html` 离线查看。

自定义临时输出仅支持 `node scripts/build-public.mjs --output .tmp/releases/<name>`；构建会替换整个输出目录，勿在其中保存手工文件。

## 当前生产部署：Workers

- Worker：`aio-v3`
- 正式域名：`zephyr-eyes.com`
- 生产分支：`master`
- 构建命令：`node scripts/build-public.mjs`
- 部署命令：`npx wrangler deploy`
- 根目录：`/`
- 静态资源目录：`wrangler.jsonc` 中的 `assets.directory: "./public"`

必须保留仓库根目录的 `wrangler.jsonc`。缺少配置时，Wrangler 自动检测可能把仓库根目录当成静态资源目录扫描并触及 25 MiB 单文件限制。

### 边缘缓存与跳转规则

- `src/static/_headers`：以 `/*` 规则覆盖 `/`、无后缀 Clean URL（如 `/gvg`、`/pve`、`/combos`、`/singer`）及 `/*.html` 页面（`Cache-Control: public, max-age=0, must-revalidate`，保证更新及时且保留 bfcache）；`/static/*`、`/assets/*` 与 `/assets/fonts/*` 先通过 `! Cache-Control` 清除继承头后再分别设置 `max-age=31536000, immutable`（哈希静态包与自托管字体）或 `max-age=86400, must-revalidate`（其余媒体资源，附 `Cross-Origin-Resource-Policy: same-site`）；全站附带 `nosniff`、`X-Frame-Options: DENY`、严格 `Content-Security-Policy`（`script-src 'self'`，无内联脚本）、`Referrer-Policy` 与 `Permissions-Policy`。
- `src/static/_redirects`：`/archive` → `/singer`、`/archive.html` → `/singer.html`（301 重定向）。`/calculator`（`calculator.html`）与 `/mechanics`（`mechanics.html`）均为现役独立页面。
- 兼容静态页：`videos.html`（→ `index.html#channels`）、`about.html`（→ `index.html#contact`）、`guides.html`（→ `index.html#guide-hub`）以静态 HTML 跳转页保留，同时提供可见兜底链接。

## 推送后上线验收清单

1. GitHub 提交的 `Workers Builds: aio-v3` 检查通过，Cloudflare 日志中 `node scripts/build-public.mjs` 与 `npx wrangler deploy` 均成功。
2. 正式站首页（`/`）正常显示精选实战攻略与双阶段对照、四翼风琴帘墙（`GVG` / `PVE` / `一键连招` / `计算器`）、热门连招直抄、双生速览、原版黑白手绘头像铭牌（无反色）、微信号 `Zephyrus1122` 一键复制以及 `Ctrl K` 静态全站搜索。
3. `/gvg`、`/pve`、`/combos`、`/calculator`、`/mechanics`、`/singer` 全部核心页面均可访问（含 7 篇魔女 GVG 攻略），手机宽度（390px）下导航抽屉正常展开且无横向溢出。
4. `/combos` 页面默认直接展开 4 条途径共 18 套连招方案（魔女 6 套 / 观众 5 套 / 占卜家 2 套 / 歌颂者 5 套原样 `[[...]]` 连招码），支持分类筛选、实时检索与 `#combo-*` 锚点高亮定位，点击复制正常提示；原有 6 篇歌颂者留档攻略（34 处锚点，如 `/guide-singer-sequence7-gvg-10-12.html`）仍可直接打开且配图灯箱正常。
5. 确认响应头包含 `_headers` 缓存与安全策略。

## 备选部署方式：Cloudflare Pages

### Direct Upload（手动回退）

在 Cloudflare Dashboard 的 **Workers & Pages** 中选择 **Get started → Drag and drop your files**，直接拖入整个 `public/` 目录部署。详见 [Cloudflare Direct Upload 文档](https://developers.cloudflare.com/pages/get-started/direct-upload/)。

### Pages Git 自动部署（另建项目时）

- Production branch：`master`
- Build command：`node scripts/build-public.mjs`
- Build output directory：`public`
- Root directory：留空（仓库根目录）

参考 [Cloudflare Pages 构建配置](https://developers.cloudflare.com/pages/configuration/build-configuration/) 与 [Headers 文档](https://developers.cloudflare.com/pages/configuration/headers/)。
