# 老洛MMO攻略站

面向《诡秘之主》手游玩家的个人实战攻略静态站，以 **「实战攻略 + 一键连招码 + S2 属性计算器」** 为核心主角，围绕 **S2「渎神者」魔女（刺客途径）** 构建 **首页**、**GVG**、**PVE**、**一键连招码**、**S2 属性计算器** 五大主栏，配独立 **技能与机制速查（`mechanics.html`）** 收纳背景与全量机制百科，支持全站零依赖静态秒搜（`Ctrl K`），并在 **歌颂者** 暖金典藏馆无损保留原有 6 篇图文攻略（含 34 处历史锚点）与 5 条原样连招码。

采用零第三方运行依赖的原生 Node.js 20+ 静态站生成架构（SSG）：无需 `npm install`，无后端与数据库，0 境外第三方请求，Strict CSP（零内联脚本/样式/事件），构建产物输出至 `public/` 并托管于 Cloudflare Workers Static Assets。

## 快速开始

```powershell
npm run check
npm test
npm run build
npm run dev
```

访问 <http://127.0.0.1:4173/>（可通过环境变量 `PORT` 或参数 `node scripts/dev.mjs --host 127.0.0.1 --port 4173 --build` 调整，缺少 `public/index.html` 时会自动构建；也可直接用浏览器打开 `public/index.html` 本地离线验收）。构建与预览均只需 Node.js 20+。

## 1 步新增内容

新增魔女 GVG / PVE 攻略或一键连招码不再需要手动编辑 HTML、索引或发布清单：

```powershell
# 新建一篇魔女 GVG 或 PVE 图文攻略（带 Frontmatter v2 与战典语义块脚手架）
npm run new -- guide --section gvg --slug demoness-s2-gvg --title "魔女 S2 GVG 实测攻略" --playstyle "双流派" --patch "S2 第1周" --calc-mode pvp-offense --calc-pathway demoness --calc-target balanced

# 新增一条一键连招码（默认写入 content/demoness/combos.json，支持 --pathway demoness|spectator|seer）
npm run new -- combo --branch demoness-gvg --id demoness-gvg-main --title "魔女 GVG 连招码" --tags "GVG,远程灾厄" --code "[[...]]" --guide-id "demoness-s2-gvg"
```

详细 Frontmatter v2 字段、7 类战典 `:::` 语义块写法、2K 破框配图规范与连招 JSON 格式见 [内容录入指南](docs/content-authoring.md)。

## 最新更新

### 2026-12-28（新增 S2 72 装等 PVP 烙印全职过渡与救赎圣典·上卷 PVE 配装两篇全途径指南及 4 张信息图）

- **新增《80 黑羽千万别拆 70 披风！S2 72 装等 PVP 烙印全职过渡与毕业指南》（`guide-s2-pvp-72-imprints.html`）**：梳理 12/28 已开放普通 72 套装部位（锐意之胸针 / 主教的意志帽 / 掠命之战靴）与 12 件 72 PVP 烙印、神话升阶顺序（篡改者礼装 `绑定苏勒×100,000` 升 72，70 冒名者白字持平继续戴）、80 羽全定位优先 `1×72 + 2×70` 别拆 70 陵寝·错、100 羽过渡（有红胸 `+30.95%` 攻 / `+15.13%` 防）与 120 / 160 羽全职配装（无红胸 160 羽四烙 `72 深埋之秘(普)` 净涨 `+1.24%–+1.30%`，坦奶暂借 70 血玫瑰之拥 + 70 血痕之羽戒 `+24.23%` EHP；70/72 换错分解 100% 返黑羽），配套 2 张 WebP 信息图（`assets/demoness/s2-pvp-72-{80feathers-reversal,120feathers-roles}.webp`）。
- **新增《70 玫瑰/午夜/果篮先别拆！救赎圣典·上卷 72 装等 PVE 配装与过渡指南》（`guide-s2-pve-72-redemption-upper.html`）**：给出必留 7 件装备清单（有红胸留 6 件、无红胸全留）、新生之鸦羽 `绑定苏勒×100,000` 升 72、上卷 6 件 72 PVE 烙印挑法（指环长嚎哀鸣·错误、帽子时间的诡计普通、鞋靴有红胸输出拿饥饿的步履·错误 / 无红胸与纯奶换普通版），以及有红胸 3 上卷（`+31.62%` 攻 / `+6.71%` 奶，仅作 PVE，非 PVP）、缺帽 2 件过渡（`+31.56%`）与无红胸 4 烙印对比（70 野餐果篮 `+26.23%` 略压 70 诅咒和吻 `+26.13%`），配套 2 张 WebP 信息图（`assets/demoness/s2-pve-72-{upper-imprints,day12-builds}.webp`）。

