# 更新记录

### 2026-12-25

- **新增《S2 全途径秘偶上阵属性排行｜新增词条洗牌 · PVE / GVG / PVP 主力与满级金卡》（`guide-s2-secret-partner-ranking.html`）**：
  - 按 S2 现行实战公式核算满级满阶段秘偶纯面板收益（含新赛季新增阶段属性词条），对比上阵（100%）与收集（35%）的 65% 净差值，给出 PVE / GVG / PVP 前 4 主力、替补与平民满级金卡推荐，配套 3 张 `1600×900` WebP 信息图（`assets/demoness/s2-secret-partner-{scale,pve-gvg,pvp}.webp`）。

### 2026-12-24

- **新增《魔女 12/24 实测｜6v6 近战搭配、幸运草 vs 公证书与镜子替身》（`guide-demoness-s2-gvg-12-24-melee.html`）**：
  - 补测 6v6 近战无黑焰全手操（秘偶带齿轮风暴补 1.2s 禁锢，无则换记录·窥秘破盾）、幸运草对比公证书（2 级、`BuffLv=50`：2 分钟短轴幸运草 `+11.87%` vs 30 分钟整场 GVG 公证书 `+15.57%` 且死亡不掉层）、镜子替身 `2.5s / 3.0s` 免破隐与 4 条细节，以及新版计算器 4 步上手。

- **12/23 魔女技改客户端实装数值全量同步（`mechanics.html`、`gvg.html`、`pve.html`、`combos.html`）**：
  - 将技能与机制速查页、GVG / PVE 专区机制对照、连招页横幅及 `llms-full.txt` 统一由「调整预告」升级为「12/23【刺客】技改已实装」口径（保留 `#upcoming-patch` 兼容锚点），并更新 12/20 历史过渡篇提示框导流至 12/23 实装总篇与机制页。
  - 按客户端实装全量同步双流派机制与技能倍率：痛苦鞭挞移除减益分档（基础 `456.3%` / 隔空侵袭 `547.5%`）、远程镜像绞杀更名「镜像袭杀」（释放即对至多 2 名玩家去霸体眩晕，蚀骨之丝增伤至 `150%`）、蛊惑弹射至多 6 人联动疫病与黑焰、疾病新增对怪常驻被动「瘟疫肆虐」（`+55%`）、镜子替身初始免破隐上调至 `2.5 秒`（行踪难觅 `3.0 秒`），并清理已结案待测项。
- **S2 属性计算器一屏体检与决策升级（`calculator.html`）**：
  - 全词条 `+1%` 升级为默认置顶的 3–4 列「紧凑矩阵」（同格展示当前档位单条收益、Top 3 `★1~★3` 标注、点击格子自动带入下方 PK 并平滑聚焦、一键「复制速查」），保留「单条物质 / 详细表格」三视图切换，修复 `破甲 / 终伤增强 / 终伤抵挡` 非普通词条标注，并让 PVP 跨三档对手收益漂移表在全部三视图下均可见。
  - 首屏新增「一句话体检结论」（自动提炼单条最赚 Top 2 与关键溢出/盲区提示）+ 4 根紧凑达标进度条（进攻：`破防 / 穿刺 / 暴击 / 技强`；防御：`防御 / 格挡 / 抗暴 / 技抵`），工具栏新增「复制体检摘要」（一键生成微信群友好短文案并附带分享链接）。
  - PK 区新增「单件换装（左右各 1–3 条词条）」与「热门封印物一键试穿」（内置 `幸运草 / 公证书 / 深红月冕 / 正义钱包 / 黄昏面具`，支持 `48–70` 角色等级与 `3/2/1 级` 品阶切换，绝不改动已存面板）。
- **观众治疗模式与交互打磨（`calculator.html`）**：
  - 修复目标反推跨单位混排问题（改为整数/主属性按折合单条物质条数排序、百分比仅 `%` 内部排序的双分组紧凑矩阵），新增「治疗单件词条对比 PK」与轻量化「换装快照对比（治疗 A/B）」，优化「从我的进攻面板带入」（直填模式仅带入攻击力、换算模式默认保留当前治疗技能等级并提示差异）。
  - 双滑块配对精确数字输入框，补齐全部子切换与分档柱状按钮的 ARIA / 键盘导航、`390px` 移动端触控热区（`36–44px`）及 `<noscript>` 观众治疗参考说明；坦度 KPI 补注单次均伤估算口径（不含护盾/持续伤害/过量）。
- **状态安全与导入健壮性（`calculator.html`）**：
  - 修复分享预览「存成我的面板」覆写老用户方案库的问题（改为基于原存档合并当前模式并保留方案库、换装快照与其余模式数据），预览横幅补齐「覆盖当前模式」「另存为方案库」「导入为 PVP 对手」「退出」清晰分支，退出时彻底清理撤销栈与抽屉状态。
  - 修复 A/B 换装「恢复换前属性」同步还原 `myPathway`、对手神性变动纳入快照目标检测、归因列表支持「展开全部 / 收起全部」与 `summary` 内联 `换前 → 换后`、输入框超限 `blur/change` 回写 DOM、同页 `hashchange` 进入分享预览、路由过期 Query 自动清理与全操作撤销栈（含对手导入 `carryKeys` 沿用提醒）。
  - 文本粘贴解析支持裸写 `70(41)级`（对齐自家示例）与 12+ 高频玩家简称（`技强 / 物防 / 魔防 / 物穿 / 魔穿 / 物爆 / 魔爆 / 暴抗 / 全增伤 / 全减伤 / 血量` 等）及 `受到的治疗增幅` 防误填拦截；修复直填治疗 `importMeta`、OCR 负百分比校验与无小数点高值疑似漏点预警、切 Tab/物魔保留手改状态与多图部分失败容错。
