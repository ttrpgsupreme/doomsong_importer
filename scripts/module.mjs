import { BESTIARY, readBestiary } from "./bestiary.mjs";
import { createBestiaryArtworkStore } from "./bestiary-art.mjs";
import { readContents } from "./contents.mjs";
import { createArtworkStore } from "./item-art.mjs";
import { readItems, ITEM_PACKS } from "./items.mjs";
import { journalSections, readJournalSection } from "./journal-text.mjs";
import { withPDF } from "./pdf-source.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { registerPlaguescapeImporter } from "./plaguescape.mjs";
import { openReader, pdfURL, readerPage, viewerURL } from "./reader.mjs";

const MODULE = "doomsong_importer";
const SOURCE = "coreBook";
const source = () => game.settings.get(MODULE, SOURCE);
const storage = () => `worlds/${game.world.id}/${MODULE}`;
const CORE_PACKS = {
  journals: { label: "Doomsong Core Rulebook", type: "JournalEntry" },
  bestiary: { label: BESTIARY, type: "Actor" },
  ...Object.fromEntries(Object.entries(ITEM_PACKS).map(([key, label]) => [key, { label, type: "Item" }]))
};
let organizingCorePacks;

async function uploadBook(file) {
  const contents = await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, readContents);
  const picker = foundry.applications.apps.FilePicker;
  const directory = storage();
  try {
    await picker.createDirectory("data", directory);
  } catch {
    await picker.browse("data", directory);
  }
  const pdf = new File([file], "doomsong-core.pdf", { type: "application/pdf" });
  const uploaded = await picker.upload("data", directory, pdf, { overwrite: true }, { notify: false });
  if (!uploaded?.path) throw new Error("Foundry could not save the PDF. Check file upload permissions and storage.");
  const book = { path: uploaded.path, contents };
  await game.settings.set(MODULE, SOURCE, book);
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

async function coreFolder() {
  const existing = game.folders.find(folder => folder.type === "Compendium" && !folder.folder &&
    folder.name.toLowerCase() === "doomsong core");
  return existing ?? foundry.documents.Folder.create({ name: "Doomsong Core", type: "Compendium" });
}

async function organizeExistingCorePacks() {
  const packs = Object.entries(CORE_PACKS).flatMap(([key, { type }]) => {
    const pack = game.packs.get(`world.doomsong-core-${key}`);
    return pack?.documentName === type ? [pack] : [];
  });
  if (!packs.length) return;
  const folder = await coreFolder();
  for (const pack of packs) await pack.setFolder(folder);
}

async function getPack(key) {
  await organizingCorePacks;
  const name = `doomsong-core-${key}`;
  const { label, type } = CORE_PACKS[key];
  const pack = game.packs.get(`world.${name}`) ??
    await foundry.documents.collections.CompendiumCollection.createCompendium({
      name, label, type, ownership: { PLAYER: "NONE" }
    });
  if (pack.documentName !== type) throw new Error(`The ${label} compendium name is already in use.`);
  await pack.setFolder(await coreFolder());
  if (pack.locked) throw new Error(`Unlock the ${label} compendium before importing into it.`);
  return pack;
}