### 2026-12-27（新增歌颂者 S2 序列 7 GVG 双流派指南、回收 CSS/JS 预算余量并支持 `singer-s2` 目录）

- **新增《歌颂者 S2 序列 7 GVG 双流派指南｜圣裁玻璃大炮击杀与颂歌纯肉烧尸辅助》（`guide-singer-s2-gvg-seq7.html`）**：整理序列 7「太阳神官」GVG 双成熟路线——圣裁纯玻璃大炮只打击杀（不带逐日，`无暗之枪 + 圣光净化 + 飓风斧 + 净化之斩`，公证书 50 层 + 荣耀之证皇冠 + 深红月冕，用皇冠 4s 霸体包满烈阳之魂 4s 无敌，穿刺 `2,800–3,500` / 暴击 `3,500–4,600`）与颂歌纯肉烧尸辅助（`圣焰焚净 + 神圣盔甲 + 太阳誓约 + 惩戒`，空放圣焰焚净照样回 `+5` 能，幸运草 + 正义钱包 + 深红月冕持续坦度 `1.26×–1.43×` 稳压皇冠，稳保 `70m` 同小队光环），配套 3 张 WebP 速查图（`assets/demoness/singer-s2-gvg-{kill-blueprint,panel-loadout,support-blueprint}.webp`）。
- **预算回收与结构增强**：精简 `00-fonts.css` 中 9 条零命中 `@font-face` 分片声明并压缩 `src/js/search/` 源码以回收 `core.css` / `search.js` 预算余量；新增可选非归档途径目录 `content/singer-s2/{gvg,pve}/` 加载支持；`repository.test.mjs` 首页焦点断言改为按发布时间动态推导。

### 2026-12-26（新增魔女 12/26 GVG / PVE 全配装姐妹篇与 S2 GVG 人脉秘偶技能/PVP 烙印排行及 9 张信息图）

