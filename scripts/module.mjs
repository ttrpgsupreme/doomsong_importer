import {
  ADVENTURE_JOURNALS, ADVENTURE_SCENES, adventureLocations, createAdventurePins, createAdventureScenes
} from "./adventure-maps.mjs";
import { BESTIARY, readBestiary } from "./bestiary.mjs";
import { createBestiaryArtworkStore } from "./bestiary-art.mjs";
import { registerBookSharing, showBookPage } from "./book-sharing.mjs";
import { readAdventureContents, readContents } from "./contents.mjs";
import { createArtworkStore } from "./item-art.mjs";
import { readItems, ITEM_PACKS } from "./items.mjs";
import { formatJournalHTML, formatJournalPacks } from "./journal-format.mjs";
import { journalSections, readJournalSection } from "./journal-text.mjs";
import { withPDF } from "./pdf-source.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { ensureGMPlaguescapeScene, hasPlaguescapeMap, registerPlaguescapeImporter } from "./plaguescape.mjs";
import { openReader, pdfURL, readerPage, viewerURL } from "./reader.mjs";

const MODULE = "doomsong_importer";
const BOOKS = {
  core: {
    setting: "coreBook", file: "doomsong-core.pdf", title: "Doomsong Core Rulebook",
    menu: "Doomsong Core Import", pageCount: 307, firstNumberedPage: 6, read: readContents
  },
  adventure: {
    setting: "lordHaveMercyBook", file: "lord-have-mercy-upon-us.pdf", title: "Lord Have Mercy Upon Us",
    menu: "Doomsong Lord Have Mercy Upon Us Import", pageCount: 348, firstNumberedPage: 10, read: readAdventureContents
  }
};
const source = key => game.settings.get(MODULE, BOOKS[key].setting);
const storage = () => `worlds/${game.world.id}/${MODULE}`;
const CORE_PACKS = {
  journals: { label: "Doomsong Core Rulebook", type: "JournalEntry" },
  bestiary: { label: BESTIARY, type: "Actor" },
  ...Object.fromEntries(Object.entries(ITEM_PACKS).map(([key, label]) => [key, { label, type: "Item" }]))
};
const ADVENTURE_PACKS = {
  adventure: { name: ADVENTURE_JOURNALS, label: BOOKS.adventure.title, type: "JournalEntry" },
  "adventure-scenes": { name: ADVENTURE_SCENES, label: "Location Scenes", type: "Scene" }
};
let organizingCorePacks;

async function openBook(key, page = 1) {
  if (!Object.hasOwn(BOOKS, key)) return;
  const definition = BOOKS[key];
  if (!Number.isSafeInteger(page) || page < 1 || page > definition.pageCount) return;
  const book = source(key);
  if (!book?.path) throw new Error(`Upload ${definition.title} before opening its reader.`);
  await openReader(book.path, page, {
    title: definition.title,
    showPlayers: game.user.isGM ? current => showBookPage(MODULE, key, current) : undefined
  });
}

async function uploadBook(key, file) {
  const definition = BOOKS[key];
  const contents = await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, definition.read);
  const picker = foundry.applications.apps.FilePicker;
  const directory = storage();
  try {
    await picker.createDirectory("data", directory);
  } catch {
    await picker.browse("data", directory);
  }
  const pdf = new File([file], definition.file, { type: "application/pdf" });
  const uploaded = await picker.upload("data", directory, pdf, { overwrite: true }, { notify: false });
  if (!uploaded?.path) throw new Error("Foundry could not save the PDF. Check file upload permissions and storage.");
  const book = { path: uploaded.path, contents };
  await game.settings.set(MODULE, definition.setting, book);
  return book;
}

function sectionLinks(sections, path) {
  if (!sections.length) return "";
  return `<ul>${sections.map(({ title, page, sections }) =>
    `<li>${readerLink(path, page, title)}${sectionLinks(sections, path)}</li>`
  ).join("")}</ul>`;
}