async function createJournals(book, selected, pdf, status) {
  const pack = await getPack("journals");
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
      const content = await readJournalSection(pdf, section, (number, label) => readerLink(book.path, number, label));
      if (!content) continue;
      pages.push({
        name: section.name,
        sort: (position + 1) * CONST.SORT_INTEGER_DENSITY,
        type: "text",
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content },
        flags: { [MODULE]: { sourceText: section.start } }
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
      flags: { [MODULE]: { chapter: chapter.page } },
      pages: [{
        name: "PDF links",
        sort: 0,
        type: "text",
        text: {
          format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
          content: `<p>${readerLink(book.path, chapter.page, "Read in Doomsong")}</p>${sectionLinks(chapter.sections, book.path)}`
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

function importerOptions() {
  const book = source();
  const hasBook = Boolean(book?.path);
  const content = document.createElement("div");
  const chapters = hasBook ? `<fieldset class="doomsong-chapters">
    <legend>Chapter journals</legend>
    ${book.contents.map(chapter => `<label><input type="checkbox" name="chapter" value="${chapter.page}" checked> ${escapeHTML(chapter.title)}</label>`).join("")}
    </fieldset>` : "";
  const packs = `<fieldset class="doomsong-chapters">
    <legend>Compendiums</legend>
    <label><input type="checkbox" name="bestiary" checked> ${BESTIARY}</label>
    ${Object.entries(ITEM_PACKS).map(([key, label]) => `<label><input type="checkbox" name="itemPack" value="${key}" checked> ${label}</label>`).join("")}
    <label><input type="checkbox" name="artwork" checked> Use PDF artwork for items and creatures</label>
    </fieldset>`;
  content.innerHTML = `${hasBook ? chapters + packs :
    '<label for="doomsong-import-file">Doomsong core rulebook PDF</label><input id="doomsong-import-file" type="file" accept=".pdf,application/pdf" name="pdf">'}
    <p class="doomsong-import-status" role="status"></p>`;
  return {
    window: { title: "Doomsong Importer" },
    position: { width: 460 },
    form: { closeOnSubmit: false },
    content,
    buttons: [
      {
        action: "import", label: hasBook ? "Import selected content" : "Upload PDF", default: true,
        callback: async (_event, _button, app) => {
          if (importing) return;
          const status = app.element.querySelector(".doomsong-import-status");
          const file = app.element.querySelector('input[name="pdf"]')?.files[0];
          const selected = new Set(Array.from(app.element.querySelectorAll('[name="chapter"]:checked'), input => Number(input.value)));
          const itemPacks = Array.from(app.element.querySelectorAll('[name="itemPack"]:checked'), input => input.value);
          const bestiary = app.element.querySelector('[name="bestiary"]')?.checked;
          const includeArtwork = app.element.querySelector('[name="artwork"]')?.checked;
          if (!hasBook && !file) {
            status.textContent = "Select the Doomsong core rulebook PDF.";
            return;
          }
          if (hasBook && !selected.size && !itemPacks.length && !bestiary) {
            status.textContent = "Select at least one chapter or compendium.";
            return;
          }
          importing = true;
          try {
            if (!hasBook) {
              status.textContent = "Reading bookmarks and uploading the PDF…";
              if (!source()?.path) await uploadBook(file);
            } else {
              const counts = [];
              await withPDF({ url: pdfURL(book.path).href }, async pdf => {
                if (selected.size) {
                  const { added, textPages } = await createJournals(book, selected, pdf, status);
                  counts.push(`${added} journals, ${textPages} text pages`);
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
            }
          } catch (error) {
            console.error(MODULE, error);
            status.textContent = error.message;
            ui.notifications.error(error.message);
            return;
          } finally {
            importing = false;
          }
          if (hasBook) return;
          await app.close();
          await new ImporterDialog().render({ force: true }).catch(error => ui.notifications.error(error.message));
        }
      },
      ...(hasBook ? [{
        action: "read", label: "Open reader",
        callback: async () => {
          try { await openReader(source().path, 1); }
          catch (error) { ui.notifications.error(error.message); }
        }
      }] : [])
    ]
  };
}

class ImporterDialog extends foundry.applications.api.DialogV2 {
  constructor(options = {}) {
    super({ ...options, ...importerOptions() });
  }
}

Hooks.once("init", () => {
  game.settings.register(MODULE, SOURCE, { scope: "world", config: false, type: Object, default: {} });
  registerPlaguescapeImporter(MODULE, storage);
  game.settings.registerMenu(MODULE, "importer", {
    name: "Doomsong Importer",
    label: "Open Importer",
    hint: "Upload the core rulebook, open the reader, or import journals and items.",
    icon: "fa-solid fa-book-open",
    type: ImporterDialog,
    restricted: true
  });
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
    const book = source();
    if (!book?.path) return;
    const page = readerPage(anchor, book.path);
    if (!page) return;
    event.preventDefault();
    event.stopPropagation();
    openReader(book.path, page).catch(error => ui.notifications.error(error.message));
  }, true);
});