- **新增《魔女 12/26 GVG 全配装指南｜四档神话、三槽封印物与属性参考》（`guide-demoness-s2-gvg-12-26-builds.html`）**：按 12/26 现行 70 级梳理四档神话 + 3 件 PVP 烙印搭法（全神话配时间·错 + 普通窃运者 + 陵寝·错 `+25.72%` 攻 / `+7.98%` 防，缺红胸凑契约 10 达 `+21.78%`，分解 100% 返材）、三槽封印（幸运草/公证书 + 正义钱包 + 深红月冕）、攻防属性线（穿刺 `≥3,500` / 破防 `≥4,500` / 破甲 `1,388–1,800`）与序列 7 技能秘偶，配套 3 张 WebP 速查图（`assets/demoness/demoness-s2-gvg-1226-{gear-matrix,seals-fool,stats-loadout}.webp`）。
- **新增《魔女 12/26 PVE 全配装指南｜四档神话、三槽封印物与错乱童话阈值》（`guide-demoness-s2-pve-12-26.html`）**：按 `3/3 灵与知回响 + 70 级 3 独特（野餐果篮 / 诅咒和吻 / 真爱降临）` 整理全档位配装（全神话 `+26.67%`、暂缺孤鸦换蝴蝶胸针 `+23.17%`、缺鸦羽 `+19.84%`）、三槽封印（蠕动的饥饿/公证书 + 荣耀之证 + 深红月冕）、错乱童话木桩阈值（**仅作 PVE，非 PVP**，破防 `5,100–5,450` 收手转技强/穿刺/暴击，破甲过 `500` 即可）及常规/破防溢出两套 4 只秘偶上阵，配套 3 张 WebP 速查图（`assets/demoness/demoness-s2-pve-1226-{gear-matrix,seals,stats-puppets}.webp`）。
- **新增《S2 GVG 人脉秘偶技能与 PVP 烙印三件套排行》（`guide-s2-gvg-skills-imprints.html`）**：全途径通用 GVG 双地图三场景人脉（满星首选死亡烙印）与秘偶主动（高密大团高阶齿轮风暴或记录·惩戒、大地图长跑图带记录·惩戒、纯站桩丑戏谢幕）选型，拆解齿轮风暴 1–6 阶质变与仅主目标首击单控机制，并对比 12 件 S2 PVP 烙印单件净收益与双版本纯输出三件套（常规契约 10 `+5.53%`，篡改者礼装解锁双错误合计 `+9.12%` 攻 / `+5.74%` 防 EHP，护符仍锁普通窃运者），配套 3 张 WebP 信息图（`assets/demoness/s2-{gvg-skills-matrix,gvg-gearstorm-audit,pvp-imprint-builds}.webp`）；同步将 `static/search-index.<hash>.json` 预算上调至 `48 KB raw / 15 KB gz`。

### 2026-12-25（新增全途径秘偶上阵属性排行攻略与 3 张信息图）

- **新增《S2 全途径秘偶上阵属性排行｜新增词条洗牌 · PVE / GVG / PVP 主力与满级金卡》（`guide-s2-secret-partner-ranking.html`）**：基于 S2 现行实战公式核算满级满阶段秘偶纯面板收益（含新赛季新增阶段属性词条），给出 PVE / GVG / PVP 前 4 主力、替补与平民满级金卡推荐，配套 3 张 WebP 信息图（`assets/demoness/s2-secret-partner-{scale,pve-gvg,pvp}.webp`）。

### 2026-12-24（12/23 魔女技改实装数值同步、12/24 6v6 近战补测、S2 计算器全面升级与更新 5 套魔女远程连招码）

- **新增《魔女 12/24 实测｜6v6 近战搭配、幸运草 vs 公证书与镜子替身》（`guide-demoness-s2-gvg-12-24-melee.html`）**：补测 6v6 近战无黑焰全手操（秘偶优先齿轮风暴，无则换记录·窥秘破盾）、幸运草对比公证书（2 分钟短轴 `+11.87%` vs 30 分钟 GVG 死亡不掉层 `+15.57%`）、镜子替身 `2.5s / 3.0s` 免破隐细节与新版计算器 4 步上手。