function readerLink(path, page, label) {
  return `<a class="doomsong-reader-link" href="${escapeHTML(viewerURL(path, page))}" target="_blank" rel="noopener">${escapeHTML(label)}</a>`;
}

async function compendiumFolder(name) {
  const existing = game.folders.find(folder => folder.type === "Compendium" && !folder.folder &&
    folder.name.toLowerCase() === name.toLowerCase());
  return existing ?? foundry.documents.Folder.create({ name, type: "Compendium" });
}

async function organizeExistingCorePacks() {
  const packs = Object.entries(CORE_PACKS).flatMap(([key, { type }]) => {
    const pack = game.packs.get(`world.doomsong-core-${key}`);
    return pack?.documentName === type ? [pack] : [];
  });
  if (!packs.length) return;
  const folder = await compendiumFolder("Doomsong Core");
  for (const pack of packs) await pack.setFolder(folder);
}

async function getPack(key) {
  await organizingCorePacks;
  const adventure = ADVENTURE_PACKS[key];
  const { name, label, type } = adventure ?? { name: `doomsong-core-${key}`, ...CORE_PACKS[key] };
  const pack = game.packs.get(`world.${name}`) ??
    await foundry.documents.collections.CompendiumCollection.createCompendium({
      name, label, type, ownership: { PLAYER: "NONE" }
    });
  if (pack.documentName !== type) throw new Error(`The ${label} compendium name is already in use.`);
  await pack.setFolder(await compendiumFolder(adventure ? BOOKS.adventure.title : "Doomsong Core"));
  if (pack.locked) throw new Error(`Unlock the ${label} compendium before importing into it.`);
  return pack;
}

async function createJournals(key, book, selected, pdf, status) {
  const definition = BOOKS[key];
  const pack = await getPack(key === "core" ? "journals" : "adventure");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.chapter, entry._id]));
  let added = 0;
  let textPages = 0;
  for (const [index, chapter] of book.contents.entries()) {
    if (!selected.has(chapter.page)) continue;
    status.textContent = `Reading chapter text · ${chapter.title}`;
    const document = existing.has(chapter.page) ? await pack.getDocument(existing.get(chapter.page)) : undefined;
    const imported = new Set(document?.pages.map(page => page.getFlag(MODULE, "sourceText")));
    const sections = journalSections(chapter, book.contents[index + 1]?.page ?? pdf.numPages + 1);
    const pages = [];
    for (const [position, section] of sections.entries()) {
      if (imported.has(section.start)) continue;
      const content = await readJournalSection(pdf, section,
        (number, label) => readerLink(book.path, number, label), definition.firstNumberedPage);
      if (!content) continue;
      pages.push({
        name: section.name,
        sort: (position + 1) * CONST.SORT_INTEGER_DENSITY,
        type: "text",
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: formatJournalHTML(content, { grid: section.grid }) },
        flags: { [MODULE]: {
          sourceText: section.start,
          ...(section.grid ? { plaguescapeLocation: { grid: section.grid, name: section.name } } : {})
        } }
      });
    }
    if (document) {
      if (pages.length) await document.createEmbeddedDocuments("JournalEntryPage", pages);
      textPages += pages.length;
      continue;
    }
    await pack.documentClass.create({
      name: chapter.title,
      sort: (index + 1) * CONST.SORT_INTEGER_DENSITY,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE]: { chapter: chapter.page, book: key } },
      pages: [{
        name: "PDF links",
        sort: 0,
        type: "text",
        text: {
          format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
          content: formatJournalHTML(
            `<p>${readerLink(book.path, chapter.page, `Read in ${definition.title}`)}</p>${sectionLinks(chapter.sections, book.path)}`
          )
        }
      }, ...pages]
    }, { pack: pack.collection });
    added++;
    textPages += pages.length;
  }
  return { added, textPages };
}

