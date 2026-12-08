import { campaignLocations, campaignRegions } from "./campaign-adventure-layout.mjs";
import { addCampaignLocationScenes } from "./campaign-location-scenes.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { gridlessScene, openSceneAssetStore, renderSceneSpread } from "./scene-assets.mjs";

const title = "The Plaguescape";
const mapWidth = 5005;
const mapHeight = 3535;
const coordinateWidth = 2007;

function linkLocationMaps(scenes, journal) {
  const titles = new Map(campaignLocations.map(([name, page]) => [page, name]));
  const pages = new Map(journal.pages.map(page => [page.name, page]));
  let changed = false;
  for (const scene of scenes) {
    const number = scene.flags?.doomsong_importer?.locationMapPage;
    if (!number) continue;
    const page = pages.get(titles.get(number)) ??
      (number >= 208 ? pages.get(campaignRegions.find(([, start, end]) => number >= start && number < end)?.[0]) : undefined);
    if (!page?.text) continue;
    const reference = `@UUID[Scene.${scene._id}]`;
    if (page.text.content?.includes(reference)) continue;
    page.text.content = (page.text.content ?? "") + `<p>${reference}{Open map · ${escapeHTML(scene.name)}}</p>`;
    changed = true;
  }
  return changed;
}

function addMapNotes(scene, journal) {
  const pages = new Map(journal.pages.map(page => [page.name, page._id]));
  const notes = scene.notes ?? [];
  const marked = new Set(notes.filter(note => note.entryId === journal._id).map(note => note.pageId));
  const level = scene.levels?.[0]?._id;
  const markers = [
    ...campaignRegions.filter(([, , , position]) => position)
      .map(([name, , , position]) => ({ name, position, icon: "book", iconSize: 96, fontSize: 48 })),
    ...campaignLocations.map(([name, , position, icon]) => ({ name, position, icon, iconSize: 64, fontSize: 32 }))
  ];
  const missing = markers.flatMap(({ name, position: [x, y], icon, iconSize, fontSize }) => {
    const pageId = pages.get(name);
    if (!pageId || marked.has(pageId)) return [];
    return [{
      _id: foundry.utils.randomID(), entryId: journal._id, pageId,
      x: Math.round(x * scene.width / coordinateWidth),
      y: Math.round(y * scene.height * mapWidth / (coordinateWidth * mapHeight)),
      ...(level ? { levels: [level] } : {}),
      texture: { src: `icons/svg/${icon}.svg`, tint: "#f1e7d0" },
      iconSize, text: name, fontSize, textColor: "#f1e7d0"
    }];
  });
  if (missing.length) scene.notes = [...notes, ...missing];
  return missing.length;
}

export async function updateCampaignAdventurePins(pack, entry) {
  if (pack.locked) return 0;
  entry ??= (await pack.getIndex()).find(row => row.name === title);
  if (!entry) return 0;
  const adventure = await pack.getDocument(entry._id);
  if (!adventure) return 0;
  const { scenes, journal } = adventure.toObject();
  const scene = scenes.find(scene => scene.name === title);
  const guide = journal.find(journal => journal.name === title);
  if (!scene || !guide) return 0;
  const added = addMapNotes(scene, guide);
  if (added) await adventure.update({ scenes });
  return added;
}

export async function createCampaignAdventure(pack, pdf, contents, directory, link, description, progress, extract) {
  const name = title;
  const entry = (await pack.getIndex()).find(row => row.name === name);
  const save = await openSceneAssetStore(directory);
  if (entry) {
    const adventure = await pack.getDocument(entry._id);
    const data = adventure.toObject();
    const overview = data.scenes.find(scene => scene.name === name);
    const guide = data.journal.find(journal => journal.name === name);
    if (!overview?.folder || !guide) throw new Error("The Plaguescape Adventure is missing its overview scene or journal.");
    const maps = await addCampaignLocationScenes(pdf, contents, save, data, overview.folder, progress, extract);
    const notes = addMapNotes(overview, guide);
    const links = linkLocationMaps(data.scenes, guide);
    if (maps || notes || links) await adventure.update({
      ...(maps ? { folders: data.folders } : {}),
      ...(maps || notes ? { scenes: data.scenes } : {}),
      ...(links ? { journal: data.journal } : {})
    });
    return { adventures: 0, maps };
  }
  const width = mapWidth, height = mapHeight;
  const map = await save("plaguescape-spread", () =>
    extract("The Plaguescape overview map", () => renderSceneSpread(pdf, 50, width, height)));
  if (!map.src || !map.thumb) return { adventures: 0, maps: 0 };
  const randomID = () => foundry.utils.randomID();
  const sceneFolder = randomID(), journalFolder = randomID(), journalId = randomID();
  const locations = campaignLocations.map(([title, page]) => ({ title, page, id: randomID() }));
  const regions = campaignRegions.map(([title, start, end]) => ({ title, page: start, end, id: randomID(),
    locations: locations.filter(place => place.page >= start && place.page < end) }));
  const journalLink = entry => `@UUID[JournalEntry.${journalId}.JournalEntryPage.${entry.id}]{${escapeHTML(entry.title)}}`;
  const sourceLink = entry => link(entry.page, `Lord Have Mercy Upon Us, p. ${entry.page - 2}`);
  const locationPage = (entry, region) => ({ ...entry, level: region ? 2 : 1,
    content: `${region ? `<p><strong>Region</strong> ${journalLink(region)}</p>` : ""}<p>${sourceLink(entry)}</p>` });
  const pages = [
    ...locations.filter(entry => !regions.some(region => region.locations.includes(entry))).map(entry => locationPage(entry)),
    ...regions.flatMap(region => [
      { ...region, level: 1, content: `<p>${sourceLink(region)}</p>` +
        (region.locations.length ? `<ul>${region.locations.map(entry => `<li>${journalLink(entry)}</li>`).join("")}</ul>` : "") },
      ...region.locations.map(entry => locationPage(entry, region))
    ])
  ];
  const folder = (_id, type) => ({ _id, name: "Lord Have Mercy Upon Us", type, sorting: "m" });
  const scene = gridlessScene({ ...map, width, height }, name);
  scene.levels[0]._id = randomID();
  const journal = {
    _id: journalId, folder: journalFolder, name,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    pages: pages.map((entry, index) => ({
      _id: entry.id, name: entry.title, type: "text", title: { show: true, level: entry.level },
      sort: (index + 1) * CONST.SORT_INTEGER_DENSITY,
      text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: entry.content }
    }))
  };
  addMapNotes(scene, journal);
  const data = {
    name, img: map.thumb, description, folder: pack.folders.find(folder => folder.name === "Lord Have Mercy Upon Us")?.id,
    folders: [folder(sceneFolder, "Scene"), folder(journalFolder, "JournalEntry")],
    scenes: [{ ...scene, _id: randomID(), folder: sceneFolder }],
    journal: [journal]
  };
  const maps = await addCampaignLocationScenes(pdf, contents, save, data, sceneFolder, progress, extract);
  linkLocationMaps(data.scenes, journal);
  await pack.documentClass.create(data, { pack: pack.collection });
  return { adventures: 1, maps };
}