- **12/23 魔女技改客户端实装数值全量同步**：将 `mechanics.html`、`gvg.html`、`pve.html`、`combos.html` 及 `llms-full.txt` 统一由预告升级为「12/23【刺客】技改已实装」（保留 `#upcoming-patch` 锚点），全量覆写痛苦鞭挞固定 `456.3% / 547.5%`、远程「镜像袭杀」释放双晕与蚀骨之丝 `150%`、蛊惑弹射 6 人联动疫病/黑焰、疾病对怪「瘟疫肆虐」`+55%` 以及镜子替身 `2.5s / 3.0s` 免破隐等实装数值。
- **S2 属性计算器一屏体检与决策升级**：全词条 `+1%` 升级为默认置顶的 3–4 列「紧凑矩阵」（同格展示单条收益、Top 3 标注、点击联动 PK 与一键「复制速查」，保留「单条物质 / 详细表格」三视图与全视图 PVP 跨三档漂移）；首屏新增「一句话体检结论」+ 4 根达标进度条，工具栏新增「复制体检摘要」；PK 区新增「单件多词条换装」与「热门封印物一键试穿」（幸运草/公证书/深红月冕/正义钱包/黄昏面具，支持 48–70 角色等级与 3/2/1 级品阶切换，不改已存面板）。
- **观众治疗模式与交互打磨**：修复目标反推跨单位混排（改为整数按单条条数 / 百分比分组速览矩阵），新增治疗单件 PK 与轻量化快照 A/B 对比，优化「从进攻面板带入」直填过滤与技能等级保留；双滑块补配对数字框、补齐 ARIA / 键盘导航、`390px` 触控热区与 `<noscript>` 治疗参考。
- **状态安全与导入健壮性**：修复分享预览「存成我的面板」覆写方案库问题（改为合并当前模式并保留方案库/快照/其他模式，支持「另存为方案库」「导入为对手」与退出清理撤销栈）；修复 A/B「恢复换前属性」还原途径、对手神性纳入快照目标检测、归因展开/收起全部、超限回写 DOM、同页 `hashchange` 预览、路由 Query 自动清理与全操作撤销；文本粘贴支持裸写 `70(41)级` 与 12+ 高频简称（`技强/物防/魔防/暴抗/血量` 等）及 `受到的治疗增幅` 拦截，修复直填治疗 `importMeta`、OCR 负百分比校验与漏小数点警告、切 Tab 保留手改与多图容错。
- **S2 属性计算器公式修复**：PVP `伤害加深 / 伤害减免` 合并同括号计算、对齐 PVP 基准系数与保底伤害、实装 12/23 物/魔增伤减免 **5% 保底**、默认防御方神性回退更新为 `41`；观众「治疗」非凡物质「途径专攻（+401）」按物理（4/7，`+229.1`）与魔法（3/7，`+171.9`）折均拆分展示。
- **攻略与机制核验勘误**：修正 `mechanics.json` 近/远程黑焰范围（近战 8m 180° 扇形、远程 5m 半径圆）、补注「灼心」同步延长减疗 `+1 秒`、结案「镜子替身弱隐不触发残影迷踪」并标明现行数据对应 12/23 技改前基线；补充 72 位云端短码与官方远程预设避坑提示、观众 66/高分 12「移动到范围内施法」原稿与分享码备注差异标注，以及 12/20、12/23 攻略中 S2 封印物固定属性随角色等级成长说明。
- 更新 `content/demoness/combos.json` 中 5 套 12/24 魔女远程「灾厄」一键连招码（均署名【暴鲤龙】方案）：原地更新 `demoness-gvg-ranged-manual-whip`（GVG 刷伤）、`demoness-pve-ranged-chouzhu`（PVE 小丑放逐）、`demoness-pve-ranged-furen-shulin`（PVE 夫人树林），新增 `demoness-gvg-ranged-kills`（GVG 人头）与 `demoness-pvp-ranged`（PVP 远程），保留原有近战 PVE 方案；`combos.html` 魔女区补充 `PVP` 筛选，全站连招增至 **4 条途径共 18 套方案**。

### 2026-12-23（合并发布 12/23 全实测总篇、S2 计算器四项升级、更新 3 套魔女远程一键连招码）

