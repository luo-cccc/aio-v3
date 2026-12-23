/* ==========================================================================
   ui/result-table.mjs — Affix Choice/Swap PK, Segment Share, PVP Drift & +1% Table
   Zero innerHTML.
   ========================================================================== */

import { num } from "../engine/math.mjs";
import { getSegmentShare } from "../engine/combat.mjs";
import { analyzeStatRow, solveDeltaForOnePct } from "../engine/solver.mjs";
import { compareChoice, compareSwap } from "../engine/compare.mjs";
import {
  NON_ROLLABLE_STAT_NOTES,
  computeXmatRollGains,
  scaleOpponentStatsForDivinity,
} from "../engine/scaling.mjs";
import {
  DEFENSE_SOLVE_KEYS,
  OFFENSE_SOLVE_KEYS_PVE,
  OFFENSE_SOLVE_KEYS_PVP,
  PCT_KEYS,
} from "../state/schema.mjs";
import { findPathway } from "../state/store.mjs";
import { el, fmtDelta, fmtInt, fmtNum } from "./dom.mjs";

const NON_ROLLABLE_BADGE_KEYS = new Set(["monsterSup", "pathSup", "pathResist"]);
const XMAT_SAT_OPTIONS = Object.freeze([
  Object.freeze({ v: 0.5, label: "50%" }),
  Object.freeze({ v: 0.75, label: "75%" }),
  Object.freeze({ v: 0.875, label: "87.5%" }),
  Object.freeze({ v: 1, label: "100%" }),
]);

