import { campaignLocations, campaignRegions } from "./campaign-adventure-layout.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { gridlessScene, openSceneAssetStore, renderSceneSpread } from "./scene-assets.mjs";

export async function createCampaignAdventure(pack, pdf, directory, link, description) {
  const name = "The Plaguescape";
  if ((await pack.getIndex()).some(entry => entry.name === name)) return 0;
  const width = 5005, height = 3535;
  const save = await openSceneAssetStore(directory);
  const map = await save("plaguescape-spread", () => renderSceneSpread(pdf, 50, width, height));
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
  await pack.documentClass.create({
    name, img: map.thumb, description, folder: pack.folders.find(folder => folder.name === "Lord Have Mercy Upon Us")?.id,
    folders: [folder(sceneFolder, "Scene"), folder(journalFolder, "JournalEntry")],
    scenes: [{ ...scene, _id: randomID(), folder: sceneFolder }],
    journal: [{
      _id: journalId, folder: journalFolder, name,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      pages: pages.map((entry, index) => ({
        _id: entry.id, name: entry.title, type: "text", title: { show: true, level: entry.level },
        sort: (index + 1) * CONST.SORT_INTEGER_DENSITY,
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: entry.content }
      }))
    }]
  }, { pack: pack.collection });
  return 1;
}