- **新增《魔女 12/23 实装全实测｜高原、6v6 双流派与幸运草》（`guide-demoness-s2-gvg-12-23-live.html`）**：整合满编高原战（人伤前 10 魔女占 6 席、第 2 名 `2,489 万`、`85 击败 / 2,545 战功`「全场最佳」，客观注明部分赛区窥秘人仍可登顶）、3 场血色亲王战场（`168.9 万 – 252.0 万`）、5 局神座之争 6v6 真实属性双流派（累计承伤 `343.8 万` 全 `0 消散`，远程稳伤 / 近战无黑焰配阿蒙 `窃取` 强控抓奶）、走 A 不断 11 项设置、优化版 9 步宏（`总是从头开始` 且蛊惑与黑焰已优化不互等）、幸运草实测 `+16%` 与 `正义钱包 + 深红月冕` 双减伤及移速避坑、PVP 属性参考和 240 秒 PVE 木桩（`51,198/秒` 与 `48,807/秒`），共配 **14 张实机 WebP 配图**；`combos.json` 同步将 GVG 远程连招说明更新为「勾选总是从头开始」。
- **S2 属性计算器四项功能升级**：新增 **观众 · 治疗换算模式**（`calculator.html?mode=heal&pathway=spectator&from=combos`，支持进攻属性换算/直填治疗增强双口径、6 项治疗技能与目标反推，`combos.html` 观众区已直链联动）；**PVP 基准升级至 70(41) 级**并支持 `0–150` 级对手神性动态缩放三档预设与漂移表；新增 **单条非凡物质词条横评**（`50% / 75% / 87.5% / 100%` 档位）与压制/抵抗/破甲/终伤非普通词条标注；OCR 导入升级 **双屏截图合并与冲突保护**（同值自动合并，冲突项取消勾选置顶供点选，拦截 `受到治疗增幅` 误填）。
- 更新 `content/demoness/combos.json` 中 3 套魔女远程「灾厄」一键连招码（均署名【暴鲤龙】方案）：替换 `demoness-gvg-ranged-manual-whip`（GVG 远程 `PVP-远手动鞭`），并新增 `demoness-pve-ranged-chouzhu`（PVE 远程·丑逐）与 `demoness-pve-ranged-furen-shulin`（PVE 远程·夫人树林），保留原有 `demoness-pve-melee`；全站连招增至 **4 条途径共 16 套方案**。

### 2026-12-22（新增 12/23 技改 GVG 解读篇与 PVE 近战连招码、补充调整预告提示条）

- 新增 **占卜家途径一键连招码栏目**（`content/seer/combos.json` → `combos.html#seer-combos`）：收录【奏鸣丶】2 套 PVE 原样导入码，局部星云紫配色零改动 `core.css`，全站连招增至 4 条途径共 14 套方案；同步支持 `npm run new -- combo --pathway seer`。

- 更新 `content/demoness/combos.json` 中的魔女 GVG 远程连招码 `demoness-gvg-ranged-manual-whip`（【暴鲤龙】方案：人脉技能、秘偶技能、镜像绞杀、蛛丝等），全站首页、`combos.html`、相关攻略及搜索索引自动同步。

- 新增 `content/demoness/gvg/demoness-s2-gvg-patch-12-23.md`（生成 `guide-demoness-s2-gvg-patch-12-23.html`，自动置顶于 `gvg.html` 与首页精选战报）及 3 张去隐私区双层水印 WebP 实机证据图（`assets/demoness/demoness-gvg-1223-*.webp`）：实锤【末日印记】可由 `蛛丝 + 镜像绞杀` 双源 `+5 秒` 叠至 18 秒永续、明确停高频切人挂 1 层疫病与黑焰不空放原则、沿用 `PVP-远手动鞭` 并同步修正 `demoness-s2-gvg-12-20.md` 预告提示与 `mechanics.json` 的 `末日印记` 说明。

- 在 `content/demoness/combos.json` 新增 `demoness-pve-melee`（【暴鲤龙】魔女 PVE 近战「杀机」方案，直达 `combos.html#combo-demoness-pve-melee`），并让 `pve.html` 观察台直链 `combos.html#branch-demoness-pve`；全站连招方案增至 12 套。

- 在 `content/demoness/mechanics.json` 维护单一数据源 `upcomingPatch`（官方 8 项调整预告，预计最晚 12 月 23 日前生效），并于 `mechanics.html#upcoming-patch`（默认折叠）、`gvg.html`、`pve.html`、`combos.html` 魔女区以及 3 篇现有魔女 GVG 攻略内补充非破坏性琥珀提示条，现行实装倍率与连招码均完整保留，待生效复测后同步更新。

