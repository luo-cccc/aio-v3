import { readdir, readFile } from "node:fs/promises";
import { basename, join, relative, sep } from "node:path";
import { parseGuideMarkdown, validateMarkdownUrl } from "./markdown.mjs";

export const LEGACY_SINGER_GUIDE_URLS = Object.freeze([
  "guide-singer-sequence7-gvg-10-12.html",
  "guide-singer-pvp-gvg-09-21.html",
  "guide-singer-strategic-server.html",
  "guide-singer-pve-09-15.html",
  "guide-singer-pvp-gvg.html",
  "guide-singer-pve.html",
]);

export const LEGACY_SINGER_COMBO_IDS = Object.freeze([
  "pvp-combo-ready",
  "pvp-hammer-combo-ready",
  "pve-combo-ready",
  "pve-hammer-combo-ready",
  "gvg-small-account-corpse",
]);

export const COMBO_PATHWAYS = Object.freeze([
  Object.freeze({
    id: "demoness",
    label: "魔女",
    file: "demoness/combos.json",
    sectionId: "demoness-combos",
    theme: "demoness",
    searchKeywords: "魔女 刺客 连招 一键辅助",
  }),
  Object.freeze({
    id: "spectator",
    label: "观众",
    file: "spectator/combos.json",
    sectionId: "spectator-combos",
    theme: "spectator",
    searchKeywords: "观众 治疗 输出 萧逸 连招 一键辅助",
  }),
  Object.freeze({
    id: "seer",
    label: "占卜家",
    file: "seer/combos.json",
    sectionId: "seer-combos",
    theme: "seer",
    searchKeywords: "占卜家 愚者 开牌 命运愚弄 奏鸣丶 PVE 连招 一键辅助",
  }),
  Object.freeze({
    id: "singer",
    label: "歌颂者",
    file: "archive/singer/combos.json",
    sectionId: "singer-combos-archive",
    theme: "singer",
    searchKeywords: "歌颂者 留档 连招 一键辅助",
  }),
]);

export const ALLOWED_PLAYSTYLES = Object.freeze(
  new Set(["远程灾厄", "近战杀机", "远近混搭", "双流派", "通用"]),
);

export const ALLOWED_DIFFICULTIES = Object.freeze(new Set(["易上手", "中等", "偏高"]));

const STAGE_COMPARE_KEYS = new Set([
  "leftTitle",
  "leftMeta",
  "leftBody",
  "rightTitle",
  "rightMeta",
  "rightBody",
]);

const CALC_PRESET_KEYS = new Set(["mode", "pathway", "target", "label", "open"]);

async function readJsonFile(filePath, label) {
  let raw;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    throw new Error(`Missing required content JSON (${label}): ${error.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${label}: ${error.message}`);
  }
}

function toPosixRelative(root, filePath) {
  return relative(root, filePath).split(sep).join("/");
}

function formatUpdated(frontmatter) {
  if (frontmatter.updated) return String(frontmatter.updated);
  const published = frontmatter.published ? String(frontmatter.published) : "";
  const verified = frontmatter.verified ? String(frontmatter.verified) : "";
  if (published && verified) return `${published}发布｜${verified}核验`;
  return published;
}

function normalizeStringArray(value, fieldName, sourcePath) {
  if (value === undefined || value === null || value === "") return [];
  if (!Array.isArray(value)) {
    throw new Error(`Frontmatter field '${fieldName}' must be an array in ${sourcePath}`);
  }
  return value.map((item) => String(item).trim()).filter(Boolean);
}

export function parseHighlightsList(highlights) {
  return (highlights || []).map((entry) => {
    const text = String(entry ?? "").trim();
    const sepIdx = text.includes("｜") ? text.indexOf("｜") : text.indexOf("|");
    if (sepIdx <= 0) {
      return { label: "", value: text };
    }
    return {
      label: text.slice(0, sepIdx).trim(),
      value: text.slice(sepIdx + 1).trim(),
    };
  });
}

