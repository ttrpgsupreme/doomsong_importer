import { readContents } from "./contents.mjs";
import { readItems, ITEM_PACKS } from "./items.mjs";
import { openReader, pdfURL, viewerURL } from "./reader.mjs";

const MODULE = "doomsong_importer";
const SOURCE = "coreBook";
const source = () => game.settings.get(MODULE, SOURCE);
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

async function withPDF(options, read) {
  const route = foundry.utils.getRoute("scripts/pdfjs/build");
  const pdfjs = await import(`${route}/pdf.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${route}/pdf.worker.mjs`;
  const task = pdfjs.getDocument({ ...options, isEvalSupported: false });
  try {
    return await read(await task.promise);
  } finally {
    await task.destroy();
  }
}

async function uploadBook(file) {
  const contents = await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, readContents);
  const picker = foundry.applications.apps.FilePicker;
  const storage = `worlds/${game.world.id}/${MODULE}`;
  try {
    await picker.createDirectory("data", storage);
  } catch {
    await picker.browse("data", storage);
  }
  const pdf = new File([file], "doomsong-core.pdf", { type: "application/pdf" });
  const uploaded = await picker.upload("data", storage, pdf, { overwrite: true }, { notify: false });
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

async function createItems(book, key, items) {
  const pack = await getPack(`doomsong-core-${key}`, ITEM_PACKS[key], "Item");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.item`] });
  const existing = new Set(entries.map(entry => entry.flags?.[MODULE]?.item));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const documents = [];
  for (const item of items) {
    const id = `${item.page}:${item.type}:${item.name}`;
    if (existing.has(id)) continue;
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
      folder: folders.get(item.folder) ?? null,
      flags: { [MODULE]: { item: id } },
      system: {
        ...item.system,
        notes: `${notes}<p>${readerLink(book.path, item.page, `Doomsong, p. ${item.page - 2}`)}</p>`
      }
    });
  }
  if (!documents.length) return 0;
  return (await pack.documentClass.createDocuments(documents, { pack: pack.collection })).length;
}

let importing = false;

async function showImporter() {
  if (importing) return;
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
    </fieldset>`;
  content.innerHTML = `${hasBook ? chapters + packs :
    '<label for="doomsong-import-file">Doomsong core rulebook PDF</label><input id="doomsong-import-file" type="file" accept=".pdf,application/pdf" name="pdf">'}
    <p class="doomsong-import-status" role="status"></p>`;
  const dialog = new foundry.applications.api.DialogV2({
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
                  for (const key of itemPacks) {
                    status.textContent = `Importing ${ITEM_PACKS[key]}…`;
                    const items = await readItems(pdf, key);
                    counts.push(`${await createItems(book, key, items)} in ${ITEM_PACKS[key]}`);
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
          await showImporter().catch(error => ui.notifications.error(error.message));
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
  });
  await dialog.render({ force: true });
}

Hooks.once("init", () => {
  game.settings.register(MODULE, SOURCE, { scope: "world", config: false, type: Object, default: {} });
});

Hooks.on("renderJournalDirectory", (_app, element) => {
  if (!game.user.isGM || game.system.id !== "doomsong" || element.querySelector(".doomsong-import-button")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "doomsong-import-button";
  button.textContent = "Doomsong Importer";
  button.addEventListener("click", () => {
    showImporter().catch(error => ui.notifications.error(error.message));
  });
  const header = element.querySelector(".directory-header");
  if (header) header.append(button);
  else element.prepend(button);
});

Hooks.once("ready", () => {
  document.addEventListener("click", event => {
    const anchor = event.target.closest?.("a.doomsong-reader-link");
    if (!anchor || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const book = source();
    if (!book?.path) return;
    const page = Number(new URLSearchParams(anchor.hash.slice(1)).get("page"));
    if (!Number.isInteger(page) || page < 1 || page > 307) return;
    const expected = new URL(viewerURL(book.path, page), document.baseURI);
    if (anchor.href !== expected.href) return;
    event.preventDefault();
    openReader(book.path, page).catch(error => ui.notifications.error(error.message));
  });
});
