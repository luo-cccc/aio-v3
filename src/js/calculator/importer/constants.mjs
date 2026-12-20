/* ==========================================================================
   importer/constants.mjs — Panel Importer Limits & Shared Schema Exports
   Pure zero-DOM ESM module.
   ========================================================================== */

import {
  FIELD_SPECS,
  OUTPUT_LABELS,
  PANEL_TARGETS,
  PCT_KEYS,
  relevantKeysForMode,
} from "../state/field-specs.mjs";

export { FIELD_SPECS, OUTPUT_LABELS, PANEL_TARGETS, PCT_KEYS, relevantKeysForMode };

export const MAX_PASTE_CHARS = 10000;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_CANVAS_PIXELS = 16777216;
export const MAX_CANVAS_EDGE = 4096;
export const MAX_PREVIEW_DIM = 2560;
export const MAX_SAMPLE_WIDTH = 1700;
export const MAX_SAMPLE_HEIGHT = 3500;
export const MIN_CROP_WIDTH = 135;
export const MIN_CROP_HEIGHT = 14;
export const ALLOWED_IMAGE_MIMES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/bmp",
  "image/avif",
]);

export const COMPOSITE_KEYS = new Set([
  "monsterSpec",
  "monsterSup",
  "pathAtk",
  "pathSup",
  "critDmgRed",
  "skResist",
  "dmgReduce",
  "skEnh",
  "pathDef",
  "pathResist",
]);

export function resolveTarget(t) {
  return t && PANEL_TARGETS[t]
    ? { id: t, spec: PANEL_TARGETS[t] }
    : { id: "pve-offense", spec: PANEL_TARGETS["pve-offense"] };
}
