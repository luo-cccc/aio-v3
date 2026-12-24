/* engine/insights.mjs — Formula Traffic Lights & Hard Threshold Progress Bars. */

import { clamp, num } from "./math.mjs";
import { evalCombat, getSegmentShare } from "./combat.mjs";

/**
 * Plain-language formula traffic lights sorted by severity (danger > warn > ok).
 */
export function buildDiagnostics({
  side = "offense",
  mode = "pve",
  state,
  attacker = {},
  defender = {},
  pathwayMul = 1.05,
  combatTable = [],
  maxHp = 0,
}) {
  const isPve = mode === "pve";
  const items = [];
  const push = (level, id, title, detail) => items.push({ level, id, title, detail });

  if (state.attackerCombat !== state.defenderCombat) {
    const equalCombat = side === "offense" ? state.defenderCombat : state.attackerCombat;
    const equalState = evalCombat({
      mode,
      attacker: Object.assign({}, attacker, { combatLv: equalCombat }),
      defender: Object.assign({}, defender, { combatLv: equalCombat }),
      pathwayMul,
      combatTable,
    });
    const rel = equalState.expected > 0 ? (state.expected / equalState.expected - 1) * 100 : 0;
    if (Math.abs(rel) >= 0.05) {
      if (side === "offense" && state.attackerCombat < state.defenderCombat) {
        push(
          rel < -1 ? "warn" : "ok",
          "combat-lv-gap",
          "神性等级偏低，吃等级压制",
          `打这个目标比同级${rel >= 0 ? "多打" : "少打"} ${Math.abs(rel).toFixed(1)}% 伤害，提升神性等级很直接。`,
        );
      } else if (side === "defense" && state.defenderCombat < state.attackerCombat) {
        push(
          "ok",
          "combat-lv-gap",
          `你的战斗等级比对手低（${state.defenderCombat} vs ${state.attackerCombat}）`,
          `按当前面板固定值实算，受击比同级${rel <= 0 ? "少" : "多"} ${Math.abs(rel).toFixed(1)}%（公式里等级差会同时缩放防御与概率）。`,
        );
      }
    }
  }

  if (side === "offense") {
    if (state.dCrit <= state.floorVal + 1e-6) {
      push("danger", "floor-hit", "伤害被压到底线了", "当前输出几乎全被减伤或抵挡吃光，优先补破防、破甲或攻击。");
    }
    if (num(attacker.armorBreak) < num(defender.armor)) {
      const gap = Math.ceil(num(defender.armor) - num(attacker.armorBreak));
      const severe = num(attacker.armorBreak) <= num(defender.armor) / 4;
      push(
        severe ? "danger" : "warn",
        "armor-deficit",
        severe ? "破甲差太多，正在双倍倒扣伤害" : "破甲低于目标护甲，处于倒扣区",
        severe
          ? `现在双倍倒扣了 ${Math.round(Math.abs(state.t))} 点攻击，再补 ${gap} 点破甲就能回到常规线。`
          : `现在倒扣了 ${Math.round(Math.abs(state.t))} 点攻击（差 ${gap} 点过线，过线后效率减半）；是否优先补请看下方换算表。`,
      );
    }
    if (!isPve && num(attacker.pathAtk) < num(defender.pathDef)) {
      push(
        "warn",
        "path-deficit",
        "途径专攻打不过对面专防",
        `差了 ${Math.round(num(defender.pathDef) - num(attacker.pathAtk))} 点，会直接扣减攻击，打同类对手建议补点专攻。`,
      );
    }
    if (isPve && num(attacker.monsterSpec) > 0 && num(attacker.monsterSpec) <= num(defender.monsterCut)) {
      const gap = Math.ceil(num(defender.monsterCut) - num(attacker.monsterSpec) + 1);
      push(
        "warn",
        "monster-spec-gate",
        "怪物专攻还没过门槛，现在没收益",
        `要先补 ${gap} 点超过目标门槛（${Math.round(num(defender.monsterCut))}），之后才会开始加攻击。`,
      );
    }
    if (state.defRatio <= 0.25 + 1e-9) {
      const overPd = Math.max(0, num(attacker.pd) - state.pdCap);
      push(
        "warn",
        "def-pierced",
        "破防已经堆满，再堆没收益",
        overPd >= 1
          ? `已多出约 ${Math.round(overPd)} 点破防，多余词条换成暴击、暴伤或攻击更赚。`
          : "目标防御减伤已经降到最低 25%，建议换堆其他输出属性。",
      );
    }
    if (state.p >= 1 - 1e-9) {
      const over = Math.max(0, num(attacker.pen) - state.penCap);
      push(
        "warn",
        "pen-cap",
        "穿刺已经堆满 100%，再堆没收益",
        over >= 1 ? `多出约 ${Math.round(over)} 点穿刺，可以把多余词条腾给暴击或暴伤。` : "已经完全不会被格挡了。",
      );
    }
    if (state.r >= 0.75 - 1e-9) {
      const over = Math.max(0, num(attacker.crit) - state.critCap);
      push(
        "warn",
        "crit-cap",
        "暴击已经堆满 75% 上限",
        over >= 1 ? `多出约 ${Math.round(over)} 点暴击，建议把多余词条换成暴伤或攻击。` : "不触发格挡时暴击已经拉满 75%。",
      );
    }
    if (state.s >= 2.5 - 1e-9) {
      const over = Math.max(0, num(attacker.critDmg) - state.critDmgMax);
      push(
        "warn",
        "critdmg-cap",
        "暴伤已经堆满 250% 上限",
        over >= 0.5 ? `多出约 ${over.toFixed(1)}% 暴伤，超出部分不会再加暴击伤害。` : "抵掉目标暴伤减免后已经拉满 250%。",
      );
    } else if (num(attacker.critDmg) > 0 && num(attacker.critDmg) - num(defender.critDmgRed) <= 125 + 1e-9) {
      if (num(attacker.critDmg) < 100) {
        push(
          "warn",
          "critdmg-unit-hint",
          "暴伤请填总倍率（如 165%）",
          "这里填的是含基础 100% 的总暴伤（比如面板 165% 填 165，不要填 65），目前低于下限按最低 125% 算。",
        );
      } else {
        push(
          "warn",
          "critdmg-floor",
          "暴伤被压到最低 125%",
          `面板暴伤要堆过 ${(125 + num(defender.critDmgRed)).toFixed(1)}% 之后，再加暴伤才开始涨伤害。`,
        );
      }
    }
    if (state.Msk >= 2.5 - 1e-9) {
      const over = Math.max(0, num(attacker.skEnh) - state.skEnhCap);
      push(
        "warn",
        "skenh-cap",
        "技能增强已堆满上限",
        over >= 1 ? `多出约 ${Math.round(over)} 点技强，建议换堆攻击或暴击。` : "技能段倍率已经拉满。",
      );
    }
  } else {
    const defFloorMin =
      state.expected <= 1 + 1e-9 || (state.dCrit <= state.floorVal + 1e-6 && state.floorVal <= 1 + 1e-9);
    if (defFloorMin) {
      push("ok", "def-floor-min", "承伤已经压到最低 1 点", "再堆防御或减伤也不会更低了，想更肉直接堆最大生命值。");
    }
    if (side === "defense" && num(maxHp, 0) > 0 && state.expected > 0) {
      const avgHits = num(maxHp, 0) / state.expected;
      const critHits = state.dCrit > 0 ? num(maxHp, 0) / state.dCrit : Infinity;
      if (critHits < 6) {
        push(
          "danger",
          "survival-floor",
          "生存线偏脆，连吃暴击扛不住 6 下",
          `当前预计能扛 ${avgHits.toFixed(1)} 下，连吃暴击仅扛 ${critHits.toFixed(1)} 下，优先补血量、伤害减免或技能抵挡。`,
        );
      } else if (avgHits < 10) {
        push(
          "warn",
          "survival-floor",
          "生存线偏紧，预计扛不住 10 下",
          `当前预计能扛 ${avgHits.toFixed(1)} 下（连暴 ${critHits.toFixed(1)} 下），建议均衡补血量、减伤和技抵。`,
        );
      }
    }
    if (state.igF <= 1e-12) {
      push("danger", "def-ignored-all", "对面忽视防御拉满 100%，堆防御没用", "改堆护甲、格挡、技能抵挡或百分比减伤更实在。");
    } else if (state.defRatio <= 0.25 + 1e-9) {
      const wakeDef = Math.max(0, Math.ceil(num(attacker.pd) + state.pierceFloorD / state.igF - num(defender.def)));
      push(
        "danger",
        "def-pierced-blind",
        "防御已经见底，小补防御没用",
        `防御已被削到 25% 保底线下，得先补约 ${wakeDef} 点防御脱离底线，之后堆防御才开始加减伤。`,
      );
    } else if (state.defRatio >= 0.8 - 1e-9) {
      const overDef = state.defCap !== null ? Math.max(0, num(defender.def) - state.defCap) : 0;
      push(
        "warn",
        "def-full-cap",
        "防御减伤已堆满 80% 上限",
        overDef >= 1 ? `多出约 ${Math.round(overDef)} 点防御，可换堆护甲、技能抵挡或减伤；技能伤害还得靠技抵扛。` : "注意：技能固定段仍需靠技能抵挡扛。",
      );
    }
    if (num(defender.armor) < num(attacker.armorBreak)) {
      const gap = Math.ceil(num(attacker.armorBreak) - num(defender.armor));
      push(
        "warn",
        "armor-below-break",
        "护甲低于对手破甲，过线后效率翻倍",
        `再补 ${gap} 点护甲超过对面破甲（${Math.round(num(attacker.armorBreak))}）后每点护甲效率翻倍，不过整体占比通常不如防御和技能抵挡。`,
      );
    }
    if (state.p <= 0.25 + 1e-9) {
      push("warn", "block-cap", "格挡率已堆满 75% 上限", "再堆格挡没收益了，建议改堆抗暴击或百分比减伤。");
    } else if (state.p >= 1 - 1e-9 && num(defender.block) < num(attacker.pen) - 90 * state.b) {
      const gap = Math.ceil(num(attacker.pen) - 90 * state.b - num(defender.block));
      push("warn", "block-blind", "对面穿刺溢出太多，小补格挡挡不住", `需要先补 ${gap} 点格挡抵掉对面溢出的穿刺，再堆才开始出格挡。`);
    }
    if (state.r <= 0.05 + 1e-9) {
      push("warn", "anticrit-cap", "已经把对面暴击压到最低 5%", "再堆抗暴击没收益了（抗暴击生效区间较窄，多余的换成减伤或生命）。");
    } else if (state.r >= 0.75 - 1e-9 && num(defender.antiCrit) < num(attacker.crit) - 72 * state.b) {
      const gap = Math.ceil(num(attacker.crit) - 72 * state.b - num(defender.antiCrit));
      push("warn", "anticrit-blind", "对面暴击溢出太多，小补抗暴击压不住", `需要先补 ${gap} 点抗暴击抵掉对面溢出的暴击，再堆才开始降暴击率。`);
    }
    if (state.s <= 1.25 + 1e-9 && num(defender.critDmgRed) > Math.max(0, num(attacker.critDmg) - 125)) {
      push("warn", "critdmgred-cap", "已经把对面暴伤压到最低 125%", "再堆暴伤减免没收益了。");
    }
    if (state.Msk <= 0.05 + 1e-9) {
      push("warn", "skresist-cap", "技能抵挡已压到极限", "再堆技能抵挡没收益了。");
    }
    if (!isPve && !defFloorMin) {
      const rawReduce = num(defender.reduce, 0);
      const rawDmgReduce = num(defender.dmgReduce, 0);
      const rawPathDef = num(defender.pathDef, 0);
      const rawPathResist = num(defender.pathResist, 0);
      const rawLastResist = num(defender.lastResist, 0);
      if (rawReduce > state.reduceCap + 1e-6) {
        push(
          "warn",
          "reduce-overcap",
          "减伤已超出对手增伤上限",
          `多出约 ${(rawReduce - state.reduceCap).toFixed(1)}% 减伤，已将对手增伤乘区压到 5% 保底，多余词条可换生命、防御或技能抵挡。`,
        );
      }
      if (rawDmgReduce > state.dmgReduceCap + 1e-6) {
        push(
          "warn",
          "dmgreduce-overcap",
          "伤害减免已超出对手加深上限",
          `多出约 ${(rawDmgReduce - state.dmgReduceCap).toFixed(1)}% 伤害减免，已将对手加深乘区压到 0，多余词条可换生命、防御或技能抵挡。`,
        );
      }
      if (rawPathDef > state.pathDefCap + 1e-6) {
        push(
          "warn",
          "pathdef-overcap",
          "途径专防已把对手攻击压到 0",
          `多出约 ${Math.round(rawPathDef - state.pathDefCap)} 点途径专防，继续堆不会再降低攻击段伤害。`,
        );
      }
      if (rawPathResist > state.pathResistCap + 1e-6) {
        push(
          "warn",
          "pathresist-overcap",
          "途径抵抗已把对手压制区压到 0",
          `多出约 ${(rawPathResist - state.pathResistCap).toFixed(1)}% 途径抵抗，超出部分不会再生效。`,
        );
      }
      if (rawLastResist > state.lastResistCap + 1e-6) {
        push(
          "warn",
          "lastresist-overcap",
          "最终伤害抵挡已溢出",
          `多出约 ${Math.round(rawLastResist - state.lastResistCap)} 点终伤抵挡，伤害已被压到底线，多余词条换生命或防御更划算。`,
        );
      }
    }
  }

  const seg = getSegmentShare(state);
  if (seg.atkPct > 68) {
    push(
      "warn",
      "segment-imbalance",
      side === "offense" ? "输出偏向攻击段，技能段占比偏低" : "受击偏向攻击段，防御压力偏高",
      `当前攻击段占 ${seg.atkPct.toFixed(0)}% / 技能段占 ${seg.skPct.toFixed(0)}%，${side === "offense" ? "别只堆攻击破防，补技能增强效率更高。" : "别忽略防御与护甲，同时留意百分比减伤。"}`,
    );
  } else if (seg.skPct > 68) {
    push(
      "warn",
      "segment-imbalance",
      side === "offense" ? "输出偏向技能段，攻击段占比偏低" : "受击偏向技能段，光堆防御扛不住",
      `当前技能段占 ${seg.skPct.toFixed(0)}% / 攻击段占 ${seg.atkPct.toFixed(0)}%，${side === "offense" ? "别只堆技能增强，攻击和破防也得跟上。" : "技能段无视防御，优先补技能抵挡和百分比减伤。"}`,
    );
  }

  if (items.length === 0) {
    push(
      "ok",
      "healthy",
      side === "offense" ? "面板无硬伤，没溢出也没倒扣" : "防线无硬伤，没白堆也没盲区",
      side === "offense"
        ? "优先补短板乘区并留意满线余量，别单堆一项堆溢出。"
        : "注意攻技两段均衡和上限余量，别只堆防御或抗暴击。",
    );
  }

  const rank = { danger: 0, warn: 1, ok: 2 };
  items.sort((a, b) => rank[a.level] - rank[b.level]);
  return items;
}

