/* ==========================================================================
   ui/result-kpi.mjs — 3-Column KPI Strip & Formula Traffic Lights
   Zero innerHTML.
   ========================================================================== */

import { clamp, num } from "../engine/math.mjs";
import { buildDiagnostics } from "../engine/insights.mjs";
import { computeXmatRollGains } from "../engine/scaling.mjs";
import { el, fmtInt } from "./dom.mjs";

export function renderKpiStrip(res, ctx) {
  const strip = el("div", "calc-kpi-strip");
  const cells =
    ctx.side === "offense"
      ? [
          {
            label: "预计单次伤害",
            value: fmtInt(res.expected),
            sub: `打 ${ctx.targetLabel} · 已含格挡暴击`,
            accent: true,
          },
          {
            label: "目标防御减伤",
            value: `${(res.defRatio * 100).toFixed(1)}%`,
            sub: "仅减攻击部分，技能伤看技抵",
          },
          {
            label: "实战暴击率",
            value: `${(res.pCrit * 100).toFixed(1)}%`,
            sub: `不被格挡 ${(res.p * 100).toFixed(1)}% · 触发暴击 ${(res.r * 100).toFixed(1)}%`,
          },
        ]
      : [
          {
            label: "预计单次承伤",
            value: fmtInt(res.expected),
            sub: `扛 ${ctx.targetLabel} · ${ctx.pathway.name}`,
            accent: true,
          },
          {
            label: "大约能扛几下",
            value: ctx.maxHp > 0 ? `${(ctx.maxHp / res.expected).toFixed(1)} 下` : "—",
            sub:
              ctx.maxHp > 0
                ? `连暴 ${(ctx.maxHp / res.dCrit).toFixed(1)} 下 · 单次均伤估算，不含护盾/持续伤害/过量`
                : "左侧填生命值算 · 单次均伤估算，不含护盾/持续伤害/过量",
          },
          {
            label: "我的防御减伤",
            value: `${(res.defRatio * 100).toFixed(1)}%`,
            sub: "仅减攻击部分，技能伤看技抵",
          },
        ];

  cells.forEach((c) => {
    const cell = el("div", c.accent ? "calc-kpi calc-kpi--primary" : "calc-kpi");
    cell.append(
      el("span", "calc-kpi__label", c.label),
      el("strong", "calc-kpi__value tabular-nums", c.value),
      el("span", "calc-kpi__sub", c.sub),
    );
    strip.appendChild(cell);
  });
  return strip;
}

function buildMiniGoalBar(label, cur, cap) {
  const safeCur = Math.max(0, num(cur, 0));
  const validCap = cap !== null && cap !== undefined && Number.isFinite(cap) && cap > 0;
  let tone = "ok";
  let pct = 100;
  let statusText = "无上限";
  if (validCap) {
    const diff = safeCur - cap;
    pct = clamp((safeCur / cap) * 100, 0, 100);
    if (diff > 50) {
      tone = "warn";
      statusText = `溢出 ${fmtInt(diff)}`;
    } else if (diff >= -50) {
      tone = "ok";
      statusText = "已达标";
    } else {
      tone = "deficit";
      statusText = `差 ${fmtInt(-diff)}`;
    }
  } else if (cap === 0) {
    tone = safeCur > 50 ? "warn" : "ok";
    statusText = safeCur > 50 ? `溢出 ${fmtInt(safeCur)}` : "已满线";
  }

  const row = el("div", `calc-minibar calc-minibar--${tone}`);
  const top = el("div", "calc-minibar__top tabular-nums");
  top.append(
    el("span", "calc-minibar__lbl", label),
    el("span", "calc-minibar__val", validCap ? `${fmtInt(safeCur)} / ${fmtInt(cap)}` : fmtInt(safeCur)),
    el("span", "calc-minibar__tag", statusText),
  );
  const track = el("div", "calc-minibar__track");
  const fill = el("div", "calc-minibar__fill");
  fill.style.width = `${Math.max(2, pct)}%`;
  track.appendChild(fill);
  row.append(top, track);
  return row;
}

