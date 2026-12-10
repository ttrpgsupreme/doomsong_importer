import { bestiaryArtReference, bestiaryCrops } from "./bestiary-art.mjs";
import { catalogPackName } from "./core-catalog.mjs";
import { clearOutsidePaper, renderPDFCrop } from "./pdf-artwork.mjs";
import { encodeScene, encodeWebP, openWebPStore } from "./scene-assets.mjs";

export const catalogBannerSetting = "catalogBanners";

const marked = [35, 81, 30, 167, 112];
const logo = [3, 4, 32, 241, 306];
const arrangements = {
  equipment: [["militia", 366, 183, true], ["brute", 541, 185], ["rider", 669, 190]],
  traits: [["ylfe-lord", 370, 178], ["ylfe-trickster", 483, 191], ["ylfe-hunter", 621, 180]],
  conditions: [["husk", 491, 183], ["lythe", 571, 187], ["mannekin", 647, 177]],
  abilities: [["duellist", 504, 183], ["templar", 599, 191], ["archer", 695, 182]],
  occult: [["ylfe-lord", 572, 180], ["opiri-alect", 685, 188]],
  heresy: [["husk", 623, 171], ["lythe", 695, 187]],
  tables: [[marked, 647, 187]],
  bestiary: [["goutspawn", 230, 165], ["bautenlobbe", 493, 189], ["hyrne", 651, 178]],
  scenes: [],
  adventures: []
};

export function renderWelcomeScene(pdf, width, height) {
  return encodeScene(width, height, async canvas => {
    const context = canvas.getContext("2d");
    context.save();
    context.scale(width / 2, height / 2);
    const parchment = context.createRadialGradient(1, 1, 0.37, 1, 1, 1.4);
    parchment.addColorStop(0, "#f3ead4");
    parchment.addColorStop(0.50, "#e8dbc4");
    parchment.addColorStop(1, "#5a4739");
    context.fillStyle = parchment;
    context.fillRect(0, 0, 2, 2);
    context.restore();
    const crop = await renderPDFCrop(pdf, logo, { ...bestiaryArtReference, transparent: true }, height);
    try {
      context.globalCompositeOperation = "multiply";
      const artWidth = crop.width * 1.25;
      context.drawImage(crop, (width - artWidth) / 2, 0, artWidth, height);
    } finally {
      crop.width = crop.height = 0;
    }
  });
}

async function bannerCanvas(paint, colors) {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 200;
  const context = canvas.getContext("2d");
  try {
    const background = context.createLinearGradient(0, 0, canvas.width, 0);
    background.addColorStop(0, "#19130f");
    background.addColorStop(0.36, colors[0]);
    background.addColorStop(1, colors[1]);
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    await paint(context);
    return await encodeWebP(canvas);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function drawBannerCrop(context, pdf, bounds, reference, { left, height, keepPaper, bottom = 200, ink }) {
  const crop = await renderPDFCrop(pdf, bounds, { ...reference, transparent: !keepPaper }, 380);
  try {
    if (ink) {
      const mask = crop.getContext("2d");
      const pixels = mask.getImageData(0, 0, crop.width, crop.height);
      const { data } = pixels;
      for (let offset = 0; offset < data.length; offset += 4) {
        const lightness = Math.max(data[offset], data[offset + 1], data[offset + 2]);
        data[offset + 3] *= 1 - lightness / 255;
      }
      mask.putImageData(pixels, 0, 0);
      mask.globalCompositeOperation = "source-in";
      mask.fillStyle = ink;
      mask.fillRect(0, 0, crop.width, crop.height);
    } else if (!keepPaper) clearOutsidePaper(crop);
    const scale = Math.min(height / crop.height, (800 - left) / crop.width);
    context.drawImage(crop, left, bottom - crop.height * scale, crop.width * scale, crop.height * scale);
  } finally {
    crop.width = crop.height = 0;
  }
}

export function renderIllustratedBanner(pdf, illustrations, reference, colors) {
  return bannerCanvas(async context => {
    for (const { bounds, ...placement } of illustrations) {
      await drawBannerCrop(context, pdf, bounds, reference, placement);
    }
  }, colors);
}

async function renderBanner(pdf, key, ops) {
  return bannerCanvas(async context => {
    if (key === "scenes") {
      const crop = await renderPDFCrop(pdf, [3, 29, 53, 241, 163], bestiaryArtReference, 800);
      try {
        context.globalAlpha = 0.48;
        context.globalCompositeOperation = "screen";
        context.drawImage(crop, -78, -180, 878, 420);
        context.globalCompositeOperation = "source-over";
        context.globalAlpha = 1;
        const shade = context.createLinearGradient(0, 0, 800, 0);
        shade.addColorStop(0, "#19130fd9");
        shade.addColorStop(0.62, "#19130f14");
        shade.addColorStop(1, "#25150e80");
        context.fillStyle = shade;
        context.fillRect(0, 0, 800, 200);
      } finally {
        crop.width = crop.height = 0;
      }
    }
    for (const [source, left, height, keepPaper] of arrangements[key]) {
      const bounds = typeof source === "string" ? bestiaryCrops[source] : source;
      await drawBannerCrop(context, pdf, bounds, { ...bestiaryArtReference, ops }, { left, height, keepPaper });
    }
  }, ["#231510", "#43140e"]);
}

async function renderAdventureBanner(pdf) {
  const crop = await renderPDFCrop(pdf, [51, 20, 91, 190, 154], { width: 213, height: 300 }, 768);
  try {
    return await encodeWebP(crop);
  } finally {
    crop.width = crop.height = 0;
  }
}

export async function prepareCatalogBanners(moduleId, directory, pdfs, keys = Object.keys(arrangements), ops) {
  const banners = { ...game.settings.get(moduleId, catalogBannerSetting) };
  const save = await openWebPStore(directory);
  const failed = [];
  let changed = false;
  for (const key of keys) {
    if (!Object.hasOwn(arrangements, key)) continue;
    const pack = game.packs.get(`world.${catalogPackName(key)}`);
    if (!pack || pack.metadata.banner !== undefined) continue;
    const prior = banners[key];
    const old = [`${directory}/${key}.webp`, `${directory}/adventures-fallback.webp`];
    if (prior && !old.includes(prior.replace(/^\//, ""))) continue;
    if (!pdfs.core && (key !== "adventures" || !pdfs.adventure || prior)) continue;
    const artworkKey = key === "adventures" ? "scenes" : key;
    try {
      banners[key] = pdfs.core
        ? await save(`catalog-${artworkKey}`, () => renderBanner(pdfs.core, artworkKey, ops))
        : await save("adventures-fallback", () => renderAdventureBanner(pdfs.adventure));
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
    const collection = key.startsWith("world.") ? key : `world.${catalogPackName(key)}`;
    const pack = game.packs.get(collection);
    if (!pack || pack.metadata.banner !== undefined) continue;
    const banner = element.querySelector(`[data-pack="${collection}"] .compendium-banner`);
    if (banner) banner.src = foundry.utils.getRoute(path);
  }
}
