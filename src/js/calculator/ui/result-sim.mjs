/* ==========================================================================
   ui/result-sim.mjs — Probabilities, Hard Threshold Bars & Live Dual/Step Sim
   Zero innerHTML.
   ========================================================================== */

import { clamp, formatProbTriplet, num } from "../engine/math.mjs";
import { evalCombat, getSegmentShare } from "../engine/combat.mjs";
import { buildStepBars, solveDeltaForOnePct } from "../engine/solver.mjs";
import { buildHardThresholds } from "../engine/insights.mjs";
import { PCT_KEYS, STEP_STATS_DEFENSE, STEP_STATS_OFFENSE, clone } from "../state/schema.mjs";
import { bindTablistKeys, el, fmtDelta, fmtInt, fmtNum, fmtStepTick } from "./dom.mjs";

export function renderProbsAndTiers(res, ctx) {
  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head");
  head.appendChild(el("h3", "calc-block__title", "命中概率与单次伤害"));
  head.appendChild(el("span", "calc-block__sub", "先判有没有被格挡（格挡只打 30% 且不能暴击），没被格挡再判暴击"));
  card.appendChild(head);

  const [pBlkStr, pNrmStr, pCrtStr] = formatProbTriplet(res.pBlock, res.pNorm, res.pCrit, 1);

  const bar = el("div", "calc-prob-bar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", `被格挡 ${pBlkStr}%，普通命中 ${pNrmStr}%，触发暴击 ${pCrtStr}%`);
  const segBlk = el("div", "calc-prob-bar__seg calc-prob-bar__seg--block");
  segBlk.style.width = `${res.pBlock * 100}%`;
  const segNrm = el("div", "calc-prob-bar__seg calc-prob-bar__seg--norm");
  segNrm.style.width = `${res.pNorm * 100}%`;
  const segCrt = el("div", "calc-prob-bar__seg calc-prob-bar__seg--crit");
  segCrt.style.width = `${res.pCrit * 100}%`;
  bar.append(segBlk, segNrm, segCrt);
  card.appendChild(bar);

  const hasLast = Math.abs(res.last) > 1e-6;
  const tiers = el("div", "calc-tiers");
  [
    {
      cls: "block",
      label: ctx.side === "offense" ? "被格挡" : "格挡减伤",
      prob: `${pBlkStr}%`,
      val: fmtInt(res.dBlock),
      note: hasLast ? "基础 30%（已算终伤）" : "基础伤害 × 30%",
    },
    {
      cls: "norm",
      label: ctx.side === "offense" ? "普通命中" : "普通承伤",
      prob: `${pNrmStr}%`,
      val: fmtInt(res.dNorm),
      note: "未格挡且未暴击",
    },
    {
      cls: "crit",
      label: ctx.side === "offense" ? "触发暴击" : "吃到暴击",
      prob: `${pCrtStr}%`,
      val: fmtInt(res.dCrit),
      note: hasLast
        ? `暴伤 ${Math.round(res.s * 100)}%（已算终伤）`
        : `暴伤倍率 ${Math.round(res.s * 100)}%`,
    },
  ].forEach((t) => {
    const item = el("div", `calc-tier calc-tier--${t.cls}`);
    const top = el("div", "calc-tier__top");
    top.append(el("span", "calc-tier__label", t.label), el("span", "calc-tier__prob tabular-nums", t.prob));
    item.append(top, el("strong", "calc-tier__val tabular-nums", t.val), el("span", "calc-tier__note", t.note));
    tiers.appendChild(item);
  });
  card.appendChild(tiers);
  return card;
}

export function renderHardBars(res, ctx) {
  const bars = buildHardThresholds({
    side: ctx.side,
    state: res,
    attacker: ctx.attacker,
    defender: ctx.defender,
  });
  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head");
  head.appendChild(el("h3", "calc-block__title", ctx.side === "offense" ? "关键达标线与上限" : "防线关键门槛与上限"));
  head.appendChild(el("span", "calc-block__sub", "一眼看出差多少达标，或者有没有堆满溢出"));
  card.appendChild(head);

  const list = el("div", "calc-bars");
  bars.forEach((b) => {
    const row = el("div", "calc-bar-row");
    const top = el("div", "calc-bar-row__top");
    top.append(el("span", "calc-bar-row__label", b.label), el("span", "calc-bar-row__val tabular-nums", b.valueText));
    const track = el("div", "calc-bar-track");
    const fill = el("div", `calc-bar-fill calc-bar-fill--${b.tone}`);
    fill.style.width = `${Math.max(2, b.pct)}%`;
    track.appendChild(fill);
    (b.markers || []).forEach((mk) => {
      const mark = el("span", "calc-bar-marker");
      mark.style.left = `${mk.pct}%`;
      mark.setAttribute("title", mk.label);
      track.appendChild(mark);
    });
    row.append(top, track, el("span", "calc-bar-row__note", b.note));
    list.appendChild(row);
  });
  card.appendChild(list);
  return card;
}

function makeVBarColumn({ label, tone = "base", initVal = "—", initSub = "" }) {
  const col = el("div", "calc-vbar-col");
  const topVal = el("span", "calc-vbar-top tabular-nums", initVal);
  const track = el("div", "calc-vbar-track");
  const bar = el("div", `calc-vbar calc-vbar--${tone}`);
  bar.style.height = "6%";
  track.appendChild(bar);
  const lbl = el("span", "calc-vbar-label", label);
  col.append(topVal, track, lbl);
  let subEl = null;
  if (initSub !== null) {
    subEl = el("span", "calc-vbar-sub tabular-nums", initSub);
    col.appendChild(subEl);
  }
  return { col, topVal, track, bar, lbl, subEl };
}