- **S2 属性计算器公式与数据修复（`calculator.html`）**：
  - PVP `伤害加深` 与 `伤害减免` 合并至同一括号计算（不再拆成独立乘区，并调整减免上限与输入区间），同步更新 `compare.mjs`、`solver.mjs` 与过饱和提示文案。
  - 对齐 PVP 基准系数与保底伤害（去除保底伤害中多余的途径乘数，PVE 7 途径与 8 副本数值保持不变）。
  - 跟进 12/23 热更，为物理/魔法增伤减免对位添加 **5% 保底**下限（同步更新提示文案）；默认防御方神性回退值由 `37` 更新为 `41`。
  - 观众「治疗」模式下非凡物质「途径专攻（+401）」拆分为物理途径专攻（折均 4/7，`+229.1`）与魔法途径专攻（折均 3/7，`+171.9`）独立展示，避免高估单条词条收益。
- **攻略与机制核验勘误（`mechanics.html`、`combos.html`、12/20 与 12/23 GVG 攻略）**：
  - `content/demoness/mechanics.json`：修正黑焰·近范围为 **8m 半径 180° 扇形（4m 触发）**、黑焰·远为 **5m 半径圆**；补注「灼心」鞭挞命中除延长黑焰印记外还会同步延长减疗 **+1 秒**；结案「镜子替身弱效隐匿脱隐不触发残影迷踪 80% 远距减伤」；更新「痛苦共感」待测说明（三段鞭挞每段独立触发，具体范围/人数上限与倍率待核验），并标明现行数据对应 12/23 技改前客户端实装基线。
  - `content/demoness/combos.json` 与 `demoness-s2-gvg-12-23-live.md`：补注当前魔女/占卜/观众纯连招码为 72 位云端短码（不含离线节点明细，建议另存宏列表），并提示不建议直接套用游戏内置远程官方预设（会自动交 `V 镜子替身`、`蛊惑` 排在 `黑焰` 前、缺少 `腐蚀之爪` 与鞭挞二段判定且封印物不含 `幸运草`）。
  - `content/spectator/combos.json`：明确标注观众 66/高分 12 进阶版的「移动到范围内施法」文档原稿写「开」、全套分享码内嵌备注写「关」，建议按队伍站位实测选用。
  - `demoness-s2-gvg-12-20.md` 与 `demoness-s2-gvg-12-23-live.md`：补注 S2 封印物固定属性随角色等级成长（文中面板为 48–51 级阶段 2 级封印物，血之花/腐烂的流星为 3 级基准，满级 70 级后数值更高，如 2 级幸运草满 5 层可达 `+2,475 暴击 / +487.5 技强`）。

- **更新/新增 5 套魔女远程「灾厄」一键连招码（均署名【暴鲤龙】方案）**：
  - 原地更新 `demoness-gvg-ranged-manual-whip`（GVG 刷伤，`[[0H2U2B0000002OKbLB1LBl3J2DvF5J2AGeKD1oikri1UMJcR1LOa9w22XN4N22TVQ3000000]]`）、`demoness-pve-ranged-chouzhu`（PVE 小丑放逐，`[[193Ywm0000002OKbLB1LBl3J2DvEpF1k9YMH1oikri1UMJDf1LOa9w22XN4N22TVQ3000000]]`）与 `demoness-pve-ranged-furen-shulin`（PVE 夫人树林，`[[2caWuU0000002OKbLB1LBl3J2DvEYJ2AGeKD1oikri1UM3lj1LOa9w22XN4N22TVQ3000000]]`）。
  - 新增 `demoness-gvg-ranged-kills`（GVG 人头，`[[45aTBt0000002OKbLB1LBl3J2DvF5O1s6K051oikri1UMJgZ1LOa9w22XN4N22TVQ3000000]]`）与 `demoness-pvp-ranged`（PVP 远程，`[[2bJinW0000002OKbLB1LBl3J2DvEsx1T7cYP1oikri1UMJLv1LOa9w22XN4N22TVQ3000000]]`），并将 `demoness-gvg` 分支升级为「魔女 · GVG / PVP 连招码」。
  - 完整保留原有近战「杀机」PVE 方案（`demoness-pve-melee`），全站连招增至 **4 条途径共 18 套方案**（魔女 6 套）。
  - `combos.html` 魔女筛选栏补充 **`PVP`** 标签，并将 `combos.html` Raw 包体预算调整为 `100 KB`（gzip 仍严守 `18 KB`）。

### 2026-12-23

