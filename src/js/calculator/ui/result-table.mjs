/* ui/result-table.mjs — +1% Matrix, XMat Rank, Multi-PK & Sealed Trial (zero innerHTML). */

import { clamp, num } from "../engine/math.mjs";
import { evalCombat, getSegmentShare } from "../engine/combat.mjs";
import { analyzeStatRow, solveDeltaForOnePct } from "../engine/solver.mjs";
import { compareChoice, compareSwap } from "../engine/compare.mjs";
import { NON_ROLLABLE_STAT_NOTES, SEALED_ARTIFACTS, computeXmatRollGains, evalSealedLoadout, scaleOpponentStatsForDivinity } from "../engine/scaling.mjs";
import { DEFENSE_SOLVE_KEYS, OFFENSE_SOLVE_KEYS_PVE, OFFENSE_SOLVE_KEYS_PVP, PCT_KEYS } from "../state/schema.mjs";
import { findPathway } from "../state/store.mjs";
import { bindTablistKeys, el, fallbackCopy, fmtDelta, fmtInt, fmtNum } from "./dom.mjs";

const NON_ROLLABLE = new Set(["monsterSup", "pathSup", "pathResist", "armorBreak", "lastDmg", "lastResist"]);
const SATS = [{ v: 0.5, label: "50%" }, { v: 0.75, label: "75%" }, { v: 0.875, label: "87.5%" }, { v: 1, label: "100%" }];
const SEALED_LVS = [{ lv: 48, label: "48级" }, { lv: 49, label: "49级" }, { lv: 51, label: "51级" }, { lv: 60, label: "60级" }, { lv: 70, label: "70级(满)" }];
const SEALED_GRADES = [{ star: 1, label: "3级" }, { star: 2, label: "2级" }, { star: 3, label: "1级" }];

const fmtPctS = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
const optsFor = (side, mode) => (side === "offense" ? (mode === "pve" ? OFFENSE_SOLVE_KEYS_PVE : OFFENSE_SOLVE_KEYS_PVP) : DEFENSE_SOLVE_KEYS);
const tag = (cls, txt) => el("span", `calc-stage-tag calc-stage-tag--${cls}`, txt);

function mkTabs(idPfx, ariaLabel, items, activeId, onPick) {
  const sw = el("div", "calc-mini-switch");
  sw.setAttribute("role", "tablist");
  sw.setAttribute("aria-label", ariaLabel);
  items.forEach((m) => {
    const on = activeId === m.id;
    const b = el("button", `calc-mini-btn ${on ? "is-active" : ""}`, m.label);
    b.type = "button";
    b.id = `${idPfx}-${m.id}`;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", on ? "true" : "false");
    b.tabIndex = on ? 0 : -1;
    b.addEventListener("click", () => { if (!on) onPick(m.id); });
    sw.appendChild(b);
  });
  bindTablistKeys(sw);
  return sw;
}

function mkNumIn(id, cls, val, aria, onInput) {
  const inp = document.createElement("input");
  inp.type = "number";
  inp.id = id;
  inp.name = id;
  inp.className = `calc-input tabular-nums ${cls || ""}`;
  inp.min = "0";
  inp.step = "any";
  inp.value = String(val);
  inp.setAttribute("aria-label", aria);
  inp.addEventListener("input", () => { const n = Number(inp.value); onInput(Number.isFinite(n) && n >= 0 ? n : 0); });
  return inp;
}

function mkStatSel(id, cls, opts, curKey, aria, onChange) {
  const sel = el("select", `calc-select ${cls || ""}`);
  sel.id = id;
  sel.name = id;
  sel.setAttribute("aria-label", aria);
  opts.forEach((o) => {
    const opt = el("option", "", o.unit ? `${o.label}(${o.unit})` : o.label);
    opt.value = o.key;
    if (o.key === curKey) opt.selected = true;
    sel.appendChild(opt);
  });
  if (onChange) sel.addEventListener("change", () => onChange(sel.value));
  return sel;
}

export function makeSatBar(ui, onSelect) {
  const bar = el("div", "calc-xmat-bar");
  bar.appendChild(el("span", "calc-xmat-bar__label", "词条档位饱和度"));
  const chips = el("div", "calc-xmat-chips");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "非凡物质词条档位");
  SATS.forEach((s) => {
    const on = Math.abs((ui.xmatSat || 1) - s.v) < 1e-4;
    const b = el("button", `calc-xmat-chip ${on ? "is-active" : ""}`, s.label);
    b.type = "button";
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.addEventListener("click", () => { if (!on) { ui.xmatSat = s.v; onSelect(); } });
    chips.appendChild(b);
  });
  bar.appendChild(chips);
  return bar;
}

function solvedTxt(key, sol) {
  if (sol.status === "normal") return `+${fmtDelta(key, sol.delta)}`;
  if (sol.status === "wake_then_gain") return `盲区+${fmtDelta(key, sol.wakeDelta)}`;
  if (sol.status === "partial_cap") return `剩${fmtDelta(key, sol.deltaCap)}`;
  if (sol.status === "unset") return "填血显示";
  return "已满";
}

function ensureMultiSwap(ui, side, opts) {
  if (!ui.multiSwap || typeof ui.multiSwap !== "object") ui.multiSwap = {};
  if (!ui.multiSwap[side]?.left || !ui.multiSwap[side]?.right) {
    ui.multiSwap[side] = side === "offense"
      ? { left: [{ key: "pd", amt: 300 }], right: [{ key: "crit", amt: 350 }] }
      : { left: [{ key: "def", amt: 400 }], right: [{ key: "skResist", amt: 150 }] };
  }
  const ms = ui.multiSwap[side];
  for (const list of [ms.left, ms.right]) list.forEach((it) => { if (!opts.some((o) => o.key === it.key)) it.key = opts[0].key; });
  return ms;
}