export function buildDualSimView(app, res, ctx, simKey) {
  const { data, state, ui } = app;
  const isOff = ctx.side === "offense";
  const isPair1 = simKey === "pair1";
  const wrap = el("div", "calc-sim-body");

  let cfgA;
  let cfgB;
  if (isOff && isPair1) {
    const curPd = num(ctx.attacker.pd, 0);
    const curIg = num(ctx.attacker.ignorePct, 0);
    cfgA = {
      key: "pd",
      label: "破防",
      unit: "",
      cur: curPd,
      min: 0,
      max: Math.ceil(Math.max(num(ctx.defender.def) * 1.1, curPd * 1.4, res.pdCap * 1.35, 3000) / 100) * 100,
      step: 1,
    };
    cfgB = {
      key: "ignorePct",
      label: "忽视防御",
      unit: "%",
      cur: curIg,
      min: 0,
      max: Math.min(100, Math.max(50, Math.ceil(curIg / 5) * 5 + 20)),
      step: 0.1,
    };
  } else if (isOff && !isPair1) {
    const curPen = num(ctx.attacker.pen, 0);
    const curCrit = num(ctx.attacker.crit, 0);
    cfgA = {
      key: "pen",
      label: "穿刺",
      unit: "",
      cur: curPen,
      min: 0,
      max: Math.ceil(Math.max(res.penCap * 1.2, curPen * 1.35, 3000) / 100) * 100,
      step: 1,
      markVal: res.penCap,
      markText: "100% 满线",
    };
    cfgB = {
      key: "crit",
      label: "暴击",
      unit: "",
      cur: curCrit,
      min: 0,
      max: Math.ceil(Math.max(res.critCap * 1.2, curCrit * 1.35, 3000) / 100) * 100,
      step: 1,
      markVal: res.critCap,
      markText: "75% 满线",
    };
  } else if (!isOff && isPair1) {
    const curDef = num(ctx.defender.def, 0);
    const curSkR = num(ctx.defender.skResist, 0);
    const foeSk = num(ctx.attacker.skEnh, 0);
    cfgA = {
      key: "def",
      label: "防御",
      unit: "",
      cur: curDef,
      min: 0,
      max:
        Math.ceil(
          Math.max(res.defCap ? Math.min(res.defCap * 1.1, 45000) : 25000, curDef * 1.6, 15000) / 200,
        ) * 200,
      step: 1,
    };
    cfgB = {
      key: "skResist",
      label: "技能抵挡",
      unit: "",
      cur: curSkR,
      min: 0,
      max: Math.ceil(Math.max(res.skResistCap * 1.05, curSkR * 1.5, foeSk * 1.4, 4000) / 100) * 100,
      step: 1,
      markVal: foeSk,
      markText: "持平对手技强",
    };
  } else {
    const curBlk = num(ctx.defender.block, 0);
    const curAnti = num(ctx.defender.antiCrit, 0);
    cfgA = {
      key: "block",
      label: "格挡",
      unit: "",
      cur: curBlk,
      min: 0,
      max: Math.ceil(Math.max(res.blockCap * 1.15, curBlk * 1.4, 4000) / 100) * 100,
      step: 1,
      markVal: res.blockCap,
      markText: "75% 满线",
    };
    cfgB = {
      key: "antiCrit",
      label: "抗暴击",
      unit: "",
      cur: curAnti,
      min: 0,
      max: Math.ceil(Math.max(res.antiCritCap * 1.25, curAnti * 1.4, 3000) / 100) * 100,
      step: 1,
      markVal: res.antiCritCap,
      markText: "5% 底线",
    };
  }

  let simA = cfgA.cur;
  let simB = cfgB.cur;

  function evalPair(aVal, bVal) {
    const nextAtk = Object.assign({}, ctx.attacker);
    const nextDef = Object.assign({}, ctx.defender);
    if (isOff) {
      nextAtk[cfgA.key] = aVal;
      nextAtk[cfgB.key] = bVal;
    } else {
      nextDef[cfgA.key] = aVal;
      nextDef[cfgB.key] = bVal;
    }
    return evalCombat({
      mode: ctx.mode,
      attacker: nextAtk,
      defender: nextDef,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
    });
  }

  const cornerStates = [
    evalPair(cfgA.min, cfgB.min),
    evalPair(cfgA.max, cfgB.min),
    evalPair(cfgA.min, cfgB.max),
    evalPair(cfgA.max, cfgB.max),
  ];
  const scaleCeiling =
    Math.max(res.expected, ...cornerStates.map((st) => st.expected), 1) * 1.08;
  const partCeiling =
    !isOff && isPair1
      ? Math.max(
          res.v * res.n,
          res.w,
          ...cornerStates.map((st) => Math.max(st.v * st.n, st.w)),
          1,
        ) * 1.12
      : 1;

  const stage = el("div", "calc-sim-stage");

  const leftPane = el("div", "calc-sim-pane");
  const leftHead = el("div", "calc-sim-pane__head");
  leftHead.appendChild(el("span", "calc-sim-pane__title", isOff ? "单次伤害对比" : "单次承伤对比"));
  const deltaBadge = el("span", "calc-sim-badge tabular-nums", "未改动");
  leftHead.appendChild(deltaBadge);
  const leftBars = el("div", "calc-vbar-group calc-vbar-group--2");
  const baseDmgCol = makeVBarColumn({ label: "当前", tone: "base", initVal: fmtInt(res.expected), initSub: null });
  const simDmgCol = makeVBarColumn({ label: "模拟", tone: "ok", initVal: fmtInt(res.expected), initSub: null });
  leftBars.append(baseDmgCol.col, simDmgCol.col);
  leftPane.append(leftHead, leftBars);

  const rightPane = el("div", "calc-sim-pane");
  const rightHead = el("div", "calc-sim-pane__head");
  const rightTitle = el(
    "span",
    "calc-sim-pane__title",
    isPair1 ? (isOff ? "目标防御减伤" : "承伤构成对比") : isOff ? "模拟命中分布" : "模拟受击分布",
  );
  const rightBadge = el("span", "calc-sim-badge tabular-nums", "");
  rightHead.append(rightTitle, rightBadge);

  let rightRefs = {};
  if (isPair1 && isOff) {
    const rightBars = el("div", "calc-vbar-group calc-vbar-group--2 calc-vbar-group--with-ref");
    const refLayer = el("div", "calc-vbar-ref-layer");
    const ref25 = el("div", "calc-ref-line calc-ref-line--ok");
    ref25.style.bottom = "31.25%";
    ref25.appendChild(el("span", "calc-ref-line__tag", "25% 底线"));
    refLayer.appendChild(ref25);
    rightBars.appendChild(refLayer);
    const baseDefCol = makeVBarColumn({ label: "当前减伤", tone: "base", initVal: "—", initSub: null });
    const simDefCol = makeVBarColumn({ label: "模拟减伤", tone: "norm", initVal: "—", initSub: null });
    rightBars.append(baseDefCol.col, simDefCol.col);
    rightPane.append(rightHead, rightBars);
    rightRefs = { baseDefCol, simDefCol };
  } else if (isPair1 && !isOff) {
    const rightBars = el("div", "calc-vbar-group calc-vbar-group--2");
    const atkPartCol = makeVBarColumn({ label: "攻击部分", tone: "norm", initVal: "—", initSub: null });
    const skPartCol = makeVBarColumn({ label: "技能部分", tone: "crit", initVal: "—", initSub: null });
    rightBars.append(atkPartCol.col, skPartCol.col);
    rightPane.append(rightHead, rightBars);
    rightRefs = { atkPartCol, skPartCol };
  } else {
    const rightBars = el("div", "calc-vbar-group calc-vbar-group--3");
    const blkCol = makeVBarColumn({ label: isOff ? "被格挡" : "格挡减伤", tone: "block", initVal: "—", initSub: null });
    const nrmCol = makeVBarColumn({ label: isOff ? "普通" : "普通承伤", tone: "norm", initVal: "—", initSub: null });
    const crtCol = makeVBarColumn({ label: isOff ? "暴击" : "吃暴击", tone: "crit", initVal: "—", initSub: null });
    rightBars.append(blkCol.col, nrmCol.col, crtCol.col);
    rightPane.append(rightHead, rightBars);
    rightRefs = { blkCol, nrmCol, crtCol };
  }

  stage.append(leftPane, rightPane);

  const slidersWrap = el("div", "calc-sliders");
  const makeSlider = (cfg, getVal, setVal) => {
    const row = el("div", "calc-slider-row");
    const top = el("div", "calc-slider-row__top");
    top.appendChild(el("span", "calc-slider-row__label", cfg.label));
    const valSpan = el("span", "calc-slider-row__val tabular-nums");
    top.appendChild(valSpan);

    const trackWrap = el("div", "calc-slider-track-wrap");
    const input = document.createElement("input");
    input.type = "range";
    input.id = `calc-sim-range-${cfg.key}`;
    input.name = `sim-range-${cfg.key}`;
    input.className = "calc-range";
    input.min = String(cfg.min);
    input.max = String(cfg.max);
    input.step = String(cfg.step);
    input.value = String(clamp(getVal(), cfg.min, cfg.max));
    input.setAttribute("aria-label", `模拟调整${cfg.label}`);

    const numIn = document.createElement("input");
    numIn.type = "number";
    numIn.id = `calc-sim-num-${cfg.key}`;
    numIn.name = `sim-num-${cfg.key}`;
    numIn.className = "calc-input calc-slider-num tabular-nums";
    numIn.min = String(cfg.min);
    numIn.max = String(cfg.max);
    numIn.step = String(cfg.step);
    numIn.inputMode = cfg.step < 1 ? "decimal" : "numeric";
    numIn.value = String(Number(clamp(getVal(), cfg.min, cfg.max).toFixed(cfg.step < 1 ? 1 : 0)));
    numIn.setAttribute("aria-label", `精确输入${cfg.label}`);

    const onDragStart = () => stage.classList.add("is-dragging");
    const onDragEnd = () => stage.classList.remove("is-dragging");
    input.addEventListener("pointerdown", onDragStart);
    input.addEventListener("pointerup", onDragEnd);
    input.addEventListener("pointercancel", onDragEnd);
    input.addEventListener("blur", onDragEnd);
    input.addEventListener("input", () => {
      const v = Number(input.value);
      setVal(v);
      numIn.value = String(Number(v.toFixed(cfg.step < 1 ? 1 : 0)));
      sync();
    });
    numIn.addEventListener("input", () => {
      const raw = numIn.value.trim();
      if (raw === "") return;
      const v = Number(raw);
      if (!Number.isFinite(v)) return;
      const cl = clamp(v, cfg.min, cfg.max);
      setVal(cl);
      input.value = String(cl);
      sync();
    });
    const clampNumBack = () => {
      const v = clamp(getVal(), cfg.min, cfg.max);
      numIn.value = String(Number(v.toFixed(cfg.step < 1 ? 1 : 0)));
    };
    numIn.addEventListener("change", clampNumBack);
    numIn.addEventListener("blur", clampNumBack);

    trackWrap.appendChild(input);
    let markEl = null;
    if (cfg.markVal !== undefined && cfg.markVal > cfg.min && cfg.markVal <= cfg.max) {
      markEl = el("span", "calc-slider-mark");
      markEl.style.left = `${((cfg.markVal - cfg.min) / (cfg.max - cfg.min)) * 100}%`;
      markEl.setAttribute("title", `${cfg.markText}: ${fmtInt(cfg.markVal)}`);
      trackWrap.appendChild(markEl);
    } else if (cfg.key === "pd") {
      markEl = el("span", "calc-slider-mark");
      trackWrap.appendChild(markEl);
    }
    const ctrlLine = el("div", "calc-slider-ctrl");
    ctrlLine.append(trackWrap, numIn);
    row.append(top, ctrlLine);
    return { row, input, numIn, valSpan, markEl, cfg };
  };

  const sA = makeSlider(
    cfgA,
    () => simA,
    (v) => {
      simA = v;
    },
  );
  const sB = makeSlider(
    cfgB,
    () => simB,
    (v) => {
      simB = v;
    },
  );
  slidersWrap.append(sA.row, sB.row);

  const actionsRow = el("div", "calc-sim-actions");
  const addSnapBtn = (text, fn) => {
    const btn = el("button", "calc-action-btn", text);
    btn.type = "button";
    btn.addEventListener("click", () => {
      fn();
      sA.input.value = String(clamp(simA, cfgA.min, cfgA.max));
      sB.input.value = String(clamp(simB, cfgB.min, cfgB.max));
      sA.numIn.value = String(Number(clamp(simA, cfgA.min, cfgA.max).toFixed(cfgA.step < 1 ? 1 : 0)));
      sB.numIn.value = String(Number(clamp(simB, cfgB.min, cfgB.max).toFixed(cfgB.step < 1 ? 1 : 0)));
      sync();
    });
    actionsRow.appendChild(btn);
  };

  if (isOff && isPair1) {
    addSnapBtn("拉满破防", () => {
      const igF = 1 - clamp(simB, 0, 100) / 100;
      const needPd = igF > 1e-12 ? Math.max(0, Math.ceil(num(ctx.defender.def) - res.pierceFloorD / igF)) : 0;
      simA = Math.min(cfgA.max, needPd);
    });
  } else if (isOff && !isPair1) {
    addSnapBtn("拉满穿刺", () => {
      simA = Math.min(cfgA.max, Math.ceil(res.penCap));
    });
    addSnapBtn("拉满暴击", () => {
      simB = Math.min(cfgB.max, Math.ceil(res.critCap));
    });
  } else if (!isOff && isPair1) {
    addSnapBtn("技抵拉齐技强", () => {
      simB = Math.min(cfgB.max, Math.ceil(num(ctx.attacker.skEnh)));
    });
  } else {
    addSnapBtn("压满抗暴击", () => {
      simB = Math.min(cfgB.max, Math.ceil(res.antiCritCap));
    });
  }

  const resetBtn = el("button", "calc-action-btn", "重置");
  resetBtn.type = "button";
  resetBtn.addEventListener("click", () => {
    simA = cfgA.cur;
    simB = cfgB.cur;
    sA.input.value = String(clamp(simA, cfgA.min, cfgA.max));
    sB.input.value = String(clamp(simB, cfgB.min, cfgB.max));
    sA.numIn.value = String(Number(clamp(simA, cfgA.min, cfgA.max).toFixed(cfgA.step < 1 ? 1 : 0)));
    sB.numIn.value = String(Number(clamp(simB, cfgB.min, cfgB.max).toFixed(cfgB.step < 1 ? 1 : 0)));
    sync();
  });

  const applyBtn = el("button", "calc-action-btn calc-action-btn--accent", "用到我的面板");
  applyBtn.type = "button";
  if (ui.isPreviewBannerVisible) {
    applyBtn.disabled = true;
    applyBtn.title = "预览分享面板中，点顶部保存或退出后可写入";
  }
  applyBtn.addEventListener("click", () => {
    if (ui.isPreviewBannerVisible) return;
    const slot = isOff ? "myOffense" : "myDefense";
    const targetObj = isOff ? state.myOffense : state.myDefense;
    ui.importUndoByTarget[slot] = {
      prevPanel: clone(targetObj),
      prevImportMeta: state.importMeta?.[slot] ? clone(state.importMeta[slot]) : null,
    };
    targetObj[cfgA.key] = simA;
    targetObj[cfgB.key] = simB;
    const meta = state.importMeta?.[slot];
    if (meta && Array.isArray(meta.carryKeys)) {
      meta.carryKeys = meta.carryKeys.filter((k) => k !== cfgA.key && k !== cfgB.key);
      if (meta.carryKeys.length === 0) meta.reviewed = true;
    }
    ui.panelNotice = {
      tone: "ok",
      text: `已将模拟值（${cfgA.label} ${fmtNum(simA, 1)}${cfgA.unit}、${cfgB.label} ${fmtNum(simB, 1)}${cfgB.unit}）写入我的面板。`,
      undoTargetKey: slot,
    };
    ui.isSampleBannerVisible = false;
    ui.isUsingDefaultOffenseSample = false;
    app.persist();
    app.renderBanners();
    app.renderInputColumn();
    app.renderResultColumn();
  });
  actionsRow.append(resetBtn, applyBtn);

  const readout = el("p", "calc-sim-readout tabular-nums");

  function fmtSliderLabel(cfg, v) {
    const diff = v - cfg.cur;
    const vStr = cfg.unit ? `${Number(v.toFixed(1))}${cfg.unit}` : fmtInt(v);
    if (Math.abs(diff) < 1e-6) return `${vStr}（当前）`;
    const dStr = cfg.unit
      ? `${diff > 0 ? "+" : ""}${Number(diff.toFixed(1))}${cfg.unit}`
      : `${diff > 0 ? "+" : ""}${fmtInt(diff)}`;
    return `${vStr}（${dStr}）`;
  }

  function sync() {
    const simRes = evalPair(simA, simB);

    const changed = Math.abs(simA - cfgA.cur) > 1e-6 || Math.abs(simB - cfgB.cur) > 1e-6;
    applyBtn.disabled = !changed;
    resetBtn.disabled = !changed;

    sA.valSpan.textContent = fmtSliderLabel(cfgA, simA);
    sB.valSpan.textContent = fmtSliderLabel(cfgB, simB);

    if (isOff && isPair1 && sA.markEl) {
      const igF = 1 - clamp(simB, 0, 100) / 100;
      const pCap = igF > 1e-12 ? Math.max(0, num(ctx.defender.def) - simRes.pierceFloorD / igF) : 0;
      if (pCap > 0 && pCap <= cfgA.max) {
        sA.markEl.hidden = false;
        sA.markEl.style.left = `${(pCap / cfgA.max) * 100}%`;
        sA.markEl.setAttribute("title", `破防满线: ${fmtInt(pCap)}`);
      } else {
        sA.markEl.hidden = true;
      }
    }

    baseDmgCol.bar.style.height = `${clamp((res.expected / scaleCeiling) * 100, 8, 96)}%`;
    simDmgCol.bar.style.height = `${clamp((simRes.expected / scaleCeiling) * 100, 8, 96)}%`;
    baseDmgCol.topVal.textContent = fmtInt(res.expected);
    simDmgCol.topVal.textContent = fmtInt(simRes.expected);

    const relPct = isOff
      ? res.expected > 0
        ? (simRes.expected / res.expected - 1) * 100
        : 0
      : simRes.expected > 0
        ? (res.expected / simRes.expected - 1) * 100
        : 0;
    simDmgCol.bar.className = `calc-vbar ${relPct > 0.01 ? "calc-vbar--ok" : relPct < -0.01 ? "calc-vbar--danger" : "calc-vbar--norm"}`;
    if (Math.abs(relPct) <= 0.01) {
      deltaBadge.textContent = "与当前持平";
      deltaBadge.className = "calc-sim-badge tabular-nums";
    } else if (relPct > 0) {
      deltaBadge.textContent = isOff ? `伤害 +${relPct.toFixed(2)}%` : `多扛 +${relPct.toFixed(2)}%`;
      deltaBadge.className = "calc-sim-badge calc-sim-badge--ok tabular-nums";
    } else {
      deltaBadge.textContent = isOff ? `伤害 ${relPct.toFixed(2)}%` : `少扛 ${relPct.toFixed(2)}%`;
      deltaBadge.className = "calc-sim-badge calc-sim-badge--danger tabular-nums";
    }

    if (isPair1 && isOff) {
      rightRefs.baseDefCol.bar.style.height = `${clamp((res.defRatio / 0.8) * 100, 10, 100)}%`;
      rightRefs.simDefCol.bar.style.height = `${clamp((simRes.defRatio / 0.8) * 100, 10, 100)}%`;
      rightRefs.baseDefCol.topVal.textContent = `${(res.defRatio * 100).toFixed(1)}%`;
      rightRefs.simDefCol.topVal.textContent = `${(simRes.defRatio * 100).toFixed(1)}%`;

      const pierced = simRes.defRatio <= 0.25 + 1e-9;
      const overPd = Math.max(0, simA - simRes.pdCap);
      const overIg = Math.max(0, simB - simRes.ignoreCap);
      const hasOverflow = pierced && (overPd >= 50 || overIg >= 0.5);
      rightRefs.simDefCol.bar.className = `calc-vbar ${pierced ? (hasOverflow ? "calc-vbar--warn" : "calc-vbar--ok") : "calc-vbar--norm"}`;
      if (hasOverflow) {
        rightBadge.textContent = "破防已满 · 有溢出";
        rightBadge.className = "calc-sim-badge calc-sim-badge--warn tabular-nums";
        readout.textContent = `破防已拉满（目标减伤见底 25%）：可少堆约 ${fmtInt(overPd)} 点破防，或把忽视降到 ${simRes.ignoreCap.toFixed(1)}%（省下的换成暴击或攻击更赚）。`;
      } else if (pierced) {
        rightBadge.textContent = "破防刚好满（25%）";
        rightBadge.className = "calc-sim-badge calc-sim-badge--ok tabular-nums";
        readout.textContent = `目标防御减伤已降至最低 25%，单次伤害 ${fmtInt(simRes.expected)}（${relPct >= 0 ? "+" : ""}${relPct.toFixed(2)}%），没有明显溢出。`;
      } else {
        const needMorePd = Math.ceil(Math.max(0, simRes.pdCap - simA));
        const needIg = simRes.ignoreCap;
        rightBadge.textContent = `差 ${fmtInt(needMorePd)} 破防拉满`;
        rightBadge.className = "calc-sim-badge tabular-nums";
        readout.textContent = `当前模拟减伤 ${(simRes.defRatio * 100).toFixed(1)}%，再补 ${fmtInt(needMorePd)} 点破防（或把忽视拉到 ${needIg.toFixed(1)}%）就能拉满破防（减伤见底 25%）。`;
      }
    } else if (isPair1 && !isOff) {
      const atkPart = simRes.v * simRes.n;
      const skPart = simRes.w;
      const totalBase = Math.max(simRes.x, 1);
      const atkPct = (atkPart / totalBase) * 100;
      const skPct = (skPart / totalBase) * 100;
      rightRefs.atkPartCol.bar.style.height = `${clamp((atkPart / partCeiling) * 100, 6, 96)}%`;
      rightRefs.skPartCol.bar.style.height = `${clamp((skPart / partCeiling) * 100, 6, 96)}%`;
      rightRefs.atkPartCol.topVal.textContent = `${atkPct.toFixed(0)}%`;
      rightRefs.skPartCol.topVal.textContent = `${skPct.toFixed(0)}%`;
      rightRefs.atkPartCol.lbl.textContent = `攻击段 ${fmtInt(atkPart)}`;
      rightRefs.skPartCol.lbl.textContent = `技能段 ${fmtInt(skPart)}`;

      const pierced = simRes.defRatio <= 0.25 + 1e-9;
      const dmgPct = res.expected > 0 ? (simRes.expected / res.expected - 1) * 100 : 0;
      const defDeltaNote = changed
        ? `（承伤 ${dmgPct >= 0 ? "+" : ""}${dmgPct.toFixed(2)}%，等价${relPct >= 0 ? "多扛 +" : "少扛 "}${Math.abs(relPct).toFixed(2)}%）`
        : "";
      rightRefs.atkPartCol.bar.className = `calc-vbar ${pierced ? "calc-vbar--danger" : "calc-vbar--norm"}`;
      rightBadge.textContent = pierced ? "防御见底（25%）" : `攻击段减伤 ${(simRes.defRatio * 100).toFixed(1)}%`;
      rightBadge.className = `calc-sim-badge ${pierced ? "calc-sim-badge--danger" : "calc-sim-badge--ok"} tabular-nums`;
      readout.textContent = `防御只砍攻击段（占 ${atkPct.toFixed(0)}%），技能抵挡只砍技能段（占 ${skPct.toFixed(0)}%）；当前模拟单次承伤 ${fmtInt(simRes.expected)}${defDeltaNote}。`;
    } else {
      const [pBlkS, pNrmS, pCrtS] = formatProbTriplet(simRes.pBlock, simRes.pNorm, simRes.pCrit, 1);
      rightRefs.blkCol.bar.style.height = `${clamp(simRes.pBlock * 100, 3, 100)}%`;
      rightRefs.nrmCol.bar.style.height = `${clamp(simRes.pNorm * 100, 3, 100)}%`;
      rightRefs.crtCol.bar.style.height = `${clamp(simRes.pCrit * 100, 3, 100)}%`;
      rightRefs.blkCol.topVal.textContent = `${pBlkS}%`;
      rightRefs.nrmCol.topVal.textContent = `${pNrmS}%`;
      rightRefs.crtCol.topVal.textContent = `${pCrtS}%`;

      if (isOff) {
        const penFull = simRes.p >= 1 - 1e-9;
        const critFull = simRes.r >= 0.75 - 1e-9;
        rightBadge.textContent = `不格挡 ${(simRes.p * 100).toFixed(1)}% · 出手暴击 ${(simRes.r * 100).toFixed(1)}%`;
        rightBadge.className = `calc-sim-badge ${penFull || critFull ? "calc-sim-badge--warn" : "calc-sim-badge--ok"} tabular-nums`;
        const capNotes = [];
        if (simA > simRes.penCap + 50) capNotes.push(`穿刺溢出约 ${fmtInt(simA - simRes.penCap)}`);
        if (simB > simRes.critCap + 50) capNotes.push(`暴击溢出约 ${fmtInt(simB - simRes.critCap)}`);
        readout.textContent = capNotes.length
          ? `${capNotes.join("，")}；不被格挡 ${(simRes.p * 100).toFixed(1)}%（满 100%）× 出手暴击 ${(simRes.r * 100).toFixed(1)}%（满 75%）= 实战暴击 ${pCrtS}%。`
          : `不被格挡 ${(simRes.p * 100).toFixed(1)}%（满 100%）× 出手暴击 ${(simRes.r * 100).toFixed(1)}%（满 75%）= 实战暴击 ${pCrtS}%。`;
      } else {
        const blkRate = (1 - simRes.p) * 100;
        const dmgPct = res.expected > 0 ? (simRes.expected / res.expected - 1) * 100 : 0;
        const defDeltaNote = changed
          ? `（承伤 ${dmgPct >= 0 ? "+" : ""}${dmgPct.toFixed(2)}%，等价${relPct >= 0 ? "多扛 +" : "少扛 "}${Math.abs(relPct).toFixed(2)}%）`
          : "";
        rightBadge.textContent = `格挡 ${blkRate.toFixed(1)}%/75% · 对面暴击 ${(simRes.r * 100).toFixed(1)}%`;
        rightBadge.className = "calc-sim-badge calc-sim-badge--ok tabular-nums";
        readout.textContent = `格挡 ${fmtInt(simA)}（格挡率 ${blkRate.toFixed(1)}%）+ 抗暴击 ${fmtInt(simB)}（把对面出手暴击压到 ${(simRes.r * 100).toFixed(1)}%，最低 5%），单次承伤 ${fmtInt(simRes.expected)}${defDeltaNote}。`;
      }
    }
  }

  sync();
  wrap.append(stage, slidersWrap, actionsRow, readout);
  return wrap;
}