- **新增《魔女 12/23 实装全实测｜高原、6v6 双流派与幸运草》（`guide-demoness-s2-gvg-12-23-live.html`）**：
  - 将 12 月 23 日技改实装后的满编高原战、3 场血色亲王战场、5 局神座之争 6v6 双流派、调号与 PVE 木桩汇总合并为单篇总攻略（移除独立 `guide-demoness-s2-6v6-dual.html`，自动置顶于 `gvg.html` 与首页精选战报），完整保留 **14 张实机 WebP 配图**（9 张 `demoness-1223-live-*.webp` + 5 张 `demoness-6v6-*.webp`）：
    - 大团与多人战场：高原战人伤前 10 魔女占 6 席（第 1 名 `2,911 万`，第 2 名 `2,489 万` / `85 击败 / 2,545 战功`「全场最佳」，注明部分赛区窥秘人仍可登顶），3 场血色亲王战场 `168.9 万 / 176.7 万 / 252.0 万`（承伤最高 `188.6 万`）。
    - 6v6 真实属性双流派：5 局累计承伤 `343.8 万` 全 `0 消散`，对比远程「灾厄」（`5:0`、`52.5 万` 我方第 1、`匿形刺击 + 蛊惑` vs `记录·窥秘`）与纯近战「杀机」（无黑焰全手操、第 2 局 `25 次` 暗影突袭 / `8 次` 暗影冲击 / `46 次` 痛苦鞭挞 / `13 次` 镜像绞杀、第 4–5 局换阿蒙 `窃取` 第 5 局 `3 击败 / 31.1 万` MVP），拆解 `正义钱包 + 深红月冕` 双减伤与移速负面避坑。
    - 设置、宏轴、属性与 PVE：`设置 → 战斗 → 操作` 11 项「走 A 不断」设置、优化版 9 步宏（`总是从头开始`，蛊惑与黑焰已优化不再互等）、幸运草面板与对比（`+16%` vs 公证书 `+5.73%`）、PVP 属性参考（穿刺 `3500+` / 破防 `4500+` / 暴击基本无上限）及 240 秒 PVE 木桩（`记录·放逐` `51,198/秒` vs `黄金树灵` `48,807/秒`）。
  - 同步在 `content/demoness/combos.json` 将 `demoness-gvg-ranged-manual-whip` 的释放说明更新为「勾选『总是从头开始』」并关联至本总篇，在 `demoness-s2-gvg-patch-12-23.md` 首段添加直链跳转，合并更新 `scripts/tests/repository.test.mjs` 回归断言。

- **再次更新魔女 GVG 远程一键连招码（`demoness-gvg-ranged-manual-whip`，【暴鲤龙】方案）**：
  - 将 `demoness-gvg-ranged-manual-whip` 替换为最新导入码（`[[2shkS20000002OMVtL1WhXgw280Q321rXk1t1YplMu1mflBw1SDlED1r7F8b1eXwjk000000]]`，涵盖秘偶技能、人脉技能、痛苦鞭挞、镜像绞杀等），全站首页、`combos.html`、相关攻略及搜索索引同步更新。

- **S2 属性计算器四项核心升级（`calculator.html`）**：
  - **新增「观众 · 治疗」换算模式**（支持 `?mode=heal&pathway=spectator&from=combos` 只切视角不改写本地数值，并支持 `target=convert|direct` 与 `#v2=` 分享链接往返）：内置「进攻属性换算（选装/洗词条）」与「直填最终治疗增强（空想姿态）」双口径，自动取 `max(固定值公式, 百分比公式)` 并输出公式切换诊断、爆伤 150% 门槛提示、目标反推（整数项 `1` 点 / 百分比项 `0.01%`）、6 项观众核心治疗技能（含疗愈天赋 `+10%`）及「从我的进攻面板带入」快捷按钮；`combos.html` 观众区已直链跳转至治疗模式，工具栏同步提供「观众连招码 →」回链。
  - **PVP 基准升级至 70(41) 级与对手神性 `0–150` 动态缩放**：`pvpDefaultDivinity` / `pvpAnchorDivinity` 升级为 `41`（三档默认参考调整为 `6000 / 6500 / 7000` 防，保留既有预设 ID 以兼容全部历史深链）；工具栏新增「对手神性」输入框，可实时缩放三档内置对手与跨三档收益漂移表，支持一键重置与 `#v2=` 分享往返。
  - **新增「单条非凡物质词条」收益横评与非普通词条警示**：在输出、防御与治疗结果表内支持切换 `50% / 75% / 87.5% / 100%` 词条档位饱和度横评，并在 `±1%` 与治疗标准单位表中明确标记怪物压制、途径压制、途径抵抗、破甲与终伤为「非普通词条」（来源：人脉「历史研究」/ 套装 / 后期神话词条，不可按普通非凡物质洗出）。
  - **OCR 导入升级双屏截图合并与冲突保护**：支持一次选择 2 张截图、追加第 2 张或弹窗内 `Ctrl+V` 连贴合并（例如第 1 屏怪物属性 + 第 2 屏途径属性），顶部批次条支持切换任意截图裁剪或单独移除重算；相同项自动合并，数值冲突项自动取消勾选并置顶标注「冲突」，提供 `图 1` / `图 2` 快捷点选；新增治疗属性别名（含 `控制精准` / `控制命中`）并严格拦截 `受到治疗增幅` 避免误填入 `治疗增幅`。
  - **工程与包体**：全站搜索索引新增独立 `calc-heal` 工具条目（`counts.tool === 5`，`search-index` 体积 `33,196 B / 35 KB`）；`page-calculator.<hash>.css` 严守 `≤ 48 KB raw`（`49,096 B`），`calc-importer.<hash>.js` 严守 `≤ 95 KB raw / ≤ 26 KB gz`（`92,066 B / 26,592 B gz`），`calculator.<hash>.js` 预算按四项新增功能收紧更新至 `355 KB raw / 90 KB gz`。