### 2026-12-21（新增观众途径一键连招码栏目、近战「杀机」鞭挞霸体流 GVG 攻略与全库收口）

- 新增 **观众途径一键连招码栏目**（`content/spectator/combos.json` → `combos.html#spectator-combos`）：收录「萧逸（诡秘之主）· 抖音 `68028403265`（<https://v.douyin.com/N8-XyPcy0PI/>）」11.00 方案全部 **5 套实战场景、11 组原样导入码**（6 组安全纯连招码按密偶变体直接堆叠一键复制；5 组全套分享码以琥珀 `<details>` 折叠预警防止误覆盖天赋与非凡物质，仅无纯码的 33 进阶版默认展开），配吸顶途径跳转条、紧凑可折叠「导前必看」战斗设置与队伍栏 `X` 解锁指南，局部星界湛蓝配色零改动 `core.css`/`core.js`；搜索索引仅收录安全纯连招码，避免快捷弹窗绕过覆盖预警。
- 新增 `content/demoness/gvg/demoness-s2-melee-whip-gvg.md`（老洛第一人称实测口吻，`order: 2`）及 8 张 2K 去字幕、去聊天/账号 ID 并叠加双层水印的 `demoness-melee-whip-*.webp` 配图（合计 `985,732 B`）；`demoness-s2-melee-gvg.md` 顺延至 `order: 3`。
- 替换 `demoness-s2-gvg-12-20.md` 封面图为 `1280×720` WebP（`demoness-gvg-1220-cover.webp`，`111 KB`），并完成 Chrome DevTools P1–P3 修复（计算器与移动端 CLS 降至 `0.001` / `0`，消除初始强制重排，补齐表单 `id`/`name` 与 WCAG 2.5.3 标签一致，修正首屏 `srcset` 宽度），桌面与移动端 Lighthouse 均为 `100/100/100/100`。

### 2026-12-20（全站「曜石战殿 · Obsidian War-Codex」架构与视觉排版重构）

- **全站转向「攻略优先（收职业、强攻略）」与四大模式美学分治**：
  - **独立技能与机制速查页（`mechanics.html`）**：将原首页过重的 16:9 官方主视觉、双实机视频剧场、完整序列 IX→VII 天赋树、2×2 PvX 矩阵与 20 项技能倍率表整体迁移沉淀至独立参考页；首页 `index.html` 瘦身至 ~55 KB（较重构前减半），聚焦 `100svh` 电影首屏 → Act II 精选战报双阶段对阵 + `100vw` 四翼风琴帘墙（`GVG` / `PVE` / `一键连招` / `计算器`）→ Act III 战术军械舱（热门连招原位秒抄 + 计算器四大模式入口）→ Act IV ~1 屏双生镜廊速览（保留 `#sequence-grimoire` / `#pvx-matrix` / `#skill-ledger` 兼容锚点）→ Act V 歌颂者暖金典藏入口。
  - **严格美学分治（AAA Mode Isolation）**：全屏电影 Canvas 粒子与光标环仅驻留于首页与 `mechanics.html`；`calculator.html` 与全部 `guide-*.html` 物理剔除 `<canvas data-hero-atmosphere>`、`.cursor-halo` 及干扰性动效，保持纯粹工具仪控与战典阅读体验。
