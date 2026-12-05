import { ADVENTURE_MAPS, PLAGUESCAPE_PINS, SUPPLEMENTAL_MAPS } from "./adventure-map-layout.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { gridlessScene, openSceneAssetStore, renderSceneImages } from "./scene-assets.mjs";

export const ADVENTURE_JOURNALS = "doomsong-lord-have-mercy-journals";
export const ADVENTURE_SCENES = "doomsong-lord-have-mercy-scenes";
const locationSceneLabel = "Open location scene";
const openingScenes = new Map();

async function viewLocationScene(uuid, id) {
  let scene = game.scenes.find(entry => entry._stats?.compendiumSource === uuid);
  if (!scene) {
    const pack = game.packs.get(`world.${ADVENTURE_SCENES}`);
    const source = await pack?.getDocument(id);
    if (!source) throw new Error("This location scene is missing. Restore it in the adventure scene compendium.");
    scene = await game.scenes.importDocument(source, { keepId: false, clearFolder: true, renderSheet: false });
  }
  await scene.view();
}

export function handleLocationSceneLink(event) {
  if (!game.user.isGM) return false;
  const link = event.target.closest?.("a.content-link[data-uuid]");
  if (link?.textContent.trim() !== locationSceneLabel) return false;
  const { uuid } = link.dataset;
  const prefix = `Compendium.world.${ADVENTURE_SCENES}.Scene.`;
  if (!uuid.startsWith(prefix)) return false;

  event.preventDefault();
  event.stopPropagation();
  if (!openingScenes.has(uuid)) {
    const opening = viewLocationScene(uuid, uuid.slice(prefix.length))
      .catch(error => ui.notifications.error(error.message))
      .finally(() => openingScenes.delete(uuid));
    openingScenes.set(uuid, opening);
  }
  return true;
}

export function adventureLocations(contents) {
  const locations = new Map(contents.flatMap(chapter => chapter.sections.filter(section => section.grid)
    .map(section => [section.page, { ...section, region: chapter.title, chapter: chapter.page }])));
  const pinnedPages = Object.entries(PLAGUESCAPE_PINS).flatMap(([page, [, , ...related]]) => [Number(page), ...related]);
  const scenePages = Object.keys(ADVENTURE_MAPS).map(Number);
  if (locations.size !== scenePages.length || new Set(pinnedPages).size !== scenePages.length ||
      scenePages.some(page => !locations.has(page) || !pinnedPages.includes(page))) {
    throw new Error("The location references in this adventure do not match the supported map layout.");
  }
  return locations;
}

export function adventureMapGeometry(rectangle) {
  const [left, top, right, bottom] = rectangle;
  const scale = 2048 / Math.max(right - left, bottom - top);
  return {
    x: left * scale, y: top * scale, scale,
    width: Math.round((right - left) * scale),
    height: Math.round((bottom - top) * scale)
  };
}

export function supplementalLocations(contents) {
  return Object.entries(SUPPLEMENTAL_MAPS).map(([number, [title, region, rectangle]]) => {
    const page = Number(number);
    const chapter = contents.findLast(section => section.page <= page);
    return { title, region, page, rectangle, chapter: chapter.page };
  });
}

export async function createAdventureScenes(pdf, locations, pack, moduleId, directory, progress) {
  const entries = await pack.getIndex({ fields: [`flags.${moduleId}.adventureScene`] });
  const existing = new Set(entries.map(entry => entry.flags?.[moduleId]?.adventureScene));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const pending = [...locations.values()].filter(location => !existing.has(location.page));
  if (!pending.length) return 0;
  const save = await openSceneAssetStore(directory);
  const scenes = [];

  for (const [index, location] of pending.entries()) {
    progress(`Preparing map ${index + 1} of ${pending.length} · ${location.title}`);
    const geometry = adventureMapGeometry(location.rectangle ?? ADVENTURE_MAPS[location.page]);
    const asset = await save(`location-${location.page}`, async () => {
      const page = await pdf.getPage(location.page);
      const unscaled = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: geometry.scale * 300 / unscaled.height });
      return renderSceneImages(page, viewport, geometry);
    });
    if (!folders.has(location.region)) {
      const folder = await foundry.documents.Folder.create(
        { name: location.region, type: "Scene" }, { pack: pack.collection }
      );
      folders.set(location.region, folder.id);
    }
    const { width, height } = geometry;
    scenes.push({
      ...gridlessScene({ ...asset, width, height }, location.title),
      folder: folders.get(location.region),
      flags: { [moduleId]: { adventureScene: location.page, plaguescapeGrid: location.grid } }
    });
  }
  return (await pack.documentClass.createDocuments(scenes, { pack: pack.collection })).length;
}

