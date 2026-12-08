import { campaignRegions } from "./campaign-adventure-layout.mjs";
import { ADVENTURE_MAPS, SUPPLEMENTAL_MAPS } from "./campaign-map-crops.mjs";
import { gridlessScene, renderSceneImages } from "./scene-assets.mjs";

const MODULE = "doomsong_importer";

async function locationMaps(contents, extract) {
  if (!contents) return [];
  const maps = contents.flatMap(chapter => chapter.sections.filter(section => section.grid).map(section => ({
    ...section,
    region: campaignRegions.find(([, start, end]) => section.page >= start && section.page < end)?.[0] ?? chapter.title,
    crop: ADVENTURE_MAPS[section.page]
  })));
  const pages = new Set(maps.map(map => map.page));
  if (maps.some(map => !map.crop) || Object.keys(ADVENTURE_MAPS).some(page => !pages.has(Number(page)))) {
    await extract("unmatched Plaguescape location maps", () => {
      throw new Error("Some map pages could not be matched to this edition of Lord Have Mercy Upon Us.");
    });
  }
  for (const [page, [title, region, crop]] of Object.entries(SUPPLEMENTAL_MAPS)) {
    maps.push({ page: Number(page), title, region, crop });
  }
  return maps.filter(map => map.crop).sort((a, b) => a.page - b.page);
}

export async function addCampaignLocationScenes(pdf, contents, save, adventure, parentFolder, progress, extract) {
  const existing = new Set(adventure.scenes.map(scene => scene.flags?.[MODULE]?.locationMapPage));
  const pending = (await locationMaps(contents, extract)).filter(map => !existing.has(map.page));
  const folders = new Map(adventure.folders.filter(folder => folder.type === "Scene" && folder.folder === parentFolder)
    .map(folder => [folder.name, folder._id]));
  let added = 0;
  for (const [index, map] of pending.entries()) {
    progress(`Preparing location map ${index + 1} of ${pending.length} · ${map.title}`);
    const [left, top, right, bottom] = map.crop;
    const scale = 2048 / Math.max(right - left, bottom - top);
    const width = Math.round((right - left) * scale), height = Math.round((bottom - top) * scale);
    const asset = await save(`location-${map.page}`, () => extract(`${map.title} map (PDF page ${map.page})`, async () => {
      const page = await pdf.getPage(map.page);
      const viewport = page.getViewport({ scale: 300 * scale / page.getViewport({ scale: 1 }).height });
      return renderSceneImages(page, viewport, { width, height, x: left * scale, y: top * scale });
    }));
    if (!asset.src || !asset.thumb) continue;
    if (!folders.has(map.region)) {
      const folder = { _id: foundry.utils.randomID(), name: map.region, type: "Scene", folder: parentFolder,
        sorting: "m", sort: (folders.size + 1) * CONST.SORT_INTEGER_DENSITY };
      adventure.folders.push(folder);
      folders.set(map.region, folder._id);
    }
    const scene = gridlessScene({ ...asset, width, height }, map.title);
    scene.levels[0]._id = foundry.utils.randomID();
    adventure.scenes.push({
      ...scene, _id: foundry.utils.randomID(), folder: folders.get(map.region),
      sort: map.page * CONST.SORT_INTEGER_DENSITY,
      flags: { [MODULE]: { locationMapPage: map.page } }
    });
    added++;
  }
  return added;
}

export function viewCampaignLocationLink(event) {
  if (!game.user.isGM) return false;
  const link = event.target.closest?.("a.content-link[data-uuid]");
  if (!link?.textContent.trim().startsWith("Open map")) return false;
  const id = /^Scene\.([A-Za-z0-9]+)$/.exec(link.dataset.uuid)?.[1];
  const scene = id && game.scenes.get(id);
  if (!scene?.getFlag(MODULE, "locationMapPage")) return false;
  event.preventDefault();
  event.stopPropagation();
  scene.view().catch(error => ui.notifications.error(error.message));
  return true;
}