async function createMonsters(book, creatures, artwork) {
  const pack = await getPack("bestiary");
  const entries = await pack.getIndex({ fields: ["img", `flags.${MODULE}.creature`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.creature, entry]));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const byName = new Map(creatures.map(creature => [creature.name, creature]));
  const actors = [];
  const imageUpdates = [];
  for (const creature of creatures) {
    const { name, page, folder, stats: [toughness, footing] } = creature;
    const id = `${page}:${name}`;
    const entry = existing.get(id);
    const defaultImage = !entry?.img || entry.img === pack.documentClass.DEFAULT_ICON;
    const img = artwork && defaultImage ? await artwork(creature) : undefined;
    if (entry) {
      if (img) imageUpdates.push({ _id: entry._id, img });
      continue;
    }
    if (!folders.has(folder)) {
      const document = await foundry.documents.Folder.create({ name: folder, type: "Actor" }, { pack: pack.collection });
      folders.set(folder, document.id);
    }
    const base = byName.get(creature.inherits);
    const abilities = new Map([...(base?.abilities ?? []), ...creature.abilities].map(ability => [ability.name, ability.text]));
    const moves = {};
    for (const { act, name, text } of [...(base?.moves ?? []), ...creature.moves]) {
      moves[act] ??= {};
      moves[act][foundry.utils.randomID()] = { name, text };
    }
    const mechanics = [...abilities.values()].join(" ");
    const dice = mechanics.match(/gains? (two|three) (?:action )?dice at the start/i)?.[1];
    const minimum = mechanics.match(/minimum value of (\d+)/i)?.[1];
    const traits = Object.fromEntries(creature.traits.map(trait => [foundry.utils.randomID(), trait]));
    const notes = creature.note ? `<p>${escapeHTML(creature.note)}</p>` : "";
    actors.push({
      name, type: "npc", folder: folders.get(folder),
      ...(img ? { img } : {}),
      flags: { [MODULE]: { creature: id } },
      system: {
        toughness: { value: toughness, max: toughness },
        footing: { value: footing, max: footing },
        moves, traits,
        base_action_dice: dice === "three" ? 3 : dice === "two" ? 2 : 1,
        min_difficulty: Number(minimum) || 0,
        vibes: creature.vibes ?? "",
        wants: "", hates: "",
        notes: `${notes}<p>${readerLink(book.path, page, `Doomsong, p. ${page - 2}`)}</p>`
      },
      items: Array.from(abilities, ([name, text]) => ({
        name, type: "ability", system: { rank: 1, page: `DS:${page - 2}`, ranks: { rank1: { rank: 1, text } } }
      }))
    });
  }
  const operation = { pack: pack.collection };
  if (imageUpdates.length) await pack.documentClass.updateDocuments(imageUpdates, operation);
  const added = actors.length ? (await pack.documentClass.createDocuments(actors, operation)).length : 0;
  return { added, illustrated: imageUpdates.length };
}

async function createItems(book, key, items, artwork) {
  const pack = await getPack(key);
  const entries = await pack.getIndex({ fields: ["img", `flags.${MODULE}.item`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.item, entry]));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const documents = [];
  const imageUpdates = [];
  for (const item of items) {
    const id = `${item.page}:${item.type}:${item.name}`;
    const entry = existing.get(id);
    const defaultImage = !entry?.img || entry.img === pack.documentClass.DEFAULT_ICON;
    const img = artwork && (!entry || defaultImage) ? await artwork(item) : undefined;
    if (entry) {
      if (img) imageUpdates.push({ _id: entry._id, img });
      continue;
    }
    if (item.folder && !folders.has(item.folder)) {
      const folder = await foundry.documents.Folder.create(
        { name: item.folder, type: "Item" }, { pack: pack.collection }
      );
      folders.set(item.folder, folder.id);
    }
    const notes = item.notes.map(note => `<p>${escapeHTML(note)}</p>`).join("");
    documents.push({
      name: item.name,
      type: item.type,
      ...(img ? { img } : {}),
      folder: folders.get(item.folder) ?? null,
      flags: { [MODULE]: { item: id } },
      system: {
        ...item.system,
        notes: `${notes}<p>${readerLink(book.path, item.page, `Doomsong, p. ${item.page - 2}`)}</p>`
      }
    });
  }
  const operation = { pack: pack.collection };
  if (imageUpdates.length) await pack.documentClass.updateDocuments(imageUpdates, operation);
  const added = documents.length ? (await pack.documentClass.createDocuments(documents, operation)).length : 0;
  return { added, illustrated: imageUpdates.length };
}

