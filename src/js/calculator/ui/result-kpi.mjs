/* ==========================================================================
   ui/result-kpi.mjs — 3-Column KPI Strip & Formula Traffic Lights
   Zero innerHTML.
   ========================================================================== */

import { buildDiagnostics } from "../engine/insights.mjs";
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
                ? `脸黑连吃暴击也能扛 ${(ctx.maxHp / res.dCrit).toFixed(1)} 下`
                : "左侧填生命值自动算",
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