function normalizeStageCompare(raw, sourcePath) {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Frontmatter 'stageCompare' must be a 1-level object in ${sourcePath}`);
  }
  for (const key of Object.keys(raw)) {
    if (!STAGE_COMPARE_KEYS.has(key)) {
      throw new Error(`Unknown key '${key}' in frontmatter 'stageCompare' (${sourcePath})`);
    }
  }
  const normalized = {
    leftTitle: String(raw.leftTitle || "").trim(),
    leftMeta: String(raw.leftMeta || "").trim(),
    leftBody: String(raw.leftBody || "").trim(),
    rightTitle: String(raw.rightTitle || "").trim(),
    rightMeta: String(raw.rightMeta || "").trim(),
    rightBody: String(raw.rightBody || "").trim(),
  };
  if (!normalized.leftTitle || !normalized.leftBody || !normalized.rightTitle || !normalized.rightBody) {
    throw new Error(
      `Frontmatter 'stageCompare' requires leftTitle, leftBody, rightTitle, and rightBody in ${sourcePath}`,
    );
  }
  return normalized;
}

function normalizeCalcPreset(raw, sourcePath) {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Frontmatter 'calcPreset' must be a 1-level object in ${sourcePath}`);
  }
  for (const key of Object.keys(raw)) {
    if (!CALC_PRESET_KEYS.has(key)) {
      throw new Error(`Unknown key '${key}' in frontmatter 'calcPreset' (${sourcePath})`);
    }
  }
  const mode = String(raw.mode || "").trim();
  if (!mode) {
    throw new Error(`Frontmatter 'calcPreset' requires 'mode' in ${sourcePath}`);
  }
  return {
    mode,
    pathway: String(raw.pathway || "").trim(),
    target: String(raw.target || "").trim(),
    label: String(raw.label || "").trim(),
    open: String(raw.open || "").trim(),
  };
}

function parseSingleTimestampMs(value) {
  const str = String(value ?? "").trim();
  if (!str) return 0;

  const isoTz = str.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/i,
  );
  if (isoTz) {
    const normalized = `${isoTz[1]}-${isoTz[2]}-${isoTz[3]}T${isoTz[4]}:${isoTz[5]}:${isoTz[6] || "00"}${isoTz[7].toUpperCase()}`;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : 0;
  }

  const localDt = str.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localDt) {
    const ms = Date.parse(
      `${localDt[1]}-${localDt[2]}-${localDt[3]}T${localDt[4]}:${localDt[5]}:${localDt[6] || "00"}+08:00`,
    );
    return Number.isFinite(ms) ? ms : 0;
  }

  const cn = str.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (cn) {
    const ms = Date.parse(`${cn[1]}-${cn[2].padStart(2, "0")}-${cn[3].padStart(2, "0")}T00:00:00+08:00`);
    return Number.isFinite(ms) ? ms : 0;
  }

  const bareIso = str.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (bareIso) {
    const ms = Date.parse(`${bareIso[1]}-${bareIso[2]}-${bareIso[3]}T00:00:00+08:00`);
    return Number.isFinite(ms) ? ms : 0;
  }

  return 0;
}

export function parseGuideTimestampMs(guide) {
  if (!guide || typeof guide !== "object") return 0;
  return (
    parseSingleTimestampMs(guide.publishedAt) ||
    parseSingleTimestampMs(guide.published) ||
    parseSingleTimestampMs(guide.updated) ||
    0
  );
}

export function sortGuides(guides) {
  return [...guides].sort((a, b) => {
    const pinnedDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinnedDiff !== 0) return pinnedDiff;
    const tsA = Number.isFinite(a.publishedTs) && a.publishedTs > 0 ? a.publishedTs : parseGuideTimestampMs(a);
    const tsB = Number.isFinite(b.publishedTs) && b.publishedTs > 0 ? b.publishedTs : parseGuideTimestampMs(b);
    if (tsA !== tsB) return tsB - tsA;
    const orderA = Number.isFinite(a.order) ? a.order : Number.POSITIVE_INFINITY;
    const orderB = Number.isFinite(b.order) ? b.order : Number.POSITIVE_INFINITY;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.sourcePath || a.id || "").localeCompare(String(b.sourcePath || b.id || ""), "en");
  });
}