let importing = false;
let importerWindow;

async function formatImportedJournals(app) {
  if (importing) return;
  const status = app.element.querySelector(".doomsong-import-status");
  const packs = ["doomsong-core-journals", ADVENTURE_JOURNALS]
    .map(name => game.packs.get(`world.${name}`)).filter(pack => pack?.documentName === "JournalEntry");
  if (!packs.length) {
    status.textContent = "Import a journal compendium first.";
    return;
  }
  importing = true;
  try {
    const { pages, journals, locked } = await formatJournalPacks(packs, MODULE, message => { status.textContent = message; });
    const result = pages ? `Formatted ${pages} pages across ${journals} journals.` : "No journal pages needed formatting.";
    status.textContent = locked.length ? `${result} Locked packs skipped: ${locked.join(", ")}.` : result;
    ui.notifications.info(status.textContent);
  } catch (error) {
    console.error(MODULE, error);
    status.textContent = error.message;
    ui.notifications.error(error.message);
  } finally {
    importing = false;
  }
}

function importerContent() {
  const content = document.createElement("div");
  const choices = Object.entries(BOOKS).map(([key, book]) =>
    `<option value="${key}">${book.title}</option>`).join("");
  const panels = Object.entries(BOOKS).map(([key, book]) => {
    const uploaded = source(key);
    if (!uploaded?.path) {
      return `<section data-import-book="${key}" hidden>
        <label for="doomsong-import-${key}">${book.title} PDF</label>
        <input id="doomsong-import-${key}" type="file" accept=".pdf,application/pdf" name="pdf">
      </section>`;
    }
    const chapters = uploaded.contents.map(chapter =>
      `<label><input type="checkbox" name="chapter" value="${chapter.page}" checked> ${escapeHTML(chapter.title)}</label>`).join("");
    const canPin = key === "adventure" && hasPlaguescapeMap(MODULE);
    const packs = key === "core" ? `<fieldset class="doomsong-chapters">
      <legend>Compendiums</legend>
      <label><input type="checkbox" name="bestiary" checked> ${BESTIARY}</label>
      ${Object.entries(ITEM_PACKS).map(([pack, label]) => `<label><input type="checkbox" name="itemPack" value="${pack}" checked> ${label}</label>`).join("")}
      <label><input type="checkbox" name="artwork" checked> Use PDF artwork for items and creatures</label>
      </fieldset>` : `<fieldset class="doomsong-chapters">
        <legend>Adventure maps</legend>
        <label><input type="checkbox" name="locationScenes" checked> Create the location scene compendium</label>
        <label><input type="checkbox" name="locationPins" ${canPin ? "checked" : "disabled"}> Add location pins to the GM Plaguescape map</label>
        <p class="hint">${canPin ? "Adding pins also imports the regional journals they link to." :
          "Import the Map of the Plaguescape to enable overview pins."}</p>
      </fieldset>`;
    return `<section data-import-book="${key}" hidden>
      <fieldset class="doomsong-chapters"><legend>Chapter journals</legend>${chapters}</fieldset>
      ${packs}
    </section>`;
  }).join("");
  content.innerHTML = `<label for="doomsong-import-book">Book</label>
    <select id="doomsong-import-book" name="book">${choices}</select>
    ${panels}
    <p class="doomsong-import-status" role="status"></p>`;
  return content;
}