function ensureSealedSim(ui) {
  if (!ui.sealedSim || typeof ui.sealedSim !== "object") ui.sealedSim = { activeIds: [], lv: 70, star: 2 };
  const s = ui.sealedSim;
  if (!Array.isArray(s.activeIds)) s.activeIds = [];
  if (s.star !== 1 && s.star !== 2 && s.star !== 3) s.star = 2;
  const n = Number(s.lv);
  s.lv = Number.isFinite(n) && n >= 1 && n <= 70 ? Math.round(n) : 70;
  return s;
}

function evalMultiSwap({ side, mode, left, right, ctx, combatTable }) {
  const isOff = side === "offense";
  const nextAtk = { ...ctx.attacker };
  const nextDef = { ...ctx.defender };
  const target = isOff ? nextAtk : nextDef;
  const baseHp = Math.max(0, num(ctx.maxHp, 0));
  let nextHp = baseHp;
  let touchedHp = false;
  const apply = (list, sign) => list.forEach((r) => {
    const amt = Math.max(0, num(r.amt, 0));
    if (!r.key || amt <= 0) return;
    if (!isOff && r.key === "maxHp") { nextHp = Math.max(0, nextHp + sign * amt); touchedHp = true; }
    else target[r.key] = Math.max(0, num(target[r.key], 0) + sign * amt);
  });
  apply(left, -1);
  apply(right, 1);
  const baseE = evalCombat({ mode, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable }).expected;
  const nextE = evalCombat({ mode, attacker: nextAtk, defender: nextDef, pathwayMul: ctx.pathwayMul, combatTable }).expected;
  const dmgDeltaPct = baseE > 0 ? (nextE / baseE - 1) * 100 : 0;
  if (!isOff && touchedHp) {
    if (baseHp <= 0) return { needsHp: true };
    const ehp0 = baseE > 0 ? baseHp / baseE : 0;
    const ehp1 = nextE > 0 ? nextHp / nextE : 0;
    return { needsHp: false, baseE, nextE, baseHp, nextHp, hpMode: true, dmgDeltaPct, netPct: ehp0 > 0 ? (ehp1 / ehp0 - 1) * 100 : 0 };
  }
  const netPct = baseE > 0 && nextE > 0 ? (isOff ? nextE / baseE - 1 : baseE / nextE - 1) * 100 : 0;
  return { needsHp: false, baseE, nextE, baseHp, nextHp, hpMode: false, dmgDeltaPct, netPct };
}

