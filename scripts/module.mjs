import { readContents } from "./contents.mjs";
import { createArtworkStore } from "./item-art.mjs";
import { readItems, ITEM_PACKS } from "./items.mjs";
import { openReader, pdfURL, readerPage, viewerURL } from "./reader.mjs";

const MODULE = "doomsong_importer";
const SOURCE = "coreBook";
const source = () => game.settings.get(MODULE, SOURCE);
const storage = () => `worlds/${game.world.id}/${MODULE}`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

async function withPDF(options, read) {
  const route = foundry.utils.getRoute("scripts/pdfjs");
  const pdfjs = await import(`${route}/build/pdf.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${route}/build/pdf.worker.mjs`;
  const task = pdfjs.getDocument({
    ...options,
    isEvalSupported: false,
    cMapUrl: `${route}/web/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${route}/web/standard_fonts/`,
    wasmUrl: `${route}/web/wasm/`,
    iccUrl: `${route}/web/iccs/`
  });
  try {
    return await read(await task.promise);
  } finally {
    await task.destroy();
  }
}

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

async function getPack(name, label, type) {
  const pack = game.packs.get(`world.${name}`) ??
    await foundry.documents.collections.CompendiumCollection.createCompendium({
      name, label, type, ownership: { PLAYER: "NONE" }
    });
  if (pack.documentName !== type) throw new Error(`The ${label} compendium name is already in use.`);
  if (pack.locked) throw new Error(`Unlock the ${label} compendium before importing into it.`);
  return pack;
}

async function createJournals(book, selected) {
  const pack = await getPack("doomsong-core-journals", "Doomsong Core Rulebook", "JournalEntry");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] });
  const existing = new Set(entries.map(entry => entry.flags?.[MODULE]?.chapter));
  const journals = [];
  for (const [index, chapter] of book.contents.entries()) {
    if (!selected.has(chapter.page) || existing.has(chapter.page)) continue;
    journals.push({
      name: chapter.title,
      sort: (index + 1) * CONST.SORT_INTEGER_DENSITY,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE]: { chapter: chapter.page } },
      pages: [{
        name: chapter.title,
        type: "text",
        text: {
          format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
          content: `<p>${readerLink(book.path, chapter.page, "Read in Doomsong")}</p>${sectionLinks(chapter.sections, book.path)}`
        }
      }]
    });
  }
  if (!journals.length) return 0;
  return (await pack.documentClass.createDocuments(journals, { pack: pack.collection })).length;
}

async function createItems(book, key, items, artwork) {
  const pack = await getPack(`doomsong-core-${key}`, ITEM_PACKS[key], "Item");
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
    <legend>Item compendiums</legend>
    ${Object.entries(ITEM_PACKS).map(([key, label]) => `<label><input type="checkbox" name="itemPack" value="${key}" checked> ${label}</label>`).join("")}
    <label><input type="checkbox" name="artwork" checked> Use artwork from the uploaded PDF</label>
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
          if (!hasBook && !file) {
            status.textContent = "Select the Doomsong core rulebook PDF.";
            return;
          }
          if (hasBook && !selected.size && !itemPacks.length) {
            status.textContent = "Select at least one chapter or item compendium.";
            return;
          }
          importing = true;
          try {
            if (!hasBook) {
              status.textContent = "Reading bookmarks and uploading the PDF…";
              if (!source()?.path) await uploadBook(file);
            } else {
              const counts = [];
              if (selected.size) {
                status.textContent = "Importing chapter journals…";
                counts.push(`${await createJournals(book, selected)} journals`);
              }
              if (itemPacks.length) {
                await withPDF({ url: pdfURL(book.path).href }, async pdf => {
                  const artwork = app.element.querySelector('[name="artwork"]')?.checked
                    ? createArtworkStore(pdf, `${storage()}/item-art`) : undefined;
                  for (const key of itemPacks) {
                    status.textContent = `Importing ${ITEM_PACKS[key]}…`;
                    const items = await readItems(pdf, key);
                    const { added, illustrated } = await createItems(book, key, items, artwork);
                    counts.push(`${added} new in ${ITEM_PACKS[key]}${illustrated ? ` (${illustrated} existing items illustrated)` : ""}`);
                  }
                });
              }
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
