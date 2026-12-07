import { catalogPackName } from "./core-catalog.mjs";
import { openWebPStore, renderSceneImages } from "./scene-assets.mjs";

export const catalogBannerSetting = "catalogBanners";

// Crop bounds on 213 × 300 page previews. The Plaguescape crops use the right
// half of the two-page map, which contains the Adram's Wode illustration.
const bannerCrops = {
  equipment: ["core", 126, 27, 38, 193, 104],
  traits: ["core", 132, 26, 32, 188, 99],
  conditions: ["core", 136, 106, 80, 196, 127],
  abilities: ["core", 138, 23, 39, 192, 97],
  occult: ["core", 168, 24, 42, 194, 99],
  heresy: ["core", 219, 12, 14, 207, 87],
  tables: ["core", 126, 77, 198, 189, 240],
  bestiary: ["core", 219, 5, 98, 210, 174],
  scenes: ["adventure", 51, 24, 15, 195, 80],
  adventures: ["adventure", 51, 20, 91, 190, 154]
};

export async function prepareCatalogBanners(moduleId, directory, pdfs, keys = Object.keys(bannerCrops)) {
  const banners = { ...game.settings.get(moduleId, catalogBannerSetting) };
  const save = await openWebPStore(directory);
  const failed = [];
  let changed = false;
  for (const key of keys) {
    if (banners[key] || !Object.hasOwn(bannerCrops, key)) continue;
    const pack = game.packs.get(`world.${catalogPackName(key)}`);
    if (!pack || pack.metadata.banner !== undefined) continue;
    const [book, number, left, top, right, bottom] = bannerCrops[key];
    if (!pdfs[book]) continue;
    try {
      banners[key] = await save(key, async () => {
        const page = await pdfs[book].getPage(number);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 768 / ((right - left) * base.width / 213) });
        const { image } = await renderSceneImages(page, viewport, {
          width: 768, height: Math.round((bottom - top) * viewport.height / 300),
          x: left * viewport.width / 213, y: top * viewport.height / 300
        });
        return image;
      });
      changed = true;
    } catch (error) {
      console.warn(moduleId, `Could not prepare the ${key} banner.`, error);
      failed.push(pack.title);
    }
  }
  if (changed) await game.settings.set(moduleId, catalogBannerSetting, banners);
  return failed;
}

export function renderCatalogBanners(moduleId, element) {
  const banners = game.settings.get(moduleId, catalogBannerSetting);
  for (const [key, path] of Object.entries(banners)) {
    const collection = `world.${catalogPackName(key)}`;
    const pack = game.packs.get(collection);
    if (!pack || pack.metadata.banner !== undefined) continue;
    const banner = element.querySelector(`[data-pack="${collection}"] .compendium-banner`);
    if (banner) banner.src = foundry.utils.getRoute(path);
  }
}
