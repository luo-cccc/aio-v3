/* ui/result-ab.mjs — Multi-Stat Gear-Swap Attribution View (Before vs After). */

import { num } from "../engine/math.mjs";
import { comparePanelSwap } from "../engine/compare.mjs";
import { FIELD_LABELS, PCT_KEYS, clone, relevantKeysForMode } from "../state/schema.mjs";
import { findPathway, resolveOpponentAtk } from "../state/store.mjs";
import { targetOptionValue } from "./toolbar.mjs";
import { el, fmtInt, fmtNum, formatDiffVal, formatSignedPctNum, mkBtn } from "./dom.mjs";

export function snapshotTargetKey(data, state) {
  const base = targetOptionValue(data, state);
  if (state.mode === "pvp-offense") {
    const isBuiltin = state.opponent.defSource?.kind !== "custom" && state.opponent.defSource?.kind !== "saved";
    const divTag =
      isBuiltin && state.opponent.defDivinity !== null && state.opponent.defDivinity !== undefined
        ? String(state.opponent.defDivinity)
        : "default";
    return `${base}@${divTag}`;
  }
  if (state.mode === "pvp-defense") {
    const isBuiltin = state.opponent.atkSource?.kind !== "custom" && state.opponent.atkSource?.kind !== "saved";
    const divTag =
      isBuiltin && state.opponent.atkDivinity !== null && state.opponent.atkDivinity !== undefined
        ? String(state.opponent.atkDivinity)
        : "default";
    return `${base}@${divTag}@${resolveOpponentAtk(data, state).pathwayId}`;
  }
  return base;
}

export function getLibraryBaselineForMode(app, mode) {
  const { state } = app;
  const refId = state.compareRef[mode];
  if (!refId) return null;
  const list = mode === "pvp-defense" ? state.library.defense : state.library.offense;
  const item = list.find((x) => x.id === refId);
  if (!item) {
    state.compareRef[mode] = null;
    return null;
  }
  return {
    kind: "library",
    id: item.id,
    name: item.name,
    myPanel: item.stats,
    pathwayId: item.pathwayId || state.myPathway,
    targetId: "",
    savedAt: null,
  };
}

