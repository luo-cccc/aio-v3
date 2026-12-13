import { checkRepository } from "./lib/repository.mjs";

try {
  const { siteModel, pages, assets, bundle } = await checkRepository();
  const demonessGuides = siteModel.demoness.gvg.guides.length + siteModel.demoness.pve.guides.length;
  const singerGuides = siteModel.singer.guides.length;
  console.log(
    `Checked ${pages.length} rendered pages, ${assets.length} referenced assets, ` +
      `${demonessGuides} Demoness guides, ${singerGuides} Singer guides, ` +
      `${siteModel.allCombos.length} combos, and ${siteModel.site.platforms.length} platform links ` +
      `(${bundle.cssFile}, ${bundle.jsFile}).`
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