export function getCanonicalComboCodeId(comboId) {
  return `combo-code-${String(comboId || "").trim()}`;
}

/**
 * Build bidirectional Guide <-> Combo association graph so one-sided declarations
 * (e.g. `04-pve-09-15.md` referencing `pve-hammer-combo-ready` while `singer/combos.json`
 * omits `guideId`) are automatically reconciled without mutating legacy content files.
 */
export function buildContentGraph(allGuides, allCombos) {
  const guideById = new Map(allGuides.map((g) => [g.id, g]));
  const comboById = new Map(allCombos.map((c) => [c.id, c]));

  const comboIdSetsByGuide = new Map();
  const guideIdSetsByCombo = new Map();

  for (const guide of allGuides) {
    comboIdSetsByGuide.set(guide.id, new Set());
  }
  for (const combo of allCombos) {
    guideIdSetsByCombo.set(combo.id, new Set());
  }

  const link = (guideId, comboId) => {
    if (!guideById.has(guideId) || !comboById.has(comboId)) return;
    comboIdSetsByGuide.get(guideId).add(comboId);
    guideIdSetsByCombo.get(comboId).add(guideId);
  };

  // 1. Forward references from guides (frontmatter comboIds + body :::combo directives)
  for (const guide of allGuides) {
    for (const comboId of guide.comboIds || []) {
      link(guide.id, comboId);
    }
    for (const comboId of guide.inlineComboIds || []) {
      link(guide.id, comboId);
    }
  }

  // 2. Reverse references from combos (combo.guideId + optional combo.guideIds[])
  for (const combo of allCombos) {
    if (combo.guideId) {
      link(combo.guideId, combo.id);
    }
    if (Array.isArray(combo.guideIds)) {
      for (const gid of combo.guideIds) {
        if (gid) link(String(gid).trim(), combo.id);
      }
    }
  }

  const combosByGuideId = new Map();
  for (const [guideId, comboSet] of comboIdSetsByGuide) {
    combosByGuideId.set(
      guideId,
      [...comboSet].map((cid) => comboById.get(cid)).filter(Boolean),
    );
  }

  const guidesByComboId = new Map();
  for (const [comboId, guideSet] of guideIdSetsByCombo) {
    guidesByComboId.set(
      comboId,
      [...guideSet].map((gid) => guideById.get(gid)).filter(Boolean),
    );
  }

  const canonicalCodeIdByCombo = new Map(
    allCombos.map((combo) => [combo.id, getCanonicalComboCodeId(combo.id)]),
  );

  return {
    combosByGuideId,
    guidesByComboId,
    canonicalCodeIdByCombo,
  };
}

export function getUnembeddedRelatedCombos(guide, graph) {
  const embedded = new Set(guide?.inlineComboIds || []);
  return (graph?.combosByGuideId?.get(guide?.id) || []).filter((c) => !embedded.has(c.id));
}