/**
 * 5 pure official hard-mechanism progress bars (zero unofficial scores).
 */
export function buildHardThresholds({ side = "offense", state, attacker = {}, defender = {} }) {
  if (side === "offense") {
    const defProgress = clamp(((0.8 - state.defRatio) / (0.8 - 0.25)) * 100, 0, 100);
    const armor = Math.max(0, num(defender.armor, 0));
    const armorBreak = Math.max(0, num(attacker.armorBreak, 0));
    const armorPct = armor > 0 ? clamp((armorBreak / armor) * 100, 0, 100) : 100;
    const penPct = clamp(((state.p - 0.25) / (1 - 0.25)) * 100, 0, 100);
    const critPct = clamp(((state.r - 0.05) / (0.75 - 0.05)) * 100, 0, 100);
    const critDmgPct = clamp(((state.s - 1.25) / (2.5 - 1.25)) * 100, 0, 100);

    return [
      {
        id: "def-pierce",
        label: "破防 / 忽视（25% 底线）",
        valueText: `目标防御减伤 ${(state.defRatio * 100).toFixed(1)}%`,
        note:
          state.defRatio <= 0.25 + 1e-9
            ? `破防已满，目标减伤见底（剩余防御 ${Math.round(state.d)} ≤ ${Math.round(state.pierceFloorD)}）`
            : `破防满线：剩余防御 ≤ ${Math.round(state.pierceFloorD)}（当前 ${Math.round(state.d)}）`,
        pct: defProgress,
        tone: state.defRatio <= 0.25 + 1e-9 ? "ok" : "normal",
        markers: [],
      },
      {
        id: "armor-break",
        label: "破甲达标线",
        valueText: `${Math.round(armorBreak)} / ${Math.round(armor)}`,
        note:
          armorBreak >= armor
            ? `已过满护甲，额外多出 +${Math.round(state.t)} 攻击`
            : armorBreak <= armor / 4
              ? `低于 1/4 护甲（${Math.round(armor / 4)}），正在双倍倒扣`
              : `还差 ${Math.ceil(armor - armorBreak)} 点破甲不倒扣`,
        pct: armorPct,
        tone: armorBreak >= armor ? "ok" : armorBreak <= armor / 4 ? "danger" : "warn",
        markers: [{ pct: 25, label: "1/4线" }],
      },
      {
        id: "pen-cap",
        label: "穿刺（防格挡）",
        valueText: `${(state.p * 100).toFixed(1)}% / 100%`,
        note:
          state.p >= 1 - 1e-9
            ? "已堆满，不会再被格挡"
            : `拉满需穿刺 ${Math.ceil(state.penCap)}（还差 ${Math.ceil(Math.max(0, state.penCap - num(attacker.pen)))}）`,
        pct: penPct,
        tone: state.p >= 1 - 1e-9 ? "ok" : "normal",
        markers: [],
      },
      {
        id: "crit-cap",
        label: "暴击（满值 75%）",
        valueText: `${(state.r * 100).toFixed(1)}% / 75%`,
        note:
          state.r >= 0.75 - 1e-9
            ? "已拉满 75% 上限"
            : `拉满需暴击 ${Math.ceil(state.critCap)}（还差 ${Math.ceil(Math.max(0, state.critCap - num(attacker.crit)))}）`,
        pct: critPct,
        tone: state.r >= 0.75 - 1e-9 ? "ok" : "normal",
        markers: [],
      },
      {
        id: "critdmg-cap",
        label: "暴伤（满值 250%）",
        valueText: `${Math.round(state.s * 100)}% / 250%`,
        note:
          state.s >= 2.5 - 1e-9
            ? "已拉满 250% 上限"
            : `区间 125%~250%，拉满需面板暴伤 ${Math.ceil(state.critDmgMax)}%`,
        pct: critDmgPct,
        tone: state.s >= 2.5 - 1e-9 ? "ok" : state.s <= 1.25 + 1e-9 ? "warn" : "normal",
        markers: [],
      },
    ];
  }

  const defPct = clamp(((state.defRatio - 0.25) / (0.8 - 0.25)) * 100, 0, 100);
  const P = Math.max(1, num(attacker.armorBreak, 0));
  const H = Math.max(0, num(defender.armor, 0));
  const armorPct = clamp((H / (4 * P)) * 100, 0, 100);
  const blockRate = 1 - state.p;
  const blockPct = clamp((blockRate / 0.75) * 100, 0, 100);
  const antiCritPct = clamp(((0.75 - state.r) / (0.75 - 0.05)) * 100, 0, 100);
  const critDmgRedPct = clamp(((2.5 - state.s) / (2.5 - 1.25)) * 100, 0, 100);

  return [
    {
      id: "def-band",
      label: "我的防御减伤",
      valueText: `${(state.defRatio * 100).toFixed(1)}% / 80%`,
      note:
        state.defRatio <= 0.25 + 1e-9
          ? "防御已见底（25% 保底），得先补出底线"
          : state.defRatio >= 0.8 - 1e-9
            ? "已到 80% 上限（技能伤看技抵）"
            : `堆满 80% 减伤约需防御 ${state.defCap !== null ? Math.ceil(state.defCap) : "—"}`,
      pct: defPct,
      tone: state.defRatio <= 0.25 + 1e-9 ? "danger" : state.defRatio >= 0.8 - 1e-9 ? "ok" : "normal",
      markers: [],
    },
    {
      id: "armor-tier",
      label: "护甲档位",
      valueText: `${Math.round(H)}（对手破甲 ${Math.round(P)}）`,
      note:
        H < P
          ? "低于对面破甲（1× 效率，过线翻倍）"
          : H < 4 * P
            ? "处于 2× 高效区（1×~4× 破甲）"
            : "已到最高 3× 效率区",
      pct: armorPct,
      tone: H < P ? "warn" : "ok",
      markers: [{ pct: 25, label: "1×破甲" }],
    },
    {
      id: "block-rate",
      label: "格挡率（满值 75%）",
      valueText: `${(blockRate * 100).toFixed(1)}% / 75%`,
      note:
        blockRate >= 0.75 - 1e-9
          ? "已堆满 75% 格挡上限"
          : `拉满需格挡 ${Math.ceil(state.blockCap)}（格挡只吃 30% 且免暴）`,
      pct: blockPct,
      tone: blockRate >= 0.75 - 1e-9 ? "ok" : "normal",
      markers: [],
    },
    {
      id: "anti-crit",
      label: "压低对手暴击",
      valueText: `对手暴击 ${(state.r * 100).toFixed(1)}%`,
      note:
        state.r <= 0.05 + 1e-9
          ? "已压到最低 5%"
          : `压到底只需抗暴击 ${Math.ceil(state.antiCritCap)}（窗口较窄）`,
      pct: antiCritPct,
      tone: state.r <= 0.05 + 1e-9 ? "ok" : state.r >= 0.75 - 1e-9 ? "warn" : "normal",
      markers: [],
    },
    {
      id: "critdmg-red",
      label: "压低对手暴伤",
      valueText: `对手暴伤 ${Math.round(state.s * 100)}%`,
      note:
        state.s <= 1.25 + 1e-9
          ? "已压到最低 125%"
          : `压到底需暴伤减免 ${Math.ceil(state.critDmgRedCap)}%`,
      pct: critDmgRedPct,
      tone: state.s <= 1.25 + 1e-9 ? "ok" : "normal",
      markers: [],
    },
  ];
}