function buildVerdictHeadline(app, res, ctx, diags) {
  const { data, ui } = app;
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
  const top = [];
  const seenKey = new Set();
  for (const r of xRows) {
    if (r.capped || r.gainPct <= 0.01) continue;
    if (seenKey.has(r.statKey)) continue;
    seenKey.add(r.statKey);
    top.push(`${r.label}(+${r.gainPct.toFixed(2)}%)`);
    if (top.length >= 2) break;
  }

  const alertDiags = diags
    .filter((d) => d.level === "danger" || d.level === "warn")
    .filter((d) => d.id !== "segment-imbalance")
    .slice(0, 2)
    .map((d) => d.title.replace(/，再堆没收益|，现在没收益/g, ""));

  const hasDanger = diags.some((d) => d.level === "danger");
  const line = el("div", `calc-verdict-line ${hasDanger ? "is-danger" : alertDiags.length ? "is-warn" : "is-ok"}`);
  line.appendChild(el("span", "calc-verdict-line__badge", "体检结论"));
  const parts = [];
  if (top.length) {
    parts.push(`${ctx.side === "offense" ? "优先洗" : "防线优先补"} ${top.join(" / ")}`);
  } else {
    parts.push("当前常规单条词条已无明显增益");
  }
  if (alertDiags.length) {
    parts.push(`避坑：${alertDiags.join("；")}`);
  } else {
    parts.push("无明显溢出或盲区");
  }
  line.appendChild(el("span", "calc-verdict-line__text tabular-nums", parts.join(" · ")));
  return line;
}

export function renderDiagnostics(app, res, ctx) {
  const { data, ui } = app;
  const all = buildDiagnostics({
    side: ctx.side,
    mode: ctx.mode,
    state: res,
    attacker: ctx.attacker,
    defender: ctx.defender,
    pathwayMul: ctx.pathwayMul,
    combatTable: data.combat,
    maxHp: ctx.maxHp,
  });
  const visible = ui.showAllDiags ? all : all.slice(0, 3);
  const wrap = el("div", "calc-diag-wrap");
  wrap.appendChild(buildVerdictHeadline(app, res, ctx, all));

  const bars = el("div", "calc-mini-bars");
  const barDefs =
    ctx.side === "offense"
      ? [
          { label: "破防", cur: ctx.attacker.pd, cap: res.pdCap },
          { label: "穿刺", cur: ctx.attacker.pen, cap: res.penCap },
          { label: "暴击", cur: ctx.attacker.crit, cap: res.critCap },
          { label: "技强", cur: ctx.attacker.skEnh, cap: res.skEnhCap },
        ]
      : [
          { label: "防御", cur: ctx.defender.def, cap: res.defCap },
          { label: "格挡", cur: ctx.defender.block, cap: res.blockCap },
          { label: "抗暴", cur: ctx.defender.antiCrit, cap: res.antiCritCap },
          { label: "技抵", cur: ctx.defender.skResist, cap: res.skResistCap },
        ];
  barDefs.forEach((b) => bars.appendChild(buildMiniGoalBar(b.label, b.cur, b.cap)));
  wrap.appendChild(bars);

  const list = el("ul", "calc-diag-list");
  list.setAttribute("role", "list");

  visible.forEach((item) => {
    const li = el("li", `calc-diag calc-diag--${item.level}`);
    const dot = el("span", "calc-diag__dot");
    dot.setAttribute("aria-hidden", "true");
    const copy = el("div", "calc-diag__copy");
    copy.append(
      el("strong", "calc-diag__title", item.title),
      el("span", "calc-diag__detail", item.detail),
    );
    li.append(dot, copy);
    list.appendChild(li);
  });
  wrap.appendChild(list);

  if (all.length > 3) {
    const toggle = el(
      "button",
      "calc-link-btn calc-diag-toggle",
      ui.showAllDiags ? "收起多余提醒" : `展开其余 ${all.length - 3} 条提醒`,
    );
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      ui.showAllDiags = !ui.showAllDiags;
      app.renderResultColumn();
    });
    wrap.appendChild(toggle);
  }
  return wrap;
}