- **更新与新增 3 套魔女远程一键连招码（【暴鲤龙】方案）**：
  - 更新 `demoness-gvg-ranged-manual-whip`（GVG 远程 `PVP-远手动鞭`）：替换为 2026-12-23 实测导入码（`[[47KntM0000002OMVtL1WhXgw280Q321rXk1t1YplMu1mfkvI13F3mX1r7F8b1eXe9q000000]]`，涵盖人脉技能、秘偶技能、痛苦鞭挞、镜像绞杀等），首页、`combos.html`、相关攻略及搜索索引同步更新。
  - 新增 `demoness-pve-ranged-chouzhu`（魔女 PVE 远程连招码（丑逐）｜暴鲤龙方案，`[[4XvfLV0000002OKbLB1LBl3J2Dt1pk1k9YMH1oikri1T3nHn1LOa9w22XN4N22TVQ3000000]]`）与 `demoness-pve-ranged-furen-shulin`（魔女 PVE 远程连招码（夫人树林）｜暴鲤龙方案，`[[49jm5F0000002OKbLB1LBl3J2Dt1ou1T7cYP1oikri1T3iQN1LOa9w22XN4N22TVQ3000000]]`），完整保留原有近战「杀机」PVE 方案，全站连招增至 **4 条途径共 16 套方案**。

### 2026-12-22

- **新增占卜家途径一键连招码栏目（`combos.html#seer-combos`）**：
  - 新增 `content/seer/combos.json` 并接入 `COMBO_PATHWAYS` 多途径注册表，收录【奏鸣丶】占卜家 2 套 PVE 原样一键辅助导入码（秘偶技能/人脉技能/开牌等、人脉技能/秘偶技能/开牌/命运愚弄等），全站扩展至 **4 条途径共 14 套方案**。
  - `combos.html` 补充吸顶跳转入口、`#seer-combos` 独立筛选区与局部作用域星云紫配色（`core.css` 0 字节改动），同步接入全站搜索索引、`llms.txt` / `llms-full.txt` 与脚手架 `--pathway seer`；`combos.html` 原始包体预算调整至 `90 KB`（gzip 仍严守 `18 KB`）。

- **更新魔女 GVG 远程一键连招码（`demoness-gvg-ranged-manual-whip`）**：
  - 将 `content/demoness/combos.json` 中【暴鲤龙】远程「灾厄」方案替换为最新实测导入码（`[[1ks4Js0000002OKbLB1LBl3J2DsCgw1T7cYP1oikri1TLJgh1LOa9w22XN4N22TVQ3000000]]`，涵盖人脉技能、秘偶技能、镜像绞杀、蛛丝等），并同步更新说明与仓库回归断言。

- **新增魔女 12月23日 技改 GVG 实战解读与实机机制实锤攻略（`demoness-s2-gvg-patch-12-23`）**：
  - 新增 `content/demoness/gvg/demoness-s2-gvg-patch-12-23.md`（生成 `guide-demoness-s2-gvg-patch-12-23.html`，`publishedAt: 2026-12-22 12:00`，自动置顶于 `gvg.html` 与首页 `#guide-hub`），围绕 12 月 23 日前【刺客】8 项调整预告拆解 GVG 影响，零编造未实装倍率；重点实锤【末日印记】可由 `2 蛛丝` + `Q 镜像绞杀` 双源 `+5 秒` 叠加至 `00:18` 永续、解释停高频切人挂 1 层疫病与黑焰绝不空放原因、给出 0.25 秒精度 6 轮 `1 蛊惑` vs `黑焰印记` 对照表并内嵌 `PVP-远手动鞭`。
  - 新增 3 张去世界聊天 / 账号 ID 并叠加全站双层水印的 WebP 实机证据图（`demoness-gvg-1223-doom-stack.webp`、`demoness-gvg-1223-auto-meter.webp`、`demoness-gvg-1223-blackflame-talent.webp`）。
  - 同步修正 `demoness-s2-gvg-12-20.md` 预告栏中「预计转向黑焰 → 蛊惑」的偏草率表述并链至新篇，在 `content/demoness/mechanics.json` 的 `末日印记` 条目补注双源 `+5 秒` 叠加实测结论，并更新仓库回归断言。

- **新增魔女 PVE 近战一键连招码（`demoness-pve-melee`）**：
  - 在 `content/demoness/combos.json` 的 `demoness-pve` 分支录入【暴鲤龙】方案「魔女 PVE 近战连招码」（标签：`PVE` / `近战杀机`，原样导入码 `[[...]]` 涵盖暗影突袭、人脉技能、秘偶技能、镜子替身等），保持 `demoness-gvg-ranged-manual-whip` 位于首位以兼容首页战术军械舱；全站连招方案增至 **12 套**。
  - `pve.html` 观察台第二入口改为直链 `combos.html#branch-demoness-pve`，并补充仓库与搜索索引回归断言。