export function renderPkVerdict(app, container, ctx, opts) {
  const { data, ui } = app;
  container.replaceChildren();
  const pk = ui.choiceState[ctx.side];
  const labelOf = (key) => opts.find((o) => o.key === key)?.label || key;
  const unitOf = (key) => (PCT_KEYS.has(key) ? "%" : "");
  const fmtPct = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

  if (ui.choiceMode === "swap") {
    const cmp = compareSwap({
      side: ctx.side,
      mode: ctx.mode,
      removeOpt: { statKey: pk.aKey, amount: pk.aAmt },
      addOpt: { statKey: pk.bKey, amount: pk.bAmt },
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
      maxHp: ctx.maxHp,
    });
    if (cmp.needsHp) {
      container.appendChild(
        el("span", "calc-pk-msg", "选了「最大生命值」替换，请先在左侧填上你的最大生命值。"),
      );
      return;
    }

    const badgeCls =
      cmp.verdict === "gain" ? "calc-pk-badge--win" : cmp.verdict === "loss" ? "calc-pk-badge--loss" : "";
    const metric = ctx.side === "offense" ? "伤害" : cmp.verdict === "loss" ? "少扛" : "多扛";
    let badgeText = "基本持平（0.00%）";
    if (cmp.verdict === "gain") {
      badgeText = `换赚了：${metric} +${cmp.netPct.toFixed(2)}%`;
    } else if (cmp.verdict === "loss") {
      badgeText = `换亏了：${metric} ${cmp.netPct.toFixed(2)}%`;
    }
    const badge = el("span", `calc-pk-badge ${badgeCls}`, badgeText);

    const remStr = fmtPct(cmp.removePct);
    const addStr = cmp.addPct === null ? "—" : fmtPct(cmp.addPct);
    const baseLine = `去掉 ${fmtNum(cmp.actualRemove)}${unitOf(pk.aKey)} ${labelOf(pk.aKey)}（${remStr}）→ 换上 ${fmtNum(pk.bAmt)}${unitOf(pk.bKey)} ${labelOf(pk.bKey)}（${addStr}）`;
    const tailLine =
      ctx.side === "offense"
        ? ` · 单次伤害 ${fmtInt(cmp.baseExpected)} → ${fmtInt(cmp.afterSwapExpected)}`
        : Math.abs(cmp.afterSwapExpected - cmp.baseExpected) > 0.5
          ? ` · 单次承伤 ${fmtInt(cmp.baseExpected)} → ${fmtInt(cmp.afterSwapExpected)}（${fmtPct(cmp.dmgDeltaPct)}）`
          : ` · 血量 ${fmtInt(cmp.hp0)} → ${fmtInt(cmp.hpAfterSwap)}`;
    const clampNote = cmp.removeClamped
      ? `（当前面板仅 ${fmtNum(cmp.curRemoveVal)}${unitOf(pk.aKey)}，已按扣到 0 算）`
      : "";
    const detail = el("span", "calc-pk-detail tabular-nums", `${baseLine}${tailLine}${clampNote}`);
    container.append(badge, detail);
    if (Number.isFinite(cmp.interactionPct) && Math.abs(cmp.interactionPct) >= 0.05) {
      const rmShare = Number.isFinite(cmp.shapleyRemovePct) ? fmtPct(cmp.shapleyRemovePct) : "—";
      const addShare = Number.isFinite(cmp.shapleyAddPct) ? fmtPct(cmp.shapleyAddPct) : "—";
      const intStr = `${cmp.interactionPct >= 0 ? "+" : ""}${cmp.interactionPct.toFixed(2)}`;
      container.appendChild(
        el(
          "span",
          "calc-pk-subline tabular-nums",
          `无先后顺序拆分：去掉 ${labelOf(pk.aKey)} ${rmShare} · 换上 ${labelOf(pk.bKey)} ${addShare}（联动 ${intStr} 个百分点）`,
        ),
      );
    }
    return;
  }

  const cmp = compareChoice({
    side: ctx.side,
    mode: ctx.mode,
    optionA: { statKey: pk.aKey, amount: pk.aAmt },
    optionB: { statKey: pk.bKey, amount: pk.bAmt },
    attacker: ctx.attacker,
    defender: ctx.defender,
    pathwayMul: ctx.pathwayMul,
    combatTable: data.combat,
    maxHp: ctx.maxHp,
  });
  const metricWord = ctx.side === "offense" ? "伤害" : "抗揍度";

  if (cmp.optionA.needsHp || cmp.optionB.needsHp) {
    container.appendChild(
      el("span", "calc-pk-msg", "选了「最大生命值」对比，请先在左侧填上你的最大生命值。"),
    );
    return;
  }

  const other = cmp.winner === "A" ? "B" : "A";
  const winVerb = ctx.side === "offense" ? "更划算（比方案" : "更抗揍（比方案";
  const actWord = ctx.side === "offense" ? "多打" : "多扛";
  const badge = el(
    "span",
    `calc-pk-badge ${cmp.winner === "tie" ? "" : "calc-pk-badge--win"}`,
    cmp.winner === "tie"
      ? "两条收益差不多"
      : `选方案 ${cmp.winner} ${winVerb} ${other} ${actWord} ${cmp.diffPct.toFixed(2)}%）`,
  );
  const detail = el(
    "span",
    "calc-pk-detail tabular-nums",
    `A: ${labelOf(pk.aKey)} +${pk.aAmt}${unitOf(pk.aKey)} → ${metricWord} ${fmtPct(cmp.optionA.pct)}　|　B: ${labelOf(pk.bKey)} +${pk.bAmt}${unitOf(pk.bKey)} → ${metricWord} ${fmtPct(cmp.optionB.pct)}`,
  );
  container.append(badge, detail);
}