export function renderPkVerdict(app, container, ctx, opts) {
  const { data, ui } = app;
  container.replaceChildren();
  const pk = ui.choiceState[ctx.side];
  const labelOf = (k) => opts.find((o) => o.key === k)?.label || k;
  const unitOf = (k) => (PCT_KEYS.has(k) ? "%" : "");
  const isOff = ctx.side === "offense";

  if (ui.choiceMode === "multi") {
    const ms = ensureMultiSwap(ui, ctx.side, opts);
    const c = evalMultiSwap({ side: ctx.side, mode: ctx.mode, left: ms.left, right: ms.right, ctx, combatTable: data.combat });
    if (c.needsHp) { container.appendChild(el("span", "calc-pk-msg", "换装涉及「最大生命值」，请先在左侧填写最大生命值。")); return; }
    const cls = c.netPct >= 0.05 ? "calc-pk-badge--win" : c.netPct <= -0.05 ? "calc-pk-badge--loss" : "";
    const word = isOff ? "输出" : "抗揍度";
    const bt = c.netPct >= 0.05 ? `推荐换：总${word} ${fmtPctS(c.netPct)}` : c.netPct <= -0.05 ? `不推荐：总${word} ${fmtPctS(c.netPct)}` : "基本持平（±0.05% 内）";
    const tail = isOff ? `单次伤害 ${fmtInt(c.baseE)} → ${fmtInt(c.nextE)}` : c.hpMode ? `扛 ${(c.baseHp / Math.max(1, c.baseE)).toFixed(1)} → ${(c.nextHp / Math.max(1, c.nextE)).toFixed(1)} 下 · 承伤 ${fmtInt(c.baseE)} → ${fmtInt(c.nextE)}` : `单次承伤 ${fmtInt(c.baseE)} → ${fmtInt(c.nextE)}（${fmtPctS(c.dmgDeltaPct)}）`;
    container.append(el("span", `calc-pk-badge ${cls}`, bt), el("span", "calc-pk-detail tabular-nums", `${tail} · 未改动左侧面板`));
    return;
  }

  if (ui.choiceMode === "swap") {
    const c = compareSwap({ side: ctx.side, mode: ctx.mode, removeOpt: { statKey: pk.aKey, amount: pk.aAmt }, addOpt: { statKey: pk.bKey, amount: pk.bAmt }, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat, maxHp: ctx.maxHp });
    if (c.needsHp) { container.appendChild(el("span", "calc-pk-msg", "选了「最大生命值」替换，请先在左侧填上你的最大生命值。")); return; }
    const cls = c.verdict === "gain" ? "calc-pk-badge--win" : c.verdict === "loss" ? "calc-pk-badge--loss" : "";
    const metric = isOff ? "伤害" : c.verdict === "loss" ? "少扛" : "多扛";
    const bt = c.verdict === "gain" ? `换赚了：${metric} +${c.netPct.toFixed(2)}%` : c.verdict === "loss" ? `换亏了：${metric} ${c.netPct.toFixed(2)}%` : "基本持平（0.00%）";
    const tail = isOff ? ` · 单次伤害 ${fmtInt(c.baseExpected)} → ${fmtInt(c.afterSwapExpected)}` : Math.abs(c.afterSwapExpected - c.baseExpected) > 0.5 ? ` · 单次承伤 ${fmtInt(c.baseExpected)} → ${fmtInt(c.afterSwapExpected)}（${fmtPctS(c.dmgDeltaPct)}）` : ` · 血量 ${fmtInt(c.hp0)} → ${fmtInt(c.hpAfterSwap)}`;
    const cn = c.removeClamped ? `（当前仅 ${fmtNum(c.curRemoveVal)}${unitOf(pk.aKey)}，已按扣到 0 算）` : "";
    container.append(
      el("span", `calc-pk-badge ${cls}`, bt),
      el("span", "calc-pk-detail tabular-nums", `去掉 ${fmtNum(c.actualRemove)}${unitOf(pk.aKey)} ${labelOf(pk.aKey)}（${fmtPctS(c.removePct)}）→ 换上 ${fmtNum(pk.bAmt)}${unitOf(pk.bKey)} ${labelOf(pk.bKey)}（${c.addPct === null ? "—" : fmtPctS(c.addPct)}）${tail}${cn}`),
    );
    if (Number.isFinite(c.interactionPct) && Math.abs(c.interactionPct) >= 0.05) {
      container.appendChild(el("span", "calc-pk-subline tabular-nums", `无先后拆分：去掉 ${labelOf(pk.aKey)} ${Number.isFinite(c.shapleyRemovePct) ? fmtPctS(c.shapleyRemovePct) : "—"} · 换上 ${labelOf(pk.bKey)} ${Number.isFinite(c.shapleyAddPct) ? fmtPctS(c.shapleyAddPct) : "—"}（联动 ${c.interactionPct >= 0 ? "+" : ""}${c.interactionPct.toFixed(2)} 个百分点）`));
    }
    return;
  }

  const c = compareChoice({ side: ctx.side, mode: ctx.mode, optionA: { statKey: pk.aKey, amount: pk.aAmt }, optionB: { statKey: pk.bKey, amount: pk.bAmt }, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat, maxHp: ctx.maxHp });
  if (c.optionA.needsHp || c.optionB.needsHp) { container.appendChild(el("span", "calc-pk-msg", "选了「最大生命值」对比，请先在左侧填上你的最大生命值。")); return; }
  const other = c.winner === "A" ? "B" : "A";
  const mw = isOff ? "伤害" : "抗揍度";
  container.append(
    el("span", `calc-pk-badge ${c.winner === "tie" ? "" : "calc-pk-badge--win"}`, c.winner === "tie" ? "两条收益差不多" : `选方案 ${c.winner} ${isOff ? "更划算" : "更抗揍"}（比 ${other} ${isOff ? "多打" : "多扛"} ${c.diffPct.toFixed(2)}%）`),
    el("span", "calc-pk-detail tabular-nums", `A: ${labelOf(pk.aKey)} +${pk.aAmt}${unitOf(pk.aKey)} → ${mw} ${fmtPctS(c.optionA.pct)} | B: ${labelOf(pk.bKey)} +${pk.bAmt}${unitOf(pk.bKey)} → ${mw} ${fmtPctS(c.optionB.pct)}`),
  );
}

function renderSealedTrial(app, ctx) {
  const { data, ui } = app;
  const sSim = ensureSealedSim(ui);
  const gradeLabel = 4 - sSim.star;
  const details = el("details", "calc-details calc-details--sub calc-sealed-box");
  details.open = Boolean(ui.sealedOpen);
  details.addEventListener("toggle", () => { ui.sealedOpen = details.open; });
  details.appendChild(el("summary", "calc-details__summary", `热门封印物一键试穿${sSim.activeIds.length ? `（已试穿 ${sSim.activeIds.length} 件）` : ""}`));

  const mkChipGroup = (aria, list, isAct, onClick) => {
    const g = el("div", "calc-xmat-chips");
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", aria);
    list.forEach((it) => {
      const on = isAct(it);
      const b = el("button", `calc-xmat-chip ${on ? "is-active" : ""}`, it.label);
      b.type = "button";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.addEventListener("click", () => { ui.sealedOpen = true; onClick(it); app.renderResultColumn(); });
      g.appendChild(b);
    });
    return g;
  };

  const ctrl = el("div", "calc-sealed-ctrl");
  ctrl.append(
    mkChipGroup("封印物换算角色等级", SEALED_LVS, (c) => sSim.lv === c.lv, (c) => { sSim.lv = c.lv; }),
    mkChipGroup("封印物品阶", SEALED_GRADES, (g) => sSim.star === g.star, (g) => { sSim.star = g.star; }),
  );

  const grid = el("div", "calc-sealed-grid");
  SEALED_ARTIFACTS.forEach((art) => {
    const on = sSim.activeIds.includes(art.id);
    const calc = art.stats({ lv: sSim.lv, star: sSim.star });
    const rel = art.sideHint === "both" || art.sideHint === ctx.side;
    const b = el("button", `calc-sealed-chip ${on ? "is-active" : ""} ${rel ? "" : "is-muted"}`);
    b.type = "button";
    b.setAttribute("aria-pressed", on ? "true" : "false");
    const top = el("span", "calc-sealed-chip__top");
    top.append(el("span", "calc-sealed-chip__name", art.shortName), tag("muted", art.tag));
    b.append(top, el("span", "calc-sealed-chip__val tabular-nums", calc.summary));
    b.addEventListener("click", () => {
      const i = sSim.activeIds.indexOf(art.id);
      if (i >= 0) sSim.activeIds.splice(i, 1); else sSim.activeIds.push(art.id);
      ui.sealedOpen = true;
      app.renderResultColumn();
    });
    grid.appendChild(b);
  });

  const verdict = el("div", "calc-sealed-verdict");
  if (!sSim.activeIds.length) {
    verdict.appendChild(el("span", "calc-drift-note", `按角色等级 ${sSim.lv}（${gradeLabel} 级封印物）试算：点击上方任意封印物叠加预览，绝不改动已存面板。`));
  } else {
    const out = evalSealedLoadout({ side: ctx.side, mode: ctx.mode, activeIds: sSim.activeIds, lv: sSim.lv, star: sSim.star, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat, maxHp: ctx.maxHp });
    const isOff = ctx.side === "offense";
    const cls = out.gainPct > 0.01 ? "calc-pk-badge--win" : out.gainPct < -0.01 ? "calc-pk-badge--loss" : "";
    verdict.append(
      el("span", `calc-pk-badge ${cls}`, `叠加试穿：${isOff ? "预计伤害" : "抗揍度"} ${fmtPctS(out.gainPct)}`),
      el("span", "calc-pk-detail tabular-nums", `${isOff ? "单次伤害" : "单次承伤"} ${fmtInt(out.baseExpected)} → ${fmtInt(out.nextExpected)}（角色等级 ${sSim.lv} / ${gradeLabel} 级封印物；单层微幅取整 ±1~2）`),
      el("span", "calc-drift-note", out.activeItems.map((it) => `${it.shortName}：${it.caveat}`).join("；")),
    );
  }
  const body = el("div", "calc-sealed-body");
  body.append(ctrl, grid, verdict);
  details.appendChild(body);
  return details;
}