- **Markdown v2 战典编排引擎与「攻略 ↔ 连招码 ↔ 计算器」双向联动**：
  - 扩展 Frontmatter v2（`verdict`、`highlights`、`playstyle`、`patch`、`difficulty`、`heroImage`、`tocDepth`、`stageCompare`、`calcPreset`）与 7 类 `:::` 战典语义块（`verdict`/`tip`/`warn`/`pending`、`stage-compare`、`chain`、`loadout`、`combo`、`calc-link`），支持 2K 实机图自动破框（`.article-figure--breakout` / `.figure-grid--multi`）与连续 `图 01` 编号、按列数路由的响应式表格（2–4 列卡片堆叠，≥5 列横向滚动）以及单页面唯一规范连招 ID 自动去重。
  - 升级 2 篇魔女 GVG 标杆攻略（`demoness-s2-gvg-12-20.md`、`demoness-s2-melee-gvg.md`）全量启用 Frontmatter v2、30 秒作战结论指挥台、双阶段对阵卡、正文原位一键抄码与计算器 `?mode=&pathway=&target=&from=` 视图深链（严格只切换观察视角，永不覆盖用户 `localStorage` 面板数值）。
- **零依赖模块化工程重构与静态秒搜 / SEO**：
  - **静态全站秒搜与 SEO**：构建期自动生成指纹化 `static/search-index.<hash>.json`（覆盖攻略、连招、技能、副本四类 38 项，逐字节保留歌颂者原样连招码）与懒加载 `static/search.<hash>.js`（支持 `Ctrl K` 唤起、NFKC 中文多词加权匹配与弹窗内一键直抄），同步生成 `public/sitemap.xml`、OpenGraph 与安全转义 JSON-LD。
  - **前端 JS / CSS 全面拆包**：将原单体 `site.js`、`calculator/{engine,importer,ui}.js` 与 `styles/` 拆分为 ESM 源码模块与构建期零依赖按页打包：8 层 `@layer` 核心样式 `static/core.<hash>.css` + 6 份按页 CSS；核心运行时 `static/core.<hash>.js` + 4 份按页隔离 JS + 懒加载 `static/search.<hash>.js`、`static/calc-importer.<hash>.js`、`static/calc-ocr-ref.<hash>.js`（计算器首屏脚本由 340 KB 降至 278 KB raw / 69 KB gz）。
  - **构建管道与门禁升级**：拆解 `scripts/lib/` 为 11 个单一职责模块（含 `js-bundler.mjs`、`css-bundler.mjs`、`search-seo.mjs`、`validators.mjs`、`build.mjs`），8 套共 68 项单元测试全面覆盖 34 处歌颂者锚点、5 条原样连招码、Strict CSP、零境外请求、懒加载隔离、包体预算红线与 AAA 隔离门禁。

### 2026-12-20（S2 魔女 GVG 远近天赋实测攻略与首个连招码上线）

- 新增 `content/demoness/gvg/demoness-s2-gvg-12-20.md`（附 8 张 2K 去字幕实机配图）与首个魔女一键连招码 `PVP-远手动鞭`（【暴鲤龙】方案），梳理第 3 周前纯远程「灾厄」过渡与第 3 周【血之花】开放后「远程技能 + 近战杀机天赋」混搭打法。

### 2026-12-17

- 上线魔女双流派 × 对人/对怪机制体系（`content/demoness/mechanics.json`）与首篇魔女近战「杀机」GVG 攻略（`demoness-s2-melee-gvg.md`），补齐图片真实宽高自动解析、CSS 安全压缩与边缘 `_headers` Strict CSP。

完整记录见 [更新记录](docs/releases/release-notes.md)。

## 维护入口

| 任务 | 位置 / 命令 |
| --- | --- |
| 新增或编辑魔女 GVG / PVE 攻略 | `content/demoness/gvg/*.md`、`content/demoness/pve/*.md`（或 `npm run new -- guide`） |
| 新增或编辑一键连招码（魔女 / 观众 / 占卜家） | `content/{demoness,spectator,seer}/combos.json`（或 `npm run new -- combo`） |
| 修改魔女双流派机制与技能倍率 | `content/demoness/mechanics.json` |
| 修改栏目介绍、双流派对照与机制要点 | `content/demoness/{gvg,pve}/_section.json` |
| 修改 S2 属性计算器副本与职业数据 | `content/calculator/s2-data.json` |
| 修改创作者资料、微信号、抖音/B站主页 | `content/site.json` |
| 查看或维护歌颂者历史攻略与连招码 | `content/archive/singer/`（保留全部 6 篇 URL、34 锚点与 5 条原样连招码） |
| 修改页面模板、8 层 CSS 与模块化前端脚本 | `src/templates/`、`src/styles/{core,pages}/`、`src/js/{core,search,effects,pages,calculator}/` |
| 记录用户可见更新 | `docs/releases/release-notes.md` 与本页最新更新 |

