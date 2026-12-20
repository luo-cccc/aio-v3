/* ==========================================================================
   importer/index.mjs — Pure Zero-DOM Importer ESM Barrel (Node & Browser)
   ========================================================================== */

export {
  MAX_PASTE_CHARS,
  MAX_IMAGE_BYTES,
  MAX_CANVAS_PIXELS,
  MAX_CANVAS_EDGE,
  MAX_PREVIEW_DIM,
  MAX_SAMPLE_WIDTH,
  MAX_SAMPLE_HEIGHT,
  MIN_CROP_WIDTH,
  MIN_CROP_HEIGHT,
  ALLOWED_IMAGE_MIMES,
  PANEL_TARGETS,
  FIELD_SPECS,
  OUTPUT_LABELS,
  relevantKeysForMode,
} from "./constants.mjs";

export {
  INPUT_ALIASES,
  computeCarryKeys,
  buildImportMeta,
  parsePanelText,
  interpretRows,
} from "./text-parser.mjs";

export {
  runs,
  scanBands,
  glyph,
  affinity,
  prefixCheck,
  matchLabel,
  readNumeric,
  readPanel,
} from "./ocr-core.mjs";