export function renderChoicePk(app, res, ctx) {
  const { ui } = app;
  const isOff = ctx.side === "offense";
  const opts = optsFor(ctx.side, ctx.mode);
  const pk = ui.choiceState[ctx.side];
  if (!opts.some((o) => o.key === pk.aKey)) pk.aKey = opts[0].key;
  if (!opts.some((o) => o.key === pk.bKey)) pk.bKey = opts[1].key;

  const card = el("div", "calc-block");
  card.id = "calc-choice-pk";
  card.tabIndex = -1;
  const head = el("div", "calc-block__head calc-block__head--row");
  const tw = el("div", "calc-sim-title-wrap");
  tw.append(
    el("h3", "calc-block__title", "词条替换 / 二选一 / 单件换装"),
    el("span", "calc-block__sub", ui.choiceMode === "multi" ? "左右各填 1–3 条词条，不动原面板判断整件换装值不值" : ui.choiceMode === "swap" ? "把已有词条换成另一条，直接算出换赚还是换亏" : isOff ? "两条新词条二选一，一秒比高低" : "两条防御词条二选一，直接比谁更肉"),
  );
  head.append(tw, mkTabs("calc-pk-tab", "词条对比模式", [{ id: "swap", label: "替换词条" }, { id: "add", label: "新增二选一" }, { id: "multi", label: "单件换装" }], ui.choiceMode, (id) => { ui.choiceMode = id; app.renderResultColumn(); }));
  card.appendChild(head);

  const verdictEl = el("div", "calc-pk-verdict");
  if (ui.choiceMode === "multi") {
    const ms = ensureMultiSwap(ui, ctx.side, opts);
    const renderSide = (sk, title) => {
      const box = el("div", "calc-multi-side");
      const sh = el("div", "calc-multi-side__head");
      sh.appendChild(el("span", "calc-pk-tag", title));
      if (ms[sk].length < 3) {
        const ab = el("button", "calc-link-btn", "+ 加一条");
        ab.type = "button";
        ab.addEventListener("click", () => { ms[sk].push({ key: opts[Math.min(ms[sk].length, opts.length - 1)].key, amt: 100 }); app.renderResultColumn(); });
        sh.appendChild(ab);
      }
      box.appendChild(sh);
      ms[sk].forEach((it, idx) => {
        const r = el("div", "calc-multi-row");
        r.append(
          mkStatSel(`sim-piece-${sk === "left" ? "rem" : "add"}-stat-${idx}`, "calc-select--sm", opts, it.key, `${title}第${idx + 1}项属性`, (v) => { it.key = v; renderPkVerdict(app, verdictEl, ctx, opts); }),
          mkNumIn(`sim-piece-${sk === "left" ? "rem" : "add"}-val-${idx}`, "calc-multi-row__in", it.amt, `${title}第${idx + 1}项数值`, (v) => { it.amt = v; renderPkVerdict(app, verdictEl, ctx, opts); }),
        );
        if (ms[sk].length > 1) {
          const rm = el("button", "calc-action-btn calc-action-btn--sm calc-multi-rm", "×");
          rm.type = "button";
          rm.setAttribute("aria-label", `移除${title}第${idx + 1}项`);
          rm.addEventListener("click", () => { ms[sk].splice(idx, 1); app.renderResultColumn(); });
          r.appendChild(rm);
        }
        box.appendChild(r);
      });
      return box;
    };
    const grid = el("div", "calc-pk-grid");
    const sb = el("button", "calc-pk-swap-btn", "⇄");
    sb.type = "button";
    sb.setAttribute("aria-label", "对调换下与换上词条");
    sb.addEventListener("click", () => { const t = ms.left; ms.left = ms.right; ms.right = t; app.renderResultColumn(); });
    grid.append(renderSide("left", "换下旧词条（减）"), sb, renderSide("right", "换上新词条（加）"));
    card.append(grid, verdictEl);
  } else {
    const isSwap = ui.choiceMode === "swap";
    const mkPick = (lbl, kp, ap, fx) => {
      const box = el("div", "calc-pk-side");
      box.appendChild(el("span", "calc-pk-tag", lbl));
      const sel = mkStatSel(`sim-${fx}-stat`, "", opts, pk[kp], `${lbl}属性`, (v) => { pk[kp] = v; renderPkVerdict(app, verdictEl, ctx, opts); });
      const inp = mkNumIn(`sim-${fx}-val`, "", pk[ap], `${lbl}数值`, (v) => { pk[ap] = v; renderPkVerdict(app, verdictEl, ctx, opts); });
      box.append(sel, inp);
      return { box, sel, inp };
    };
    const pA = mkPick(isSwap ? "去掉现有（减）" : "方案 A", "aKey", "aAmt", isSwap ? "rem" : "add-a");
    const pB = mkPick(isSwap ? "换成新词条（加）" : "方案 B", "bKey", "bAmt", isSwap ? "add" : "add-b");
    let mid = el("span", "calc-pk-vs", "VS");
    if (isSwap) {
      mid = el("button", "calc-pk-swap-btn", "⇄");
      mid.type = "button";
      mid.setAttribute("aria-label", "对调左右词条");
      mid.addEventListener("click", () => {
        [pk.aKey, pk.bKey, pk.aAmt, pk.bAmt] = [pk.bKey, pk.aKey, pk.bAmt, pk.aAmt];
        pA.sel.value = pk.aKey; pA.inp.value = String(pk.aAmt);
        pB.sel.value = pk.bKey; pB.inp.value = String(pk.bAmt);
        renderPkVerdict(app, verdictEl, ctx, opts);
      });
    }
    const grid = el("div", "calc-pk-grid");
    grid.append(pA.box, mid, pB.box);
    card.append(grid, verdictEl);
  }
  renderPkVerdict(app, verdictEl, ctx, opts);
  card.appendChild(renderSealedTrial(app, ctx));
  void res;
  return card;
}