完整架构与校验边界见 [仓库维护指南](docs/maintenance.md)。

## 目录职责

```text
content/                       全站内容源（唯一事实来源）
  site.json                    创作者资料、siteUrl、魔女 S2 概览、平台链接与页脚文案
  calculator/s2-data.json      S2 属性计算器 8 副本、7 途径与 PVP 攻防预设参数
  demoness/                    魔女 GVG/PVE 栏目配置、双流派机制 JSON（mechanics.json）、攻略 Markdown 与连招 JSON
  spectator/combos.json        观众一键连招方案（5 套场景、11 组导入码）
  seer/combos.json             占卜家一键连招方案（2 套 PVE 方案）
  singer-s2/                   可选非归档 S2 歌颂者新攻略目录（gvg/、pve/，与历史归档物理隔离）
  archive/singer/              歌颂者 6 篇历史攻略 Markdown（34 锚点）与 5 条原样连招 JSON
src/                           前端源码（曜石战殿 · Obsidian War-Codex）
  templates/                   escape / icons（紧凑内联单色 SVG）/ layout / pages.mjs
    partials/                  channels / cinema-plate / combo-card / creator-sigil / guide-ledger / pathway-mechanics
    pages/                     home / mechanics / combat-section / combos / calculator / singer-archive / article / compat
  styles/                      8 层 @layer 模块化样式源码（零 :root 跨层污染）
    core/                      00-fonts ~ 06-components（打包为 static/core.<hash>.css）
    pages/                     home / sections / article / mechanics / calculator / compat（按页分包）
  js/                          零第三方依赖 ESM 源码（构建期零依赖编译为按页隔离 Classic IIFE）
    core/                      dom / header / copy / lightbox / filters / search-launcher / index.entry
    search/                    matcher / index.entry（点击/Ctrl+K 时按需懒加载）
    effects/                   atmosphere / cinema-motion / curtain / media / mouse-parallax / scroll-sheen / tabs
    pages/                     home / sections / article / mechanics 各自独立页面入口
    calculator/                engine/ + state/（含 preset-query 深链）+ ui/ + importer/（懒加载 OCR）+ ocr-ref.js
  static/                      _headers（Strict CSP + 缓存策略）、_redirects、robots.txt
assets/                        黑白手绘头像、魔女官方与实机素材（assets/demoness/）、歌颂者配图与自托管思源宋体分片
scripts/                       零依赖构建、校验、测试、本地预览与内容脚手架
  build-public.{mjs,ps1}       静态站发布包构建脚本（含 Windows PowerShell 封装）
  check.mjs / dev.mjs          只读全库校验入口 / 零依赖本地静态预览服务器
  new-content.mjs              Frontmatter v2 攻略与连招 JSON 脚手架
  lib/                         config / image-dimensions / markdown / content / css-bundler / js-bundler / bundler / search-seo / validators / build / repository
  tests/                       8 套单元测试（markdown / repository / calculator / importer / js-bundler / search-seo / calc-preset / frontend）
  tools/build-ocr-ref.mjs      本地 OCR 字模库生成工具（复用 calculator/importer/ocr-core.mjs）
wrangler.jsonc                 Workers 部署配置（name: aio-v3，assets.directory: ./public）
docs/                          内容录入指南、维护指南与更新记录
public/                        自动生成的发布包（含 sitemap.xml、llms.txt、llms-full.txt、feed.xml 与指纹化 static/*），不进入 Git
local-source/                  本机原始文档与未压缩底稿，不进入 Git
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