function uuidList(links) {
  return `<ul>${links.map(({ uuid, name }) => `<li>@UUID[${uuid}]{${escapeHTML(name)}}</li>`).join("")}</ul>`;
}

function locationExcerpt(html) {
  const doc = new DOMParser().parseFromString(html ?? "", "text/html");
  return [...doc.querySelectorAll("p")]
    .filter(paragraph => !paragraph.closest("aside, table, figure"))
    .map(paragraph => paragraph.textContent.trim().replace(/\s+/g, " "))
    .filter(text => text.length >= 65)
    .slice(0, 2)
    .map(text => text.length <= 340 ? text : text.slice(0, 340).replace(/\s+\S*$/, "") + "…")
    .map(text => `<p>${escapeHTML(text)}</p>`).join("");
}

async function adventureJournalLinks(pack, moduleId, locations) {
  const entries = await pack.getIndex({ fields: [`flags.${moduleId}.chapter`] });
  const chapterIds = new Map(entries.map(entry => [entry.flags?.[moduleId]?.chapter, entry._id]));
  const links = new Map();
  for (const chapter of new Set([...locations.values()].map(location => location.chapter))) {
    const id = chapterIds.get(chapter);
    const journal = id ? await pack.getDocument(id) : null;
    for (const page of journal?.pages ?? []) {
      const number = page.getFlag(moduleId, "sourceText");
      if (locations.has(number)) links.set(number, {
        uuid: page.uuid, name: locations.get(number).title, excerpt: locationExcerpt(page.text.content)
      });
    }
  }
  if (links.size !== locations.size) throw new Error("Some adventure location journal pages are missing. Reimport the adventure regions.");
  return links;
}

async function adventureSceneLinks(pack, moduleId) {
  if (!pack || pack.documentName !== "Scene") return new Map();
  const entries = await pack.getIndex({ fields: [`flags.${moduleId}.adventureScene`] });
  const links = new Map();
  for (const entry of entries.values()) {
    const page = entry.flags?.[moduleId]?.adventureScene;
    if (page) links.set(page, { uuid: pack.getUuid(entry._id), name: entry.name });
  }
  return links;
}

async function adventureTableLinks(pack, moduleId) {
  const links = new Map();
  if (!pack) return links;
  const entries = await pack.getIndex({ fields: [`flags.${moduleId}.pdfTable`, `flags.${moduleId}.sourcePage`] });
  for (const entry of entries.values()) {
    const source = entry.flags?.[moduleId];
    if (!source?.pdfTable || !source.sourcePage) continue;
    if (!links.has(source.sourcePage)) links.set(source.sourcePage, []);
    links.get(source.sourcePage).push({ uuid: pack.getUuid(entry._id), name: entry.name, id: source.pdfTable });
  }
  return links;
}

function referencePages(numbers, locations, journals, scenes, tables, moduleId) {
  const overview = numbers.map(number => {
    const location = locations.get(number);
    const journal = journals.get(number);
    const localTables = (tables.get(number + 1) ?? [])
      .filter(table => table.id === `encounter-${number + 1}` || table.id === `visitors-${number + 1}`);
    const links = [{ ...journal, name: "Full location journal" },
      ...(scenes.has(number) ? [{ ...scenes.get(number), name: locationSceneLabel }] : []), ...localTables ];
    return `<section><h2>${escapeHTML(location.title)}</h2>` +
      `<p><strong>${escapeHTML(location.region)} · Grid ${escapeHTML(location.grid)} · Book p. ${number - 2}</strong></p>` +
      uuidList(links) + `<p>@DoomsongLocation[${numbers[0]},${number},${localTables.some(t => t.id.startsWith("encounter-")) ? 1 : 0}]</p>` + journal.excerpt + "</section>";
  }).join("");
  const normalize = name => name.replaceAll("’", "'").toLowerCase();
  const region = normalize(locations.get(numbers[0]).region);
  const regionTables = [...tables.values()].flat().filter(table =>
    table.id.startsWith("region-") && normalize(table.name) === `${region} regional encounters`);
  const content = overview + (regionTables.length ? `<h2>Regional encounters</h2>${uuidList(regionTables)}` : "");
  const format = CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML;
  return [
    {
      name: "Location Brief", sort: 0, type: "text", text: { format, content },
      flags: { [moduleId]: { locationReference: "brief", generatedReferenceHTML: content } }
    },
    {
      name: "GM Notes", sort: CONST.SORT_INTEGER_DENSITY * 5, type: "text",
      text: { format, content: "<h2>What changed here</h2><p></p><h2>People, promises and loose ends</h2><p></p>" },
      flags: { [moduleId]: { locationReference: "notes" } }
    }
  ];
}

