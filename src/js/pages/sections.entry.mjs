import { initHeroAtmosphere } from "../effects/atmosphere.mjs";
import { initHeroMouseParallax } from "../effects/mouse-parallax.mjs";
import { initHeroScrollParallax, initSurfaceSheen } from "../effects/scroll-sheen.mjs";

export function bootSectionsPage() {
  initHeroAtmosphere();
  initHeroMouseParallax();
  initHeroScrollParallax();
  initSurfaceSheen();
}

if (typeof document !== "undefined") {
  bootSectionsPage();
}
