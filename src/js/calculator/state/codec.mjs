/* ==========================================================================
   state/codec.mjs — Teammate Share Hash Codec (#v2= & Legacy #v1=)
   Pure zero-DOM ESM module (uses standard TextEncoder/TextDecoder/btoa/atob).
   ========================================================================== */

import {
  ALL_DEFENSE_KEYS,
  ALL_HEAL_KEYS,
  ALL_OFFENSE_KEYS,
  OPP_ATK_KEYS,
  OPP_DEF_KEYS,
  clone,
  sanitizeMap,
} from "./schema.mjs";
import {
  createInitialState,
  findDefPreset,
  findDungeon,
  findOffPreset,
  resolveOpponentAtk,
  resolveOpponentDef,
  sanitizeDivinity,
} from "./store.mjs";

export function extractShareHash(rawText) {
  const txt = String(rawText || "").trim();
  if (!txt) return "";
  const m = txt.match(/#v([12])=([A-Za-z0-9\-_]+)/);
  if (m) return `#v${m[1]}=${m[2]}`;
  return "";
}

export function encodeBase64UrlJson(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function encodeShareHash(data, s) {
  const m = s.mode === "pve" ? 0 : s.mode === "pvp-offense" ? 1 : s.mode === "pvp-defense" ? 2 : 3;
  const payload = {
    m,
    mp: s.myPathway,
    a: sanitizeMap(s.myOffense, ALL_OFFENSE_KEYS),
    d: sanitizeMap(s.myDefense, ALL_DEFENSE_KEYS),
  };
  if (m === 0) {
    payload.t = s.dungeonId;
  } else if (m === 1) {
    const oppDef = resolveOpponentDef(data, s);
    payload.t = oppDef.kind === "builtin" ? oppDef.id : "custom";
    if (oppDef.kind !== "builtin") {
      payload.o = sanitizeMap(oppDef.stats, OPP_DEF_KEYS);
      const note = oppDef.kind === "saved" ? oppDef.shortLabel : oppDef.note || "";
      if (note && note !== "自定义对手") payload.on = note.slice(0, 18);
    } else if (oppDef.scaledDivinity !== null && oppDef.scaledDivinity !== undefined) {
      payload.od = oppDef.scaledDivinity;
    }
  } else if (m === 2) {
    const oppAtk = resolveOpponentAtk(data, s);
    payload.t = oppAtk.kind === "builtin" ? oppAtk.id : "custom";
    payload.op = oppAtk.pathwayId;
    if (oppAtk.kind !== "builtin") {
      payload.o = sanitizeMap(oppAtk.stats, OPP_ATK_KEYS);
      const note = oppAtk.kind === "saved" ? oppAtk.shortLabel : oppAtk.note || "";
      if (note && note !== "自定义对手") payload.on = note.slice(0, 18);
    } else if (oppAtk.scaledDivinity !== null && oppAtk.scaledDivinity !== undefined) {
      payload.od = oppAtk.scaledDivinity;
    }
  } else {
    payload.h = sanitizeMap(s.myHeal, ALL_HEAL_KEYS);
    payload.ho = {
      c: s.healOptions?.convert !== false ? 1 : 0,
      t: s.healOptions?.talent ? 1 : 0,
    };
  }
  return `#v2=${encodeBase64UrlJson(payload)}`;
}

export function decodeSharePayload(data, rawText) {
  const hash = extractShareHash(rawText);
  if (!hash) return null;
  const isV2 = hash.startsWith("#v2=");
  const b64 = hash.slice(4);
  if (!b64 || b64.length > 3200) return null;
  try {
    const std = b64.replace(/-/g, "+").replace(/_/g, "/");
    const padded = std + "=".repeat((4 - (std.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object") return null;
    const modeMap = ["pve", "pvp-offense", "pvp-defense", "heal"];
    const mode = (isV2 ? modeMap : modeMap.slice(0, 3))[parsed.m] || "pve";

    if (isV2) {
      const rawOn = String(parsed.on || "").trim().slice(0, 18);
      return {
        version: 2,
        mode,
        myPathway: data.pathways.some((p) => p.id === parsed.mp) ? parsed.mp : "demoness",
        myOffense: sanitizeMap(parsed.a, ALL_OFFENSE_KEYS),
        myDefense: sanitizeMap(parsed.d, ALL_DEFENSE_KEYS),
        myHeal: sanitizeMap(parsed.h, ALL_HEAL_KEYS),
        healOptions: {
          convert: parsed.ho?.c !== 0,
          talent: Boolean(parsed.ho?.t),
        },
        targetId: parsed.t ? String(parsed.t) : "",
        oppPathwayId: data.pathways.some((p) => p.id === parsed.op) ? parsed.op : "",
        oppDivinity: sanitizeDivinity(parsed.od),
        customOppStats:
          parsed.o && typeof parsed.o === "object"
            ? sanitizeMap(parsed.o, mode === "pvp-defense" ? OPP_ATK_KEYS : OPP_DEF_KEYS)
            : null,
        customOppName: rawOn === "自定义对手" ? "" : rawOn,
      };
    }

    // Legacy #v1= decode
    const isDef = mode === "pvp-defense";
    const oppPw = data.pathways.some((p) => p.id === parsed.p) ? parsed.p : "demoness";
    const legacyOv =
      parsed.o && typeof parsed.o === "object" && Object.keys(parsed.o).length > 0
        ? sanitizeMap(
            {
              ...(isDef ? findDefPreset(data, parsed.t).stats : findOffPreset(data, parsed.t).stats),
              ...parsed.o,
            },
            isDef ? OPP_ATK_KEYS : OPP_DEF_KEYS,
          )
        : null;
    return {
      version: 1,
      mode,
      myPathway: isDef ? "demoness" : oppPw,
      myOffense: isDef ? {} : sanitizeMap(parsed.v, ALL_OFFENSE_KEYS),
      myDefense: isDef ? sanitizeMap(parsed.v, ALL_DEFENSE_KEYS) : {},
      myHeal: {},
      healOptions: { convert: true, talent: false },
      targetId: parsed.t ? String(parsed.t) : "",
      oppPathwayId: isDef ? oppPw : "demoness",
      oppDivinity: null,
      customOppStats: legacyOv,
      customOppName: legacyOv ? "旧链接对手" : "",
    };
  } catch {
    return null;
  }
}

export function decodeShareHash(data, hash) {
  const payload = decodeSharePayload(data, hash);
  if (!payload) return null;
  const next = createInitialState(data, { withSamples: false });
  next.mode = payload.mode;
  next.myPathway = payload.myPathway;
  next.myOffense = payload.myOffense;
  next.myDefense = payload.myDefense;
  next.myHeal = payload.myHeal || {};
  next.healOptions = payload.healOptions ? { ...payload.healOptions } : { convert: true, talent: false };
  if (payload.mode === "pve") {
    next.dungeonId = findDungeon(data, payload.targetId).id;
  } else if (payload.mode === "pvp-offense") {
    if (payload.customOppStats) {
      next.opponent.customDef = payload.customOppStats;
      next.opponent.customDefNote = payload.customOppName || "分享对手";
      next.opponent.defSource = { kind: "custom" };
    } else {
      next.opponent.defSource = { kind: "builtin", id: findOffPreset(data, payload.targetId).id };
      if (payload.oppDivinity !== null && payload.oppDivinity !== undefined) {
        next.opponent.defDivinity = payload.oppDivinity;
      }
    }
  } else if (payload.mode === "pvp-defense") {
    if (payload.customOppStats) {
      const oppPw = payload.oppPathwayId || "demoness";
      next.opponent.atkPathwayId = oppPw;
      next.opponent.customAtk = payload.customOppStats;
      next.opponent.customAtkPathwayId = oppPw;
      next.opponent.customAtkNote = payload.customOppName || "分享对手";
      next.opponent.atkSource = { kind: "custom" };
    } else {
      const preset = findDefPreset(data, payload.targetId);
      next.opponent.atkSource = { kind: "builtin", id: preset.id };
      next.opponent.atkPathwayId = payload.oppPathwayId || preset.pathwayId || "demoness";
      if (payload.oppDivinity !== null && payload.oppDivinity !== undefined) {
        next.opponent.atkDivinity = payload.oppDivinity;
      }
    }
  }
  return next;
}

/**
 * Safely merge a previewed share state into the user's saved state:
 * updates ONLY the previewed mode's active panel/target while preserving 100%
 * of the user's panel library, A/B snapshots, compareRef, importMeta, and other modes.
 */
export function mergePreviewIntoSavedState(savedState, previewState, data) {
  const next = savedState ? clone(savedState) : createInitialState(data, { withSamples: false });
  if (!previewState || typeof previewState !== "object") return next;

  const mode = previewState.mode || "pve";
  next.mode = mode;

  if (mode === "pve") {
    next.myPathway = previewState.myPathway || next.myPathway;
    next.dungeonId = previewState.dungeonId || next.dungeonId;
    next.myOffense = clone(previewState.myOffense || {});
    if (next.importMeta) next.importMeta.myOffense = null;
  } else if (mode === "pvp-offense") {
    next.myPathway = previewState.myPathway || next.myPathway;
    next.myOffense = clone(previewState.myOffense || {});
    if (next.importMeta) next.importMeta.myOffense = null;
    const pOpp = previewState.opponent || {};
    if (pOpp.defSource?.kind === "custom" && pOpp.customDef) {
      next.opponent.customDef = clone(pOpp.customDef);
      next.opponent.customDefNote = pOpp.customDefNote || "分享对手";
      next.opponent.customDefBasedOn = null;
      next.opponent.defSource = { kind: "custom" };
      if (next.importMeta) next.importMeta.oppDef = null;
    } else if (pOpp.defSource?.kind === "builtin") {
      next.opponent.defSource = clone(pOpp.defSource);
      next.opponent.defDivinity = pOpp.defDivinity ?? null;
    }
  } else if (mode === "pvp-defense") {
    next.myDefense = clone(previewState.myDefense || {});
    if (next.importMeta) next.importMeta.myDefense = null;
    const pOpp = previewState.opponent || {};
    if (pOpp.atkSource?.kind === "custom" && pOpp.customAtk) {
      next.opponent.customAtk = clone(pOpp.customAtk);
      next.opponent.customAtkPathwayId = pOpp.customAtkPathwayId || "demoness";
      next.opponent.customAtkNote = pOpp.customAtkNote || "分享对手";
      next.opponent.customAtkBasedOn = null;
      next.opponent.atkPathwayId = pOpp.atkPathwayId || next.opponent.customAtkPathwayId;
      next.opponent.atkSource = { kind: "custom" };
      if (next.importMeta) next.importMeta.oppAtk = null;
    } else if (pOpp.atkSource?.kind === "builtin") {
      next.opponent.atkSource = clone(pOpp.atkSource);
      next.opponent.atkDivinity = pOpp.atkDivinity ?? null;
      next.opponent.atkPathwayId = pOpp.atkPathwayId || next.opponent.atkPathwayId;
    }
  } else if (mode === "heal") {
    next.myHeal = clone(previewState.myHeal || {});
    next.healOptions = clone(previewState.healOptions || { convert: true, talent: false });
    if (next.importMeta) next.importMeta.myHeal = null;
  }

  return next;
}

export function importTeammateAsOpponent(data, rawText, expectSide) {
  const payload = decodeSharePayload(data, rawText);
  if (!payload) {
    return {
      ok: false,
      msg: "没识别出有效分享链接，请粘贴完整链接或 #v2= / #v1= 开头的分享码。",
    };
  }
  if (expectSide === "defense") {
    const stats = sanitizeMap(payload.myDefense, OPP_DEF_KEYS);
    if (Object.keys(stats).length === 0) {
      return {
        ok: false,
        msg: "这条链接里对方还没填防御面板（请让队友填好防御面板后再点「分享面板」）。",
      };
    }
    return { ok: true, stats, note: "队友分享" };
  }
  const stats = sanitizeMap(payload.myOffense, OPP_ATK_KEYS);
  if (Object.keys(stats).length === 0) {
    return {
      ok: false,
      msg: "这条链接里对方还没填进攻面板（请让队友填好进攻面板后再点「分享面板」）。",
    };
  }
  return { ok: true, stats, pathwayId: payload.myPathway || "demoness", note: "队友分享" };
}