export function buildStepsView(app, res, ctx) {
  const { data, ui } = app;
  const isOff = ctx.side === "offense";
  const opts = isOff ? STEP_STATS_OFFENSE : STEP_STATS_DEFENSE;
  let chosen = ui.activeStepStat[ctx.side];
  if (!opts.some((o) => o.key === chosen)) {
    chosen = opts[0].key;
    ui.activeStepStat[ctx.side] = chosen;
  }

  const wrap = el("div", "calc-sim-body");
  const ctrl = el("div", "calc-step-ctrl");
  const selWrap = el("label", "calc-inline-select");
  selWrap.appendChild(el("span", "calc-inline-select__label", "观察属性"));
  const sel = el("select", "calc-select");
  sel.id = `calc-step-stat-${ctx.side}`;
  sel.name = `step-stat-${ctx.side}`;
  selWrap.htmlFor = sel.id;
  opts.forEach((o) => {
    const opt = el("option", "", o.unit ? `${o.label} (${o.unit})` : o.label);
    opt.value = o.key;
    if (o.key === chosen) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.addEventListener("change", () => {
    ui.activeStepStat[ctx.side] = sel.value;
    ui.selectedStepIdx = 1;
    app.renderResultColumn();
  });
  selWrap.appendChild(sel);

  const stepData = buildStepBars({
    side: ctx.side,
    mode: ctx.mode,
    statKey: chosen,
    attacker: ctx.attacker,
    defender: ctx.defender,
    pathwayMul: ctx.pathwayMul,
    combatTable: data.combat,
    maxHp: ctx.maxHp,
  });
  const statLabel = opts.find((o) => o.key === chosen)?.label || chosen;
  const trendLabel =
    stepData.trend === "increasing"
      ? "走势：越堆越赚（封顶前递增）"
      : stepData.trend === "diminishing"
        ? "走势：越堆越稀释（边际递减）"
        : stepData.trend === "steady"
          ? "走势：各档收益接近"
          : stepData.trend === "flat"
            ? "走势：已封顶或未出盲区"
            : "走势：看分档净增";
  ctrl.append(
    selWrap,
    el("span", "calc-step-hint tabular-nums", `每档 +${fmtDelta(chosen, stepData.stepSize)} · ${trendLabel}`),
  );

  const chart = el("div", "calc-step-bars");
  const readout = el("p", "calc-sim-readout tabular-nums");

  if (!isOff && chosen === "maxHp" && ctx.maxHp <= 0) {
    readout.textContent = "先在左侧填上「最大生命值」，就能看每多堆 1 万血能多扛多少伤害。";
    wrap.append(ctrl, readout);
    return wrap;
  }

  const maxPct = Math.max(stepData.maxCumPct, 1);
  const colEls = [];
  const barRefs = [];

  function buildSynergyHint(delta) {
    const nextAtk = Object.assign({}, ctx.attacker);
    const nextDef = Object.assign({}, ctx.defender);
    if (isOff) nextAtk[chosen] = num(nextAtk[chosen], 0) + delta;
    else nextDef[chosen] = num(nextDef[chosen], 0) + delta;
    const nextState = evalCombat({
      mode: ctx.mode,
      attacker: nextAtk,
      defender: nextDef,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
    });
    const pairKey =
      isOff && (chosen === "pd" || chosen === "ignorePct")
        ? "atk"
        : isOff && (chosen === "crit" || chosen === "pen")
          ? "critDmg"
          : isOff && chosen === "critDmg"
            ? "crit"
            : !isOff && chosen === "def"
              ? "skResist"
              : !isOff && chosen === "skResist"
                ? "def"
                : null;
    if (!pairKey) return "";
    const bSol = solveDeltaForOnePct({
      side: ctx.side,
      mode: ctx.mode,
      statKey: pairKey,
      attacker: ctx.attacker,
      defender: ctx.defender,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
      maxHp: ctx.maxHp,
    });
    const nSol = solveDeltaForOnePct({
      side: ctx.side,
      mode: ctx.mode,
      statKey: pairKey,
      attacker: nextAtk,
      defender: nextDef,
      pathwayMul: ctx.pathwayMul,
      combatTable: data.combat,
      maxHp: ctx.maxHp,
    });
    if (!bSol.delta || !nSol.delta) return "";
    const dropPct = (1 - nSol.delta / bSol.delta) * 100;
    if (dropPct < 1) return "";
    const seg = getSegmentShare(nextState);
    if (chosen === "pd" || chosen === "ignorePct") {
      return ` 联动：此时攻击段占 ${seg.atkPct.toFixed(0)}%，「攻击」+1% 所需点数同步降低 ${dropPct.toFixed(0)}%。`;
    }
    if (chosen === "crit" || chosen === "pen") {
      return ` 联动：此时实战暴击升至 ${(nextState.pCrit * 100).toFixed(1)}%，「暴伤」+1% 所需同步降低 ${dropPct.toFixed(0)}%。`;
    }
    if (chosen === "critDmg") {
      return ` 联动：「暴击」+1% 所需点数同步降低 ${dropPct.toFixed(0)}%。`;
    }
    if (chosen === "def") {
      return ` 联动：此时技能段占 ${seg.skPct.toFixed(0)}%，「技能抵挡」+1% 所需降低 ${dropPct.toFixed(0)}%（别只堆防御）。`;
    }
    return ` 联动：此时攻击段占 ${seg.atkPct.toFixed(0)}%，「防御」+1% 所需降低 ${dropPct.toFixed(0)}%。`;
  }

  function updateStepReadout(idx) {
    const it = stepData.items[idx] || stepData.items[1];
    colEls.forEach((c, i) => {
      c.classList.toggle("is-selected", i === idx);
      c.setAttribute("aria-pressed", i === idx ? "true" : "false");
    });
    if (it.index === 0) {
      readout.textContent = `当前${statLabel} ${fmtNum(it.val)}${PCT_KEYS.has(chosen) ? "%" : ""}，${isOff ? "预计单次伤害" : "预计单次承伤"} ${fmtInt(it.expected)}（基准线）。`;
      return;
    }
    const nextIt = stepData.items[idx + 1];
    const nextCapHint = nextIt && nextIt.status === "capped" ? "；再往后堆就封顶没收益了。" : "。";
    if (it.status === "capped") {
      readout.textContent = `${statLabel}加到 ${fmtNum(it.val)}${PCT_KEYS.has(chosen) ? "%" : ""}（+${fmtDelta(chosen, it.delta)}）：已经堆满上限，这一档收益 +0%${it.cumPct > 0 ? `（前面累计已赚 +${it.cumPct.toFixed(2)}%）` : ""}。`;
    } else if (it.status === "blind") {
      readout.textContent = `${statLabel}加到 ${fmtNum(it.val)}${PCT_KEYS.has(chosen) ? "%" : ""}（+${fmtDelta(chosen, it.delta)}）：还没脱离底线/溢出盲区，本档 +0%，继续往右加才会开始生效。`;
    } else {
      const unit = PCT_KEYS.has(chosen) ? "%" : "";
      const syn = buildSynergyHint(it.delta);
      if (isOff) {
        readout.textContent = `${statLabel}再堆 +${fmtDelta(chosen, it.delta)} 到 ${fmtNum(it.val)}${unit}：伤害涨到 ${fmtInt(it.expected)}（累计 +${it.cumPct.toFixed(2)}%），较上一档再提 +${it.marginalPct.toFixed(2)}%${nextCapHint}${syn}`;
      } else if (chosen === "maxHp") {
        readout.textContent = `最大生命值再堆 +${fmtDelta(chosen, it.delta)} 到 ${fmtNum(it.val)}：累计多扛 +${it.cumPct.toFixed(2)}%，较上一档多扛 +${it.marginalPct.toFixed(2)}%。`;
      } else {
        readout.textContent = `${statLabel}再堆 +${fmtDelta(chosen, it.delta)} 到 ${fmtNum(it.val)}${unit}：承伤降到 ${fmtInt(it.expected)}（承伤 ${it.dmgChangePct.toFixed(2)}%，累计多扛 +${it.cumPct.toFixed(2)}%），较上一档多扛 +${it.marginalPct.toFixed(2)}%${nextCapHint}${syn}`;
      }
    }
  }

  stepData.items.forEach((it) => {
    const btn = el("button", "calc-step-col");
    btn.type = "button";
    btn.setAttribute("aria-pressed", it.index === ui.selectedStepIdx ? "true" : "false");
    const stepSummary =
      it.index === 0
        ? "当前基准"
        : it.status === "capped"
          ? `+${fmtDelta(chosen, it.delta)}，已封顶`
          : it.status === "blind"
            ? `+${fmtDelta(chosen, it.delta)}，未生效`
            : `+${fmtDelta(chosen, it.delta)}，累计 +${it.cumPct.toFixed(1)}%`;
    btn.setAttribute("aria-label", `${statLabel} ${stepSummary}`);
    const top = el(
      "span",
      `calc-vbar-top tabular-nums ${it.status === "gain" ? "is-ok" : it.status === "blind" ? "is-warn" : ""}`,
      it.index === 0
        ? "基准"
        : it.status === "capped"
          ? "已封顶"
          : it.status === "blind"
            ? "未生效"
            : `+${it.cumPct.toFixed(1)}%`,
    );
    const track = el("div", "calc-vbar-track calc-vbar-track--step");
    const toneClass =
      it.status === "base"
        ? "calc-vbar--base"
        : it.status === "capped"
          ? "calc-vbar--capped"
          : it.status === "blind"
            ? "calc-vbar--blind"
            : "calc-vbar--ok";
    const bar = el("div", `calc-vbar ${toneClass}`);
    const targetH =
      it.index === 0
        ? 16
        : it.status === "blind"
          ? 16
          : stepData.maxCumPct <= 1e-4
            ? 16
            : clamp(16 + (it.cumPct / maxPct) * 80, 18, 96);
    bar.style.height = "6%";
    barRefs.push({ bar, targetH });
    track.appendChild(bar);

    const xLbl = el("span", "calc-vbar-label tabular-nums", fmtStepTick(chosen, it.delta));
    const mLbl = el(
      "span",
      "calc-vbar-sub tabular-nums",
      it.index === 0 ? "当前" : it.status === "gain" ? `本档+${it.marginalPct.toFixed(1)}%` : "+0%",
    );

    btn.append(top, track, xLbl, mLbl);
    btn.addEventListener("click", () => {
      ui.selectedStepIdx = it.index;
      updateStepReadout(it.index);
    });
    btn.addEventListener("pointerenter", () => {
      ui.selectedStepIdx = it.index;
      updateStepReadout(it.index);
    });
    colEls.push(btn);
    chart.appendChild(btn);
  });

  updateStepReadout(clamp(ui.selectedStepIdx, 0, stepData.items.length - 1));

  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => {
      barRefs.forEach(({ bar, targetH }) => {
        bar.style.height = `${targetH}%`;
      });
    });
  } else {
    barRefs.forEach(({ bar, targetH }) => {
      bar.style.height = `${targetH}%`;
    });
  }

  wrap.append(ctrl, chart, readout);
  return wrap;
}