async function updateReferencePages(reference, pages, moduleId) {
  const previous = new Map(reference.pages.map(page => [page.getFlag(moduleId, "locationReference"), page]));
  const missing = [], changed = [];
  for (const page of pages) {
    const existing = previous.get(page.flags[moduleId].locationReference);
    if (!existing) missing.push(page);
    else if (existing.text.content !== page.text.content &&
        existing.text.content === existing.getFlag(moduleId, "generatedReferenceHTML")) {
      changed.push({
        _id: existing.id,
        "text.content": page.text.content,
        [`flags.${moduleId}.generatedReferenceHTML`]: page.text.content
      });
    }
  }
  if (missing.length) await reference.createEmbeddedDocuments("JournalEntryPage", missing);
  if (changed.length) await reference.updateEmbeddedDocuments("JournalEntryPage", changed);
}

export async function createAdventurePins(scene, locations, journalPack, scenePack, moduleId, progress, tablePack) {
  if (scene.getFlag(moduleId, "plaguescape")?.role !== "gm") {
    throw new Error("Select the GM Plaguescape scene for the adventure pins.");
  }
  const journals = await adventureJournalLinks(journalPack, moduleId, locations);
  const scenes = await adventureSceneLinks(scenePack, moduleId);
  const tables = await adventureTableLinks(tablePack, moduleId);
  // Native Foundry Note documents take world journal IDs, so a private
  // world journal links each pin to its compendium text and scene entries.
  const folder = game.folders.find(item => item.type === "JournalEntry" && item.getFlag(moduleId, "adventurePinFolder")) ??
    await foundry.documents.Folder.create({
      name: "Plaguescape Locations", type: "JournalEntry", flags: { [moduleId]: { adventurePinFolder: true } }
    });
  const references = new Map(Array.from(game.journal.values(), journal => [journal.getFlag(moduleId, "adventurePinReference"), journal]));
  const existingNotes = new Map(scene.notes.map(note => [note.getFlag(moduleId, "adventurePin"), note]));
  const notes = [], relinks = [];
  const { sceneX, sceneY } = scene.dimensions;
  for (const [key, [x, y, ...related]] of Object.entries(PLAGUESCAPE_PINS)) {
    const number = Number(key);
    const location = locations.get(number);
    const name = location.title.split(" — ")[0];
    progress(`Preparing GM map pin · ${name}`);
    const numbers = [number, ...related];
    const pages = referencePages(numbers, locations, journals, scenes, tables, moduleId);
    let reference = references.get(number);
    if (reference) {
      await updateReferencePages(reference, pages, moduleId);
    } else {
      reference = await foundry.documents.JournalEntry.create({
        name, folder: folder.id,
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
        flags: { [moduleId]: { adventurePinReference: number } },
        pages
      });
    }
    const pageId = reference.pages.find(page => page.getFlag(moduleId, "locationReference") === "brief")?.id;
    const note = existingNotes.get(number);
    if (note) {
      if (note.entryId !== reference.id && !game.journal.get(note.entryId)) {
        relinks.push({ _id: note.id, entryId: reference.id, pageId });
      } else if (note.entryId === reference.id && !note.pageId && pageId) {
        relinks.push({ _id: note.id, pageId });
      }
    } else {
      notes.push({
        entryId: reference.id, pageId,
        x: Math.round(sceneX + x * scene.width / 1200),
        y: Math.round(sceneY + y * scene.height / 848),
        text: name,
        global: true,
        iconSize: 40,
        texture: { src: "icons/svg/book.svg" },
        flags: { [moduleId]: { adventurePin: number, plaguescapeGrid: location.grid } }
      });
    }
  }
  if (relinks.length) await scene.updateEmbeddedDocuments("Note", relinks);
  return notes.length ? (await scene.createEmbeddedDocuments("Note", notes)).length : 0;
}