export async function loadGuideDirectory({ dirPath, root, defaultClassId, defaultCategory, imageDimensions, combosById }) {
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }

  const mdFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && !entry.name.startsWith("_"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "en"));

  const guides = [];
  for (const filename of mdFiles) {
    const fullPath = join(dirPath, filename);
    const sourcePath = toPosixRelative(root, fullPath);
    const raw = await readFile(fullPath, "utf8");
    const stem = basename(filename, ".md");
    const parsed = parseGuideMarkdown(raw, sourcePath, {
      imageDimensions,
      combosById,
      guideId: stem,
      theme: defaultClassId === "singer" ? "singer" : "demoness",
    });
    const fm = parsed.frontmatter;

    if (Object.hasOwn(fm, "tldr")) {
      throw new Error(`Frontmatter field 'tldr' is deprecated/removed; use 'verdict' and 'highlights' in ${sourcePath}`);
    }

    const slug = String(fm.slug || stem).trim();
    if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
      throw new Error(`Invalid guide slug '${slug}' in ${sourcePath}`);
    }

    const id = String(fm.id || slug).trim();
    if (!id) {
      throw new Error(`Missing guide id in ${sourcePath}`);
    }

    const url = String(fm.url || `guide-${slug}.html`).trim();
    if (!/^[\w.-]+\.html$/i.test(url) || url.includes("/") || url.includes("\\")) {
      throw new Error(`Invalid guide url '${url}' in ${sourcePath}`);
    }

    const title = String(fm.title || "").trim();
    if (!title) {
      throw new Error(`Missing required frontmatter 'title' in ${sourcePath}`);
    }

    const classId = String(fm.classId || defaultClassId).trim();
    if (classId !== "demoness" && classId !== "singer" && classId !== "singer-s2") {
      throw new Error(`Invalid guide classId '${classId}' in ${sourcePath}`);
    }

    const category = String(fm.category || defaultCategory).trim();
    if (!["gvg", "pve", "archive"].includes(category)) {
      throw new Error(`Invalid guide category '${category}' in ${sourcePath}`);
    }

    const orderValue = fm.order === undefined || fm.order === "" ? Number.POSITIVE_INFINITY : Number(fm.order);
    if (fm.order !== undefined && fm.order !== "" && !Number.isFinite(orderValue)) {
      throw new Error(`Invalid numeric 'order' in ${sourcePath}: ${fm.order}`);
    }

    const playstyle = String(fm.playstyle || "").trim();
    if (playstyle && !ALLOWED_PLAYSTYLES.has(playstyle)) {
      throw new Error(`Invalid guide playstyle '${playstyle}' in ${sourcePath}`);
    }

    const difficulty = String(fm.difficulty || "").trim();
    if (difficulty && !ALLOWED_DIFFICULTIES.has(difficulty)) {
      throw new Error(`Invalid guide difficulty '${difficulty}' in ${sourcePath}`);
    }

    let tocDepth = 2;
    if (fm.tocDepth !== undefined && fm.tocDepth !== "") {
      const parsedDepth = Number(fm.tocDepth);
      if (parsedDepth !== 2 && parsedDepth !== 3) {
        throw new Error(`Invalid guide tocDepth '${fm.tocDepth}' (expected 2 or 3) in ${sourcePath}`);
      }
      tocDepth = parsedDepth;
    }

    const heroImageRaw = String(fm.heroImage || "").trim();
    const heroImage = heroImageRaw ? validateMarkdownUrl(heroImageRaw, sourcePath, "image") : "";
    const referencedAssets = [...parsed.referencedAssets];
    if (heroImage && heroImage.startsWith("assets/") && !referencedAssets.includes(heroImage)) {
      referencedAssets.push(heroImage);
    }

    const published = String(fm.published || "").trim();
    const publishedAt = String(fm.publishedAt || "").trim();
    if (publishedAt && parseSingleTimestampMs(publishedAt) === 0) {
      throw new Error(`Invalid frontmatter 'publishedAt' in ${sourcePath}: ${publishedAt}`);
    }
    const updated = formatUpdated(fm);
    const publishedTs = parseGuideTimestampMs({ publishedAt, published, updated });

    const highlights = normalizeStringArray(fm.highlights, "highlights", sourcePath);
    const stageCompare = normalizeStageCompare(fm.stageCompare, sourcePath);
    const calcPreset = normalizeCalcPreset(fm.calcPreset, sourcePath);

    guides.push({
      id,
      slug,
      url,
      classId,
      category,
      title,
      summary: String(fm.summary || parsed.intro || "").trim(),
      verdict: String(fm.verdict || "").trim(),
      highlights,
      highlightsParsed: parseHighlightsList(highlights),
      playstyle,
      patch: String(fm.patch || "").trim(),
      difficulty,
      heroImage,
      tocDepth,
      stageCompare,
      calcPreset,
      readingMinutes: parsed.readingMinutes,
      figureCount: parsed.figureCount,
      tags: normalizeStringArray(fm.tags, "tags", sourcePath),
      status: String(fm.status || "已发布").trim(),
      published,
      publishedAt,
      publishedTs,
      updated,
      applicability: String(fm.applicability || "").trim(),
      pinned: Boolean(fm.pinned),
      featured: Boolean(fm.featured),
      order: orderValue,
      comboIds: normalizeStringArray(fm.comboIds, "comboIds", sourcePath),
      inlineComboIds: parsed.inlineComboIds,
      calcLinks: parsed.calcLinks,
      directives: parsed.directives,
      intro: parsed.intro,
      introHtml: parsed.introHtml,
      sections: parsed.sections,
      referencedAssets,
      videoIds: fm.videoIds,
      sourcePath,
    });
  }

  return sortGuides(guides);
}

