import { spawnSync } from "node:child_process";
import { lstat, readdir, readFile } from "node:fs/promises";
import { extname, join, posix, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import {
  BANNED_TERMS,
  BUDGETS,
  BUILT_ALLOWED_EXTENSIONS,
  BUILT_SPECIAL_FILES,
  DEFAULT_PHASE_GATES,
  LEGACY_SINGER_GUIDE_ANCHORS,
  MAX_ASSET_BYTES,
  REQUIRED_CORE_PAGES,
  hasLocalPathLeak,
  projectRoot,
} from "./config.mjs";
import { LEGACY_SINGER_COMBO_IDS, LEGACY_SINGER_GUIDE_URLS } from "./content.mjs";
import { assertJsCspSafe } from "./js-bundler.mjs";

export function stripJsonComments(source) {
  let result = "";
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        result += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      result += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    result += ch;
  }
  return result;
}

export async function checkWranglerConfig(root = projectRoot) {
  const raw = await readFile(join(root, "wrangler.jsonc"), "utf8");
  const config = JSON.parse(stripJsonComments(raw));
  if (config.name !== "aio-v3") {
    throw new Error(`wrangler.jsonc name must remain 'aio-v3', got: ${config.name}`);
  }
  if (config.assets?.directory !== "./public") {
    throw new Error(`wrangler.jsonc assets.directory must remain './public', got: ${config.assets?.directory}`);
  }
  return config;
}

function requireHttpsUrl(value, label) {
  let url;
  try {
    url = new URL(String(value ?? ""));
  } catch {
    throw new Error(`Invalid ${label} URL: ${value}`);
  }
  if (url.protocol !== "https:") {
    throw new Error(`${label} URL must use HTTPS: ${value}`);
  }
}

function assertNoLocalPathsInValue(value, label, seen = new WeakSet()) {
  if (!value) return;
  if (typeof value === "string") {
    if (hasLocalPathLeak(value)) {
      throw new Error(`Local filesystem path exposed in ${label}`);
    }
    return;
  }
  if (typeof value !== "object") return;
  if (value instanceof Map) {
    for (const v of value.values()) assertNoLocalPathsInValue(v, label, seen);
    return;
  }
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) assertNoLocalPathsInValue(item, label, seen);
    return;
  }
  for (const [key, val] of Object.entries(value)) {
    if (key === "sourcePath") continue;
    assertNoLocalPathsInValue(val, `${label}.${key}`, seen);
  }
}