- **新增 12 月 23 日前【刺客】调整预告提示条（保留现行实装数据）**：
  - 在 `content/demoness/mechanics.json` 新增 `upcomingPatch` 单一数据源，收录官方【刺客】8 项调整预告（远程【镜像绞杀】更名【镜像袭杀】去霸体并由序列 7 增伤、【痛苦鞭挞】移除减益分档并提高基础伤害与目标上限、【蛊惑】上调目标数并在灾厄序列 8 改为挂疫病 / 消耗【黑焰印记】额外附加疫病、序列 6 改为鞭挞 1 秒减疗、序列 5 改由【疫病】触发、【疾病】新增对怪疫病及溢出增伤被动）。
  - `mechanics.html` 新增默认折叠的琥珀预告框（`#upcoming-patch`）与吸顶导航直达入口；`gvg.html`、`pve.html`、`combos.html` 魔女区添加紧凑提示条并链至 `#upcoming-patch`；3 篇现有魔女 GVG 攻略首屏结论卡后补齐对应影响的 `:::warn` 提示，现行实装倍率、配图与连招码均完整保留；`llms-full.txt` 与 `validateSiteModel` 同步接入。
- **Chrome DevTools 全仓审查 P1–P2 修复**：
  - 为全站搜索弹窗输入框（`#site-search-input`）及计算器导入弹窗 4 类表单控件（文件上传、勾选框、数值框、粘贴文本域）补齐 `id` / `name`，并将搜索结果复制按钮 `aria-label` 统一为 `复制连招码：…` 以符合 WCAG 2.5.3。
  - 消除首屏强制重排：`cinema-motion.mjs` 与 `curtain.mjs` 改为首次交互 / `ResizeObserver` 时懒测量；`tabs.mjs` 的 `syncSlider` 先集中读取几何尺寸再写样式变量；计算器 `mobile-bar.mjs` 改用 `matchMedia("(max-width: 960px)")` 替代每次渲染读取 `window.innerWidth`。
  - 修复 `gvg.html` / `pve.html` 机制抽屉 `<summary>` 内嵌套 `<h2>` 的 HTML 语义问题（改为保留类名的 `<span>`）。

### 2026-12-21

- **新增观众途径一键连招码栏目（`combos.html#spectator-combos`）**：
  - 新增 `content/spectator/combos.json`（与 `scripts/lib/content.mjs` 多途径注册表 `COMBO_PATHWAYS`），完整收录「萧逸（诡秘之主）· 抖音 `68028403265`（<https://v.douyin.com/N8-XyPcy0PI/>）」《观众一键连招大全 11.00》共 **5 套实战场景、11 组原样 `[[...]]` 导入码**（均通过 SHA-256 逐字节校验），附原飞书文档出处链接与观众 S2 计算器直达入口。
  - 采用「阻力与风险成正比」双层场景卡：6 组安全纯连招码直接按密偶变体堆叠 1 键复制，5 组全套分享码收纳于琥珀色预警 `<details>` 折叠区（仅无独立纯码的 33 进阶版默认展开），搭配吸顶途径跳转条 `.combos-subnav`、默认折叠的「导前必看」2×2 设置与队伍栏 `X` 解锁指南，以及局部作用域星界湛蓝配色（`#2b5f8f` / `#78b7eb`，0 B 新增至 `core.css` / `core.js`）。
  - 静态搜索索引仅收录安全的纯连招码（33 进阶版 `code: ""` 防误抄），`llms.txt` / `llms-full.txt` 自动按途径标识 `（观众）` 并完整输出 11 组原样导入码与导前必看；`combos.html` 设定独立预算 `80 KB raw / 18 KB gz`；首页 Act II 连招帘墙计数更新并在 Act III 新增观众直达桥接条。
- **新增魔女近战「杀机」鞭挞霸体流 GVG 实测攻略**：
  - 新增 `content/demoness/gvg/demoness-s2-melee-whip-gvg.md`（生成 `guide-demoness-s2-melee-whip-gvg.html`，`order: 2`，老洛第一人称实测口吻），梳理下 `隐匿` 换 `痛苦鞭挞` 的 4 格装配、预叠霸体与减伤防 `蛛丝` 二段进场被控的 6 步循环、木桩爆发参考（标明 PVE 对怪黑焰翻倍差异）以及四方实测手感；原 12 月 17 日近战机制篇 `demoness-s2-melee-gvg.md` 顺延至 `order: 3`。
  - 新增 8 张 2K 去字幕、去公屏聊天与账号 ID 并叠加全站双层水印（斜向淡底 + 左下角曜石角标）的 WebP 配图（`demoness-melee-whip-*.webp`，合计 `985,732 B`）；全站扩展至 **19 页、104 项引用资产、3 篇魔女攻略、`sitemap.xml` 16 URL 与 39 项搜索索引**。
- **补录 2026-12-20 晚间收口**：
  - 替换 `demoness-s2-gvg-12-20.md` 封面图为 `1280×720` WebP（`assets/demoness/demoness-gvg-1220-cover.webp`，`111 KB`）。
  - 完成 Chrome DevTools 全库 P1–P3 审查修复：计算器与移动端首屏 CLS 降至 `0.001` / `0`，消除 `header.mjs` 初始强制重排，修复 WCAG 2.5.3 标签一致、11 个表单 `id`/`name` 与首屏 `srcset` 宽度，桌面与移动端 Lighthouse 均达 **`100/100/100/100`**。

### 2026-12-20

