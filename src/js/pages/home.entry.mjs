import { initHeroAtmosphere } from "../effects/atmosphere.mjs";
import { initCinemaMotion } from "../effects/cinema-motion.mjs";
import { initCurtainPortals } from "../effects/curtain.mjs";
import { initSequenceTabs } from "../effects/tabs.mjs";

export function bootHomePage() {
  initHeroAtmosphere();
  initCinemaMotion({
    enableMouseParallax: true,
    enableScrollParallax: true,
    enableAperture: false,
    enableRoman: false,
    enableTilt: true,
    enableMagnetic: true,
    enableSheen: true,
    enableCursorHalo: true,
  });
  initCurtainPortals();
  initSequenceTabs();
}

if (typeof document !== "undefined") {
  bootHomePage();
}