export function validateSiteModel(siteModel) {
  const { site, demoness, singer, allGuides, allCombos, byId } = siteModel;
  if (!site || typeof site !== "object") {
    throw new Error("Missing site configuration (content/site.json).");
  }
  if ("videos" in site) {
    throw new Error("Individual video entries are no longer supported; use platforms instead.");
  }
  if (!site.profile?.name || !site.profile?.avatar || !site.profile?.wechat) {
    throw new Error("site.json profile requires name, avatar, and wechat.");
  }
  if (site.siteUrl) {
    requireHttpsUrl(site.siteUrl, "site.siteUrl");
    if (String(site.siteUrl).endsWith("/")) {
      throw new Error(`site.siteUrl must not end with '/': ${site.siteUrl}`);
    }
  }
  if (!Array.isArray(site.platforms) || site.platforms.length === 0) {
    throw new Error("At least one platform link is required in content/site.json.");
  }

  assertNoLocalPathsInValue(siteModel, "siteModel");

  // Validate platforms
  const platformIds = new Set();
  for (const platform of site.platforms) {
    if (!platform?.id || platformIds.has(platform.id)) {
      throw new Error(`Missing or duplicate platform id: ${platform?.id}`);
    }
    platformIds.add(platform.id);
    if (!platform.name) throw new Error(`Missing platform name: ${platform.id}`);
    if (!platform.url) throw new Error(`Missing platform URL: ${platform.id}`);
    requireHttpsUrl(platform.url, `platform '${platform.name}'`);
  }

  // Validate showcases referenced by sections
  for (const [sectionLabel, section] of [
    ["demoness.gvg", demoness?.gvg?.section],
    ["demoness.pve", demoness?.pve?.section],
    ["singer", singer?.section],
  ]) {
    if (!section || typeof section !== "object") {
      throw new Error(`Missing section metadata for ${sectionLabel}`);
    }
    if (section.showcaseId && !byId.showcases.has(section.showcaseId)) {
      throw new Error(`Section ${sectionLabel} references unknown showcaseId: ${section.showcaseId}`);
    }
  }

  // Validate guides (unique IDs, unique URLs, unique section IDs, cross-refs)
  const guideIds = new Set();
  const guideUrls = new Set();
  for (const guide of allGuides) {
    if (!guide.id || guideIds.has(guide.id)) {
      throw new Error(`Missing or duplicate guides id: ${guide.id}`);
    }
    guideIds.add(guide.id);

    if (!guide.url || guideUrls.has(guide.url)) {
      throw new Error(`Missing or duplicate guide URL: ${guide.url}`);
    }
    guideUrls.add(guide.url);

    if (guide.videoIds?.length) {
      throw new Error(`${guide.id} must not reference individual videoIds`);
    }

    const sectionIds = new Set();
    for (const section of guide.sections || []) {
      if (!section.id || sectionIds.has(section.id)) {
        throw new Error(`Duplicate or missing section id in ${guide.id}`);
      }
      sectionIds.add(section.id);
    }
  }

  // Validate combo branches & combos
  const allBranchIds = new Set();
  const branchSetsByClass = new Map();
  const comboGroupEntries = Array.isArray(siteModel.comboGroups) && siteModel.comboGroups.length
    ? siteModel.comboGroups.map((entry) => [entry.id, entry.group])
    : [
        ["demoness", demoness?.combos],
        ["spectator", siteModel.spectator?.combos],
        ["seer", siteModel.seer?.combos],
        ["singer", singer?.combos],
      ].filter(([, group]) => Boolean(group));
  for (const [classId, comboGroup] of comboGroupEntries) {
    if (comboGroup?.attribution?.douyinUrl) {
      requireHttpsUrl(comboGroup.attribution.douyinUrl, `${classId} attribution.douyinUrl`);
    }
    if (comboGroup?.attribution?.sourceUrl) {
      requireHttpsUrl(comboGroup.attribution.sourceUrl, `${classId} attribution.sourceUrl`);
    }
    const classBranches = new Set();
    for (const branch of comboGroup?.branches || []) {
      if (!branch?.id || allBranchIds.has(branch.id)) {
        throw new Error(`Missing or duplicate combo branch id: ${branch?.id}`);
      }
      allBranchIds.add(branch.id);
      classBranches.add(branch.id);
    }
    branchSetsByClass.set(classId, classBranches);
  }

  const comboIds = new Set();
  for (const combo of allCombos) {
    if (!combo.id || comboIds.has(combo.id)) {
      throw new Error(`Missing or duplicate combos id: ${combo.id}`);
    }
    comboIds.add(combo.id);

    if (combo.videoId) {
      throw new Error(`${combo.id} must not reference individual videoId`);
    }

    const allowedBranches = branchSetsByClass.get(combo.classId) || allBranchIds;
    if (!combo.branch || !allowedBranches.has(combo.branch)) {
      throw new Error(`${combo.id} references missing combo branch id: ${combo.branch}`);
    }

    if (combo.guideId && !guideIds.has(combo.guideId)) {
      throw new Error(`${combo.id} references missing guides id: ${combo.guideId}`);
    }
    if (Array.isArray(combo.guideIds)) {
      for (const gid of combo.guideIds) {
        if (gid && !guideIds.has(gid)) {
          throw new Error(`${combo.id} references missing guides id: ${gid}`);
        }
      }
    }

    if (combo.code && !/^\[\[[A-Za-z0-9]+\]\]$/.test(combo.code)) {
      throw new Error(`Invalid combo code format: ${combo.id}`);
    }
    if (Array.isArray(combo.codeEntries)) {
      const seenKeys = new Set();
      for (const entry of combo.codeEntries) {
        const key = String(entry?.key || "").trim();
        if (!key || !/^[a-z0-9_-]+$/i.test(key) || seenKeys.has(key)) {
          throw new Error(`Invalid or duplicate codeEntries key '${key}' in combo: ${combo.id}`);
        }
        seenKeys.add(key);
        if (entry.importType !== "combo" && entry.importType !== "preset") {
          throw new Error(`Invalid codeEntries importType '${entry.importType}' in combo: ${combo.id}`);
        }
        if (entry.code && !/^\[\[[A-Za-z0-9]+\]\]$/.test(entry.code)) {
          throw new Error(`Invalid combo code format in ${combo.id}.${key}`);
        }
      }
    }
  }

  // Cross-check guide.comboIds & inline :::combo directives -> combos
  for (const guide of allGuides) {
    for (const comboId of guide.comboIds || []) {
      if (!comboIds.has(comboId)) {
        throw new Error(`${guide.id} references missing combos id: ${comboId}`);
      }
    }
    for (const comboId of guide.inlineComboIds || []) {
      if (!comboIds.has(comboId)) {
        throw new Error(`${guide.id} :::combo references missing combos id: ${comboId}`);
      }
    }
  }

  // Validate Demoness dual-pathway mechanics (single source of truth)
  const mechanics = demoness?.mechanics;
  if (!mechanics || typeof mechanics !== "object") {
    throw new Error("Missing Demoness mechanics configuration (content/demoness/mechanics.json).");
  }
  for (const key of ["progression", "branches", "scenarios", "pvxDiffs", "resources", "skills", "pendingTests"]) {
    if (!Array.isArray(mechanics[key]) || mechanics[key].length === 0) {
      throw new Error(`Demoness mechanics requires non-empty '${key}' array.`);
    }
  }
  if (mechanics.branches.length < 2) {
    throw new Error("Demoness mechanics must define at least 2 pathway branches (melee & ranged).");
  }
  const branchIds = new Set();
  for (const branch of mechanics.branches) {
    if (!branch?.id || branchIds.has(branch.id)) {
      throw new Error(`Missing or duplicate mechanics branch id: ${branch?.id}`);
    }
    branchIds.add(branch.id);
    if (!branch.engine?.name || !Array.isArray(branch.spineNodes) || branch.spineNodes.length === 0) {
      throw new Error(`Mechanics branch '${branch.id}' requires engine and spineNodes.`);
    }
    if (!Array.isArray(branch.choices) || branch.choices.length === 0) {
      throw new Error(`Mechanics branch '${branch.id}' requires mutually exclusive choices.`);
    }
    if (Array.isArray(branch.loadouts)) {
      for (const loadout of branch.loadouts) {
        if (!Array.isArray(loadout?.slots) || loadout.slots.length !== 4) {
          throw new Error(`Mechanics branch '${branch.id}' loadout '${loadout?.name}' must define exactly 4 normal slots.`);
        }
      }
    }
    for (const choice of branch.choices) {
      if (!choice?.left?.name || !choice?.right?.name) {
        throw new Error(`Mechanics branch '${branch.id}' has incomplete choice entry.`);
      }
    }
  }
  const scenarioIds = new Set();
  for (const scenario of mechanics.scenarios) {
    if (!scenario?.id || scenarioIds.has(scenario.id)) {
      throw new Error(`Missing or duplicate mechanics scenario id: ${scenario?.id}`);
    }
    scenarioIds.add(scenario.id);
    if (!scenario.melee?.title || !scenario.ranged?.title) {
      throw new Error(`Mechanics scenario '${scenario.id}' requires melee and ranged comparison entries.`);
    }
  }
  const skillIds = new Set();
  for (const skill of mechanics.skills) {
    if (!skill?.id || skillIds.has(skill.id)) {
      throw new Error(`Missing or duplicate mechanics skill id: ${skill?.id}`);
    }
    skillIds.add(skill.id);
    if (!Array.isArray(skill.categories) || skill.categories.length === 0) {
      throw new Error(`Mechanics skill '${skill.id}' requires non-empty categories array.`);
    }
  }
  if (mechanics.upcomingPatch !== undefined) {
    const patch = mechanics.upcomingPatch;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw new Error("Demoness mechanics 'upcomingPatch' must be an object.");
    }
    if (!String(patch.title || "").trim() || !String(patch.summary || "").trim()) {
      throw new Error("Demoness mechanics 'upcomingPatch' requires non-empty title and summary.");
    }
    if (!Array.isArray(patch.items) || patch.items.length === 0) {
      throw new Error("Demoness mechanics 'upcomingPatch' requires non-empty 'items' array.");
    }
    for (const item of patch.items) {
      if (!String(item?.scope || "").trim() || !String(item?.text || "").trim()) {
        throw new Error("Each 'upcomingPatch.items' entry requires non-empty scope and text.");
      }
    }
  }

  // Enforce legacy Singer guide URLs & combo IDs remain intact
  for (const legacyUrl of LEGACY_SINGER_GUIDE_URLS) {
    if (!guideUrls.has(legacyUrl)) {
      throw new Error(`Missing required legacy Singer guide URL: ${legacyUrl}`);
    }
  }
  for (const legacyComboId of LEGACY_SINGER_COMBO_IDS) {
    if (!comboIds.has(legacyComboId)) {
      throw new Error(`Missing required legacy Singer combo id: ${legacyComboId}`);
    }
  }

  // Validate S2 unified calculator configuration
  const calc = siteModel.calculator;
  if (!calc || typeof calc !== "object") {
    throw new Error("Missing S2 calculator configuration (content/calculator/s2-data.json).");
  }
  if (!Array.isArray(calc.combat) || calc.combat.length !== 151) {
    throw new Error("Calculator combat table must contain exactly 151 levels (0..150).");
  }
  if (!Array.isArray(calc.pathways) || calc.pathways.length !== 7) {
    throw new Error("Calculator pathways must contain exactly 7 entries.");
  }
  for (const pw of calc.pathways) {
    if (!pw?.id || !pw?.name || !Number.isFinite(pw.mul) || pw.mul <= 0) {
      throw new Error(`Invalid calculator pathway entry: ${JSON.stringify(pw)}`);
    }
  }
  if (!Array.isArray(calc.dungeons) || calc.dungeons.length !== 8) {
    throw new Error("Calculator dungeons must contain exactly 8 S2 dungeons.");
  }
  for (const dg of calc.dungeons) {
    if (!dg?.id || !dg?.name || !Number.isFinite(dg.combatLv) || !Number.isFinite(dg.def)) {
      throw new Error(`Invalid calculator dungeon entry: ${JSON.stringify(dg)}`);
    }
  }
  if (!Array.isArray(calc.pvpOffensePresets) || calc.pvpOffensePresets.length !== 3) {
    throw new Error("Calculator pvpOffensePresets must contain exactly 3 presets.");
  }
  if (!Array.isArray(calc.pvpDefensePresets) || calc.pvpDefensePresets.length !== 3) {
    throw new Error("Calculator pvpDefensePresets must contain exactly 3 presets.");
  }
  const calcRaw = JSON.stringify(calc);
  for (const banned of ["白沐", "baimu", "500 评分"]) {
    if (calcRaw.includes(banned)) {
      throw new Error(`Calculator data must not contain forbidden term: ${banned}`);
    }
  }

  // Validate guide.calcPreset, guide.calcLinks, and combo.calcPreset against s2-data.json
  for (const guide of allGuides) {
    if (guide.calcPreset) {
      validateCalcPresetParams(guide.calcPreset, calc, `guide '${guide.id}' calcPreset`);
    }
    for (const link of guide.calcLinks || []) {
      validateCalcPresetParams(link, calc, `guide '${guide.id}' :::calc-link`);
    }
  }
  for (const combo of allCombos) {
    if (combo.calcPreset) {
      validateCalcPresetParams(combo.calcPreset, calc, `combo '${combo.id}' calcPreset`);
    }
  }
}