- **全站升级为「曜石战殿 · Obsidian War-Codex」架构与视觉排版体系（收职业、强攻略）**：
  - **信息架构与四大模式美学分治**：
    - 新增独立 **《魔女途径沉浸档案》（`mechanics.html`）**，将 16:9 官方主视觉光圈、双实机视频剧场、序列 IX→VII 完整天赋树、2×2 PvX 矩阵与 20 项技能倍率筛选表整体沉淀至参考圣殿；
    - 重构首页 `index.html` 为五幕实战战殿（`100svh` 电影首屏与精选情报条 → Act II 精选战报双阶段对阵 + `100vw` 四翼风琴帘墙〔GVG / PVE / 一键连招 / S2 计算器〕→ Act III 战术军械舱〔当季连招原位秒抄 + 计算器四大模式入口〕→ Act IV ~1 屏双生镜廊速览〔无损保留 `#sequence-grimoire` / `#pvx-matrix` / `#skill-ledger` 锚点〕→ Act V 歌颂者暖金典藏殿堂），首页 HTML 体积由 `108.6 KB` 瘦身至 `~55.5 KB`（0 `<video>`）；
    - `gvg.html` / `pve.html` 改为攻略置顶布局（`#section-guides` 位于可折叠 `#dual-compare` 之前，PVE 暂未出实测篇时提供 3 出口观察台）；`calculator.html` 与全部 `guide-*.html` 实现严格 AAA 隔离（物理移除 `<canvas data-hero-atmosphere>` 与 `.cursor-halo`，清退 7 项旧视觉噪声）。
  - **Markdown v2 战典编排与「攻略 ↔ 连招 ↔ 计算器」双向联动**：
    - 新增 Frontmatter v2（`verdict`、`highlights`、`playstyle`、`patch`、`difficulty`、`heroImage`、`tocDepth`、`stageCompare`、`calcPreset`）与 7 类 `:::` 战典语义块（`verdict`/`tip`/`warn`/`pending`、`stage-compare`、`chain`、`loadout`、`combo`、`calc-link`），支持正文 2K 实机图自动破框（`.article-figure--breakout` / `.figure-grid--multi`）与 `图 01` 编号、按列数自动分流的响应式表格，以及单页规范连招代码 ID（`combo-code-<id>`）自动去重；
    - 全面升级 2 篇魔女 GVG 标杆攻略（`demoness-s2-gvg-12-20.md` 与 `demoness-s2-melee-gvg.md`），启用 30 秒作战结论指挥台、双阶段对阵卡、封印物装配卡、技能循环链、正文原位一键抄码与计算器 `?mode=&pathway=&target=&from=` 视图深链（严格遵守 `#v2=`/`#v1=` > `?mode=` > `localStorage` 优先级，仅切换观察视角、绝不覆写玩家已保存面板数值）。
  - **静态全站秒搜、SEO 与前后端零依赖分包重构**：
    - 构建期自动输出指纹化全站搜索索引 `static/search-index.<hash>.json`（覆盖攻略、连招、技能、副本四类 38 项，逐字节保留歌颂者原样连招码）、懒加载搜索器 `static/search.<hash>.js`（`Ctrl K` 唤起、NFKC 中文多词匹配、弹窗内一键直抄）、`public/sitemap.xml`（15 个可索引页，排除兼容跳转页）、OpenGraph 与防注入 JSON-LD；
    - 彻底拆分原单体 JS/CSS：8 层 `@layer` `static/core.<hash>.css` + 6 份按页 CSS（零 `:root` 跨层污染，`minifyCss` 支持 `@layer`/`@media` 嵌套后代伪类选择器）；零依赖 ESM 打包器 `scripts/lib/js-bundler.mjs` 输出 `static/core.<hash>.js` + 4 份隔离按页 JS + 懒加载 `search` / `calc-importer` / `calc-ocr-ref`（计算器主脚本由 340 KB 降至 278 KB raw / 69 KB gz）；
    - 解耦 `scripts/lib/` 为 11 个模块并完善 8 套共 68 项单元测试与全量门禁（34 处歌颂者锚点、5 条原样连招码、Strict CSP、0 境外请求、懒加载隔离、包体预算红线与 AAA 隔离）。
- 新增 S2「渎神者」魔女 GVG 远近天赋玩法实测攻略与首个魔女一键连招码：
  - **新增攻略**：`content/demoness/gvg/demoness-s2-gvg-12-20.md`（生成 `guide-demoness-s2-gvg-12-20.html`，GVG 栏目置顶），结合 S2 第 3 天实机与官方线下直播试玩复盘，拆解现阶段纯远程「灾厄」技能装配（大团 `蛊惑` vs 12v12 小规模 `疾病`）、普攻 `暗刃` 频繁切目标叠疫病细节、`公证书 / 幸运草` 封印物过渡与弃用新版 `黄昏面具` 原因、第 3 周专属封印物【血之花】与【腐烂的流星】实机面板参数，以及完全体「远程技能组 + 近战杀机天赋」高上限混搭思路。
  - **8 张去字幕水印实机配图**：提取自 2K 原片并裁除字幕与左下账号 ID（`demoness-gvg-1220-*.webp`，均附带曜石角标与淡底斜向水印），覆盖技能装配、暗刃联动、一键辅助配置、三件套总览、血之花/腐烂的流星与远近双天赋树。
  - **上线首个魔女一键连招码**：在 `content/demoness/combos.json` 录入【暴鲤龙】远程 GVG 方案 `PVP-远手动鞭`（标签：`GVG` / `远程灾厄`），并与新攻略双向联动；原 12 月 17 日近战机制篇顺延至第 2 位并同步校对【血之花】实机参数链接。