export function renderChoicePk(app, res, ctx) {
  const { ui } = app;
  const isOff = ctx.side === "offense";
  const opts = isOff
    ? ctx.mode === "pve"
      ? OFFENSE_SOLVE_KEYS_PVE
      : OFFENSE_SOLVE_KEYS_PVP
    : DEFENSE_SOLVE_KEYS;
  const pk = ui.choiceState[ctx.side];
  if (!opts.some((o) => o.key === pk.aKey)) pk.aKey = opts[0].key;
  if (!opts.some((o) => o.key === pk.bKey)) pk.bKey = opts[1].key;

  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head calc-block__head--row");
  const titleWrap = el("div", "calc-sim-title-wrap");
  titleWrap.append(
    el("h3", "calc-block__title", "词条替换 / 二选一"),
    el(
      "span",
      "calc-block__sub",
      ui.choiceMode === "swap"
        ? "把身上已有的一条词条换成另一条，直接算出换赚还是换亏（可正可负）"
        : isOff
          ? "两条新词条二选一，填进来一秒比出高低"
          : "两条防御新词条二选一，填进来直接比谁更肉",
    ),
  );
  const switcher = el("div", "calc-mini-switch");
  [
    { id: "swap", label: "替换词条" },
    { id: "add", label: "新增二选一" },
  ].forEach((m) => {
    const btn = el("button", "calc-mini-btn", m.label);
    btn.type = "button";
    if (ui.choiceMode === m.id) btn.classList.add("is-active");
    btn.addEventListener("click", () => {
      if (ui.choiceMode === m.id) return;
      ui.choiceMode = m.id;
      app.renderResultColumn();
    });
    switcher.appendChild(btn);
  });
  head.append(titleWrap, switcher);
  card.appendChild(head);

  const row = el("div", "calc-pk-grid");
  const verdictEl = el("div", "calc-pk-verdict");
  const makePick = (tagText, keyProp, amtProp, placeholder) => {
    const modePrefix = ui.choiceMode === "swap" ? "swap" : "add";
    const box = el("div", "calc-pk-side");
    box.appendChild(el("span", "calc-pk-tag", tagText));
    const sel = el("select", "calc-select");
    sel.id = `calc-pk-${modePrefix}-${keyProp}`;
    sel.name = `pk_${modePrefix}_${keyProp}`;
    sel.setAttribute("aria-label", `${tagText}属性`);
    opts.forEach((o) => {
      const opt = el("option", "", o.unit ? `${o.label} (${o.unit})` : o.label);
      opt.value = o.key;
      if (o.key === pk[keyProp]) opt.selected = true;
      sel.appendChild(opt);
    });
    const input = document.createElement("input");
    input.type = "number";
    input.id = `calc-pk-${modePrefix}-${amtProp}`;
    input.name = `pk_${modePrefix}_${amtProp}`;
    input.className = "calc-input tabular-nums";
    input.min = "0";
    input.step = "any";
    input.value = String(pk[amtProp]);
    input.placeholder = placeholder;
    input.setAttribute("aria-label", `${tagText}数值`);

    const update = () => {
      pk[keyProp] = sel.value;
      const n = Number(input.value);
      pk[amtProp] = Number.isFinite(n) && n >= 0 ? n : 0;
      renderPkVerdict(app, verdictEl, ctx, opts);
    };
    sel.addEventListener("change", update);
    input.addEventListener("input", update);

    box.append(sel, input);
    return { box, sel, input };
  };

  const isSwap = ui.choiceMode === "swap";
  const pickA = makePick(isSwap ? "去掉现有（减）" : "方案 A", "aKey", "aAmt", isSwap ? "扣掉数值" : "新增数值");
  const pickB = makePick(isSwap ? "换成新词条（加）" : "方案 B", "bKey", "bAmt", isSwap ? "换上数值" : "新增数值");
  let midEl;
  if (isSwap) {
    midEl = el("button", "calc-pk-swap-btn", "⇄");
    midEl.type = "button";
    midEl.title = "对调左右词条";
    midEl.setAttribute("aria-label", "对调左右词条");
    midEl.addEventListener("click", () => {
      const tmpKey = pk.aKey;
      const tmpAmt = pk.aAmt;
      pk.aKey = pk.bKey;
      pk.aAmt = pk.bAmt;
      pk.bKey = tmpKey;
      pk.bAmt = tmpAmt;
      pickA.sel.value = pk.aKey;
      pickA.input.value = String(pk.aAmt);
      pickB.sel.value = pk.bKey;
      pickB.input.value = String(pk.bAmt);
      renderPkVerdict(app, verdictEl, ctx, opts);
    });
  } else {
    midEl = el("span", "calc-pk-vs", "VS");
  }

  row.append(pickA.box, midEl, pickB.box);
  card.append(row, verdictEl);
  renderPkVerdict(app, verdictEl, ctx, opts);
  return card;
}