export function validateCalcPresetParams(spec, calc, ownerLabel = "calcPreset") {
  const mode = String(spec?.mode || "").trim();
  const allowedModes = new Set(["pve", "pvp-offense", "pvp-defense", "heal"]);
  if (mode && !allowedModes.has(mode)) {
    throw new Error(`${ownerLabel} has invalid calculator mode '${mode}'`);
  }

  const pathway = String(spec?.pathway || "").trim();
  if (pathway) {
    const validPathways = new Set((calc?.pathways || []).map((p) => p.id));
    if (!validPathways.has(pathway)) {
      throw new Error(`${ownerLabel} references unknown calculator pathway '${pathway}'`);
    }
  }

  const target = String(spec?.target || "").trim();
  if (target) {
    const resolvedMode = mode || "pve";
    let validTargets;
    if (resolvedMode === "pve") {
      validTargets = new Set((calc?.dungeons || []).map((d) => d.id));
    } else if (resolvedMode === "pvp-offense") {
      validTargets = new Set((calc?.pvpOffensePresets || []).map((p) => p.id));
    } else if (resolvedMode === "pvp-defense") {
      validTargets = new Set((calc?.pvpDefensePresets || []).map((p) => p.id));
    } else {
      validTargets = new Set(["convert", "direct"]);
    }
    if (!validTargets.has(target)) {
      throw new Error(`${ownerLabel} references unknown ${resolvedMode} target '${target}'`);
    }
  }

  const open = String(spec?.open || "").trim();
  if (open && open !== "import") {
    throw new Error(`${ownerLabel} has unsupported open parameter '${open}'`);
  }
}

export function extractHtmlIdsWithDuplicates(html) {
  const clean = stripHtmlComments(html);
  const ids = new Set();
  const duplicates = [];
  for (const match of clean.matchAll(/\bid="([^"]+)"/g)) {
    const id = match[1];
    if (ids.has(id)) {
      duplicates.push(id);
    } else {
      ids.add(id);
    }
  }
  return { ids, duplicates };
}

function stripHtmlComments(html) {
  return String(html ?? "").replace(/<!--[\s\S]*?-->/g, "");
}

/**
 * Strict HTML CSP gate:
 * - Zero inline executable <script> (only validated <script type="application/ld+json"> without src allowed)
 * - Zero inline event handlers (`on*=`) on any HTML element tag
 * - Zero inline `<style>` tags (compat redirect disables transitions via static page-compat.<hash>.css)
 */
export function validateHtmlStrictCsp(pagePath, html) {
  const clean = stripHtmlComments(html);

  if (/<style\b/i.test(clean)) {
    throw new Error(`${pagePath} contains disallowed inline <style> tag (use external CSS bundle instead).`);
  }

  let strippedScripts = clean;
  for (const match of clean.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] || "";
    const body = (match[2] || "").trim();
    const isJsonLd = /\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs);
    const hasSrc = /\bsrc\s*=\s*["'][^"']+["']/i.test(attrs);

    if (isJsonLd) {
      if (hasSrc) {
        throw new Error(`${pagePath} JSON-LD <script> must not combine type="application/ld+json" with src.`);
      }
      if (/<\/?script\b/i.test(body)) {
        throw new Error(`${pagePath} JSON-LD payload contains raw script tag sequence.`);
      }
      try {
        JSON.parse(body);
      } catch (error) {
        throw new Error(`${pagePath} contains invalid JSON-LD payload: ${error.message}`);
      }
    } else {
      if (!hasSrc || body.length > 0) {
        throw new Error(`${pagePath} contains disallowed inline <script> (Strict CSP script-src 'self').`);
      }
    }
  }

  strippedScripts = clean.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  if (/<script\b/i.test(strippedScripts)) {
    throw new Error(`${pagePath} contains malformed/unclosed <script> tag.`);
  }

  for (const tagMatch of strippedScripts.matchAll(/<[a-z][a-z0-9:-]*\b([^>]*)>/gi)) {
    const attrs = tagMatch[1] || "";
    const eventMatch = attrs.match(/(?:^|\s)(on[a-z]+)\s*=/i);
    if (eventMatch) {
      throw new Error(`${pagePath} contains disallowed inline event attribute '${eventMatch[1]}' (Strict CSP).`);
    }
  }
}

export function validateSingleCanonical(pagePath, html) {
  const clean = stripHtmlComments(html);
  const matches = [...clean.matchAll(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/gi)];
  if (matches.length > 1) {
    throw new Error(`${pagePath} contains ${matches.length} <link rel="canonical"> tags (at most 1 allowed).`);
  }
}

export function validateNoLazyVisibleImages(pagePath, html) {
  const clean = stripHtmlComments(html);
  for (const match of clean.matchAll(/<img\b([^>]*)>/gi)) {
    if (/\bloading\s*=\s*["']lazy["']/i.test(match[1])) {
      throw new Error(`${pagePath} uses disallowed loading="lazy" on visible <img> (DESIGN.md Immediate-Visibility rule).`);
    }
  }
}

function isExternalResourceUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  return /^(?:https?:|\/\/)/i.test(trimmed);
}

/**
 * Zero external requests gate:
 * - Forbids http://, https://, or // on fetched resources (<script src>, <img src/srcset>,
 *   <source src/srcset>, <video src/poster>, <link rel="stylesheet|preload|modulepreload|icon">).
 * - External HTTPS links are permitted strictly on navigational <a href> and metadata <link rel="canonical">.
 */
export function validateZeroExternalResources(pagePath, html) {
  const clean = stripHtmlComments(html);

  for (const match of clean.matchAll(/<(script|img|source|video|iframe|embed|object|audio)\b([^>]*)>/gi)) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || "";
    for (const attrMatch of attrs.matchAll(/\b(src|poster|data)\s*=\s*"([^"]+)"/gi)) {
      if (isExternalResourceUrl(attrMatch[2])) {
        throw new Error(`${pagePath} references disallowed external ${tag}[${attrMatch[1]}]: ${attrMatch[2]}`);
      }
    }
    for (const setMatch of attrs.matchAll(/\bsrcset\s*=\s*"([^"]+)"/gi)) {
      for (const part of setMatch[1].split(",")) {
        const token = part.trim().split(/\s+/)[0];
        if (isExternalResourceUrl(token)) {
          throw new Error(`${pagePath} references disallowed external ${tag}[srcset]: ${token}`);
        }
      }
    }
  }

  for (const match of clean.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = match[1] || "";
    const relMatch = attrs.match(/\brel\s*=\s*"([^"]+)"/i);
    const rel = (relMatch?.[1] || "").toLowerCase();
    if (rel === "canonical" || rel === "alternate" || rel === "author") continue;
    for (const attrMatch of attrs.matchAll(/\b(href|imagesrcset)\s*=\s*"([^"]+)"/gi)) {
      const val = attrMatch[2];
      if (attrMatch[1].toLowerCase() === "imagesrcset") {
        for (const part of val.split(",")) {
          const token = part.trim().split(/\s+/)[0];
          if (isExternalResourceUrl(token)) {
            throw new Error(`${pagePath} references disallowed external <link imagesrcset>: ${token}`);
          }
        }
      } else if (isExternalResourceUrl(val)) {
        throw new Error(`${pagePath} references disallowed external <link rel="${rel}" href>: ${val}`);
      }
    }
  }
}

