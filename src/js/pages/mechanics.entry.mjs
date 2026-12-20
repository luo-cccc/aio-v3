import { initHeroAtmosphere } from "../effects/atmosphere.mjs";
import { initCinemaMotion } from "../effects/cinema-motion.mjs";
import { initMediaTheater } from "../effects/media.mjs";
import { initSequenceTabs } from "../effects/tabs.mjs";

export function bootMechanicsPage() {
  initHeroAtmosphere();
  initCinemaMotion({
    enableMouseParallax: true,
    enableScrollParallax: true,
    enableAperture: true,
    enableRoman: true,
    enableTilt: true,
    enableMagnetic: true,
    enableSheen: true,
    enableCursorHalo: true,
  });
  initSequenceTabs();
  initMediaTheater();
}

if (typeof document !== "undefined") {
  bootMechanicsPage();
}