export function buildSegmentBar(res, ctx) {
  const isOff = ctx.side === "offense";
  const seg = getSegmentShare(res);
  const bar = el("div", "calc-seg-bar");
  const track = el("div", "calc-seg-bar__track");
  track.setAttribute("role", "img");
  track.setAttribute(
    "aria-label",
    `攻击段 ${seg.atkPct.toFixed(0)}%，技能段 ${seg.skPct.toFixed(0)}%`,
  );
  const sAtk = el("div", "calc-seg-bar__seg calc-seg-bar__seg--atk");
  sAtk.style.width = `${seg.atkPct}%`;
  const sSk = el("div", "calc-seg-bar__seg calc-seg-bar__seg--sk");
  sSk.style.width = `${seg.skPct}%`;
  track.append(sAtk, sSk);

  const legend = el("div", "calc-seg-bar__legend tabular-nums");
  const left = el("span", "");
  left.append(
    el("span", "calc-seg-dot calc-seg-dot--atk"),
    document.createTextNode(
      isOff
        ? `攻击段 ${seg.atkPct.toFixed(0)}%（攻击/破甲/破防）`
        : `攻击段 ${seg.atkPct.toFixed(0)}%（防御/护甲）`,
    ),
  );
  const right = el("span", "");
  right.append(
    el("span", "calc-seg-dot calc-seg-dot--sk"),
    document.createTextNode(
      isOff
        ? `技能段 ${seg.skPct.toFixed(0)}%（技能增强）`
        : `技能段 ${seg.skPct.toFixed(0)}%（技能抵挡，无视防御）`,
    ),
  );
  legend.append(left, right);
  bar.append(track, legend);
  return bar;
}