export function validateZeroExternalCssResources(cssLabel, cssContent) {
  const source = String(cssContent ?? "");
  for (const match of source.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
    if (isExternalResourceUrl(match[1])) {
      throw new Error(`${cssLabel} references disallowed external url(): ${match[1]}`);
    }
  }
  for (const match of source.matchAll(/@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)['"]?/gi)) {
    if (isExternalResourceUrl(match[1])) {
      throw new Error(`${cssLabel} references disallowed external @import: ${match[1]}`);
    }
  }
}

export function validateLegacySingerAnchors(pageMap, idsByPage) {
  for (const [url, expectedAnchors] of Object.entries(LEGACY_SINGER_GUIDE_ANCHORS)) {
    if (!pageMap.has(url)) {
      throw new Error(`Missing required legacy Singer guide page: ${url}`);
    }
    const pageIds = idsByPage.get(url);
    for (const anchor of expectedAnchors) {
      if (!pageIds || !pageIds.has(anchor)) {
        throw new Error(`Legacy Singer guide ${url} is missing required anchor id="${anchor}"`);
      }
    }
  }
}

export function validateLazyChunkIsolation(pageMap, bundle) {
  const lazyFiles = [
    bundle.calcOcrRefFile,
    bundle.calcImporterFile,
    bundle.searchJsFile,
  ].filter(Boolean);

  for (const [pagePath, html] of pageMap) {
    const clean = stripHtmlComments(html);
    for (const match of clean.matchAll(/<script\b([^>]*)>/gi)) {
      const srcMatch = (match[1] || "").match(/\bsrc\s*=\s*"([^"]+)"/i);
      if (!srcMatch) continue;
      const src = srcMatch[1];
      for (const lazyFile of lazyFiles) {
        if (src === lazyFile || src.endsWith(`/${lazyFile}`)) {
          throw new Error(`${pagePath} eagerly loads lazy chunk via <script src="${src}">`);
        }
      }
      if (pagePath !== "calculator.html" && /(?:^|\/)static\/calc(?:ulator|-)/i.test(src)) {
        throw new Error(`Non-calculator page ${pagePath} must not load calculator script: ${src}`);
      }
    }
  }
}

/**
 * Phase 2 AAA Mode Isolation & 7-item legacy noise ban gates:
 * - `calculator.html` and all `guide-*.html` must NEVER contain `<canvas data-hero-atmosphere>`,
 *   nor load `page-home`/`page-sections`/`page-mechanics` scripts; `page-article` and `calculator`
 *   bundles must NEVER include `.cursor-halo` or `initHeroAtmosphere`.
 * - Zero `data-cipher`, `btn-ripple`, `initCipherDecode`, `initButtonRipples`, `initTextCipher`,
 *   `initButtonRipple`, `hero-cinema-breath` across all HTML, CSS, and JS outputs.
 */
export function validateAaaModeAndNoiseGates(pageMap, bundle, gates) {
  if (gates.strictAaaModeIsolation) {
    for (const [pagePath, html] of pageMap) {
      const isCalcOrGuide = pagePath === "calculator.html" || pagePath.startsWith("guide-");
      if (!isCalcOrGuide) continue;
      if (/<canvas\b[^>]*\bdata-hero-atmosphere\b/i.test(html)) {
        throw new Error(`${pagePath} must not contain <canvas data-hero-atmosphere> (AAA Mode Isolation gate).`);
      }
      if (/<script\b[^>]*\bsrc="[^"]*static\/page-(?:home|sections|mechanics)\./i.test(html)) {
        throw new Error(`${pagePath} must not load showcase motion script (AAA Mode Isolation gate).`);
      }
    }

    const articleJsEntry = (bundle.extraFiles || []).find((f) =>
      f.relPath?.startsWith("static/page-article."),
    );
    for (const [label, js] of [
      [bundle.calcJsFile || "calculator.js", bundle.calcJsContent],
      [articleJsEntry?.relPath || "page-article.js", articleJsEntry?.content],
    ]) {
      if (!js) continue;
      if (js.includes("cursor-halo") || js.includes("initHeroAtmosphere")) {
        throw new Error(`${label} violates AAA Mode Isolation (must not include atmosphere/cursor-halo).`);
      }
    }
  }

  if (gates.banLegacyNoise) {
    for (const [pagePath, html] of pageMap) {
      for (const noise of BANNED_TERMS.legacyNoiseHtml) {
        if (html.includes(noise)) {
          throw new Error(`${pagePath} contains banned legacy noise marker '${noise}'.`);
        }
      }
    }
    const jsTexts = [
      [bundle.jsFile || "core.js", bundle.jsContent],
      [bundle.calcJsFile || "calculator.js", bundle.calcJsContent],
      ...(bundle.extraFiles || [])
        .filter((f) => f.relPath?.endsWith(".js") && typeof f.content === "string")
        .map((f) => [f.relPath, f.content]),
    ];
    for (const [label, text] of jsTexts) {
      if (!text) continue;
      for (const noise of BANNED_TERMS.legacyNoiseJs) {
        if (text.includes(noise)) {
          throw new Error(`${label} contains banned legacy noise identifier '${noise}'.`);
        }
      }
    }
    const cssTexts = [
      [bundle.cssFile || "core.css", bundle.cssContent],
      ...(bundle.extraFiles || [])
        .filter((f) => f.relPath?.endsWith(".css") && typeof f.content === "string")
        .map((f) => [f.relPath, f.content]),
    ];
    for (const [label, css] of cssTexts) {
      if (!css) continue;
      for (const noise of BANNED_TERMS.legacyNoiseCss || []) {
        if (css.includes(noise)) {
          throw new Error(`${label} contains banned legacy noise CSS rule '${noise}'.`);
        }
      }
    }
  }
}

