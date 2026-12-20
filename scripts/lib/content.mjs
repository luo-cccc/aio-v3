import { readdir, readFile } from "node:fs/promises";
import { basename, join, relative, sep } from "node:path";
import { parseGuideMarkdown } from "./markdown.mjs";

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

export function sortGuides(guides) {
  return [...guides].sort((a, b) => {
    const orderA = Number.isFinite(a.order) ? a.order : Number.POSITIVE_INFINITY;
    const orderB = Number.isFinite(b.order) ? b.order : Number.POSITIVE_INFINITY;
    if (orderA !== orderB) return orderA - orderB;
    return a.sourcePath.localeCompare(b.sourcePath, "en");
  });
}

async function loadGuideDirectory({ dirPath, root, defaultClassId, defaultCategory, imageDimensions }) {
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
    const parsed = parseGuideMarkdown(raw, sourcePath, { imageDimensions });
    const fm = parsed.frontmatter;

    const stem = basename(filename, ".md");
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
    if (classId !== "demoness" && classId !== "singer") {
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

    guides.push({
      id,
      slug,
      url,
      classId,
      category,
      title,
      summary: String(fm.summary || parsed.intro || "").trim(),
      tags: normalizeStringArray(fm.tags, "tags", sourcePath),
      status: String(fm.status || "已发布").trim(),
      published: String(fm.published || "").trim(),
      updated: formatUpdated(fm),
      applicability: String(fm.applicability || "").trim(),
      featured: Boolean(fm.featured),
      order: orderValue,
      comboIds: normalizeStringArray(fm.comboIds, "comboIds", sourcePath),
      intro: parsed.intro,
      introHtml: parsed.introHtml,
      sections: parsed.sections,
      referencedAssets: parsed.referencedAssets,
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

  const items = raw.combos.map((entry) => ({
    ...entry,
    classId: entry.classId || classId,
  }));

  return {
    notice: String(raw.notice || ""),
    branches: raw.branches,
    items,
    combos: items,
  };
}

export async function loadSiteModel(root, { imageDimensions } = {}) {
  const contentDir = join(root, "content");

  const [
    site,
    demonessGvgSection,
    demonessPveSection,
    demonessCombos,
    demonessMechanics,
    calculator,
    singerSection,
    singerCombos,
  ] = await Promise.all([
    readJsonFile(join(contentDir, "site.json"), "content/site.json"),
    readJsonFile(join(contentDir, "demoness/gvg/_section.json"), "content/demoness/gvg/_section.json"),
    readJsonFile(join(contentDir, "demoness/pve/_section.json"), "content/demoness/pve/_section.json"),
    loadComboFile(join(contentDir, "demoness/combos.json"), "demoness", "content/demoness/combos.json"),
    readJsonFile(join(contentDir, "demoness/mechanics.json"), "content/demoness/mechanics.json"),
    readJsonFile(join(contentDir, "calculator/s2-data.json"), "content/calculator/s2-data.json"),
    readJsonFile(join(contentDir, "archive/singer/_section.json"), "content/archive/singer/_section.json"),
    loadComboFile(join(contentDir, "archive/singer/combos.json"), "singer", "content/archive/singer/combos.json"),
  ]);

  const [demonessGvgGuides, demonessPveGuides, singerGuides] = await Promise.all([
    loadGuideDirectory({
      dirPath: join(contentDir, "demoness/gvg"),
      root,
      defaultClassId: "demoness",
      defaultCategory: "gvg",
      imageDimensions,
    }),
    loadGuideDirectory({
      dirPath: join(contentDir, "demoness/pve"),
      root,
      defaultClassId: "demoness",
      defaultCategory: "pve",
      imageDimensions,
    }),
    loadGuideDirectory({
      dirPath: join(contentDir, "archive/singer/guides"),
      root,
      defaultClassId: "singer",
      defaultCategory: "archive",
      imageDimensions,
    }),
  ]);

  const allGuides = [...demonessGvgGuides, ...demonessPveGuides, ...singerGuides];
  const allCombos = [...demonessCombos.items, ...singerCombos.items];
  const showcasesList = Array.isArray(site.activeClass?.showcases)
    ? site.activeClass.showcases
    : Array.isArray(site.showcases)
      ? site.showcases
      : [];

  return {
    site,
    demoness: {
      gvg: {
        section: demonessGvgSection,
        guides: demonessGvgGuides,
      },
      pve: {
        section: demonessPveSection,
        guides: demonessPveGuides,
      },
      combos: demonessCombos,
      mechanics: demonessMechanics,
    },
    calculator,
    singer: {
      section: singerSection,
      guides: singerGuides,
      combos: singerCombos,
    },
    allGuides,
    allCombos,
    byId: {
      guides: new Map(allGuides.map((guide) => [guide.id, guide])),
      combos: new Map(allCombos.map((combo) => [combo.id, combo])),
      showcases: new Map(showcasesList.filter((item) => item?.id).map((item) => [item.id, item])),
    },
  };
}