export function buildPvpDriftDetails(app, ctx) {
  if (ctx.mode === "pve") return null;
  const { data, ui } = app;
  const isOff = ctx.side === "offense";
  const presets = isOff ? data.pvpOffensePresets : data.pvpDefensePresets;
  const targetDiv = isOff ? app.state.opponent.defDivinity : app.state.opponent.atkDivinity;
  const hasScaledDiv = targetDiv !== null && targetDiv !== undefined;
  const scaledPresets = presets.map((p) => ({
    ...p,
    displayLabel: hasScaledDiv ? `${p.label}·${targetDiv}级` : p.label,
    scaledStats: hasScaledDiv ? scaleOpponentStatsForDivinity(p.stats, targetDiv, data) : p.stats,
  }));
  const statDefs = isOff
    ? [
        { key: "pd", label: "破防" },
        { key: "ignorePct", label: "忽视防御", unit: "%" },
        { key: "pen", label: "穿刺" },
        { key: "crit", label: "暴击" },
        { key: "critDmg", label: "暴伤", unit: "%" },
        { key: "skEnh", label: "技能增强" },
      ]
    : [
        { key: "def", label: "防御" },
        { key: "skResist", label: "技能抵挡" },
        { key: "block", label: "格挡" },
        { key: "antiCrit", label: "抗暴击" },
        { key: "dmgReduce", label: "伤害减免", unit: "%" },
        { key: "maxHp", label: "最大生命值" },
      ];

  const details = el("details", "calc-details calc-details--sub calc-drift-details");
  details.open = ui.driftOpen;
  details.addEventListener("toggle", () => {
    ui.driftOpen = details.open;
  });
  details.appendChild(
    el("summary", "calc-details__summary", "跨三档对手收益漂移快览（防单堆溢出）"),
  );

  const body = el("div", "calc-drift-body");
  const wrap = el("div", "calc-table-wrap");
  const table = el("table", "calc-table calc-table--compact calc-drift-table");
  const thead = el("thead");
  const hr = el("tr");
  hr.appendChild(el("th", "", "属性"));
  scaledPresets.forEach((p) => hr.appendChild(el("th", "is-num", p.displayLabel)));
  thead.appendChild(hr);

  const tbody = el("tbody");
  const splitNotes = [];
  statDefs.forEach((def) => {
    const tr = el("tr");
    tr.appendChild(el("td", "", def.label));
    const rowStates = scaledPresets.map((p) => {
      const atk = isOff ? ctx.attacker : { ...p.scaledStats, skillLv: p.scaledStats.skillLv ?? 70 };
      const dfd = isOff ? p.scaledStats : ctx.defender;
      const pwMul = isOff
        ? ctx.pathwayMul
        : findPathway(data, p.pathwayId || "demoness").mul;
      return solveDeltaForOnePct({
        side: ctx.side,
        mode: "pvp",
        statKey: def.key,
        attacker: atk,
        defender: dfd,
        pathwayMul: pwMul,
        combatTable: data.combat,
        maxHp: ctx.maxHp,
      });
    });

    rowStates.forEach((sol) => {
      const td = el("td", "is-num tabular-nums");
      if (sol.status === "normal") {
        td.textContent = `+${fmtDelta(def.key, sol.delta)}`;
        td.classList.add("is-ok");
      } else if (sol.status === "wake_then_gain") {
        td.textContent = `盲区+${fmtDelta(def.key, sol.wakeDelta)}`;
        td.classList.add("is-warn");
      } else if (sol.status === "partial_cap") {
        td.textContent = `剩${fmtDelta(def.key, sol.deltaCap)}`;
        td.classList.add("is-warn");
      } else if (sol.status === "unset") {
        td.textContent = "填血后显";
        td.classList.add("is-muted");
      } else {
        td.textContent = "已满";
        td.classList.add("is-muted");
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);

    const hasCapped = rowStates.some((s) => s.status === "capped");
    const hasOpen = rowStates.some((s) => s.status === "normal" || s.status === "partial_cap");
    const hasBlind = rowStates.some((s) => s.status === "wake_then_gain");
    if (hasCapped && hasOpen) {
      splitNotes.push(`${def.label}（在部分档位已满、其余档位仍有效）`);
    } else if (hasBlind && hasOpen) {
      splitNotes.push(`${def.label}（在部分档位处盲区）`);
    }
  });

  table.append(thead, tbody);
  wrap.appendChild(table);
  body.appendChild(wrap);
  body.appendChild(
    el(
      "p",
      "calc-drift-note",
      splitNotes.length
        ? `漂移提醒：${splitNotes.join("；")}，建议兼顾主力对抗档位，别对着单一模板单堆。`
        : "当前 6 项核心属性在三档对手下均未出现“一档已满/一档仍缺”的强烈断层，按短板乘区均衡分配即可。",
    ),
  );
  details.appendChild(body);
  return details;
}

export function renderOnePctTable(app, res, ctx) {
  const { data, ui } = app;
  const isOff = ctx.side === "offense";
  const rowsDef = isOff
    ? ctx.mode === "pve"
      ? OFFENSE_SOLVE_KEYS_PVE
      : OFFENSE_SOLVE_KEYS_PVP
    : DEFENSE_SOLVE_KEYS;

  const card = el("div", "calc-block");
  const xmatMode = ui.xmatView === "xmat";
  const head = el("div", "calc-block__head calc-block__head--row");
  const titleWrap = el("div", "calc-sim-title-wrap");
  titleWrap.appendChild(
    el(
      "h3",
      "calc-block__title",
      xmatMode
        ? isOff
          ? "单条非凡物质词条收益"
          : "单条防御非凡物质收益"
        : isOff
          ? "词条收益与配比阶段"
          : "防线收益与配比阶段",
    ),
  );
  titleWrap.appendChild(
    el(
      "span",
      "calc-block__sub",
      xmatMode
        ? "按单条非凡物质选定档位直接对比收益高低（已排除非普通可洗词条）"
        : isOff
          ? "不同词条给值档位不同，切勿跨单位直比；优先补短板乘区、避开已满与临近满线项"
          : "多扛 +1% 等价于少吃 0.99% 伤害，与生命值同口径对比；留意攻击/技能两段均衡与满线余量",
    ),
  );
  const viewSwitch = el("div", "calc-mini-switch");
  [
    { id: "onepct", label: "±1% 达标换算" },
    { id: "xmat", label: "单条非凡物质词条" },
  ].forEach((m) => {
    const btn = el("button", `calc-mini-btn ${(ui.xmatView || "onepct") === m.id ? "is-active" : ""}`, m.label);
    btn.type = "button";
    btn.addEventListener("click", () => {
      if ((ui.xmatView || "onepct") === m.id) return;
      ui.xmatView = m.id;
      app.renderResultColumn();
    });
    viewSwitch.appendChild(btn);
  });
  head.append(titleWrap, viewSwitch);
  card.appendChild(head);
  card.appendChild(buildSegmentBar(res, ctx));

  if (xmatMode) {
    const satBar = el("div", "calc-xmat-bar");
    satBar.appendChild(el("span", "calc-xmat-bar__label", "词条档位饱和度"));
    const chips = el("div", "calc-xmat-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "非凡物质词条档位");
    XMAT_SAT_OPTIONS.forEach((opt) => {
      const active = Math.abs((ui.xmatSat || 1) - opt.v) < 1e-4;
      const chip = el("button", `calc-xmat-chip ${active ? "is-active" : ""}`, opt.label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", active ? "true" : "false");
      chip.addEventListener("click", () => {
        if (active) return;
        ui.xmatSat = opt.v;
        app.renderResultColumn();
      });
      chips.appendChild(chip);
    });
    satBar.appendChild(chips);
    card.appendChild(satBar);

    const xRows = computeXmatRollGains({
      side: ctx.side,
      mode: ctx.mode,
      saturation: ui.xmatSat || 1,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
      maxHp: ctx.maxHp,
      xmatAffixes: data.xmatAffixes || null,
    });
    const xWrap = el("div", "calc-table-wrap");
    const xTable = el("table", "calc-table");
    const xThead = el("thead");
    const xHr = el("tr");
    [
      { text: "词条", cls: "" },
      { text: "单条数值", cls: "is-num" },
      { text: isOff ? "预计伤害提升" : "预计生存提升", cls: "is-num" },
      { text: "说明", cls: "" },
    ].forEach((c) => xHr.appendChild(el("th", c.cls, c.text)));
    xThead.appendChild(xHr);
    const xBody = el("tbody");
    xRows.forEach((r) => {
      const tr = el("tr");
      const nameTd = el("td");
      const sHead = el("div", "calc-stat-head");
      sHead.appendChild(el("span", "", r.label));
      if (r.isMainStat) {
        sHead.appendChild(el("span", "calc-stage-tag calc-stage-tag--muted", "主属性折算"));
      }
      nameTd.appendChild(sHead);
      const valTxt = r.rawAmount && r.rawAmount !== r.amount ? `+${fmtInt(r.amount)}（最大+${fmtInt(r.rawAmount)}）` : `+${fmtInt(r.amount)}`;
      const gainTd = el("td", `is-num tabular-nums ${r.capped ? "is-muted" : "is-ok"}`, r.capped ? "0.00%（已满）" : `+${r.gainPct.toFixed(2)}%`);
      const noteTd = el("td", "calc-ref-note", r.note || (r.isMainStat ? "按魔女换算折入对应副属性" : "可洗入普通非凡物质池"));
      tr.append(nameTd, el("td", "is-num tabular-nums", valTxt), gainTd, noteTd);
      xBody.appendChild(tr);
    });
    xTable.append(xThead, xBody);
    xWrap.appendChild(xTable);
    card.appendChild(xWrap);
    card.appendChild(
      el(
        "p",
        "calc-drift-note",
        "已排除非普通词条池项：怪物压制、途径压制、途径抵抗、破甲与终伤均无法作为普通非凡物质词条洗出（来源：人脉「历史研究」/ 套装 / 后期神话词条）。",
      ),
    );
    return card;
  }

  const driftEl = buildPvpDriftDetails(app, ctx);
  if (driftEl) card.appendChild(driftEl);

  const wrap = el("div", "calc-table-wrap");
  const table = el("table", "calc-table");
  const thead = el("thead");
  const htr = el("tr");
  [
    { text: "属性与阶段", cls: "" },
    { text: "当前", cls: "is-num is-col-cur" },
    { text: "单位收益", cls: "is-num" },
    { text: isOff ? "伤害 +1% 要堆" : "多扛 +1% 要堆", cls: "is-num" },
  ].forEach((c) => {
    htr.appendChild(el("th", c.cls, c.text));
  });
  thead.appendChild(htr);

  const tbody = el("tbody");
  rowsDef.forEach((def) => {
    const unitDelta = def.key === "maxHp" ? 1000 : PCT_KEYS.has(def.key) ? 1 : 100;
    const unitTag = def.key === "maxHp" ? "/1000血" : PCT_KEYS.has(def.key) ? "/1%" : "/100点";
    const solved = solveDeltaForOnePct({
      side: ctx.side,
      mode: ctx.mode,
      statKey: def.key,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
      maxHp: ctx.maxHp,
    });
    const meta = analyzeStatRow({
      side: ctx.side,
      mode: ctx.mode,
      statKey: def.key,
      unitDelta,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
      maxHp: ctx.maxHp,
      baseState: res,
      solved,
    });
    const curRaw =
      def.key === "maxHp"
        ? ctx.maxHp > 0
          ? fmtInt(ctx.maxHp)
          : "未填"
        : `${fmtNum(num(isOff ? ctx.attacker[def.key] : ctx.defender[def.key], 0))}${def.unit || ""}`;

    const tr = el("tr");
    const tdName = el("td", "");
    const statCell = el("div", "calc-stat-cell");
    const statHead = el("div", "calc-stat-head");
    statHead.appendChild(el("span", "", def.label));
    if (NON_ROLLABLE_BADGE_KEYS.has(def.key)) {
      statHead.appendChild(el("span", "calc-stage-tag calc-stage-tag--muted", "非普通词条"));
    }
    if (meta.stage !== "normal" && meta.stageLabel) {
      const tone =
        meta.stage === "double_penalty"
          ? "danger"
          : meta.stage === "capped"
            ? "muted"
            : "warn";
      statHead.appendChild(el("span", `calc-stage-tag calc-stage-tag--${tone}`, meta.stageLabel));
    }
    statCell.appendChild(statHead);
    if (NON_ROLLABLE_BADGE_KEYS.has(def.key)) {
      statCell.appendChild(
        el(
          "span",
          "calc-stat-sub",
          NON_ROLLABLE_STAT_NOTES[def.key] || "非普通装备/物质词条（来源：历史研究/套装/神话词条）",
        ),
      );
    }
    statCell.appendChild(el("span", "calc-cur-inline tabular-nums", `当前 ${curRaw}`));
    if (meta.mulBase !== null && Number.isFinite(meta.mulBase)) {
      statCell.appendChild(el("span", "calc-stat-sub tabular-nums", `当前乘区 ×${meta.mulBase.toFixed(2)}`));
    } else if (isOff && def.key === "critDmg" && res.pCrit < 0.3 && solved.status !== "capped") {
      statCell.appendChild(el("span", "calc-stat-sub", "暴击上来后会放大"));
    }
    tdName.appendChild(statCell);
    tr.appendChild(tdName);

    tr.appendChild(el("td", "is-num is-col-cur tabular-nums", curRaw));

    const tdUnit = el("td", "is-num tabular-nums");
    if (solved.status === "unset") {
      tdUnit.textContent = "—";
      tdUnit.classList.add("is-muted");
    } else if (solved.status === "capped") {
      tdUnit.textContent = "+0.00%";
      tdUnit.classList.add("is-muted");
    } else {
      tdUnit.appendChild(el("span", "", `+${meta.unitGainPct.toFixed(2)}%`));
      tdUnit.appendChild(el("span", "calc-unit-sub", unitTag));
    }
    tr.appendChild(tdUnit);

    const tdNeed = el("td", "is-num tabular-nums");
    if (solved.status === "normal") {
      tdNeed.appendChild(el("span", "", `+${fmtDelta(def.key, solved.delta)}`));
      tdNeed.classList.add("is-ok");
      if (meta.isIncreasing || (meta.maxRemainingPct !== null && meta.maxRemainingPct > 0 && meta.maxRemainingPct <= 15)) {
        const parts = [];
        if (meta.isIncreasing) parts.push("递增");
        if (solved.deltaCap !== null && solved.deltaCap > 0 && meta.maxRemainingPct !== null) {
          parts.push(`剩 ${fmtDelta(def.key, solved.deltaCap)}，最多 +${meta.maxRemainingPct.toFixed(1)}%`);
        }
        if (parts.length) tdNeed.appendChild(el("span", "calc-need-sub", parts.join(" · ")));
      }
    } else if (solved.status === "wake_then_gain") {
      tdNeed.textContent = `先补 ${fmtDelta(def.key, solved.wakeDelta)}，共 +${fmtDelta(def.key, solved.delta)}`;
      tdNeed.classList.add("is-warn");
    } else if (solved.status === "partial_cap") {
      tdNeed.textContent = isOff
        ? `剩 ${fmtDelta(def.key, solved.deltaCap)} 满线（最多 +${solved.maxGainPct.toFixed(2)}%）`
        : `剩 ${fmtDelta(def.key, solved.deltaCap)} 满线（最多多扛 +${solved.maxGainPct.toFixed(2)}%）`;
      tdNeed.classList.add("is-warn");
    } else if (solved.status === "unset") {
      tdNeed.textContent = "填生命值后自动显示";
      tdNeed.classList.add("is-muted");
    } else {
      tdNeed.textContent =
        solved.overflow >= 0.5
          ? `已满（溢出 ${fmtDelta(def.key, solved.overflow)}）`
          : "已满（再堆无收益）";
      tdNeed.classList.add("is-muted");
    }
    tr.appendChild(tdNeed);
    tbody.appendChild(tr);
  });
  table.append(thead, tbody);
  wrap.appendChild(table);
  card.appendChild(wrap);
  card.appendChild(
    el(
      "p",
      "calc-drift-note",
      "想验证「单堆一项」vs「多属性均衡分配」，切到「换装对比」存份换前方案后同时调多项最准。",
    ),
  );

  if (isOff && Array.isArray(data.mainStatConversions) && data.mainStatConversions.length) {
    const refDetails = el("details", "calc-details calc-details--sub");
    refDetails.open = ui.mainRefOpen;
    refDetails.addEventListener("toggle", () => {
      ui.mainRefOpen = refDetails.open;
    });
    refDetails.appendChild(
      el("summary", "calc-details__summary", "主属性换算参考（力量/智慧 · 敏捷 · 意志）"),
    );
    const refNote = el("p", "calc-opp-note", "按魔女面板换算比例估算，其余途径供参考。");
    const refWrap = el("div", "calc-table-wrap");
    const rTable = el("table", "calc-table calc-table--compact");
    const rBody = el("tbody");
    data.mainStatConversions.forEach((m) => {
      const solved = solveDeltaForOnePct({
        side: "offense",
        mode: ctx.mode,
        statKey: m.id,
        effects: m.effects,
        attacker: ctx.attacker,
        defender: ctx.defender,
        pathwayMul: ctx.pathwayMul,
        combatTable: data.combat,
      });
      const tr = el("tr");
      const nameCell = el("td");
      nameCell.append(el("strong", "calc-ref-name", m.label), el("span", "calc-ref-note", m.note));
      const valCell = el("td", "is-num tabular-nums");
      if (solved.status === "normal") {
        valCell.textContent = `+${fmtDelta(m.id, solved.delta)}`;
        valCell.classList.add("is-ok");
      } else if (solved.status === "wake_then_gain") {
        valCell.textContent = `先补 ${fmtDelta(m.id, solved.wakeDelta)}，共需 +${fmtDelta(m.id, solved.delta)}`;
        valCell.classList.add("is-warn");
      } else if (solved.status === "partial_cap") {
        valCell.textContent = `再补 ${fmtDelta(m.id, solved.deltaCap)} 就满了（最多再提 ${solved.maxGainPct.toFixed(2)}%）`;
        valCell.classList.add("is-warn");
      } else {
        valCell.textContent = "对应副属性已堆满";
        valCell.classList.add("is-muted");
      }
      tr.append(nameCell, valCell);
      rBody.appendChild(tr);
    });
    rTable.appendChild(rBody);
    refWrap.appendChild(rTable);
    refDetails.append(refNote, refWrap);
    card.appendChild(refDetails);
  }

  return card;
}