### 2026-12-17

- 升级 S2「渎神者」魔女（刺客途径）为**实装双流派（杀机近战 / 灾厄远程）× 对人/对怪分化体系**，落地首篇魔女 GVG 实战攻略，并按实机界面修正技能装配规则与全站口吻：
  - **首篇魔女 GVG 实战攻略上线**：新增 `content/demoness/gvg/demoness-s2-melee-gvg.md`（生成 `guide-demoness-s2-melee-gvg.html`）与实机技能栏位截图 `assets/demoness/demoness-skill-slots.jpg`，拆解近战主力技能 6 人覆盖、普通技能 8 选 4（拉扯脱战套带「遁入暗影」 vs 连突抢伤套带「致命杀机」）、特殊技能 8 项免装配与防御封印物【血之花】缓释保活思路。
  - **统一数据源与校验**：更新 `content/demoness/mechanics.json`，加入 4 格装配校验与 `slotType` 标记，移除 UI 中的内部拆包编号与夸张用语，全部文本统一校准为老洛MMO 克制务实的实战风格；`scripts/lib/repository.mjs` 与 `repository.test.mjs` 同步扩展。
  - **首页 Act III 与 GVG / PVE 专区**：保持 5 栏贴顶导航与 `#sequence-grimoire` 锚点，首页展示双流派 4 格配置、2×2 对怪对人对照与可筛选倍率表；`gvg.html`（对人）与 `pve.html`（对怪）新增 `#dual-compare` 分工对照；歌颂者留档（全部 6 篇攻略与 5 条连招码）完整保留。
  - **安全、构建与交互细节加固（P1–P3 审查收口）**：
    - 构建与边缘策略：新增 `scripts/lib/image-dimensions.mjs` 自动回填 PNG/JPEG/WebP 真实宽高以消除布局抖动，打包阶段启用安全 `minifyCss` 压缩样式并优化 `assets/laoluo-avatar.jpg` 为 `256×256`；`_headers` 通过 `/*` + `! Cache-Control` 覆盖 `/` 与无后缀 Clean URL 并启用严格 CSP（移除 `compat.mjs` 内联脚本）；`dev.mjs` 修复后缀 `bytes=-N` 范围请求、支持源码变更自动重建与本地头透传；同步修正 Markdown 表格 `\|` / 行内代码 `|` 分割、正文 `#` 标题降级与章节导语内联渲染。
    - 前端样式与交互细节：修复 `.cursor-halo` 初始 `opacity: 0` 显隐及 GPU `transform` 缩放；`#combo-*` 锚点高亮按主题区分为魔女绯红与歌颂者香槟金；`combos.html` 为魔女区增设流派/场景筛选条及未录入连招的禁用态占位；符文破译改为监听 `sequence:changed` 局部触发，移除无用流光重绘、失效序列旧模板及 `content/site.json` 冗余 `sequences` 字段，并补齐事件目标 `Element` 守卫。
  - **数据与板块解耦**：将单篇攻略中的封印物配装与号型分级建议（如【血之花】与战力号型取舍）严格收拢至对应 Markdown 攻略文章内部，确保全局 `mechanics.json`、各专区 `_section.json` 与页面模板仅保留纯粹的途径实装机制与装配规则。

### 2026-12-13

- 全站升级为 **「曜石幕墙 · Obsidian Cinema Flagship」** 大厂旗舰级暗黑奇幻视觉体系，并实装无开关、默认常驻的电影级动效与微交互（自动遵守系统 `prefers-reduced-motion: reduce` 静默降级）：
  - **贴顶渐变压感顶栏与全屏电影首屏**：拆除顶部悬浮胶囊与 `14px` 间隙，改为贴顶 `56px` 透明渐变顶栏（滚动收缩为 `52px` 磨砂曜石栏配 `2px` 底部阅读进度束）；`src/templates/icons.mjs` 统一为 `1.5px` 单色线性图标与 `:where(.ui-icon)` 零优先级控制。
  - **魔女首屏与高定交互**：保持全屏 `100svh` 魔女双眸构图不被遮挡，右下角 `laoluo-avatar.jpg` 保留原版黑白手绘方印（`#f4f2ed` 衬底、无反色）并配备 `[data-tilt]` 3D 阻尼微倾与 L 型角标框；叠加 Hero「镜中丝裂」互动粒子与点击波纹画布（`data-hero-atmosphere`，离屏自动暂停）、2.5D 鼠标视差、桌面精细指针精度光标环（`.cursor-halo`）、按键 `.btn-ripple` 扩散波纹、主 CTA 磁吸与 `[data-sheen]` 双层光泽；去除横向跑马灯、Hero 刃光扫掠及右侧垂直星盘。
  - **全幅无框正文卷章**：Act II 完整 `16:9` `object-fit: contain` 不裁切官方主视觉（`.keyart-aperture`）配无框 3 列细线前瞻；Act III 无边框序列 `IX / VIII / VII` 激光滑块手札（`[data-cipher]` 符文破译 + 罗马数字 SVG 描边 + `0px` 高度跳变 `hidden="until-found"`）与全宽双实机切换台（`[data-clip-theater]`）；Act IV 三联全幅伸缩风琴帘墙（`GVG` / `PVE` / `一键连招码`，`flex: 2.6 / 0.78` 展开配兄弟项暗化与 2.5D 景深视差）、细线渠道与微信直连列表，以及含精选攻略直达的歌颂者留档舞台。