export function validateBudgets({ pages, bundle, assets }) {
  const checkRaw = (label, content, maxBytes) => {
    if (typeof content !== "string" || !content.length) return;
    const raw = Buffer.byteLength(content, "utf8");
    if (raw > maxBytes) {
      throw new Error(`${label} exceeds raw byte budget (${raw} B > ${maxBytes} B).`);
    }
  };
  const checkGzip = (label, content, maxBytes) => {
    if (typeof content !== "string" || !content.length) return;
    const gz = gzipSync(content).length;
    if (gz > maxBytes) {
      throw new Error(`${label} exceeds gzip byte budget (${gz} B > ${maxBytes} B).`);
    }
  };

  // HTML budgets
  for (const page of pages || []) {
    if (page.path === "index.html") {
      checkRaw("index.html", page.html, BUDGETS.indexHtmlRawBytes);
      checkGzip("index.html", page.html, BUDGETS.indexHtmlGzipBytes);
    } else if (page.path === "mechanics.html") {
      checkRaw("mechanics.html", page.html, BUDGETS.mechanicsHtmlRawBytes);
    } else if (page.path === "combos.html") {
      checkRaw("combos.html", page.html, BUDGETS.combosHtmlRawBytes);
      checkGzip("combos.html", page.html, BUDGETS.combosHtmlGzipBytes);
    } else if (["gvg.html", "pve.html", "calculator.html", "singer.html"].includes(page.path)) {
      checkRaw(page.path, page.html, BUDGETS.innerPageHtmlRawBytes);
    }
  }

  // Core CSS & JS budgets
  checkRaw(bundle.cssFile || "core.css", bundle.cssContent, BUDGETS.coreCssRawBytes);
  checkGzip(bundle.cssFile || "core.css", bundle.cssContent, BUDGETS.coreCssGzipBytes);
  checkRaw(bundle.jsFile || "core.js", bundle.jsContent, BUDGETS.coreJsRawBytes);
  checkGzip(bundle.jsFile || "core.js", bundle.jsContent, BUDGETS.coreJsGzipBytes);

  // Per-page CSS & JS budgets from extraFiles
  for (const file of bundle.extraFiles || []) {
    if (!file?.relPath || typeof file.content !== "string") continue;
    if (file.relPath.startsWith("static/page-compat.") && file.relPath.endsWith(".css")) {
      checkRaw(file.relPath, file.content, BUDGETS.compatCssRawBytes);
    } else if (file.relPath.startsWith("static/page-calculator.") && file.relPath.endsWith(".css")) {
      checkRaw(file.relPath, file.content, BUDGETS.calcCssRawBytes);
    } else if (file.relPath.startsWith("static/page-") && file.relPath.endsWith(".css")) {
      checkRaw(file.relPath, file.content, BUDGETS.pageCssRawBytes);
    } else if (file.relPath.startsWith("static/page-home.") && file.relPath.endsWith(".js")) {
      checkRaw(file.relPath, file.content, BUDGETS.pageHomeJsRawBytes);
      checkGzip(file.relPath, file.content, BUDGETS.pageHomeJsGzipBytes);
    } else if (file.relPath.startsWith("static/page-sections.") && file.relPath.endsWith(".js")) {
      checkRaw(file.relPath, file.content, BUDGETS.pageSectionsJsRawBytes);
      checkGzip(file.relPath, file.content, BUDGETS.pageSectionsJsGzipBytes);
    } else if (file.relPath.startsWith("static/page-article.") && file.relPath.endsWith(".js")) {
      checkRaw(file.relPath, file.content, BUDGETS.pageArticleJsRawBytes);
      checkGzip(file.relPath, file.content, BUDGETS.pageArticleJsGzipBytes);
    } else if (file.relPath.startsWith("static/page-mechanics.") && file.relPath.endsWith(".js")) {
      checkRaw(file.relPath, file.content, BUDGETS.pageMechanicsJsRawBytes);
      checkGzip(file.relPath, file.content, BUDGETS.pageMechanicsJsGzipBytes);
    } else if (file.relPath.startsWith("static/search.") && file.relPath.endsWith(".js")) {
      checkRaw(file.relPath, file.content, BUDGETS.searchJsRawBytes);
    }
  }

  checkRaw(bundle.searchJsFile || "search.js", bundle.searchJsContent, BUDGETS.searchJsRawBytes);
  checkRaw(bundle.calcCssFile || "page-calculator.css", bundle.calcCssContent, BUDGETS.calcCssRawBytes);
  checkRaw(bundle.calcJsFile || "calculator.js", bundle.calcJsContent, BUDGETS.calcJsRawBytes);
  checkGzip(bundle.calcJsFile || "calculator.js", bundle.calcJsContent, BUDGETS.calcJsGzipBytes);
  checkRaw(bundle.calcImporterFile || "calc-importer.js", bundle.calcImporterContent, BUDGETS.calcImporterRawBytes);
  checkGzip(bundle.calcImporterFile || "calc-importer.js", bundle.calcImporterContent, BUDGETS.calcImporterGzipBytes);
  checkRaw(bundle.calcOcrRefFile || "calc-ocr-ref.js", bundle.calcOcrRefContent, BUDGETS.calcOcrRefRawBytes);
  checkRaw(bundle.compatCssFile || "page-compat.css", bundle.compatCssContent, BUDGETS.compatCssRawBytes);
  checkRaw(bundle.searchIndexFile || "search-index.json", bundle.searchIndexContent, BUDGETS.searchIndexRawBytes);
  checkGzip(bundle.searchIndexFile || "search-index.json", bundle.searchIndexContent, BUDGETS.searchIndexGzipBytes);

  for (const asset of assets || []) {
    if (asset.relPath === "assets/demoness/demoness-eyes-hero.webp" && asset.size > BUDGETS.heroDesktopBytes) {
      throw new Error(`Desktop hero LCP asset exceeds 180 KB budget (${asset.size} B): ${asset.relPath}`);
    }
    if (asset.relPath === "assets/demoness/demoness-eyes-hero-sm.webp" && asset.size > BUDGETS.heroMobileBytes) {
      throw new Error(`Mobile hero LCP asset exceeds 60 KB budget (${asset.size} B): ${asset.relPath}`);
    }
  }
}

function resolveLocalUrl(pagePath, rawUrl, emittedFiles, idsByPage, kind) {
  const url = rawUrl.replaceAll("&amp;", "&").trim();
  if (!url) return;

  if (/^(?:javascript|vbscript):/i.test(url)) {
    throw new Error(`${pagePath} contains disallowed ${kind} protocol: ${url}`);
  }
  if (/^(?:https?:|mailto:|tel:|data:|\/\/)/i.test(url)) {
    return;
  }
  if (url.startsWith("#")) {
    const fragment = decodeURIComponent(url.slice(1));
    const pageIds = idsByPage.get(pagePath);
    if (fragment && pageIds && !pageIds.has(fragment)) {
      throw new Error(`${pagePath} references missing same-page anchor #${fragment}`);
    }
    return;
  }
  if (url.startsWith("/")) {
    throw new Error(`${pagePath} uses root-absolute ${kind} '${url}'; use relative paths so file:// and preview work.`);
  }

  const [beforeHash, rawHash] = url.split("#");
  const targetPath = decodeURIComponent(beforeHash.split("?")[0]);
  const resolved = posix.normalize(posix.join(posix.dirname(pagePath) === "." ? "" : posix.dirname(pagePath), targetPath));
  if (resolved.startsWith("..") || !emittedFiles.has(resolved)) {
    throw new Error(`${pagePath} references missing emitted file (${kind}): ${rawUrl} -> ${resolved}`);
  }

  if (rawHash && resolved.endsWith(".html")) {
    const fragment = decodeURIComponent(rawHash);
    const targetIds = idsByPage.get(resolved);
    if (fragment && targetIds && !targetIds.has(fragment)) {
      throw new Error(`${pagePath} references missing anchor '${resolved}#${fragment}'`);
    }
  }
}

const REQUIRED_SEARCH_CRAWLERS = Object.freeze([
  "OAI-SearchBot",
  "PerplexityBot",
  "Claude-SearchBot",
  "Googlebot",
  "Bytespider",
]);

function matchesRobotsPattern(path, pattern) {
  if (!pattern) return false;
  const anchored = pattern.endsWith("$");
  const core = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = core.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*");
  const re = new RegExp(`^${escaped}${anchored ? "$" : ""}`);
  return re.test(path);
}

/**
 * Validate RFC 9309 robots.txt groups so search crawlers are never blocked from `/`
 * and a valid `Sitemap:` directive is present.
 */