async function importSelected(app) {
  if (importing) return;
  const key = app.selectedBook;
  const book = source(key);
  const status = app.element.querySelector(".doomsong-import-status");
  const choice = app.element.querySelector('[name="book"]');
  const panel = app.element.querySelector(`[data-import-book="${key}"]`);
  const file = panel.querySelector('[name="pdf"]')?.files[0];
  const selected = new Set(Array.from(panel.querySelectorAll('[name="chapter"]:checked'), input => Number(input.value)));
  const itemPacks = Array.from(panel.querySelectorAll('[name="itemPack"]:checked'), input => input.value);
  const bestiary = panel.querySelector('[name="bestiary"]')?.checked;
  const includeArtwork = panel.querySelector('[name="artwork"]')?.checked;
  const locationScenes = panel.querySelector('[name="locationScenes"]')?.checked;
  const locationPins = panel.querySelector('[name="locationPins"]')?.checked;
  if (!book?.path && !file) {
    status.textContent = `Select the ${BOOKS[key].title} PDF.`;
    return;
  }
  if (book?.path && !selected.size && !itemPacks.length && !bestiary && !locationScenes && !locationPins) {
    status.textContent = "Select at least one chapter or compendium.";
    return;
  }
  importing = true;
  choice.disabled = true;
  try {
    if (!book?.path) {
      status.textContent = "Reading the PDF and uploading it…";
      await uploadBook(key, file);
      app.options.content = importerContent().innerHTML;
      await app.render({ force: true });
      return;
    }

    const counts = [];
    await withPDF({ url: pdfURL(book.path).href }, async pdf => {
      const progress = message => { status.textContent = message; };
      const locations = locationScenes || locationPins ? adventureLocations(book.contents) : null;
      if (locationPins) for (const location of locations.values()) selected.add(location.chapter);
      if (selected.size) {
        const { added, textPages } = await createJournals(key, book, selected, pdf, status);
        counts.push(`${added} journals, ${textPages} text pages`);
      }
      if (locationScenes) {
        const pack = await getPack("adventure-scenes");
        const count = await createAdventureScenes(pdf, locations, pack, MODULE, `${storage()}/adventure-maps`, progress);
        counts.push(`${count} location scenes`);
      }
      if (locationPins) {
        const scene = await ensureGMPlaguescapeScene(MODULE);
        const journalPack = game.packs.get(`world.${ADVENTURE_JOURNALS}`);
        const scenePack = game.packs.get(`world.${ADVENTURE_SCENES}`);
        const count = await createAdventurePins(scene, locations, journalPack, scenePack, MODULE, progress);
        counts.push(`${count} GM map pins`);
      }
      if (bestiary) {
        status.textContent = "Reading the bestiary…";
        const creatures = await readBestiary(pdf);
        const artwork = includeArtwork ? createBestiaryArtworkStore(pdf, `${storage()}/bestiary-art`) : undefined;
        status.textContent = artwork ? "Importing the bestiary and portraits…" : "Importing the bestiary…";
        const { added, illustrated } = await createMonsters(book, creatures, artwork);
        counts.push(`${added} creatures${illustrated ? ` (${illustrated} existing creatures illustrated)` : ""}`);
      }
      const artwork = includeArtwork && itemPacks.length
        ? createArtworkStore(pdf, `${storage()}/item-art`) : undefined;
      for (const key of itemPacks) {
        status.textContent = `Importing ${ITEM_PACKS[key]}…`;
        const items = await readItems(pdf, key);
        const { added, illustrated } = await createItems(book, key, items, artwork);
        counts.push(`${added} new in ${ITEM_PACKS[key]}${illustrated ? ` (${illustrated} existing items illustrated)` : ""}`);
      }
    });
    status.textContent = `Added ${counts.join(", ")}.`;
    ui.notifications.info(status.textContent);
  } catch (error) {
    console.error(MODULE, error);
    status.textContent = error.message;
    ui.notifications.error(error.message);
  } finally {
    importing = false;
    choice.disabled = false;
  }
}