- 内页全面提效：`combos.html` 压缩页头并默认直接展开 5 条歌颂者完整 `[[...]]` 连招码，支持分类筛选、关键词速筛、`#combo-*` 锚点高亮与复制失败自动选中；`gvg.html` / `pve.html` 采用无框细线机制清单、Hero 氛围粒子与单行开服状态条；`singer.html` 配备高对比金黑总览板与实时搜索；6 篇 `guide-singer-*.html` 压薄留档条、居中 `1120px` 主体容器配合目录进度联动，并统一正文插图 `<dialog>` 灯箱放大能力。
- 保持零第三方运行依赖与 **0 境外第三方请求**（`src/styles/00-fonts`～`06-article` 与 `src/js/site.js` 20 项初始化模块，`Noto Serif SC` 大标题由 `assets/fonts/noto-serif-sc/` 39 片高频 `unicode-range` `.woff2` 自托管并享 1 年缓存），全部 6 篇历史攻略、34 处锚点与 5 条连招码原文完整保留，并通过 `npm run check`、`npm test`（13/13）、`impeccable detect` 零主告警及 `1920×950` / `1440×900` / `390×844` 全站 14 页 Chrome DevTools 实测。

### 2026-10-22

- 新增独立的 PVP 锤子一键连招栏目，支持复制夏亚丶方案，附惩戒、人脉技能、秘偶技能、飓风斧等技能说明与导入指引。
- 连招页现按 PVP、PVP 锤子、PVE、PVE 锤子和小号 GVG 五类实战分支归档。
- 补齐禁用 JavaScript 时首页和攻略列表中的战略服、9 月 15 日 PVE 攻略入口，并统一连招分类顺序。
- 修复自动部署失败，确保新增内容能发布到正式网站。

### 2026-10-13

- 更新 PVE 锤子一键连招码，替换为夏亚丶提供的新方案，并同步页面中的技能说明与更新时间。
- 重新覆盖 PVE 锤子一键连招码，按最新完整代码同步数据源、静态页面和发布包。
- 更新 PVP 一键连招码，替换为夏亚丶提供的新方案，并同步人脉技能、无暗之枪、秩序审判、圣光净化技能说明。

### 2026-10-12

- 新增歌颂者序列 7 GVG 搭配攻略，整理 1200 穿刺参考线、66 装等右侧三件套、刺击技能轴、全攻击天赋、头狼与剥面人秘偶，以及三攻 / 双技强 / 双暴击装备恩赐。
- 新攻略补充 8 张 GVG 战绩、属性、装备、技能、天赋与秘偶截图；图片已按原文段落重新匹配，并为势力排名、单局结算、装备重塑、技能方案和秘偶界面补充准确图注。

### 2026-09-21

- 新增独立的 9 月 21 日歌颂者 PVP / GVG 攻略，整理红武与装备恩赐、1700 穿刺目标、手动 buff 轴、封印物、秘偶、非凡天赋与小号烧尸体方案。
- 新攻略补充 6 张 9 月 21 日装备、技能、封印物、战绩、秘偶与天赋截图；原序列 8 PVP / GVG 攻略继续保留。

### 2026-09-15

- 新增独立的歌颂者序列 8 战略服 PVP / GVG 备战攻略，整理 64 装等属性阈值、GVG 封印物、秘偶养成与技能组实战建议。
- 新攻略关联小号 GVG 烧尸体一键连招方案，并补充 4 张最新配装与技能截图；原 PVP / GVG 攻略保持独立。
- 新增独立的 9 月 15 日歌颂者 PVE 攻略，整理属性门槛、怪物专攻装备、秘偶、封印物与锤子技能组；原 PVE 团本攻略保持独立。

### 2026-09-13

- 新增独立的 PVE 锤子一键连招分支，支持快速复制并导入夏亚丶方案。
- 连招页现在分别归档 PVP、PVE、PVE 锤子和小号 GVG 四类实战分支。

### 2026-09-10

- 新增专门面向小号的 GVG“烧尸体”一键连招分支与夏亚丶方案。
- 首页连招入口与连招页说明同步展示 PVP、PVE、小号 GVG 三类分支。
- 新增 9 月 7 日发布的歌颂者序列 8 PVP/PVE 攻略与属性计算器视频，支持哔哩哔哩和抖音观看。
- 仅最新视频关联 PVP/GVG、PVE 图文攻略及对应连招码，原有往期视频继续保留在归档中。

### 2026-09-07

- 更新歌颂者序列 8 的 PVE、PVP/GVG 图文攻略，补充原攻略配图并优化阅读排版。
- 修正 PVE 秘偶配图与说明，明确实际使用星之虫守秘和星之虫泳，并补充破防不足时的替换思路。
- 更新 PVE、PVP 一键连招码与导入说明，暂不新增视频关联入口。
- 同步首页、攻略页和连招页的最新内容与更新时间。