export function validateRobotsTxt(content) {
  const source = String(content ?? "");
  if (!/^Sitemap:\s*https:\/\/\S+/im.test(source)) {
    throw new Error("robots.txt must declare an HTTPS Sitemap: directive.");
  }

  const groups = [];
  let current = null;
  let seenRule = false;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (!current || seenRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        seenRule = false;
      }
      current.agents.push(value.toLowerCase());
    } else if (field === "allow" || field === "disallow") {
      if (!current) continue;
      seenRule = true;
      if (value) {
        current.rules.push({ allow: field === "allow", pattern: value });
      }
    }
  }

  const evaluateRootAllowed = (botName) => {
    const token = botName.toLowerCase();
    const exactRules = [];
    const wildcardRules = [];
    for (const group of groups) {
      if (group.agents.includes(token)) {
        exactRules.push(...group.rules);
      } else if (group.agents.includes("*")) {
        wildcardRules.push(...group.rules);
      }
    }
    const rules = exactRules.length > 0 ? exactRules : wildcardRules;
    let bestAllowLen = -1;
    let bestDisallowLen = -1;
    for (const rule of rules) {
      if (!matchesRobotsPattern("/", rule.pattern)) continue;
      const len = rule.pattern.length;
      if (rule.allow && len > bestAllowLen) bestAllowLen = len;
      if (!rule.allow && len > bestDisallowLen) bestDisallowLen = len;
    }
    // RFC 9309 §2.2.2: longest match wins; equal length resolves to Allow.
    if (bestDisallowLen > bestAllowLen) return false;
    return true;
  };

  for (const bot of REQUIRED_SEARCH_CRAWLERS) {
    if (!evaluateRootAllowed(bot)) {
      throw new Error(`robots.txt must not Disallow: / for ${bot}.`);
    }
  }
}