export function renderABCompare(app, res, ctx) {
  const { data, state, ui } = app;
  const card = el("div", "calc-block");
  const head = el("div", "calc-block__head");
  head.appendChild(el("h3", "calc-block__title", "换装前后对比"));
  head.appendChild(
    el(
      "span",
      "calc-block__sub",
      "换装备或洗宝石前先「记为换装前」，也可以直接选面板库方案做无损对比，自动拆出每项变动的影响",
    ),
  );
  card.appendChild(head);

  const isOff = ctx.side === "offense";
  const curPanel = isOff ? state.myOffense : state.myDefense;
  const slot = isOff ? "myOffense" : "myDefense";
  const snap = state.snapshotA[state.mode];
  const activeLib = getLibraryBaselineForMode(app, state.mode);
  const baseline = activeLib || (snap ? { ...snap, kind: "snapshot" } : null);
  const libList = isOff ? state.library.offense : state.library.defense;

  const btns = el("div", "calc-ab-actions");
  const baseSel = el("select", "calc-select calc-select--sm calc-ab-select");
  baseSel.id = "calc-ab-base";
  baseSel.name = "calc-ab-base";
  baseSel.setAttribute("aria-label", "选择对比基准");
  const snapOpt = el("option", "", snap ? "上次快照（记为换装前）" : "上次快照（未记录）");
  snapOpt.value = "snapshot";
  if (!activeLib) snapOpt.selected = true;
  baseSel.appendChild(snapOpt);
  if (libList.length > 0) {
    const grp = document.createElement("optgroup");
    grp.label = isOff ? "攻击面板库（不改原方案）" : "防御面板库（不改原方案）";
    libList.forEach((item) => {
      const opt = el("option", "", item.name);
      opt.value = `lib:${item.id}`;
      if (activeLib && activeLib.id === item.id) opt.selected = true;
      grp.appendChild(opt);
    });
    baseSel.appendChild(grp);
  }
  baseSel.addEventListener("change", () => {
    const val = baseSel.value;
    state.compareRef[state.mode] = val.startsWith("lib:") ? val.slice(4) : null;
    app.persist();
    app.renderResultColumn();
  });

  const saveBtn = mkBtn("btn-primary btn-primary--sm", snap ? "用当前值重设" : "记为换装前", () => {
    state.snapshotA[state.mode] = {
      myPanel: clone(curPanel),
      pathwayId: isOff ? state.myPathway : resolveOpponentAtk(data, state).pathwayId,
      targetId: snapshotTargetKey(data, state),
      savedAt: Date.now(),
    };
    state.compareRef[state.mode] = null;
    ui.isUsingDefaultOffenseSample = false;
    ui.isSampleBannerVisible = false;
    app.persist();
    app.renderBanners();
    app.renderResultColumn();
  });
  btns.append(baseSel, saveBtn);

  if (baseline) {
    const restoreBtn = mkBtn("btn-outline btn-outline--sm", "恢复换前属性", () => {
      if (isOff) {
        state.myOffense = clone(baseline.myPanel);
        if (baseline.pathwayId && data.pathways.some((p) => p.id === baseline.pathwayId)) {
          state.myPathway = baseline.pathwayId;
        }
      } else {
        state.myDefense = clone(baseline.myPanel);
      }
      if (baseline.kind === "library") {
        state.importMeta[slot] = null;
      } else if (baseline.kind === "snapshot") {
        const meta = state.importMeta[slot];
        if (meta && meta.importTimestamp >= (baseline.savedAt || 0)) {
          state.importMeta[slot] = null;
        }
      }
      ui.isUsingDefaultOffenseSample = false;
      ui.isSampleBannerVisible = false;
      app.persist();
      app.renderBanners();
      app.renderToolbar();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    const clearBtn = mkBtn("calc-link-btn", "结束对比", () => {
      state.snapshotA[state.mode] = null;
      state.compareRef[state.mode] = null;
      app.persist();
      app.renderResultColumn();
    });
    btns.append(restoreBtn, clearBtn);
  }
  card.appendChild(btns);

  if (!baseline) {
    card.appendChild(
      el(
        "p",
        "calc-ab-empty",
        "还没选对比基准。点「记为换装前」留个底，或从下拉框选一套已存方案，再去左侧改装备数值，这里会自动算出总变化和每项词条的贡献。",
      ),
    );
    return card;
  }

  const beforeMaxHp = isOff ? 0 : num(baseline.myPanel.maxHp, 0);
  const afterMaxHp = isOff ? 0 : num(state.myDefense.maxHp, 0);
  const swap = comparePanelSwap({
    side: ctx.side,
    mode: ctx.mode,
    beforePanel: baseline.myPanel,
    afterPanel: curPanel,
    opponent: isOff ? ctx.defender : ctx.attacker,
    pathwayMul: ctx.pathwayMul,
    beforePathwayMul: isOff ? findPathway(data, baseline.pathwayId || state.myPathway).mul : ctx.pathwayMul,
    combatTable: data.combat,
    beforeMaxHp,
    afterMaxHp,
    defaultDivinity: app.pvpDefaultDivinity,
    environmentMode: "include",
    decimals: 2,
  });

  const cautions = [];
  const meta = state.importMeta[slot];
  const relKeys = relevantKeysForMode(state.mode);
  const displayCarryKeys =
    meta && !meta.reviewed ? meta.carryKeys.filter((k) => relKeys.includes(k)) : [];
  const timeOk =
    baseline.kind === "library"
      ? true
      : Boolean(meta && meta.importTimestamp >= (baseline.savedAt || 0));
  if (displayCarryKeys.length > 0 && timeOk) {
    const box = el("div", "calc-ab-caution");
    const labels = displayCarryKeys.map((k) => FIELD_LABELS[k] || k).join("、");
    box.appendChild(
      el("span", "calc-ab-caution__text", `导入后未更新、沿用旧值：${labels}，请核对后再看换装结论。`),
    );
    const okBtn = el("button", "calc-action-btn calc-action-btn--sm", "全部核对无误");
    okBtn.type = "button";
    okBtn.addEventListener("click", () => {
      if (state.importMeta[slot]) state.importMeta[slot].reviewed = true;
      app.persist();
      app.renderInputColumn();
      app.renderResultColumn();
    });
    box.appendChild(okBtn);
    cautions.push(box);
  }
  if (swap.hpMismatch) {
    const box = el("div", "calc-ab-caution");
    box.appendChild(
      el(
        "span",
        "calc-ab-caution__text",
        "仅一方填了最大生命值，暂按单次承伤口径对比；两边都填后才会把血量算进整体坦度。",
      ),
    );
    cautions.push(box);
  }
  const baseTargetId = baseline.targetId || "";
  const targetChanged =
    baseline.kind === "snapshot" &&
    Boolean(baseTargetId) &&
    (baseTargetId.includes("@")
      ? baseTargetId !== snapshotTargetKey(data, state)
      : baseTargetId !== targetOptionValue(data, state));
  if (targetChanged) {
    const box = el("div", "calc-ab-caution calc-ab-caution--subtle");
    box.appendChild(
      el(
        "span",
        "calc-ab-caution__text",
        "当前副本、对手或对手神性/途径与「记为换装前」时不同，下面拆解已统一按当前目标重新计算。",
      ),
    );
    cautions.push(box);
  }
  if (cautions.length > 0) {
    const slotEl = el("div", "calc-ab-cautions");
    cautions.forEach((c) => slotEl.appendChild(c));
    card.appendChild(slotEl);
  }

  if (!swap.valid) {
    card.appendChild(
      el("p", "calc-ab-empty", "当前基准或面板数值无法得出有效基准伤害，请先填好核心输出或防御数值。"),
    );
    return card;
  }

  const beforeAfterLine = isOff
    ? `换前 ${fmtInt(swap.baseExpected)} → 换后 ${fmtInt(swap.afterExpected)}`
    : swap.hpMode === "ehp"
      ? `扛 ${(swap.baseMaxHp / swap.baseExpected).toFixed(1)} 下 → ${(swap.afterMaxHp / swap.afterExpected).toFixed(1)} 下 · 承伤 ${fmtInt(swap.baseExpected)} → ${fmtInt(swap.afterExpected)}（${formatSignedPctNum(swap.dmgDeltaPct, 1)}%）`
      : `承伤 ${fmtInt(swap.baseExpected)} → ${fmtInt(swap.afterExpected)}（${formatSignedPctNum(swap.dmgDeltaPct, 1)}%）`;

  const summary = el("div", "calc-ab-summary");
  const summaryHead = el("div", "calc-ab-summary__head");
  summaryHead.appendChild(
    el(
      "span",
      "calc-ab-summary__label",
      baseline.kind === "library"
        ? `${isOff ? "对比方案伤害变化" : "对比方案抗揍变化"}（基准：${baseline.name}）`
        : isOff
          ? "换装后伤害变化"
          : "换装后抗揍变化",
    ),
  );
  const deltaCls = swap.verdict === "gain" ? "is-ok" : swap.verdict === "loss" ? "is-danger" : "";
  summaryHead.appendChild(el("strong", `calc-ab-summary__delta tabular-nums ${deltaCls}`, swap.netDisplayPct));
  summary.append(summaryHead, el("span", "calc-ab-summary__sub tabular-nums", beforeAfterLine));

  if (swap.changedCount >= 2 && Math.abs(swap.interactionTotalPct) >= 0.05) {
    const synPos = swap.interactionTotalPct > 0;
    const chip = el(
      "span",
      `calc-synergy-chip tabular-nums ${synPos ? "is-ok" : "is-warn"}`,
      `${synPos ? "联动加成" : "联动抵消"} ${formatSignedPctNum(swap.interactionTotalPct, 2)} 个百分点`,
    );
    summary.appendChild(chip);
  }
  card.appendChild(summary);

  const renderExcludedFootnote = () => {
    if (!Array.isArray(swap.excludedZeroEffect) || swap.excludedZeroEffect.length === 0) return;
    const msgs = swap.excludedZeroEffect.map((ex) => {
      if (ex.reason === "same_combat_lv") {
        return `神性等级变动后战斗等级仍为 ${ex.combatLv} 级，未计入`;
      }
      if (ex.reason === "mode_irrelevant") {
        return `${FIELD_LABELS[ex.key] || ex.key}在当前模式下不生效，已排除`;
      }
      if (ex.reason === "partial_hp") {
        return "仅一方填写了最大生命值，暂不计入血量变化";
      }
      return `${FIELD_LABELS[ex.key] || ex.key}无影响，已忽略`;
    });
    card.appendChild(el("p", "calc-attr-footnote", `未计入项：${msgs.join("；")}。`));
  };

  if (swap.changedCount === 0) {
    card.appendChild(el("p", "calc-ab-empty", "当前属性与基准完全一致，去左侧改几项数值就能看到每项贡献。"));
    renderExcludedFootnote();
    return card;
  }

  const maxAbs = Math.max(0.01, ...swap.parts.map((p) => Math.abs(p.contributionPct)));
  const list = el("div", "calc-attr-list");
  const detailRows = [];

  if (swap.parts.length > 0) {
    const expandBtn = mkBtn("calc-link-btn", ui.abExpandAll ? "收起全部" : "展开全部", () => {
      ui.abExpandAll = !ui.abExpandAll;
      expandBtn.textContent = ui.abExpandAll ? "收起全部" : "展开全部";
      detailRows.forEach((r) => {
        r.open = ui.abExpandAll;
      });
    });
    btns.appendChild(expandBtn);
  }

  swap.parts.forEach((p) => {
    const row = el("details", "calc-attr-row");
    row.open = Boolean(ui.abExpandAll);
    detailRows.push(row);
    const sum = el("summary", "calc-attr-row__summary");

    const nameWrap = el("span", "calc-attr-row__name");
    const pLabel = p.key === "pathway" ? "途径倍率" : FIELD_LABELS[p.key] || p.key;
    nameWrap.appendChild(el("span", "calc-attr-row__label", pLabel));
    const briefDiff = `${formatDiffVal(p.key, p.beforeVal)} → ${formatDiffVal(p.key, p.afterVal)}`;
    nameWrap.appendChild(el("span", "calc-attr-tag calc-attr-tag--muted tabular-nums", briefDiff));
    if (p.isMeta) nameWrap.appendChild(el("span", "calc-attr-tag", "机制项"));
    if (p.isZeroImpact) nameWrap.appendChild(el("span", "calc-attr-tag calc-attr-tag--muted", "无影响"));

    const bar = el("span", "calc-attr-row__bar");
    bar.setAttribute("aria-hidden", "true");
    if (!p.isZeroImpact && Math.abs(p.contributionPct) > 1e-9) {
      const halfW = Math.min(100, Math.max(2, (Math.abs(p.contributionPct) / maxAbs) * 100));
      const fill = el(
        "span",
        `calc-attr-row__fill ${p.contributionPct >= 0 ? "calc-attr-row__fill--pos" : "calc-attr-row__fill--neg"}`,
      );
      fill.style.width = `${(halfW * 0.5).toFixed(2)}%`;
      bar.appendChild(fill);
    }

    const valCls = p.displayUnits > 0 ? "is-ok" : p.displayUnits < 0 ? "is-danger" : "is-muted";
    const valEl = el("span", `calc-attr-row__val tabular-nums ${valCls}`, p.displayPct);
    sum.append(nameWrap, bar, valEl);

    const body = el("div", "calc-attr-row__body tabular-nums");
    const unit = PCT_KEYS.has(p.key) ? "%" : "";
    let changeLine;
    if (p.key === "divinity" && (p.beforeVal === null || p.afterVal === null)) {
      const lvNote =
        p.beforeCombatLv !== null && p.afterCombatLv !== null
          ? `（战斗等级 ${p.beforeCombatLv} → ${p.afterCombatLv}）`
          : "";
      changeLine = `换前 ${formatDiffVal(p.key, p.beforeVal)} → 换后 ${formatDiffVal(p.key, p.afterVal)}${lvNote}`;
    } else if (p.key === "pathway") {
      changeLine = `换前 ${formatDiffVal(p.key, p.beforeVal)} → 换后 ${formatDiffVal(p.key, p.afterVal)}`;
    } else {
      const dVal = p.deltaVal !== null && Number.isFinite(p.deltaVal) ? p.deltaVal : p.afterVal - p.beforeVal;
      const dStr = `${dVal >= 0 ? "+" : ""}${fmtNum(dVal)}${unit}`;
      changeLine = `换前 ${formatDiffVal(p.key, p.beforeVal)} → 换后 ${formatDiffVal(p.key, p.afterVal)}（${dStr}）`;
    }
    body.appendChild(el("span", "calc-attr-row__line", changeLine));
    body.appendChild(
      el(
        "span",
        "calc-attr-row__line calc-attr-row__line--muted",
        `精确贡献 ${formatSignedPctNum(p.contributionPct, 3)}% · 单改 ${formatSignedPctNum(p.standalonePct, 2)}% · 联动 ${formatSignedPctNum(p.synergyPct, 2)} 个百分点`,
      ),
    );
    if (p.isZeroImpact) {
      body.appendChild(
        el(
          "span",
          "calc-attr-row__line calc-attr-row__line--warn",
          "已触及上限、底线或当前盲区，单独或叠加变动均未影响最终结果。",
        ),
      );
    } else if (p.isTinyNonZero) {
      body.appendChild(
        el("span", "calc-attr-row__line calc-attr-row__line--muted", "实际变动小于 0.01%，已四舍五入显示。"),
      );
    }

    row.append(sum, body);
    list.appendChild(row);
  });
  card.appendChild(list);

  const footer = el("div", "calc-attr-footer");
  footer.appendChild(
    el(
      "p",
      "calc-attr-sum tabular-nums",
      `以上 ${swap.parts.length} 项之和 = ${swap.netDisplayPct}（与总变化一致）${swap.method === "sampled" ? ` · 已按 ${swap.samplePermutations} 组正反配对顺序平均估算` : ""}`,
    ),
  );
  const explain = el("details", "calc-details calc-details--sub");
  explain.appendChild(el("summary", "calc-details__summary", "这组百分比怎么算的？"));
  const expBody = el("p", "calc-attr-explain");
  expBody.textContent =
    "同时改多个属性时，不同属性之间存在相乘或封顶关系，先改哪项、后改哪项得到的数字会略微不同。这里会把所有可能的改动顺序（变动超过 14 项时用正反配对顺序抽样）平均下来，给出最公平的单项贡献，并保证各项显示值相加恰好等于顶部总变化。";
  explain.appendChild(expBody);
  footer.appendChild(explain);
  card.appendChild(footer);

  renderExcludedFootnote();
  return card;
}
