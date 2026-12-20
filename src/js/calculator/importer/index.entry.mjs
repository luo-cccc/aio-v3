/* ==========================================================================
   importer/index.entry.mjs — Lazy-Loaded Panel Importer Bundle Entry
   Output target: static/calc-importer.<hash>.js (<= 95 KB raw / <= 26 KB gz)
   Registers window.__LAOLUO_CALC_IMPORTER__ for Classic <script> dynamic loading.
   ========================================================================== */

import * as CORE from "./index.mjs";
import { handlePasteImage, openImportDialog } from "./dialog.mjs";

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
  INPUT_ALIASES,
  OUTPUT_LABELS,
  relevantKeysForMode,
  computeCarryKeys,
  buildImportMeta,
  parsePanelText,
  interpretRows,
  runs,
  scanBands,
  glyph,
  affinity,
  prefixCheck,
  matchLabel,
  readNumeric,
  readPanel,
} from "./index.mjs";

export { openImportDialog, handlePasteImage };

const api = Object.freeze({
  ...CORE,
  openImportDialog,
  handlePasteImage,
});

if (typeof window !== "undefined") {
  window.__LAOLUO_CALC_IMPORTER__ = api;
}