export function validateRenderedArtifacts({ pages, bundle, assets, staticFiles, siteModel, gates = DEFAULT_PHASE_GATES }) {
  const activeGates = { ...DEFAULT_PHASE_GATES, ...gates };
  const pageMap = new Map();
  for (const page of pages) {
    if (!page?.path || typeof page.html !== "string") {
      throw new Error(`Invalid rendered page entry: ${JSON.stringify(page?.path)}`);
    }
    if (!/^[\w./-]+\.html$/i.test(page.path) || page.path.startsWith("/") || page.path.includes("..")) {
      throw new Error(`Invalid rendered page path: ${page.path}`);
    }
    if (pageMap.has(page.path)) {
      throw new Error(`Duplicate rendered page path: ${page.path}`);
    }
    pageMap.set(page.path, page.html);
  }

  const emittedFiles = new Set([
    ...pageMap.keys(),
    bundle.cssFile,
    bundle.jsFile,
    ...(bundle.extraFiles || []).map((file) => file.relPath),
    ...assets.map((asset) => asset.relPath),
    ...staticFiles.map((file) => file.relPath),
  ]);

  // Verify core pages, compat stubs, optional Phase 2 mechanics.html, and every guide URL are emitted
  const requiredPages = activeGates.requireMechanicsPage
    ? [...REQUIRED_CORE_PAGES, "mechanics.html"]
    : REQUIRED_CORE_PAGES;
  for (const requiredPage of requiredPages) {
    if (!pageMap.has(requiredPage)) {
      throw new Error(`Missing required generated page: ${requiredPage}`);
    }
  }
  for (const guide of siteModel.allGuides) {
    if (!pageMap.has(guide.url)) {
      throw new Error(`Missing generated guide page for '${guide.id}': ${guide.url}`);
    }
  }

  const idsByPage = new Map();
  for (const [pagePath, html] of pageMap) {
    if (hasLocalPathLeak(html)) {
      throw new Error(`Local filesystem path exposed in rendered HTML: ${pagePath}`);
    }
    const { ids, duplicates } = extractHtmlIdsWithDuplicates(html);
    if (activeGates.uniquePageIds && duplicates.length > 0) {
      throw new Error(`${pagePath} contains duplicate HTML id(s): ${[...new Set(duplicates)].join(", ")}`);
    }
    idsByPage.set(pagePath, ids);

    if (activeGates.strictHtmlCsp) validateHtmlStrictCsp(pagePath, html);
    if (activeGates.singleCanonical) validateSingleCanonical(pagePath, html);
    if (activeGates.noLazyVisibleImg) validateNoLazyVisibleImages(pagePath, html);
    if (activeGates.zeroExternalResources) validateZeroExternalResources(pagePath, html);
  }

  // Validate zero external resources in ALL CSS bundles (core + all 6 page-*.css)
  if (activeGates.zeroExternalResources) {
    const cssEntries = [
      [bundle.cssFile || "core.css", bundle.cssContent],
      ...(bundle.extraFiles || [])
        .filter((f) => f.relPath?.endsWith(".css") && typeof f.content === "string")
        .map((f) => [f.relPath, f.content]),
    ];
    for (const [label, css] of cssEntries) {
      if (css) validateZeroExternalCssResources(label, css);
    }
  }

  // Validate all links, images, posters, srcsets, meta refreshes, and calculator query params across all HTML pages
  for (const [pagePath, html] of pageMap) {
    for (const match of html.matchAll(/\b(href|src|poster|data-lightbox-src|data-src)="([^"]+)"/gi)) {
      const attrKind = match[1];
      const rawUrl = match[2];
      resolveLocalUrl(pagePath, rawUrl, emittedFiles, idsByPage, attrKind);
      if (attrKind.toLowerCase() === "href") {
        const unescaped = rawUrl.replaceAll("&amp;", "&").trim();
        const [beforeHash] = unescaped.split("#");
        const qIdx = beforeHash.indexOf("?");
        if (qIdx !== -1 && beforeHash.slice(0, qIdx) === "calculator.html") {
          const params = new URLSearchParams(beforeHash.slice(qIdx + 1));
          validateCalcPresetParams(
            {
              mode: params.get("mode") || "",
              pathway: params.get("pathway") || "",
              target: params.get("target") || "",
              open: params.get("open") || "",
            },
            siteModel.calculator,
            `${pagePath} link '${unescaped}'`,
          );
        }
      }
    }
    for (const match of html.matchAll(/\b(srcset|imagesrcset)="([^"]+)"/gi)) {
      for (const candidate of match[2].split(",")) {
        const token = candidate.trim().split(/\s+/)[0];
        if (token) resolveLocalUrl(pagePath, token, emittedFiles, idsByPage, match[1]);
      }
    }
    for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = match[0];
      if (!/\bhttp-equiv="refresh"/i.test(tag)) continue;
      const contentMatch = tag.match(/\bcontent="[^"]*url=([^";\s]+)"/i);
      if (contentMatch) resolveLocalUrl(pagePath, contentMatch[1], emittedFiles, idsByPage, "meta-refresh");
    }
  }

  // Enforce all 6 legacy Singer guide URLs & all 34 section anchors
  if (activeGates.legacySingerAnchors) {
    validateLegacySingerAnchors(pageMap, idsByPage);
  }

  // Verify Singer legacy combo codes and all combo #combo-* anchors & verbatim codes are preserved
  const combosHtml = pageMap.get("combos.html");
  const combosIds = idsByPage.get("combos.html");
  const singerHtml = pageMap.get("singer.html");
  for (const combo of siteModel.singer.combos.items) {
    if (combo.code) {
      if (!combosHtml.includes(combo.code)) {
        throw new Error(`combos.html is missing verbatim Singer combo code: ${combo.id}`);
      }
      if (!singerHtml.includes(combo.code)) {
        throw new Error(`singer.html is missing verbatim Singer combo code: ${combo.id}`);
      }
    }
    if (!combosIds.has(`combo-${combo.id}`)) {
      throw new Error(`combos.html is missing legacy anchor id="combo-${combo.id}"`);
    }
  }
  for (const combo of siteModel.allCombos || []) {
    if (!combosIds.has(`combo-${combo.id}`)) {
      throw new Error(`combos.html is missing combo anchor id="combo-${combo.id}"`);
    }
    const entries = Array.isArray(combo.codeEntries) && combo.codeEntries.length
      ? combo.codeEntries
      : combo.code ? [{ key: "main", code: combo.code }] : [];
    for (const entry of entries) {
      if (entry.code && !combosHtml.includes(entry.code)) {
        throw new Error(`combos.html is missing verbatim combo code: ${combo.id}.${entry.key}`);
      }
    }
  }

  // Verify WeChat contact, avatar, and external platform URLs appear on index.html
  const indexHtml = pageMap.get("index.html");
  if (!indexHtml.includes(siteModel.site.profile.wechat)) {
    throw new Error(`index.html is missing creator WeChat ID: ${siteModel.site.profile.wechat}`);
  }
  if (!indexHtml.includes(siteModel.site.profile.avatar)) {
    throw new Error(`index.html is missing creator avatar: ${siteModel.site.profile.avatar}`);
  }
  for (const platform of siteModel.site.platforms) {
    const escapedUrl = platform.url.replaceAll("&", "&amp;");
    if (!indexHtml.includes(platform.url) && !indexHtml.includes(escapedUrl)) {
      throw new Error(`index.html is missing platform link: ${platform.id}`);
    }
  }

  if (activeGates.lazyChunkIsolation) {
    validateLazyChunkIsolation(pageMap, bundle);
  }

  // Validate static search index (if emitted): valid JSON, verbatim Singer combo codes, zero banned terms/leaks
  if (bundle.searchIndexContent) {
    if (hasLocalPathLeak(bundle.searchIndexContent)) {
      throw new Error(`Local path exposed in ${bundle.searchIndexFile || "search-index.json"}`);
    }
    const indexData = JSON.parse(bundle.searchIndexContent);
    if (!Array.isArray(indexData?.items)) {
      throw new Error(`${bundle.searchIndexFile || "search-index.json"} must contain an 'items' array.`);
    }
    const comboIndexById = new Map(
      indexData.items.filter((item) => item?.type === "combo").map((item) => [item.id, item]),
    );
    for (const combo of siteModel.singer.combos.items) {
      const indexed = comboIndexById.get(combo.id);
      if (!indexed) {
        throw new Error(`${bundle.searchIndexFile || "search-index.json"} is missing Singer combo: ${combo.id}`);
      }
      if (combo.code && indexed.code !== combo.code) {
        throw new Error(`${bundle.searchIndexFile || "search-index.json"} altered verbatim Singer combo code: ${combo.id}`);
      }
    }
    for (const combo of siteModel.allCombos || []) {
      const indexed = comboIndexById.get(combo.id);
      if (!indexed) {
        throw new Error(`${bundle.searchIndexFile || "search-index.json"} is missing combo: ${combo.id}`);
      }
      if (String(indexed.code || "") !== String(combo.code || "")) {
        throw new Error(`${bundle.searchIndexFile || "search-index.json"} altered safe combo code: ${combo.id}`);
      }
    }
    for (const banned of [...BANNED_TERMS.global, ...BANNED_TERMS.calculator]) {
      if (bundle.searchIndexContent.includes(banned)) {
        throw new Error(`${bundle.searchIndexFile || "search-index.json"} contains forbidden term: ${banned}`);
      }
    }
  }

  // Validate sitemap.xml (if emitted): excludes compat redirect stubs and covers all indexable pages
  const staticMap = new Map(
    (staticFiles || [])
      .filter((f) => f && typeof f.relPath === "string" && typeof f.content === "string")
      .map((f) => [f.relPath, f.content]),
  );
  const allBannedTerms = [...BANNED_TERMS.global, ...BANNED_TERMS.calculator];
  const siteBaseUrl = String(siteModel?.site?.siteUrl || "https://zephyr-eyes.com").replace(/\/+$/, "");

  const sitemapXml = staticMap.get("sitemap.xml");
  if (sitemapXml !== undefined) {
    if (!sitemapXml.includes("<urlset") || !sitemapXml.includes("</urlset>")) {
      throw new Error("sitemap.xml is malformed (missing <urlset> root).");
    }
    for (const excluded of ["videos.html", "about.html", "guides.html"]) {
      if (sitemapXml.includes(`/${excluded}</loc>`)) {
        throw new Error(`sitemap.xml must exclude compat redirect page: ${excluded}`);
      }
    }
    for (const [pagePath, html] of pageMap) {
      if (["videos.html", "about.html", "guides.html"].includes(pagePath)) continue;
      if (/<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html)) continue;
      const expectedLocTail = pagePath === "index.html" ? "/</loc>" : `/${pagePath}</loc>`;
      if (!sitemapXml.includes(expectedLocTail)) {
        throw new Error(`sitemap.xml is missing indexable page: ${pagePath}`);
      }
    }
  }

  // Validate robots.txt (if present): RFC 9309 groups permit search crawlers and include Sitemap:
  const robotsTxt = staticMap.get("robots.txt");
  if (robotsTxt !== undefined) {
    if (hasLocalPathLeak(robotsTxt)) {
      throw new Error("Local path exposed in robots.txt");
    }
    validateRobotsTxt(robotsTxt);
  }

  // Validate llms.txt (if emitted): llmstxt.org index header, required references, canonical URLs
  const llmsTxt = staticMap.get("llms.txt");
  if (llmsTxt !== undefined) {
    if (hasLocalPathLeak(llmsTxt)) {
      throw new Error("Local path exposed in llms.txt");
    }
    if (!llmsTxt.startsWith("# ")) {
      throw new Error("llms.txt must start with an H1 heading ('# ').");
    }
    for (const requiredRef of ["llms-full.txt", "sitemap.xml", "feed.xml", `${siteBaseUrl}/`]) {
      if (!llmsTxt.includes(requiredRef)) {
        throw new Error(`llms.txt is missing required reference: ${requiredRef}`);
      }
    }
    for (const banned of allBannedTerms) {
      if (llmsTxt.includes(banned)) {
        throw new Error(`llms.txt contains forbidden term: ${banned}`);
      }
    }
  }

  // Validate llms-full.txt (if emitted): all guide URLs, all verbatim combo codes, zero leaks/banned terms
  const llmsFullTxt = staticMap.get("llms-full.txt");
  if (llmsFullTxt !== undefined) {
    if (hasLocalPathLeak(llmsFullTxt)) {
      throw new Error("Local path exposed in llms-full.txt");
    }
    for (const guide of siteModel.allGuides || []) {
      const expectedUrl = `${siteBaseUrl}/${guide.url}`;
      if (!llmsFullTxt.includes(expectedUrl)) {
        throw new Error(`llms-full.txt is missing guide URL: ${expectedUrl}`);
      }
    }
    for (const combo of siteModel.allCombos || []) {
      const entries = Array.isArray(combo.codeEntries) && combo.codeEntries.length
        ? combo.codeEntries
        : combo.code ? [{ key: "main", code: combo.code }] : [];
      for (const entry of entries) {
        if (entry.code && !llmsFullTxt.includes(entry.code)) {
          throw new Error(`llms-full.txt is missing verbatim combo code: ${combo.id}.${entry.key}`);
        }
      }
    }
    for (const banned of allBannedTerms) {
      if (llmsFullTxt.includes(banned)) {
        throw new Error(`llms-full.txt contains forbidden term: ${banned}`);
      }
    }
  }

  // Validate feed.xml (if emitted): RSS 2.0 root, channel, and <item> for every guide
  const feedXml = staticMap.get("feed.xml");
  if (feedXml !== undefined) {
    if (hasLocalPathLeak(feedXml)) {
      throw new Error("Local path exposed in feed.xml");
    }
    if (!feedXml.includes("<rss") || !feedXml.includes("<channel>") || !feedXml.includes("</channel>") || !feedXml.includes("</rss>")) {
      throw new Error("feed.xml is malformed (expected RSS 2.0 <rss> and <channel>).");
    }
    const itemCount = (feedXml.match(/<item\b/g) || []).length;
    const expectedGuides = siteModel.allGuides || [];
    if (itemCount < expectedGuides.length) {
      throw new Error(`feed.xml has ${itemCount} <item> entries, expected at least ${expectedGuides.length}.`);
    }
    for (const guide of expectedGuides) {
      const expectedUrl = `${siteBaseUrl}/${guide.url}`;
      if (!feedXml.includes(`<link>${expectedUrl}</link>`)) {
        throw new Error(`feed.xml is missing <item> link for guide: ${guide.id}`);
      }
    }
  }

  if (activeGates.budgets) {
    validateBudgets({ pages, bundle, assets });
  }

  validateAaaModeAndNoiseGates(pageMap, bundle, activeGates);

  return { emittedFiles, pageMap, idsByPage };
}