class ImporterDialog extends foundry.applications.api.DialogV2 {
  constructor(options = {}, key = "core") {
    if (importerWindow) {
      if (!importing) importerWindow.selectBook(key);
      importerWindow.bringToFront();
      return importerWindow;
    }
    super({
      ...options,
      window: { title: "Doomsong Importer" },
      classes: ["doomsong-importer-window"],
      position: { width: 515 },
      form: { closeOnSubmit: false },
      content: importerContent(),
      buttons: [
        { action: "import", label: "Import selected content", default: true,
          callback: (_event, _button, app) => importSelected(app) },
        { action: "read", label: "Open reader", callback: (_event, _button, app) =>
          openBook(app.selectedBook).catch(error => ui.notifications.error(error.message)) },
        { action: "format-journals", label: "Format journal compendiums",
          callback: (_event, _button, app) => formatImportedJournals(app) }
      ]
    });
    importerWindow = this;
    this.selectedBook = key;
    this.addEventListener("render", () => {
      const choice = this.element.querySelector('[name="book"]');
      choice.addEventListener("change", () => this.selectBook(choice.value));
      this.selectBook(this.selectedBook);
    });
    this.addEventListener("close", () => {
      if (importerWindow === this) importerWindow = undefined;
    });
  }

  selectBook(key) {
    this.selectedBook = key;
    if (!this.rendered) return;
    const choice = this.element.querySelector('[name="book"]');
    if (!choice) return;
    choice.value = key;
    for (const panel of this.element.querySelectorAll("[data-import-book]")) {
      panel.hidden = panel.dataset.importBook !== key;
    }
    const uploaded = Boolean(source(key)?.path);
    this.element.querySelector('button[data-action="import"]').textContent = uploaded ? "Import selected content" : "Upload PDF";
    this.element.querySelector('button[data-action="read"]').disabled = !uploaded;
    this.element.querySelector(".doomsong-import-status").textContent = "";
  }
}

class AdventureImporterDialog extends ImporterDialog {
  constructor(options = {}) {
    super(options, "adventure");
  }
}

Hooks.once("init", () => {
  for (const book of Object.values(BOOKS)) {
    game.settings.register(MODULE, book.setting, { scope: "world", config: false, type: Object, default: {} });
  }
  registerBookSharing(MODULE, openBook);
  registerPlaguescapeImporter(MODULE, storage);
  for (const [setting, key, type] of [
    ["importer", "core", ImporterDialog],
    ["lordHaveMercyImporter", "adventure", AdventureImporterDialog]
  ]) {
    game.settings.registerMenu(MODULE, setting, {
      name: BOOKS[key].menu,
      label: "Open Importer",
      hint: `Upload ${BOOKS[key].title}, open its reader, or import its compendium.`,
      icon: "fa-solid fa-book-open",
      type,
      restricted: true
    });
  }
});

Hooks.once("ready", () => {
  if (game.user.isGM && game.users.activeGM?.id === game.user.id) organizingCorePacks = organizeExistingCorePacks().catch(error => {
    console.error(MODULE, error);
    ui.notifications.warn(`Could not organize Doomsong Core compendiums. ${error.message}`);
  });
  document.addEventListener("click", event => {
    const anchor = event.target.closest?.("a[href]");
    if (!anchor || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    for (const [key, definition] of Object.entries(BOOKS)) {
      const book = source(key);
      if (!book?.path) continue;
      const page = readerPage(anchor, book.path, definition.pageCount);
      if (!page) continue;
      event.preventDefault();
      event.stopPropagation();
      openBook(key, page).catch(error => ui.notifications.error(error.message));
      break;
    }
  }, true);
});