export function renderSimBlock(app, res, ctx) {
  const { ui } = app;
  const isOff = ctx.side === "offense";
  const card = el("div", "calc-block calc-sim-block");
  const head = el("div", "calc-block__head calc-block__head--row");
  const titleWrap = el("div", "calc-sim-title-wrap");
  titleWrap.append(
    el("h3", "calc-block__title", "实时模拟推演"),
    el("span", "calc-block__sub", "拉动滑块或点柱子，实时看伤害和概率怎么变"),
  );

  const switcher = el("div", "calc-mini-switch");
  switcher.setAttribute("role", "tablist");
  switcher.setAttribute("aria-label", "实时推演视图");
  const tabDefs = isOff
    ? [
        { id: "pair1", label: "破防 ↔ 忽视" },
        { id: "pair2", label: "穿刺 ↔ 暴击" },
        { id: "steps", label: "分档走势" },
      ]
    : [
        { id: "pair1", label: "防御 ↔ 技能抵挡" },
        { id: "pair2", label: "格挡 ↔ 抗暴击" },
        { id: "steps", label: "分档走势" },
      ];
  tabDefs.forEach((c) => {
    const active = ui.activeSimTab === c.id;
    const btn = el("button", "calc-mini-btn", c.label);
    btn.type = "button";
    btn.id = `calc-sim-tab-${c.id}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", active ? "true" : "false");
    btn.tabIndex = active ? 0 : -1;
    if (active) btn.classList.add("is-active");
    btn.addEventListener("click", () => {
      if (ui.activeSimTab === c.id) return;
      ui.activeSimTab = c.id;
      ui.selectedStepIdx = 1;
      app.renderResultColumn();
    });
    switcher.appendChild(btn);
  });
  bindTablistKeys(switcher);
  head.append(titleWrap, switcher);
  card.appendChild(head);

  if (ui.activeSimTab === "steps") {
    card.appendChild(buildStepsView(app, res, ctx));
  } else {
    card.appendChild(buildDualSimView(app, res, ctx, ui.activeSimTab));
  }
  return card;
}