async function loadComboFile(filePath, classId, label) {
  const raw = await readJsonFile(filePath, label);
  if (!raw || typeof raw !== "object") {
    throw new Error(`Combo file must contain a JSON object: ${label}`);
  }
  if (!Array.isArray(raw.branches)) {
    throw new Error(`Missing 'branches' array in ${label}`);
  }
  if (!Array.isArray(raw.combos)) {
    throw new Error(`Missing 'combos' array in ${label}`);
  }

  const items = raw.combos.map((entry) => {
    const hasMulti = Array.isArray(entry.codes) && entry.codes.length > 0;
    let codeEntries;
    let primaryCode;

    if (hasMulti) {
      codeEntries = entry.codes.map((c) => {
        const importType = c?.importType === "preset" ? "preset" : String(c?.importType || "combo").trim();
        return {
          key: String(c?.key || "").trim(),
          importType,
          label: String(c?.label || "").trim(),
          code: String(c?.code || "").trim(),
          importPath: String(c?.importPath || "").trim(),
          overwriteWarning: Boolean(c?.overwriteWarning ?? importType === "preset"),
        };
      });
      const firstSafe = codeEntries.find((c) => c.importType === "combo" && c.code);
      primaryCode = firstSafe ? firstSafe.code : "";
    } else {
      primaryCode = String(entry.code || "").trim();
      codeEntries = primaryCode
        ? [
            {
              key: "main",
              importType: "combo",
              label: "一键连招码",
              code: primaryCode,
              importPath: "一键辅助配置 → 导入",
              overwriteWarning: false,
            },
          ]
        : [];
    }

    return {
      ...entry,
      classId: entry.classId || classId,
      code: primaryCode,
      codeEntries,
    };
  });

  const group = {
    notice: String(raw.notice || ""),
    branches: raw.branches,
    items,
    combos: items,
  };
  if (raw.attribution && typeof raw.attribution === "object") {
    group.attribution = raw.attribution;
  }
  if (raw.prepGuide && typeof raw.prepGuide === "object") {
    group.prepGuide = raw.prepGuide;
  }
  return group;
}

