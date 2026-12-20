/**
 * Backward-compatible facade re-exporting the decoupled Phase 0 build & validation modules
 * (`config.mjs`, `validators.mjs`, `build.mjs`) so CLI scripts and tests keep stable imports.
 */
export {
  BUDGETS,
  BUILT_ALLOWED_EXTENSIONS,
  BUILT_SPECIAL_FILES,
  DEFAULT_PHASE_GATES,
  LEGACY_SINGER_GUIDE_ANCHORS,
  REQUIRED_CORE_PAGES,
  projectRoot,
} from "./config.mjs";

export {
  checkWranglerConfig,
  stripJsonComments,
  validateBuiltOutput,
  validateRenderedArtifacts,
  validateSiteModel,
} from "./validators.mjs";

export {
  buildSite,
  checkRepository,
  resolveDeterministicBuildDate,
  resolveOutputDirectory,
} from "./build.mjs";