export function buildSegmentBar(res, ctx) {
  const isOff = ctx.side === "offense";
  const seg = getSegmentShare(res);
  const bar = el("div", "calc-seg-bar");
  const track = el("div", "calc-seg-bar__track");
  track.setAttribute("role", "img");
  track.setAttribute("aria-label", `攻击段 ${seg.atkPct.toFixed(0)}%，技能段 ${seg.skPct.toFixed(0)}%`);
  const sA = el("div", "calc-seg-bar__seg calc-seg-bar__seg--atk");
  const sS = el("div", "calc-seg-bar__seg calc-seg-bar__seg--sk");
  sA.style.width = `${seg.atkPct}%`;
  sS.style.width = `${seg.skPct}%`;
  track.append(sA, sS);
  const leg = el("div", "calc-seg-bar__legend tabular-nums");
  const mkL = (cls, txt) => { const s = el("span", ""); s.append(el("span", `calc-seg-dot ${cls}`), document.createTextNode(txt)); return s; };
  leg.append(
    mkL("calc-seg-dot--atk", `攻击段 ${seg.atkPct.toFixed(0)}%（${isOff ? "攻击/破甲/破防" : "防御/护甲"}）`),
    mkL("calc-seg-dot--sk", `技能段 ${seg.skPct.toFixed(0)}%（${isOff ? "技能增强" : "技能抵挡，无视防御"}）`),
  );
  bar.append(track, leg);
  return bar;
}

export function buildPvpDriftDetails(app, ctx) {
  if (ctx.mode === "pve") return null;
  const { data, ui } = app;
  const isOff = ctx.side === "offense";
  const presets = isOff ? data.pvpOffensePresets : data.pvpDefensePresets;
  const tDiv = isOff ? app.state.opponent.defDivinity : app.state.opponent.atkDivinity;
  const hasDiv = tDiv !== null && tDiv !== undefined;
  const scaled = presets.map((p) => ({ ...p, displayLabel: hasDiv ? `${p.label}·${tDiv}级` : p.label, sStats: hasDiv ? scaleOpponentStatsForDivinity(p.stats, tDiv, data) : p.stats }));
  const defs = isOff
    ? [{ key: "pd", label: "破防" }, { key: "ignorePct", label: "忽视防御" }, { key: "pen", label: "穿刺" }, { key: "crit", label: "暴击" }, { key: "critDmg", label: "暴伤" }, { key: "skEnh", label: "技能增强" }]
    : [{ key: "def", label: "防御" }, { key: "skResist", label: "技能抵挡" }, { key: "block", label: "格挡" }, { key: "antiCrit", label: "抗暴击" }, { key: "dmgReduce", label: "伤害减免" }, { key: "maxHp", label: "最大生命值" }];

  const details = el("details", "calc-details calc-details--sub calc-drift-details");
  details.open = Boolean(ui.driftOpen);
  details.addEventListener("toggle", () => { ui.driftOpen = details.open; });
  details.appendChild(el("summary", "calc-details__summary", "跨三档对手收益漂移快览（防单堆溢出）"));

  const tbl = el("table", "calc-table calc-table--compact calc-drift-table");
  const hr = el("tr");
  hr.appendChild(el("th", "", "属性"));
  scaled.forEach((p) => hr.appendChild(el("th", "is-num", p.displayLabel)));
  const th = el("thead"); th.appendChild(hr);
  const tb = el("tbody");
  const splits = [];
  defs.forEach((d) => {
    const tr = el("tr");
    tr.appendChild(el("td", "", d.label));
    const sols = scaled.map((p) => solveDeltaForOnePct({
      side: ctx.side, mode: "pvp", statKey: d.key,
      attacker: isOff ? ctx.attacker : { ...p.sStats, skillLv: p.sStats.skillLv ?? 70 },
      defender: isOff ? p.sStats : ctx.defender,
      pathwayMul: isOff ? ctx.pathwayMul : findPathway(data, p.pathwayId || "demoness").mul,
      combatTable: data.combat, maxHp: ctx.maxHp,
    }));
    sols.forEach((s) => {
      const cls = s.status === "normal" ? "is-ok" : s.status === "wake_then_gain" || s.status === "partial_cap" ? "is-warn" : "is-muted";
      tr.appendChild(el("td", `is-num tabular-nums ${cls}`, s.status === "unset" ? "填血后显" : solvedTxt(d.key, s)));
    });
    tb.appendChild(tr);
    if (sols.some((s) => s.status === "capped") && sols.some((s) => s.status === "normal" || s.status === "partial_cap")) splits.push(`${d.label}（部分档位已满）`);
    else if (sols.some((s) => s.status === "wake_then_gain") && sols.some((s) => s.status === "normal" || s.status === "partial_cap")) splits.push(`${d.label}（部分档位盲区）`);
  });
  tbl.append(th, tb);
  const wrap = el("div", "calc-table-wrap"); wrap.appendChild(tbl);
  const body = el("div", "calc-drift-body");
  body.append(wrap, el("p", "calc-drift-note", splits.length ? `漂移提醒：${splits.join("；")}，建议兼顾主力对抗档位。` : "当前 6 项核心属性在三档对手下均无强烈断层，按短板乘区均衡分配即可。"));
  details.appendChild(body);
  return details;
}