export async function loadSiteModel(root, { imageDimensions } = {}) {
  const contentDir = join(root, "content");

  const [
    site,
    demonessGvgSection,
    demonessPveSection,
    demonessCombos,
    demonessMechanics,
    spectatorCombos,
    seerCombos,
    calculator,
    singerSection,
    singerCombos,
  ] = await Promise.all([
    readJsonFile(join(contentDir, "site.json"), "content/site.json"),
    readJsonFile(join(contentDir, "demoness/gvg/_section.json"), "content/demoness/gvg/_section.json"),
    readJsonFile(join(contentDir, "demoness/pve/_section.json"), "content/demoness/pve/_section.json"),
    loadComboFile(join(contentDir, "demoness/combos.json"), "demoness", "content/demoness/combos.json"),
    readJsonFile(join(contentDir, "demoness/mechanics.json"), "content/demoness/mechanics.json"),
    loadComboFile(join(contentDir, "spectator/combos.json"), "spectator", "content/spectator/combos.json"),
    loadComboFile(join(contentDir, "seer/combos.json"), "seer", "content/seer/combos.json"),
    readJsonFile(join(contentDir, "calculator/s2-data.json"), "content/calculator/s2-data.json"),
    readJsonFile(join(contentDir, "archive/singer/_section.json"), "content/archive/singer/_section.json"),
    loadComboFile(join(contentDir, "archive/singer/combos.json"), "singer", "content/archive/singer/combos.json"),
  ]);

  const loadedComboById = {
    demoness: demonessCombos,
    spectator: spectatorCombos,
    seer: seerCombos,
    singer: singerCombos,
  };
  const comboGroups = COMBO_PATHWAYS.map((meta) => ({
    ...meta,
    group: loadedComboById[meta.id],
  }));

  const allCombos = [...demonessCombos.items, ...spectatorCombos.items, ...seerCombos.items, ...singerCombos.items];
  const combosById = new Map(allCombos.map((combo) => [combo.id, combo]));

  const [demonessGvgGuides, demonessPveGuides, singerS2GvgGuides, singerS2PveGuides, singerGuides] = await Promise.all([
    loadGuideDirectory({
      dirPath: join(contentDir, "demoness/gvg"),
      root,
      defaultClassId: "demoness",
      defaultCategory: "gvg",
      imageDimensions,
      combosById,
    }),
    loadGuideDirectory({
      dirPath: join(contentDir, "demoness/pve"),
      root,
      defaultClassId: "demoness",
      defaultCategory: "pve",
      imageDimensions,
      combosById,
    }),
    loadGuideDirectory({
      dirPath: join(contentDir, "singer-s2/gvg"),
      root,
      defaultClassId: "singer-s2",
      defaultCategory: "gvg",
      imageDimensions,
      combosById,
    }),
    loadGuideDirectory({
      dirPath: join(contentDir, "singer-s2/pve"),
      root,
      defaultClassId: "singer-s2",
      defaultCategory: "pve",
      imageDimensions,
      combosById,
    }),
    loadGuideDirectory({
      dirPath: join(contentDir, "archive/singer/guides"),
      root,
      defaultClassId: "singer",
      defaultCategory: "archive",
      imageDimensions,
      combosById,
    }),
  ]);

  const mergedGvgGuides = sortGuides([...demonessGvgGuides, ...singerS2GvgGuides]);
  const mergedPveGuides = sortGuides([...demonessPveGuides, ...singerS2PveGuides]);
  const allGuides = [...mergedGvgGuides, ...mergedPveGuides, ...singerGuides];
  const showcasesList = Array.isArray(site.activeClass?.showcases)
    ? site.activeClass.showcases
    : Array.isArray(site.showcases)
      ? site.showcases
      : [];

  const graph = buildContentGraph(allGuides, allCombos);

  return {
    site,
    demoness: {
      gvg: {
        section: demonessGvgSection,
        guides: mergedGvgGuides,
      },
      pve: {
        section: demonessPveSection,
        guides: mergedPveGuides,
      },
      combos: demonessCombos,
      mechanics: demonessMechanics,
    },
    spectator: {
      combos: spectatorCombos,
    },
    seer: {
      combos: seerCombos,
    },
    calculator,
    singer: {
      section: singerSection,
      guides: singerGuides,
      combos: singerCombos,
    },
    comboGroups,
    allGuides,
    allCombos,
    graph,
    byId: {
      guides: new Map(allGuides.map((guide) => [guide.id, guide])),
      combos: combosById,
      showcases: new Map(showcasesList.filter((item) => item?.id).map((item) => [item.id, item])),
    },
  };
}