async function listFilesRecursive(dir, baseDir = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    const relPath = relative(baseDir, fullPath).split(sep).join("/");
    const info = await lstat(fullPath);
    if (info.isSymbolicLink()) {
      throw new Error(`Symbolic link is not allowed in built output: ${relPath}`);
    }
    if (info.isDirectory()) {
      files.push(...(await listFilesRecursive(fullPath, baseDir)));
    } else if (info.isFile()) {
      files.push({ relPath, fullPath, size: info.size });
    }
  }
  return files;
}

export async function validateBuiltOutput(outputDir, siteModel, gates = DEFAULT_PHASE_GATES) {
  const files = await listFilesRecursive(outputDir);
  const fileSet = new Set(files.map((f) => f.relPath));
  const pages = [];
  let cssFile = null;
  let cssContent = "";
  let jsFile = null;
  let jsContent = "";
  let calcCssFile = "";
  let calcCssContent = "";
  let calcJsFile = "";
  let calcJsContent = "";
  let calcImporterFile = "";
  let calcImporterContent = "";
  let calcOcrRefFile = "";
  let calcOcrRefContent = "";
  let compatCssFile = "";
  let compatCssContent = "";
  let searchJsFile = "";
  let searchJsContent = "";
  let searchIndexFile = "";
  let searchIndexContent = "";
  const extraFiles = [];
  const assets = [];
  const staticFiles = [];

  for (const file of files) {
    if (file.size >= MAX_ASSET_BYTES) {
      const mib = (file.size / 1024 / 1024).toFixed(2);
      throw new Error(`Built file exceeds 20 MiB safety limit (${mib} MiB): ${file.relPath}`);
    }

    const ext = extname(file.relPath).toLowerCase();
    if (!BUILT_SPECIAL_FILES.has(file.relPath) && !BUILT_ALLOWED_EXTENSIONS.has(ext)) {
      throw new Error(`Unexpected non-deployable file in built output: ${file.relPath}`);
    }

    let text = null;
    if (
      /\.(html|css|js|json|svg|xml)$/i.test(file.relPath) ||
      BUILT_SPECIAL_FILES.has(file.relPath) ||
      file.relPath === "robots.txt"
    ) {
      text = await readFile(file.fullPath, "utf8");
      if (hasLocalPathLeak(text)) {
        throw new Error(`Local path exposed in built file: ${file.relPath}`);
      }
      if (ext === ".html") pages.push({ path: file.relPath, html: text });
      if (ext === ".json") JSON.parse(text);
    }

    if (ext === ".js") {
      const syntax = spawnSync(process.execPath, ["--check", file.fullPath], { encoding: "utf8" });
      if (syntax.status !== 0) {
        throw new Error(`JavaScript syntax error in built ${file.relPath}: ${syntax.stderr}`);
      }
      assertJsCspSafe(text, file.relPath);
      if (file.relPath.startsWith("static/core.") || file.relPath.startsWith("static/site.")) {
        jsFile = file.relPath;
        jsContent = text;
      } else {
        extraFiles.push({ relPath: file.relPath, content: text });
        if (file.relPath.startsWith("static/calculator.")) {
          calcJsFile = file.relPath;
          calcJsContent = text;
        } else if (file.relPath.startsWith("static/calc-importer.")) {
          calcImporterFile = file.relPath;
          calcImporterContent = text;
        } else if (file.relPath.startsWith("static/calc-ocr-ref.")) {
          calcOcrRefFile = file.relPath;
          calcOcrRefContent = text;
        } else if (file.relPath.startsWith("static/search.")) {
          searchJsFile = file.relPath;
          searchJsContent = text;
        }
      }
    } else if (ext === ".json" && file.relPath.startsWith("static/search-index.")) {
      searchIndexFile = file.relPath;
      searchIndexContent = text;
      extraFiles.push({ relPath: file.relPath, content: text });
    } else if (ext === ".css") {
      if (file.relPath.startsWith("static/core.") || file.relPath.startsWith("static/site.")) {
        cssFile = file.relPath;
        cssContent = text;
      } else {
        extraFiles.push({ relPath: file.relPath, content: text });
        if (file.relPath.startsWith("static/page-calculator.") || file.relPath.startsWith("static/calculator.")) {
          calcCssFile = file.relPath;
          calcCssContent = text;
        } else if (file.relPath.startsWith("static/page-compat.")) {
          compatCssFile = file.relPath;
          compatCssContent = text;
        }
      }
    } else if (file.relPath.startsWith("assets/")) {
      assets.push({ relPath: file.relPath, size: file.size });
    } else if (BUILT_SPECIAL_FILES.has(file.relPath) || file.relPath === "robots.txt") {
      staticFiles.push({ relPath: file.relPath, content: text });
    }
  }

  for (const requiredStatic of [
    "_headers",
    "_redirects",
    "robots.txt",
    "sitemap.xml",
    "llms.txt",
    "llms-full.txt",
    "feed.xml",
  ]) {
    if (!fileSet.has(requiredStatic)) {
      throw new Error(`Missing required edge static file in built output: ${requiredStatic}`);
    }
  }
  if (!cssFile || !jsFile) {
    throw new Error("Missing fingerprinted static CSS or JS bundle in built output.");
  }

  validateRenderedArtifacts({
    pages,
    bundle: {
      cssFile,
      cssContent,
      jsFile,
      jsContent,
      calcCssFile,
      calcCssContent,
      calcJsFile,
      calcJsContent,
      calcImporterFile,
      calcImporterContent,
      calcOcrRefFile,
      calcOcrRefContent,
      compatCssFile,
      compatCssContent,
      searchJsFile,
      searchJsContent,
      searchIndexFile,
      searchIndexContent,
      extraFiles,
    },
    assets,
    staticFiles,
    siteModel,
    gates,
  });

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  return { files, totalBytes, pageCount: pages.length, assetCount: assets.length };
}
