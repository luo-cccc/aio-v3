/* engine/curves.mjs — Pure-formula synergy curves (def-ignore & pen-crit). */

import { clamp, num } from "./math.mjs";

export function buildCurveData({ kind = "def-ignore", side = "offense", state, attacker = {}, defender = {} }) {
  if (kind === "def-ignore") {
    const defVal = Math.max(1, num(defender.def, 1));
    const xMax = Math.max(defVal * 1.05, num(attacker.pd) * 1.25, 1000);
    const yMax = Math.min(100, Math.max(50, Math.ceil(num(attacker.ignorePct) / 10) * 10 + 10));
    const curvePoints = (targetD) => {
      const pts = [];
      const steps = 40;
      for (let i = 0; i <= steps; i += 1) {
        const pd = (xMax * i) / steps;
        const rem = defVal - pd;
        if (rem <= 0) {
          pts.push({ x: pd, y: 0 });
        } else {
          const ig = (1 - targetD / rem) * 100;
          if (ig >= 0 && ig <= yMax) pts.push({ x: pd, y: ig });
          else if (ig < 0) pts.push({ x: pd, y: 0 });
        }
      }
      return pts;
    };
    return {
      kind,
      xLabel: side === "offense" ? "破防" : "对手破防",
      yLabel: side === "offense" ? "忽视防御 %" : "对手忽视 %",
      xMax,
      yMax,
      current: { x: clamp(num(attacker.pd), 0, xMax), y: clamp(num(attacker.ignorePct), 0, yMax) },
      lines:
        side === "offense"
          ? [{ id: "pierce", label: "破防满线（减伤 25%）", tone: "ok", points: curvePoints(state.pierceFloorD) }]
          : [
              { id: "pierce", label: "防御底线（减伤 25%）", tone: "danger", points: curvePoints(state.pierceFloorD) },
              { id: "full", label: "满减伤线（减伤 80%）", tone: "ok", points: curvePoints(state.fullDefD) },
            ],
      pierceFloorD: state.pierceFloorD,
      fullDefD: state.fullDefD,
      targetDef: defVal,
    };
  }

  const b = state.b;
  const xMax = Math.max(state.penCap * 1.12, num(attacker.pen) * 1.15, 1000);
  const yMax = Math.max(state.critCap * 1.12, num(attacker.crit) * 1.15, 1000);
  const isoLevels = [0.15, 0.25, 0.4, 0.6];
  const lines = isoLevels.map((targetActual) => {
    const pts = [];
    const steps = 48;
    for (let i = 0; i <= steps; i += 1) {
      const pen = (xMax * i) / steps;
      const o = Math.max(pen - num(defender.block), 1 - 180 * b);
      const p = clamp((1.5 * o + 135 * b) / (o + 180 * b), 0.25, 1.0);
      const needR = targetActual / p;
      if (needR > 0.75 || needR <= 0.05) continue;
      const q = (b * (180 * needR - 45)) / (2 - needR);
      const crit = num(defender.antiCrit) + q;
      if (crit >= 0 && crit <= yMax) pts.push({ x: pen, y: crit });
    }
    return {
      id: `iso-${Math.round(targetActual * 100)}`,
      label: `实战暴击 ${Math.round(targetActual * 100)}%`,
      tone: targetActual >= 0.4 ? "ok" : "normal",
      points: pts,
    };
  });
  return {
    kind: "pen-crit",
    xLabel: side === "offense" ? "穿刺" : "对手穿刺",
    yLabel: side === "offense" ? "暴击" : "对手暴击",
    xMax,
    yMax,
    current: { x: clamp(num(attacker.pen), 0, xMax), y: clamp(num(attacker.crit), 0, yMax) },
    capX: state.penCap,
    capY: state.critCap,
    lines: lines.filter((l) => l.points.length >= 2),
    block: num(defender.block),
    antiCrit: num(defender.antiCrit),
    b,
  };
}