function focusPkWithStat(app, statKey, side) {
  const { ui } = app;
  const opts = optsFor(side, app.state.mode);
  if (ui.choiceMode === "multi") ensureMultiSwap(ui, side, opts).right[0].key = statKey;
  else ui.choiceState[side].bKey = statKey;
  app.renderResultColumn();
  const target = document.getElementById("calc-choice-pk");
  if (!target) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
  setTimeout(() => (target.querySelector("input[type='number']") || target).focus({ preventScroll: true }), reduce ? 0 : 120);
}

export function renderOnePctTable(app, res, ctx) {
  const { data, ui } = app;
  const isOff = ctx.side === "offense";
  const view = ["matrix", "xmat", "table"].includes(ui.statView) ? ui.statView : ui.xmatView === "xmat" ? "xmat" : "matrix";
  const rowsDef = optsFor(ctx.side, ctx.mode);
  const pwMainNote = !ctx.pathway || ctx.pathway.id === "demoness" ? "按魔女换算比例估算，其余途径供参考" : `当前为「${ctx.pathway.name}」，主属性折算暂按魔女比例作参考`;

  const xRows = computeXmatRollGains({ side: ctx.side, mode: ctx.mode, saturation: ui.xmatSat || 1, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat, maxHp: ctx.maxHp, xmatAffixes: data.xmatAffixes || null });
  const bestRoll = new Map();
  const topRank = new Map();
  let rIdx = 0;
  for (const r of xRows) {
    if (r.isMainStat || bestRoll.has(r.statKey)) continue;
    bestRoll.set(r.statKey, r);
    if (!r.capped && r.gainPct > 0.005 && rIdx < 3) topRank.set(r.statKey, (rIdx += 1));
  }

  const analyzed = rowsDef.map((def) => {
    const unitDelta = def.key === "maxHp" ? 1000 : PCT_KEYS.has(def.key) ? 1 : 100;
    const unitTag = def.key === "maxHp" ? "/1000血" : PCT_KEYS.has(def.key) ? "/1%" : "/100点";
    const solved = solveDeltaForOnePct({ side: ctx.side, mode: ctx.mode, statKey: def.key, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat, maxHp: ctx.maxHp });
    const meta = analyzeStatRow({ side: ctx.side, mode: ctx.mode, statKey: def.key, unitDelta, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat, maxHp: ctx.maxHp, baseState: res, solved });
    const curRaw = def.key === "maxHp" ? (ctx.maxHp > 0 ? fmtInt(ctx.maxHp) : "未填") : `${fmtNum(num(isOff ? ctx.attacker[def.key] : ctx.defender[def.key], 0))}${def.unit || ""}`;
    return { def, unitTag, solved, meta, curRaw };
  });

  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head calc-block__head--row");
  const tw = el("div", "calc-sim-title-wrap");
  const satPct = Math.round((ui.xmatSat || 1) * 1000) / 10;
  tw.append(
    el("h3", "calc-block__title", view === "xmat" ? (isOff ? "单条非凡物质词条排行" : "单条防御非凡物质排行") : view === "table" ? (isOff ? "词条收益与配比详表" : "防线收益与配比详表") : isOff ? "全词条 +1% 速览矩阵" : "防线 +1% 速览矩阵"),
    el("span", "calc-block__sub", view === "matrix" ? `点任意格自动带入下方 PK · 附 ${satPct}% 档单条收益` : view === "xmat" ? "按单条非凡物质选定档位直接横评收益（已排非普通词条）" : isOff ? "切勿跨单位直比；优先补短板乘区、避开已满项" : "多扛 +1% 等价少吃 0.99% 伤害，与生命同口径"),
  );

  const copyBtn = el("button", "calc-action-btn calc-action-btn--sm", "复制速查");
  copyBtn.type = "button";
  copyBtn.addEventListener("click", () => {
    const txt = [
      `【S2 ${isOff ? "输出" : "坦度"} +1% 速查｜${ctx.targetLabel}｜${ctx.pathway.name}｜单条 ${satPct}%】`,
      ...analyzed.map(({ def, solved }) => {
        const r = bestRoll.get(def.key);
        return `${def.label}: ${solvedTxt(def.key, solved)}${r && !r.capped ? `（单条+${r.gainPct.toFixed(2)}%）` : ""}`;
      }),
    ].join("\n");
    const done = (ok) => { copyBtn.textContent = ok ? "已复制" : "复制失败"; setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = "复制速查"; }, 1800); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(() => done(true)).catch(() => fallbackCopy(txt, done));
    else fallbackCopy(txt, done);
  });

  const headRight = el("div", "calc-mx-head-ctrl");
  headRight.append(mkTabs("calc-stat-view", "词条收益视图", [{ id: "matrix", label: "紧凑矩阵" }, { id: "xmat", label: "单条物质" }, { id: "table", label: "详细表格" }], view, (id) => { ui.statView = id; ui.xmatView = id === "xmat" ? "xmat" : "onepct"; app.renderResultColumn(); }), copyBtn);
  head.append(tw, headRight);
  card.append(head, buildSegmentBar(res, ctx));
  if (view !== "table") card.appendChild(makeSatBar(ui, () => app.renderResultColumn()));

  if (view === "matrix") {
    const grid = el("div", "calc-mx-grid");
    analyzed.forEach(({ def, solved, meta, curRaw }) => {
      const nonRoll = NON_ROLLABLE.has(def.key);
      const rk = topRank.get(def.key) || 0;
      const roll = bestRoll.get(def.key);
      const tone = solved.status === "capped" || solved.status === "unset" ? "muted" : solved.status === "wake_then_gain" || solved.status === "partial_cap" || meta.stage === "double_penalty" || meta.stage === "penalty" ? "warn" : rk > 0 ? "ok" : "normal";
      const cell = el("button", `calc-mx-cell calc-mx-cell--${tone}`);
      cell.type = "button";
      cell.title = `点击带入下方对比：${def.label}（当前 ${curRaw}）`;
      const r1 = el("div", "calc-mx-cell__top");
      r1.appendChild(el("span", "calc-mx-cell__name", def.label));
      if (rk > 0) r1.appendChild(tag("ok", `★${rk}`));
      else if (solved.status === "capped") r1.appendChild(tag("muted", "已满"));
      else if (meta.stage === "double_penalty" || meta.stage === "penalty") r1.appendChild(tag("warn", meta.stageLabel));
      else if (solved.status === "wake_then_gain") r1.appendChild(tag("warn", "盲区"));
      else if (solved.status === "partial_cap") r1.appendChild(tag("warn", "临满"));
      else if (nonRoll) r1.appendChild(tag("muted", "非普通"));
      const subTxt = roll && !roll.capped ? `单条+${roll.gainPct.toFixed(2)}%` : solved.status === "capped" ? (solved.overflow >= 0.5 ? `溢出 ${fmtDelta(def.key, solved.overflow)}` : "再堆无收益") : solved.deltaCap > 0 && meta.maxRemainingPct !== null ? `剩 ${fmtDelta(def.key, solved.deltaCap)}` : Number.isFinite(meta.mulBase) && meta.mulBase !== null ? `乘区 ×${meta.mulBase.toFixed(2)}` : nonRoll ? "非普通词条" : `当前 ${curRaw}`;
      cell.append(r1, el("div", "calc-mx-cell__val tabular-nums", solvedTxt(def.key, solved)), el("div", "calc-mx-cell__sub tabular-nums", subTxt));
      cell.addEventListener("click", () => focusPkWithStat(app, def.key, ctx.side));
      grid.appendChild(cell);
    });
    card.append(grid, el("p", "calc-drift-note", "★1~★3 为当前档位普通池单条最赚 Top 3；怪物压制、途径压制/抵抗、破甲与终伤不可普通洗出。"));
  } else if (view === "xmat") {
    const tbl = el("table", "calc-table");
    const hr = el("tr");
    [["词条", ""], ["单条数值", "is-num"], [isOff ? "预计伤害提升" : "预计生存提升", "is-num"], ["说明", ""]].forEach(([t, c]) => hr.appendChild(el("th", c, t)));
    const th = el("thead"); th.appendChild(hr);
    const tb = el("tbody");
    xRows.forEach((r) => {
      const tr = el("tr");
      const sh = el("div", "calc-stat-head");
      sh.appendChild(el("span", "", r.label));
      if (r.isMainStat) sh.appendChild(tag("muted", "主属性折算"));
      const tdN = el("td"); tdN.appendChild(sh);
      tr.append(
        tdN,
        el("td", "is-num tabular-nums", r.rawAmount && r.rawAmount !== r.amount ? `+${fmtInt(r.amount)}（最大+${fmtInt(r.rawAmount)}）` : `+${fmtInt(r.amount)}`),
        el("td", `is-num tabular-nums ${r.capped ? "is-muted" : "is-ok"}`, r.capped ? "0.00%（已满）" : `+${r.gainPct.toFixed(2)}%`),
        el("td", "calc-ref-note", r.note || (r.isMainStat ? pwMainNote : "可洗入普通非凡物质池")),
      );
      tb.appendChild(tr);
    });
    tbl.append(th, tb);
    const wrap = el("div", "calc-table-wrap"); wrap.appendChild(tbl);
    card.append(wrap, el("p", "calc-drift-note", "已排除非普通词条池项：怪物压制、途径压制/抵抗、破甲与终伤不可普通洗出。"));
  } else {
    const tbl = el("table", "calc-table");
    const hr = el("tr");
    [["属性与阶段", ""], ["当前", "is-num is-col-cur"], ["单位收益", "is-num"], [isOff ? "伤害 +1% 要堆" : "多扛 +1% 要堆", "is-num"]].forEach(([t, c]) => hr.appendChild(el("th", c, t)));
    const th = el("thead"); th.appendChild(hr);
    const tb = el("tbody");
    analyzed.forEach(({ def, unitTag, solved, meta, curRaw }) => {
      const tr = el("tr");
      const cell = el("div", "calc-stat-cell");
      const sh = el("div", "calc-stat-head");
      sh.appendChild(el("span", "", def.label));
      if (NON_ROLLABLE.has(def.key)) sh.appendChild(tag("muted", "非普通词条"));
      if (meta.stage !== "normal" && meta.stageLabel) sh.appendChild(tag(meta.stage === "double_penalty" ? "danger" : meta.stage === "capped" ? "muted" : "warn", meta.stageLabel));
      cell.appendChild(sh);
      if (NON_ROLLABLE.has(def.key)) cell.appendChild(el("span", "calc-stat-sub", NON_ROLLABLE_STAT_NOTES[def.key] || "非普通装备/物质词条"));
      cell.appendChild(el("span", "calc-cur-inline tabular-nums", `当前 ${curRaw}`));
      if (Number.isFinite(meta.mulBase) && meta.mulBase !== null) cell.appendChild(el("span", "calc-stat-sub tabular-nums", `当前乘区 ×${meta.mulBase.toFixed(2)}`));
      else if (isOff && def.key === "critDmg" && res.pCrit < 0.3 && solved.status !== "capped") cell.appendChild(el("span", "calc-stat-sub", "暴击上来后会放大"));
      const tdN = el("td"); tdN.appendChild(cell);
      const tdU = el("td", "is-num tabular-nums");
      if (solved.status === "unset") { tdU.textContent = "—"; tdU.classList.add("is-muted"); }
      else if (solved.status === "capped") { tdU.textContent = "+0.00%"; tdU.classList.add("is-muted"); }
      else tdU.append(el("span", "", `+${meta.unitGainPct.toFixed(2)}%`), el("span", "calc-unit-sub", unitTag));
      const tdNeed = el("td", "is-num tabular-nums");
      if (solved.status === "normal") {
        tdNeed.appendChild(el("span", "", `+${fmtDelta(def.key, solved.delta)}`));
        tdNeed.classList.add("is-ok");
        const pts = [];
        if (meta.isIncreasing) pts.push("递增");
        if (solved.deltaCap > 0 && meta.maxRemainingPct > 0 && meta.maxRemainingPct <= 15) pts.push(`剩 ${fmtDelta(def.key, solved.deltaCap)}，最多 +${meta.maxRemainingPct.toFixed(1)}%`);
        if (pts.length) tdNeed.appendChild(el("span", "calc-need-sub", pts.join(" · ")));
      } else if (solved.status === "wake_then_gain") { tdNeed.textContent = `先补 ${fmtDelta(def.key, solved.wakeDelta)}，共 +${fmtDelta(def.key, solved.delta)}`; tdNeed.classList.add("is-warn"); }
      else if (solved.status === "partial_cap") { tdNeed.textContent = `剩 ${fmtDelta(def.key, solved.deltaCap)} 满线（最多${isOff ? "" : "多扛"} +${solved.maxGainPct.toFixed(2)}%）`; tdNeed.classList.add("is-warn"); }
      else if (solved.status === "unset") { tdNeed.textContent = "填生命值后自动显示"; tdNeed.classList.add("is-muted"); }
      else { tdNeed.textContent = solved.overflow >= 0.5 ? `已满（溢出 ${fmtDelta(def.key, solved.overflow)}）` : "已满（再堆无收益）"; tdNeed.classList.add("is-muted"); }
      tr.append(tdN, el("td", "is-num is-col-cur tabular-nums", curRaw), tdU, tdNeed);
      tb.appendChild(tr);
    });
    tbl.append(th, tb);
    const wrap = el("div", "calc-table-wrap"); wrap.appendChild(tbl);
    card.append(wrap, el("p", "calc-drift-note", "验证「单堆一项」vs「多属性均衡分配」可切到「换装对比」存份快照后同时调多项。"));
  }

  const driftEl = buildPvpDriftDetails(app, ctx);
  if (driftEl) card.appendChild(driftEl);

  if (isOff && Array.isArray(data.mainStatConversions) && data.mainStatConversions.length) {
    const det = el("details", "calc-details calc-details--sub");
    det.open = Boolean(ui.mainRefOpen);
    det.addEventListener("toggle", () => { ui.mainRefOpen = det.open; });
    det.appendChild(el("summary", "calc-details__summary", "主属性换算参考（力量/智慧 · 敏捷 · 意志）"));
    const tb = el("tbody");
    data.mainStatConversions.forEach((m) => {
      const s = solveDeltaForOnePct({ side: "offense", mode: ctx.mode, statKey: m.id, effects: m.effects, attacker: ctx.attacker, defender: ctx.defender, pathwayMul: ctx.pathwayMul, combatTable: data.combat });
      const tr = el("tr");
      const nc = el("td"); nc.append(el("strong", "calc-ref-name", m.label), el("span", "calc-ref-note", m.note));
      const vc = el("td", `is-num tabular-nums ${s.status === "normal" ? "is-ok" : s.status === "capped" ? "is-muted" : "is-warn"}`, s.status === "normal" ? `+${fmtDelta(m.id, s.delta)}` : s.status === "wake_then_gain" ? `先补 ${fmtDelta(m.id, s.wakeDelta)}，共 +${fmtDelta(m.id, s.delta)}` : s.status === "partial_cap" ? `剩 ${fmtDelta(m.id, s.deltaCap)}（最多 +${s.maxGainPct.toFixed(2)}%）` : "对应副属性已堆满");
      tr.append(nc, vc);
      tb.appendChild(tr);
    });
    const rt = el("table", "calc-table calc-table--compact"); rt.appendChild(tb);
    const rw = el("div", "calc-table-wrap"); rw.appendChild(rt);
    det.append(el("p", "calc-opp-note", `${pwMainNote}。`), rw);
    card.appendChild(det);
  }
  return card;
}
