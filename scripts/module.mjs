import { registerLocationActions } from "./play-actions.mjs";
import { splitJournalSections } from "./journal-navigation.mjs";
import {
  ADVENTURE_JOURNALS, ADVENTURE_SCENES, adventureLocations, createAdventurePins, createAdventureScenes,
  handleLocationSceneLink, supplementalLocations
} from "./adventure-maps.mjs";
import { readAdventureActors, readAdventureQuest, readRelics } from "./adventure-content.mjs";
import { ADVENTURE_MOTIVES, CORE_MOTIVES, readCreatureMotives } from "./creature-motives.mjs";
import { coreBestiaryName, readBestiary } from "./bestiary.mjs";
import { createBestiaryArtworkStore } from "./bestiary-art.mjs";
import { registerBookSharing, showBookPage } from "./book-sharing.mjs";
import { createBookTables, positionedLines, readAdventureTables, readBookRuns, readCoreTables, readReferenceTables } from "./book-tables.mjs";
import { catalogPackName, createCatalogFolders, readConditions, readHeresyPages, readTraits } from "./core-catalog.mjs";
import { ensureCharacterMacro } from "./character-macro.mjs";
import { readAdventureContents, readContents } from "./contents.mjs";
import { createArtworkStore } from "./item-art.mjs";
import { readAdventureAbilities, readItems, ITEM_PACKS } from "./items.mjs";
import { formatJournalHTML } from "./journal-format.mjs";
import { JOURNAL_TEXT_VERSION, journalSections, readJournalSection } from "./journal-text.mjs";
import { insertJournalIllustrations, saveJournalIllustrations } from "./journal-art.mjs";
import { withPDF } from "./pdf-source.mjs";
import { hasPrivateAdventure, LOCAL_ADVENTURE, privateAdventureURL, savePrivateAdventure } from "./private-adventure.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { itemData, npcActions, npcTraits } from "./current-system.mjs";
import { ensureGMPlaguescapeScene, hasPlaguescapeMap, registerPlaguescapeImporter } from "./plaguescape.mjs";
import { openReader, pdfURL, readerPage, viewerURL } from "./reader.mjs";
import { gridlessScene, openSceneAssetStore, openWebPStore, renderSceneImages } from "./scene-assets.mjs";

const MODULE = "doomsong_importer";
const BOOKS = {
  core: {
    setting: "coreBook", file: "doomsong-core.pdf", title: "Doomsong Core Rulebook",
    menu: "Doomsong Core Import", firstNumberedPage: 6, read: readContents
  },
  adventure: {
    setting: "lordHaveMercyBook", file: "lord-have-mercy-upon-us.pdf", title: "Lord Have Mercy Upon Us",
    menu: "Doomsong Lord Have Mercy Upon Us Import", firstNumberedPage: 10, read: readAdventureContents
  }
};
const source = key => game.settings.get(MODULE, BOOKS[key].setting);
const storage = () => `worlds/${game.world.id}/${MODULE}`;
const CORE_PACKS = {
  equipment: { name: catalogPackName("equipment"), label: ITEM_PACKS.equipment, type: "Item" },
  traits: { name: catalogPackName("traits"), label: "Traits", type: "Item" },
  conditions: { name: catalogPackName("conditions"), label: "Conditions & Injuries", type: "Item" },
  abilities: { name: catalogPackName("abilities"), label: ITEM_PACKS.abilities, type: "Item" },
  occult: { name: catalogPackName("occult"), label: ITEM_PACKS.occult, type: "Item" },
  heresy: { name: catalogPackName("heresy"), label: "The Traitor Gods", type: "JournalEntry" },
  tables: { name: catalogPackName("tables"), label: "Tables", type: "RollTable" },
  bestiary: { name: catalogPackName("bestiary"), label: "Bestiary", type: "Actor" },
  scenes: { name: catalogPackName("scenes"), label: "Scenes", type: "Scene" },
  adventures: { name: catalogPackName("adventures"), label: "Adventures", type: "Adventure" },
  journals: { label: "Doomsong Core Rulebook", type: "JournalEntry" },
  lifepaths: { name: "doomsong-core-tables", label: "Life Path and Occult Vow Tables", type: "RollTable" }
};
const ADVENTURE_PACKS = {
  adventure: { name: ADVENTURE_JOURNALS, label: BOOKS.adventure.title, type: "JournalEntry" },
  "adventure-scenes": { name: ADVENTURE_SCENES, label: "Location Scenes", type: "Scene" },
  "adventure-tables": { name: "doomsong-lord-have-mercy-tables", label: "Adventure Roll Tables", type: "RollTable" },
  "adventure-actors": { name: "doomsong-lord-have-mercy-actors", label: "Important Characters and Denizens", type: "Actor" },
  "adventure-abilities": { name: "doomsong-lord-have-mercy-abilities", label: "Adventure Abilities", type: "Item" },
  "adventure-relics": { name: "doomsong-lord-have-mercy-relics", label: "Profane Relics and Warding Items", type: "Item" }
};
let organizingCorePacks;

async function openBook(key, page = 1) {
  if (!Object.hasOwn(BOOKS, key)) return;
  const definition = BOOKS[key];
  const book = source(key);
  if (!Number.isSafeInteger(page) || page < 1 || page > (book?.pageCount ?? Infinity)) return;
  if (!book?.path) throw new Error(`Upload ${definition.title} before opening its reader.`);
  const path = key === "adventure" ? await privateAdventureURL() : book.path;
  await openReader(path, page, {
    title: definition.title,
    showPlayers: key === "core" && game.user.isGM ? current => showBookPage(MODULE, key, current) : undefined
  });
}

function readBook(key, options) {
  return withPDF(options, async pdf => ({
    contents: await BOOKS[key].read(pdf),
    pageCount: pdf.numPages
  }));
}

async function uploadBook(key, file) {
  const definition = BOOKS[key];
  const book = await readBook(key, { data: new Uint8Array(await file.arrayBuffer()) });
  if (key === "adventure") {
    await savePrivateAdventure(file);
    await game.settings.set(MODULE, definition.setting, { ...book, path: LOCAL_ADVENTURE });
    return;
  }
  const picker = foundry.applications.apps.FilePicker;
  const directory = storage();
  try {
    await picker.createDirectory("data", directory);
  } catch {
    await picker.browse("data", directory);
  }
  const pdf = new File([file], definition.file, { type: "application/pdf" });
  const uploaded = await picker.upload("data", directory, pdf, { overwrite: true }, { notify: false });
  if (!uploaded?.path) {
    const size = (file.size / 1_000_000).toFixed(1);
    throw new Error(`Foundry could not upload the ${size} MB PDF. Check your host’s upload limit and file permissions, or select a PDF already on the server.`);
  }
  await game.settings.set(MODULE, definition.setting, { ...book, path: uploaded.path });
}

async function useServerBook(key, path) {
  const definition = BOOKS[key];
  const url = pdfURL(path);
  if (!/\.pdf$/i.test(url.pathname)) throw new Error("Select a PDF from Foundry’s data storage.");
  const book = await readBook(key, { url: url.href });
  await game.settings.set(MODULE, definition.setting, { ...book, path });
}

function sectionLinks(sections, path) {
  if (!sections.length) return "";
  return `<ul>${sections.map(({ title, page, sections }) =>
    `<li>${readerLink(path, page, title)}${sectionLinks(sections, path)}</li>`
  ).join("")}</ul>`;
}

function readerLink(path, page, label) {
  const href = path === LOCAL_ADVENTURE ? `#doomsong-adventure-page=${page}` : viewerURL(path, page);
  return `<a class="doomsong-reader-link" href="${escapeHTML(href)}" target="_blank" rel="noopener">${escapeHTML(label)}</a>`;
}

function bookReference(code, page, label) {
  const book = source(code === "core" || code === "ds" ? "core" : "adventure");
  return book?.path ? readerLink(book.path, page, label) : escapeHTML(label);
}

async function compendiumFolder(name, data = {}) {
  const existing = game.folders.find(folder => folder.type === "Compendium" && !folder.folder &&
    folder.name.toLowerCase() === name.toLowerCase());
  return existing ?? foundry.documents.Folder.create({ name, type: "Compendium", ...data });
}

async function placePack(pack, key) {
  const adventure = Object.hasOwn(ADVENTURE_PACKS, key);
  const reference = key === "journals" || key === "lifepaths";
  const folder = await compendiumFolder(
    adventure ? BOOKS.adventure.title : reference ? "Doomsong PDF References" : "Doomsong",
    { sorting: "m", color: "#3a0f0c" }
  );
  await pack.setFolder(folder);
  const order = Object.keys(adventure ? ADVENTURE_PACKS : CORE_PACKS).indexOf(key);
  const sort = (order + 1) * CONST.SORT_INTEGER_DENSITY;
  if (pack.sort !== sort) await pack.configure({ sort });
}

async function organizeExistingCorePacks() {
  for (const [key, { type, name = `doomsong-core-${key}` }] of Object.entries(CORE_PACKS)) {
    const pack = game.packs.get(`world.${name}`);
    if (pack?.documentName === type) await placePack(pack, key);
    if (!name.startsWith("doomsong-catalog-") || key === "tables") continue;
    const previous = game.packs.get(`world.doomsong-core-${key}`);
    if (previous?.documentName === type && previous.folder?.name === "Doomsong") {
      await previous.setFolder(await compendiumFolder("Doomsong Previous Imports"));
    }
  }
}

async function getPack(key) {
  await organizingCorePacks;
  const { name = `doomsong-core-${key}`, label, type } = ADVENTURE_PACKS[key] ?? CORE_PACKS[key];
  const catalog = name.startsWith("doomsong-catalog-");
  const playerAccess = catalog && !["Actor", "Scene", "Adventure"].includes(type);
  const pack = game.packs.get(`world.${name}`) ??
    await foundry.documents.collections.CompendiumCollection.createCompendium({
      name, label, type,
      ownership: { PLAYER: playerAccess ? "OBSERVER" : "NONE", ...(catalog ? { ASSISTANT: "OWNER" } : {}) }
    });
  if (pack.documentName !== type) throw new Error(`The ${label} compendium name is already in use.`);
  if (pack.locked) throw new Error(`Unlock the ${label} compendium before importing into it.`);
  await placePack(pack, key);
  if (catalog) await createCatalogFolders(pack, key);
  return pack;
}

async function createHeresyJournal(pdf, book) {
  const pack = await getPack("heresy");
  const index = await pack.getIndex();
  if (index.some(entry => entry.name === "The Traitor Gods")) return 0;
  const contents = await readHeresyPages(pdf);
  const pages = [];
  for (const [order, { title, page }] of contents.entries()) {
    const content = await readJournalSection(pdf, { start: page, end: page + 1 },
      (number, label) => readerLink(book.path, number, label));
    if (!content) throw new Error(`Could not extract ${title} on PDF page ${page}.`);
    pages.push({
      name: title, sort: (order + 1) * CONST.SORT_INTEGER_DENSITY, type: "text",
      text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: formatJournalHTML(content) }
    });
  }
  await pack.documentClass.create({ name: "The Traitor Gods", pages }, { pack: pack.collection });
  return 1;
}

async function createCoreScene(pdf) {
  const pack = await getPack("scenes");
  const index = await pack.getIndex();
  if (index.some(entry => entry.name === "Doomsong")) return 0;
  const save = await openSceneAssetStore(`${storage()}/core-scene`);
  const page = await pdf.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const width = 2560, height = 1440;
  const viewport = page.getViewport({ scale: width / (base.width * .36) });
  const crop = { width, height, x: viewport.width * .54, y: viewport.height * .2 };
  const asset = await save("welcome-cover", () => renderSceneImages(page, viewport, crop));
  const scene = gridlessScene({ ...asset, width, height }, "Doomsong");
  scene.levels[0].background.color = "#1e0e0b";
  await pack.documentClass.create({ ...scene, navName: "Welcome", environment: { cycle: false } }, { pack: pack.collection });
  return 1;
}

async function addChapterContents(journal, book, definition, chapter) {
  const pages = journal.pages.filter(page => Number.isInteger(page.getFlag(MODULE, "sourceText")))
    .sort((a, b) => a.getFlag(MODULE, "sourceText") - b.getFlag(MODULE, "sourceText"));
  if (!pages.length) return;
  const pdf = readerLink(book.path, chapter.page, `Open chapter in ${definition.title} PDF`);
  const list = pages.map(page => `<li>@UUID[${page.uuid}]{${escapeHTML(page.name)}}</li>`).join("");
  const content = `<h2>${escapeHTML(chapter.title)}</h2><ul>${list}</ul><p>${pdf}</p>`;
  const prior = journal.pages.find(page => page.getFlag(MODULE, "chapterContents"));
  if (!prior) {
    await journal.createEmbeddedDocuments("JournalEntryPage", [{
      name: "Chapter Contents", type: "text", sort: -CONST.SORT_INTEGER_DENSITY,
      text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content },
      flags: { [MODULE]: { chapterContents: content } }
    }]);
  } else if (prior.text.content === prior.getFlag(MODULE, "chapterContents") && prior.text.content !== content) {
    await prior.update({ "text.content": content, [`flags.${MODULE}.chapterContents`]: content });
  }
}

async function journalImportSections(pdf, chapter, end, imported, book, definition) {
  const groups = splitJournalSections(chapter, journalSections(chapter, end));
  const sections = [];
  for (const { original, parts } of groups) {
    const previous = imported.get(original.start);
    if (parts.length > 1 && previous && previous.getFlag(MODULE, "sourceEnd") !== parts[0].end) {
      const version = previous.getFlag(MODULE, "journalLayoutVersion");
      const read = async (legacy, layout, path = book.path) => formatJournalHTML(
        await readJournalSection(pdf, original, (page, label) => readerLink(path, page, label),
          definition.firstNumberedPage, legacy, layout), { grid: original.grid });
      const paths = book.path === LOCAL_ADVENTURE ? [book.path, `${storage()}/${definition.file}`] : [book.path];
      let unchanged = false;
      for (const path of paths) {
        unchanged = previous.text.content === await read(!version, version, path) ||
          (!version && previous.text.content === await read(false, 1, path));
        if (unchanged) break;
      }
      if (!unchanged) {
        sections.push({ ...original, preserveExisting: true });
        continue;
      }
      parts[0].splitExisting = true;
    }
    sections.push(...parts);
  }
  return sections;
}

async function createJournals(key, book, selected, pdf, status, artChapters, pdfjs) {
  const definition = BOOKS[key];
  const pack = await getPack(key === "core" ? "journals" : "adventure");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.chapter, entry._id]));
  let added = 0;
  let textPages = 0;
  let refreshed = 0;
  let preserved = 0;
  let illustrations = 0;
  let saveArt;
  for (const [index, chapter] of book.contents.entries()) {
    if (!selected.has(chapter.page)) continue;
    status.textContent = `Reading chapter text · ${chapter.title}`;
    let document = existing.has(chapter.page) ? await pack.getDocument(existing.get(chapter.page)) : undefined;
    const imported = new Map(document?.pages.map(page => [page.getFlag(MODULE, "sourceText"), page]));
    const sections = await journalImportSections(pdf, chapter, book.contents[index + 1]?.page ?? pdf.numPages + 1,
      imported, book, definition);
    const pages = [];
    const reorder = sections.some(part => part.splitExisting);
    for (const section of sections) {
      const previous = imported.get(section.start);
      const read = (legacy, version) => readJournalSection(pdf, section,
        (number, label) => readerLink(book.path, number, label), definition.firstNumberedPage, legacy, version);
      let html = previous?.text.content ?? "";
      let refresh = !previous || section.splitExisting;
      const version = previous?.getFlag(MODULE, "journalLayoutVersion");
      if (previous && !refresh && !section.preserveExisting && version !== JOURNAL_TEXT_VERSION) {
        const original = await read(!version, version);
        refresh = html === formatJournalHTML(original, { grid: section.grid });
        if (!version && !refresh) refresh = html === formatJournalHTML(await read(false, 1), { grid: section.grid });
      }
      if (previous && !refresh && (section.preserveExisting || version !== JOURNAL_TEXT_VERSION)) preserved++;
      if (refresh) {
        const content = await read(false);
        if (content) {
          html = formatJournalHTML(content, { grid: section.grid });
          if (previous) refreshed++;
        }
      }
      if (artChapters.has(chapter.page)) {
        saveArt ??= await openWebPStore(`${storage()}/${key}-journal-art`);
        const images = new Map();
        for (let number = section.start; number < section.end; number++) {
          status.textContent = `Reading illustrations · ${chapter.title} · PDF page ${number}`;
          const paths = await saveJournalIllustrations(pdf, number, pdfjs, saveArt, key);
          if (!paths.length) continue;
          const label = number < definition.firstNumberedPage ? `PDF page ${number}` : `Page ${number - 2}`;
          images.set(label, paths);
        }
        if (images.size) {
          const enriched = insertJournalIllustrations(html, images, label => {
            const number = Number(label.match(/\d+$/)[0]) + (label.startsWith("PDF") ? 0 : 2);
            return readerLink(book.path, number, label);
          });
          html = enriched.content;
          illustrations += enriched.added;
        }
      }
      if (!html) continue;
      const sort = (section.start - chapter.page + 1) * CONST.SORT_INTEGER_DENSITY;
      if (previous) {
        if (html !== previous.text.content || refresh || (reorder && previous.sort !== sort)) {
          await previous.update({ "text.content": html,
            ...(reorder ? { sort } : {}),
            ...(refresh ? { [`flags.${MODULE}.journalLayoutVersion`]: JOURNAL_TEXT_VERSION,
              [`flags.${MODULE}.sourceEnd`]: section.end } : {}) });
        }
        continue;
      }
      pages.push({
        name: section.name,
        sort,
        type: "text",
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: html },
        flags: { [MODULE]: {
          journalLayoutVersion: JOURNAL_TEXT_VERSION,
          sourceText: section.start,
          sourceEnd: section.end,
          ...(section.grid ? { plaguescapeLocation: { grid: section.grid, name: section.name } } : {})
        } }
      });
    }
    if (document) {
      if (pages.length) await document.createEmbeddedDocuments("JournalEntryPage", pages);
    } else {
      document = await pack.documentClass.create({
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
    }
    await addChapterContents(document, book, definition, chapter);
    textPages += pages.length;
  }
  return { added, textPages, refreshed, preserved, illustrations };
}

async function addLocationReferences(journal, links) {
  for (const page of journal.pages) {
    const start = page.getFlag(MODULE, "sourceText");
    if (!page.getFlag(MODULE, "plaguescapeLocation") || !Number.isInteger(start)) continue;
    const local = links.filter(link => (link.kind === "scene" && link.page === start) ||
      link.id === `encounter-${start + 1}` || link.id === `visitors-${start + 1}`);
    const previous = page.getFlag(MODULE, "locationReferences");
    if (!local.length && !previous) continue;
    const list = local.map(link => `<li>@UUID[${link.uuid}]{${escapeHTML(link.name)}}</li>`).join("");
    const block = list ? `<aside class="doomsong-location-links"><h4>At this location</h4><ul>${list}</ul></aside>` : "";
    const current = page.text.content;
    if (previous && !current.includes(previous)) continue;
    if (block === previous) continue;
    const grid = /<p[^>]*class="[^"]*doomsong-grid-reference[^"]*"[^>]*>[^<]*<\/p>/i;
    const content = previous ? current.replace(previous, () => block) :
      grid.test(current) ? current.replace(grid, match => match + block) : block + current;
    await page.update({ "text.content": content, [`flags.${MODULE}.locationReferences`]: block });
  }
}

async function addJournalReferences(pack, book, links) {
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] });
  for (const entry of entries.values()) {
    const chapter = entry.flags?.[MODULE]?.chapter;
    const chapterIndex = book.contents.findIndex(section => section.page === chapter);
    if (chapterIndex < 0) continue;
    const end = book.contents[chapterIndex + 1]?.page ?? Infinity;
    const relevant = links.filter(link => (link.chapter ?? link.page) >= chapter && (link.chapter ?? link.page) < end);
    const journal = await pack.getDocument(entry._id);
    if (journal.getFlag(MODULE, "book") === "adventure") await addLocationReferences(journal, relevant);
    if (!relevant.length) continue;
    const name = relevant.some(link => link.kind === "scene") ? "Roll Tables and Scenes" : "Roll Tables";
    const list = relevant.sort((a, b) => a.page - b.page)
      .map(link => `<li>@UUID[${link.uuid}]{${escapeHTML(link.name)}}</li>`).join("");
    const omen = relevant.some(link => link.id === "omen-0")
      ? '<p><a href="#doomsong-dark-omens">Roll Dark Omens</a></p>' : "";
    const content = `${omen}<ul>${list}</ul>`;
    const prior = journal.pages.find(page => page.getFlag(MODULE, "bookReferences"));
    if (!prior) {
      await journal.createEmbeddedDocuments("JournalEntryPage", [{
        name, type: "text", sort: Math.floor(CONST.SORT_INTEGER_DENSITY / 2),
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content },
        flags: { [MODULE]: { bookReferences: content } }
      }]);
    } else if (prior.text.content === prior.getFlag(MODULE, "bookReferences") && prior.text.content !== content) {
      await prior.update({ name, "text.content": content, [`flags.${MODULE}.bookReferences`]: content });
    }
  }
}

async function createCheckReferences(pdf, book) {
  const pack = await getPack("journals");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.checkReferences`] });
  const existing = entries.find(entry => entry.flags?.[MODULE]?.checkReferences);
  const journal = existing ? await pack.getDocument(existing._id) : null;
  const pages = [];
  for (const [name, start, end] of [
    ["Special Checks and Damage", 98, 106], ["Example Effects", 294, 298], ["Phlegethary Firebomb Effects", 146, 147]
  ]) {
    const previous = journal?.pages.find(page => page.name === name);
    if (previous && (start === 146 || previous.getFlag(MODULE, "journalLayoutVersion") === JOURNAL_TEXT_VERSION)) continue;
    if (previous) {
      const old = await readJournalSection(pdf, { start, end }, (page, label) => readerLink(book.path, page, label), 6, false, 1);
      if (previous.text.content !== formatJournalHTML(old)) continue;
    }
    let content;
    if (start === 146) {
      const runs = await readBookRuns(pdf, start);
      const rows = [["Skull", 201, 213], ["Under", 169, 195], ["Equal", 142, 168],
        ["Over", 102, 139], ["Crest", 78, 99]].map(([result, low, high]) => {
        const text = positionedLines(runs.filter(run => run.x >= 160 && run.x <= 435 &&
          run.y >= low && run.y <= high && run.height < 8)).map(line => line.text).join(" ");
        return `<tr><th scope="row">${result}</th><td>${escapeHTML(text)}</td></tr>`;
      }).join("");
      content = `<p>${readerLink(book.path, start, "Read the printed firebomb chart")}</p>` +
        `<table><thead><tr><th>Check result</th><th>Effect</th></tr></thead><tbody>${rows}</tbody></table>`;
    } else {
      content = await readJournalSection(pdf, { start, end }, (page, label) => readerLink(book.path, page, label));
    }
    const html = formatJournalHTML(content);
    if (previous) {
      await previous.update({ "text.content": html, [`flags.${MODULE}.journalLayoutVersion`]: JOURNAL_TEXT_VERSION });
    } else {
      pages.push({ name, type: "text", text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: html },
        flags: { [MODULE]: { journalLayoutVersion: JOURNAL_TEXT_VERSION } } });
    }
  }
  if (journal) {
    if (pages.length) await journal.createEmbeddedDocuments("JournalEntryPage", pages);
    return 0;
  }
  await pack.documentClass.create({ name: "Doomsong Check and Damage Reference", pages,
    flags: { [MODULE]: { checkReferences: true } } }, { pack: pack.collection });
  return 1;
}

async function createAdventureQuest(pdf, book) {
  const pack = await getPack("adventure");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.questTracker`] });
  if (entries.some(entry => entry.flags?.[MODULE]?.questTracker)) return 0;
  const stages = await readAdventureQuest(pdf);
  const pages = [];
  for (const [key, name] of [
    ["I", "Aid the Settlements"], ["II", "Slay the Misenmeists"], ["III", "Cleanse the Plague Totems"]
  ]) {
    const tasks = stages.get(key);
    if (!tasks?.length) continue;
    const rows = tasks.sort((a, b) => a.step.localeCompare(b.step)).map(task => {
      const text = escapeHTML(task.text).replace(/\blh:\s*(\d+)\b/gi,
        (label, number) => readerLink(book.path, Number(number) + 2, label));
      return `<tr><td><strong>${key}.${task.step} · ${escapeHTML(task.name)}</strong><p>${text}</p></td><td>Open</td><td></td></tr>`;
    }).join("");
    const source = readerLink(book.path, tasks[0].number, "Quest source");
    const shrineRules = key === "III" ? ` · ${readerLink(book.path, 230, "Totem locations and cleansing")}` : "";
    pages.push({ name, type: "text", text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
      content: `<p>${source}${shrineRules}</p><table><thead><tr><th>Objective</th><th>Status</th><th>GM notes</th></tr></thead><tbody>${rows}</tbody></table>` } });
  }
  if (!pages.length) throw new Error("Could not read the adventure quest objectives.");
  await pack.documentClass.create({ name: "Quest and Totem Tracker", pages,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE]: { questTracker: true } } }, { pack: pack.collection });
  return 1;
}

async function linkFirebombReference() {
  const journals = game.packs.get("world.doomsong-core-journals");
  const abilities = game.packs.get(`world.${CORE_PACKS.abilities.name}`);
  if (!journals || !abilities || abilities.locked) return;
  const index = await journals.getIndex({ fields: [`flags.${MODULE}.checkReferences`] });
  const entry = index.find(row => row.flags?.[MODULE]?.checkReferences);
  if (!entry) return;
  const journal = await journals.getDocument(entry._id);
  const reference = journal.pages.find(page => page.name === "Phlegethary Firebomb Effects");
  const ability = (await abilities.getIndex()).find(row => row.name === "Phlegethary");
  if (!reference || !ability) return;
  const item = await abilities.getDocument(ability._id);
  const notes = item.system.description ?? "";
  if (notes.includes(reference.uuid)) return;
  await item.update({ "system.description": `${notes}<p>@UUID[${reference.uuid}]{Firebomb effect lookup}</p>` });
}

let rollingOmen = false;

async function rollDarkOmens() {
  if (!game.user.isGM || rollingOmen) return;
  rollingOmen = true;
  try {
    const pack = game.packs.get(`world.${ADVENTURE_PACKS["adventure-tables"].name}`);
    if (!pack) throw new Error("Import the Adventure Roll Tables first.");
    const entries = await pack.getIndex({ fields: [`flags.${MODULE}.pdfTable`] });
    const history = new Set(game.settings.get(MODULE, "darkOmensHistory").drawn);
    for (const key of ["omen-0", "omen-1", "omen-2", "omen-finale"]) {
      const entry = entries.find(row => row.flags?.[MODULE]?.pdfTable === key);
      if (!entry) throw new Error("Reimport the Adventure Roll Tables to recover the Dark Omens tables.");
      const table = await pack.getDocument(entry._id);
      const roll = await new foundry.dice.Roll(table.formula).evaluate();
      const mark = `${key}:${roll.total}`;
      if (history.has(mark)) continue;
      const result = table.results.find(row => row.range[0] <= roll.total && row.range[1] >= roll.total);
      if (!result) throw new Error("The Dark Omens table is missing a result.");
      await table.draw({ roll, results: [result], messageMode: "gm" });
      if (key !== "omen-finale") {
        history.add(mark);
        await game.settings.set(MODULE, "darkOmensHistory", { drawn: [...history] });
      }
      break;
    }
  } finally {
    rollingOmen = false;
  }
}

async function createMonsters(book, creatures, artwork, key = "bestiary", baseCreatures = []) {
  const pack = await getPack(key);
  const core = key === "bestiary";
  const entries = await pack.getIndex({ fields: ["img", `flags.${MODULE}.creature`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.creature, entry]));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const byName = new Map([...baseCreatures, ...creatures].map(creature => [creature.name.toLowerCase(), creature]));
  const actors = [];
  const actorUpdates = [];
  let updatedActions = 0;
  let updatedDescriptions = 0;
  for (const creature of creatures) {
    if (core && creature.name === "Husk") continue;
    const { page, folder, stats: [toughness, footing] } = creature;
    const name = core ? coreBestiaryName(creature.name) : creature.name;
    const description = creature.description?.length
      ? `<h3>Book Description</h3>${creature.description.map(text => `<p>${escapeHTML(text)}</p>`).join("")}` +
        `<p>${readerLink(book.path, creature.descriptionPage, `Description source, p. ${creature.descriptionPage - 2}`)}</p>`
      : "";
    const id = `${page}:${creature.name}`;
    const entry = existing.get(id) ?? (core ? entries.find(row => !row.flags?.[MODULE]?.creature &&
      row.name.toLowerCase() === name.toLowerCase()) : undefined);
    const defaultImage = !entry?.img || entry.img === pack.documentClass.DEFAULT_ICON;
    const img = artwork && defaultImage ? await artwork(creature) : undefined;
    const base = byName.get(creature.inherits?.toLowerCase());
    const moves = npcActions([...(base?.moves ?? []), ...creature.moves]);
    if (entry) {
      const changes = {};
      if (img) changes.img = img;
      if (description || (!core && moves.length)) {
        const actor = await pack.getDocument(entry._id);
        const previous = actor.getFlag(MODULE, "bookDescription");
        const notes = actor.system.description ?? "";
        const canRefresh = typeof previous?.html === "string" && previous.html && notes.includes(previous.html);
        if (description && ((!previous && !notes.includes("<h3>Book Description</h3>")) ||
            (canRefresh && previous.html !== description))) {
          changes["system.description"] = canRefresh ? notes.replace(previous.html, () => description) : notes + description;
          changes[`flags.${MODULE}.bookDescription`] = { version: 2, html: description };
          updatedDescriptions++;
        }
        if (!core && moves.length && !actor.system.moves?.length) {
          changes["system.moves"] = moves;
          updatedActions++;
        }
      }
      if (Object.keys(changes).length) actorUpdates.push({ _id: entry._id, ...changes });
      continue;
    }
    if (!folders.has(folder)) {
      const document = await foundry.documents.Folder.create({ name: folder, type: "Actor" }, { pack: pack.collection });
      folders.set(folder, document.id);
    }
    const abilities = new Map([...(base?.abilities ?? []), ...creature.abilities].map(ability => [ability.name, ability.text]));
    const mechanics = [...abilities.values()].join(" ");
    const dice = mechanics.match(/gains? (two|three) (?:action )?dice at the start/i)?.[1];
    const traits = npcTraits(creature.traits);
    const motives = [[ "Wants", creature.wants ], [ "Hates", creature.hates ]].filter(([, value]) => value)
      .map(([label, value]) => `<p><strong>${label}</strong> ${escapeHTML(value)}</p>`).join("");
    const notes = creature.note ? `<p>${escapeHTML(creature.note)}</p>` : "";
    const related = creature.relatedPage ? `<p>${readerLink(book.path, creature.relatedPage, "Shared action chart")}</p>` : "";
    actors.push({
      name, type: "npc", folder: folders.get(folder),
      ...(img ? { img } : {}),
      flags: { [MODULE]: { creature: id, ...(description ? { bookDescription: { version: 2, html: description } } : {}) } },
      system: {
        toughness: { value: toughness, max: toughness },
        footing: { value: footing, max: footing },
        moves, traits,
        abilities: Array.from(abilities, ([name, text]) => ({name, text: `<p>${escapeHTML(text)}</p>`})),
        large: /\blarge\b/i.test(creature.vibes ?? ""),
        major: Boolean(dice),
        extraDice: dice === "three" ? [{ count: 1 }] : [],
        description,
        notes: `${motives}${notes}<p>${readerLink(book.path, page, `${BOOKS[core ? "core" : "adventure"].title}, p. ${page - 2}`)}</p>${related}`
      }
    });
  }
  const operation = { pack: pack.collection };
  if (actorUpdates.length) await pack.documentClass.updateDocuments(actorUpdates, operation);
  const added = actors.length ? (await pack.documentClass.createDocuments(actors, operation)).length : 0;
  return { added, illustrated: actorUpdates.filter(update => update.img).length, updatedActions, updatedDescriptions };
}

async function createItems(book, key, items, artwork) {
  const pack = await getPack(key);
  const entries = await pack.getIndex({ fields: ["img", "type", `flags.${MODULE}.item`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.item, entry]));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const documents = [];
  const imageUpdates = [];
  for (const item of items) {
    const id = `${item.page}:${item.type}:${item.name}`;
    const entry = existing.get(id) ?? (!ADVENTURE_PACKS[key] ? entries.find(row => !row.flags?.[MODULE]?.item &&
      row.name.toLowerCase() === item.name.toLowerCase()) : undefined);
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
    documents.push({
      name: item.name,
      ...itemData(item, readerLink(book.path, item.page, `${BOOKS[ADVENTURE_PACKS[key] ? "adventure" : "core"].title}, p. ${item.page - 2}`)),
      ...(img ? { img } : {}),
      folder: folders.get(item.folder) ?? null,
      flags: { [MODULE]: { item: id } }
    });
  }
  const operation = { pack: pack.collection };
  if (imageUpdates.length) await pack.documentClass.updateDocuments(imageUpdates, operation);
  const added = documents.length ? (await pack.documentClass.createDocuments(documents, operation)).length : 0;
  return { added, illustrated: imageUpdates.length };
}

let importing = false;
let importerWindow;


function importCheckbox(name, label, { value, checked = true, disabled = false } = {}) {
  return `<label class="doomsong-import-option">
    <input type="checkbox" name="${name}" ${value === undefined ? "" : `value="${value}"`}
      ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}>
    <span>${escapeHTML(label)}</span>
  </label>`;
}

function importerContent(adventureAvailable) {
  const content = document.createElement("div");
  const choices = Object.entries(BOOKS).map(([key, { title }]) => `
    <button type="button" data-select-book="${key}" aria-pressed="false">
      <i class="fa-solid ${key === "core" ? "fa-book" : "fa-map"}" aria-hidden="true"></i>
      <span>${title}</span>
    </button>`);
  const panels = Object.entries(BOOKS).map(([key, book]) => {
    const adventure = key === "adventure";
    const saved = source(key);
    const ready = Boolean(adventure ? saved?.path === LOCAL_ADVENTURE && adventureAvailable : saved?.path);
    const fileField = `<input type="file" id="doomsong-import-${key}" name="pdf" accept=".pdf,application/pdf"
      aria-label="${book.title} PDF">`;
    if (!ready) return `<section data-import-book="${key}" hidden>
      <div class="doomsong-import-source">
        <span class="doomsong-import-source-icon" aria-hidden="true"><i class="fa-solid fa-file-pdf"></i></span>
        <div>
          <h2><label for="doomsong-import-${key}">Choose your PDF</label></h2>
          <p class="doomsong-import-hint">${adventure
            ? "The adventure PDF stays private in this browser."
            : "The core PDF is stored in your world. Anyone with its Foundry file link can open it."}</p>
          ${fileField}
        </div>
      </div>
      ${adventure ? "" : `<details class="doomsong-import-disclosure">
        <summary>Use a PDF already on the server</summary>
        <div class="doomsong-import-server">
          <input id="doomsong-server-${key}" name="serverPDF" type="text" aria-label="Foundry data path" placeholder="Foundry data path">
          <button type="button" class="ds-btn" data-browse-pdf>Browse files</button>
        </div>
      </details>`}
    </section>`;

    const chapters = saved.contents.map(chapter => importCheckbox("chapter", chapter.title, { value: chapter.page })).join("");
    const canPin = adventure && hasPlaguescapeMap(MODULE);
    const packs = adventure ? [
      importCheckbox("locationScenes", "Location scenes"),
      importCheckbox("locationPins", "GM map pins", { checked: canPin, disabled: !canPin }),
      importCheckbox("tables", "Adventure roll tables"),
      importCheckbox("questTracker", "Quest and totem tracker"),
      importCheckbox("adventureActors", "Important characters and denizens"),
      importCheckbox("adventureAbilities", "Adventure abilities"),
      importCheckbox("adventureRelics", "Profane relics and warding items")
    ] : [
      ...Object.entries(ITEM_PACKS).map(([pack, label]) => importCheckbox("itemPack", label, { value: pack })),
      importCheckbox("bestiary", "Bestiary"),
      importCheckbox("traits", "Traits"),
      importCheckbox("conditions", "Conditions & Injuries"),
      importCheckbox("heresy", "The Traitor Gods"),
      importCheckbox("tables", "Tables"),
      importCheckbox("coreScene", "Scenes and Adventures"),
      importCheckbox("lifepaths", "Life Path and occult vow tables"),
      importCheckbox("checks", "Check and damage reference")
    ];
    return `<section data-import-book="${key}" hidden>
      <div class="doomsong-import-source is-ready">
        <span class="doomsong-import-source-icon" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
        <div>
          <h2>Ready to import</h2>
          <p class="doomsong-import-hint">Import your selected content into ${adventure ? "the adventure compendiums" : "the Doomsong compendiums"}.</p>
        </div>
      </div>
      <details class="doomsong-import-disclosure">
        <summary>Choose content <span class="doomsong-import-count" data-chapter-count></span></summary>
        <fieldset class="doomsong-chapters">
          <legend>Chapter journals</legend>
          <button type="button" class="ds-btn small" data-toggle-chapters>Clear chapters</button>
          <div class="doomsong-import-options">${chapters}</div>
        </fieldset>
        <fieldset class="doomsong-chapters">
          <legend>${adventure ? "Adventure content" : "Compendiums"}</legend>
          <div class="doomsong-import-options">${packs.join("")}</div>
          ${adventure && !canPin ? '<p class="doomsong-import-hint">Create the GM Plaguescape overview to enable map pins.</p>' : ""}
        </fieldset>
        <fieldset class="doomsong-chapters">
          <legend>Artwork</legend>
          ${importCheckbox("journalArtwork", "Major illustrations in chapter journals", { checked: false })}
          ${adventure ? "" : importCheckbox("artwork", "PDF artwork for items and creatures")}
        </fieldset>
      </details>
      ${adventure ? `<details class="doomsong-import-disclosure">
        <summary>Replace adventure PDF</summary>
        ${fileField}
      </details>` : ""}
    </section>`;
  });
  content.innerHTML = `<header class="doomsong-import-heading">
      <h1 class="blackletter">Import a Book</h1>
      <p>Choose a book to open or import into Foundry.</p>
    </header>
    <div class="doomsong-import-books" role="group" aria-label="Book">${choices.join("")}</div>
    <p class="doomsong-import-status" role="status"></p>
    ${panels.join("")}`;
  return content;
}

function selectedImport(panel) {
  const checked = name => Boolean(panel.querySelector(`[name="${name}"]`)?.checked);
  return {
    chapters: Array.from(panel.querySelectorAll('[name="chapter"]:checked'), input => Number(input.value)),
    itemPacks: Array.from(panel.querySelectorAll('[name="itemPack"]:checked'), input => input.value),
    bestiary: checked("bestiary"),
    includeArtwork: checked("artwork"),
    locationScenes: checked("locationScenes"),
    locationPins: checked("locationPins"),
    journalArtwork: checked("journalArtwork"),
    tables: checked("tables"),
    traits: checked("traits"),
    conditions: checked("conditions"),
    heresy: checked("heresy"),
    coreScene: checked("coreScene"),
    lifepaths: checked("lifepaths"),
    checks: checked("checks"),
    questTracker: checked("questTracker"),
    adventureActors: checked("adventureActors"),
    adventureItems: [
      ["adventureAbilities", "adventure-abilities", readAdventureAbilities],
      ["adventureRelics", "adventure-relics", readRelics]
    ].filter(([name]) => checked(name))
  };
}

async function reviewImport(key, book, selection) {
  const core = key === "core";
  const journals = core ? "journals" : "adventure";
  const chapters = new Set(selection.chapters);
  const warnings = [];
  if (selection.locationPins) {
    if (!hasPlaguescapeMap(MODULE)) warnings.push("GM map pins need the Plaguescape overview map.");
    try {
      for (const location of adventureLocations(book.contents).values()) chapters.add(location.chapter);
    } catch (error) {
      warnings.push(`Adventure map references · ${error.message}`);
    }
  }
  if (selection.adventureActors && !source("core")?.path) {
    warnings.push("Import the core PDF to resolve shared action blocks on adventure actors.");
  }
  const targets = new Set([
    (chapters.size || selection.checks || selection.questTracker) && journals,
    selection.tables && (core ? "tables" : "adventure-tables"),
    selection.traits && "traits",
    selection.conditions && "conditions",
    selection.heresy && "heresy",
    selection.coreScene && "scenes",
    selection.coreScene && "adventures",
    selection.lifepaths && "lifepaths",
    selection.bestiary && "bestiary",
    selection.locationScenes && "adventure-scenes",
    selection.adventureActors && "adventure-actors",
    ...selection.itemPacks,
    ...selection.adventureItems.map(([, pack]) => pack)
  ].filter(Boolean));
  const rows = [];
  for (const target of targets) {
    const definition = ADVENTURE_PACKS[target] ?? CORE_PACKS[target];
    const name = definition.name ?? `doomsong-core-${target}`;
    const pack = game.packs.get(`world.${name}`);
    const blocked = pack && (pack.locked || pack.documentName !== definition.type);
    const action = blocked ? (pack.locked ? "Blocked by a locked pack" : "Blocked by a pack of a different type")
      : pack ? "Add missing entries and refresh supported fields" : "Create compendium";
    rows.push(`<li><strong>${escapeHTML(definition.label)}</strong> · ${action}</li>`);
    if (target === journals && chapters.size && !blocked) {
      const index = pack ? await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] }) : [];
      const existing = new Set([...index.values()].map(entry => entry.flags?.[MODULE]?.chapter));
      const create = [...chapters].filter(chapter => !existing.has(chapter)).length;
      rows.push(`<li>Chapter journals · ${create} new, ${chapters.size - create} to check for updates</li>`);
    }
  }
  if (selection.locationPins) rows.push("<li>GM map pins · add missing pins to the Plaguescape overview</li>");
  if (selection.journalArtwork && chapters.size) rows.push("<li>Journal illustrations · add missing images in selected chapters</li>");
  if (selection.includeArtwork && (selection.bestiary || selection.itemPacks.length)) {
    rows.push("<li>Item and creature artwork · fill missing default art where available</li>");
  }
  return foundry.applications.api.DialogV2.confirm({
    classes: ["doomsong", "doomsong-import-review"],
    window: { title: `Review ${BOOKS[key].title} import` },
    content: `<ul>${rows.join("")}</ul>` +
      (warnings.length ? `<ul>${warnings.map(warning => `<li>${escapeHTML(warning)}</li>`).join("")}</ul>` : "") +
      "<p>The importer checks existing pages for edits during import and preserves customized text. Results report each phase separately.</p>",
    yes: { label: "Import selected content" },
    no: { label: "Back to selections" },
    rejectClose: false
  });
}

async function importSelected(app, retry = null) {
  if (importing) return;
  const key = retry?.key ?? app.selectedBook;
  const book = source(key);
  const needsPDF = !app.isBookReady(key);
  const status = app.element.querySelector(".doomsong-import-status");
  const panel = app.element.querySelector(`[data-import-book="${key}"]`);
  const file = retry ? undefined : panel.querySelector('[name="pdf"]')?.files[0];
  const serverPath = retry ? undefined : panel.querySelector('[name="serverPDF"]')?.value.trim();
  const selection = retry?.selection ?? selectedImport(panel);
  const { chapters, itemPacks, bestiary, includeArtwork, locationScenes, locationPins, journalArtwork,
    tables, traits, conditions, heresy, coreScene, lifepaths, checks, questTracker, adventureActors, adventureItems } = selection;
  const selected = new Set(chapters);
  const artChapters = journalArtwork ? new Set(chapters) : new Set();
  if (needsPDF && !file && !serverPath) {
    status.textContent = `Select the ${BOOKS[key].title} PDF.`;
    return;
  }
  if (!needsPDF && !file && !selected.size && !itemPacks.length && !bestiary && !locationScenes && !locationPins &&
      !tables && !traits && !conditions && !heresy && !coreScene && !lifepaths && !checks && !questTracker && !adventureActors && !adventureItems.length) {
    status.textContent = "Select at least one chapter or compendium.";
    return;
  }
  importing = true;
  app.updateControls();
  try {
    if (needsPDF || (key === "adventure" && file)) {
      if (serverPath) {
        status.textContent = "Reading the PDF from the server…";
        await useServerBook(key, serverPath);
      } else {
        status.textContent = key === "adventure" ? "Reading the private adventure PDF…" : "Reading the PDF and uploading it…";
        await uploadBook(key, file);
        if (key === "adventure") app.adventureAvailable = true;
      }
      if (app.importRetry?.key === key) app.importRetry = null;
      if (app.importReport?.key === key) app.importReport = null;
      app.refreshContent();
      return;
    }

    if (!retry && !await reviewImport(key, book, selection)) return;
    app.importRetry = null;
    const counts = [];
    const results = [];
    const failures = new Set();
    const runPhase = async (label, work) => {
      if (retry?.phases && !retry.phases.has(label) && label !== "Adventure map references") return;
      const start = counts.length;
      try {
        await work();
        if (label !== "Adventure map references") results.push(`${label} · ${counts.slice(start).join(", ") || "Complete"}`);
      } catch (error) {
        console.error(MODULE, label, error);
        failures.add(label);
        results.push(`${label} · Failed · ${error.message}`);
      }
    };
    const url = key === "adventure" ? await privateAdventureURL() : pdfURL(book.path).href;
    await withPDF({ url, ...(adventureActors ? {
      isOffscreenCanvasSupported: false, isImageDecoderSupported: false
    } : {}) }, async (pdf, pdfjs) => {
      const progress = message => { status.textContent = message; };
      let locations;
      let sceneLocations = new Map();
      const needsLocations = key === "adventure" && (locationScenes || locationPins || tables) &&
        (!retry?.phases || ["Location scenes", "GM map pins", "Roll tables", "Adventure map references"]
          .some(phase => retry.phases.has(phase)) || (locationPins && retry.phases.has("Chapter journals")));
      if (needsLocations) await runPhase("Adventure map references", async () => {
        const mapped = adventureLocations(book.contents);
        sceneLocations = new Map([...mapped, ...supplementalLocations(book.contents).map(location => [location.page, location])]);
        locations = mapped;
      });
      const links = [];
      let importedTables;
      if (locationPins && locations) for (const location of locations.values()) selected.add(location.chapter);
      if (selected.size) await runPhase("Chapter journals", async () => {
        const { added, textPages, refreshed, preserved, illustrations } = await createJournals(key, book, selected, pdf, status, artChapters, pdfjs);
        counts.push(`${added} new journals, ${textPages} new text pages`);
        if (refreshed) counts.push(`${refreshed} text pages refreshed`);
        if (preserved) counts.push(`${preserved} customized or illustrated pages preserved`);
        if (journalArtwork) counts.push(`${illustrations} inline journal illustrations`);
      });
      if (locationScenes) await runPhase("Location scenes", async () => {
        if (!locations) throw new Error("Adventure map references are unavailable.");
        const pack = await getPack("adventure-scenes");
        const count = await createAdventureScenes(pdf, sceneLocations, pack, MODULE, `${storage()}/adventure-maps`, progress);
        counts.push(`${count} location scenes`);
      });
      if (tables) await runPhase("Roll tables", async () => {
        if (key === "adventure" && !locations) throw new Error("Adventure map references are unavailable.");
        const pack = await getPack(key === "core" ? "tables" : "adventure-tables");
        const parsed = key === "core" ? await readReferenceTables(pdf)
          : await readAdventureTables(pdf, sceneLocations, progress);
        importedTables = await createBookTables(pack, parsed, MODULE, key, bookReference, progress, { pageCount: pdf.numPages });
        counts.push(`${importedTables.added} roll tables`);

      });
      if (lifepaths) await runPhase("Life Path and occult vow tables", async () => {
        const parsed = await readCoreTables(pdf, progress);
        const imported = await createBookTables(await getPack("lifepaths"), parsed, MODULE, key, bookReference,
          progress, { pageCount: pdf.numPages });
        counts.push(`${imported.added} roll tables`);
        await ensureCharacterMacro();
      });
      if (traits) await runPhase(CORE_PACKS.traits.label, async () => {
        const { added } = await createItems(book, "traits", await readTraits(pdf));
        counts.push(`${added} traits`);
      });
      if (conditions) await runPhase(CORE_PACKS.conditions.label, async () => {
        const { added } = await createItems(book, "conditions", await readConditions(pdf));
        counts.push(`${added} conditions and injuries`);
      });
      if (heresy) await runPhase(CORE_PACKS.heresy.label, async () => {
        counts.push(`${await createHeresyJournal(pdf, book)} journals`);
      });
      if (coreScene) await runPhase("Scenes and Adventures", async () => {
        counts.push(`${await createCoreScene(pdf)} scenes`);
        await getPack("adventures");
      });
      if (checks) await runPhase("Check reference", async () => {
        counts.push(`${await createCheckReferences(pdf, book)} check reference journals`);
      });
      if (questTracker) await runPhase("Quest tracker", async () => {
        counts.push(`${await createAdventureQuest(pdf, book)} quest tracker journals`);
      });
      if (adventureActors) await runPhase("Adventure actors", async () => {
        progress("Reading adventure stat blocks…");
        const coreBook = source("core");
        const base = coreBook?.path ? await withPDF({ url: pdfURL(coreBook.path).href }, readBestiary) : [];
        const creatures = await readCreatureMotives(pdf, ADVENTURE_MOTIVES, await readAdventureActors(pdf, pdfjs));
        const { added, updatedActions, updatedDescriptions } = await createMonsters(book, creatures, undefined,
          "adventure-actors", base);
        counts.push(`${added} adventure actors, ${updatedActions} existing actors given actions`);
        if (updatedDescriptions) counts.push(`${updatedDescriptions} adventure actor descriptions added`);
      });
      for (const [, packKey, read] of adventureItems) {
        const label = ADVENTURE_PACKS[packKey].label;
        await runPhase(label, async () => {
          progress(`Reading ${label}…`);
          const { added } = await createItems(book, packKey, await read(pdf));
          counts.push(`${added} new in ${label}`);
        });
      }
      const journalPack = game.packs.get(`world.${key === "core" ? "doomsong-core-journals" : ADVENTURE_JOURNALS}`);
      if (journalPack && (selected.size || tables || lifepaths || locationScenes)) await runPhase("Journal links", async () => {
        if (journalPack.locked) throw new Error("Unlock the journal compendium before refreshing links.");
        if (importedTables) links.push(...importedTables.links);
        const tablePacks = key === "core" ? [CORE_PACKS.tables.name, CORE_PACKS.lifepaths.name]
          : [ADVENTURE_PACKS["adventure-tables"].name];
        for (const name of tablePacks) {
          if (importedTables && name !== CORE_PACKS.lifepaths.name) continue;
          const tablePack = game.packs.get(`world.${name}`);
          if (!tablePack) continue;
          const existing = await tablePack.getIndex({ fields: [`flags.${MODULE}.pdfTable`, `flags.${MODULE}.sourcePage`] });
          for (const entry of existing.values()) {
            const flags = entry.flags?.[MODULE];
            if (flags?.pdfTable) links.push({
              id: flags.pdfTable, page: flags.sourcePage, name: entry.name, uuid: tablePack.getUuid(entry._id)
            });
          }
        }
        const scenePack = key === "adventure" && game.packs.get(`world.${ADVENTURE_SCENES}`);
        if (scenePack) {
          const existing = await scenePack.getIndex({ fields: [`flags.${MODULE}.adventureScene`] });
          for (const entry of existing.values()) {
            const page = entry.flags?.[MODULE]?.adventureScene;
            if (page) links.push({ page, name: entry.name, uuid: scenePack.getUuid(entry._id), kind: "scene" });
          }
        }
        await addJournalReferences(journalPack, book, links);
      });
      if (locationPins) await runPhase("GM map pins", async () => {
        if (!locations) throw new Error("Adventure map references are unavailable.");
        const journalPack = game.packs.get(`world.${ADVENTURE_JOURNALS}`);
        if (!journalPack) throw new Error("Import the regional journals before creating map pins.");
        const scene = await ensureGMPlaguescapeScene(MODULE);
        const scenePack = game.packs.get(`world.${ADVENTURE_SCENES}`);
        const tablePack = game.packs.get(`world.${ADVENTURE_PACKS["adventure-tables"].name}`);
        const count = await createAdventurePins(scene, locations, journalPack, scenePack, MODULE, progress, tablePack);
        counts.push(`${count} GM map pins`);
      });
      if (bestiary) await runPhase("Core bestiary", async () => {
        status.textContent = "Reading the bestiary…";
        const creatures = await readCreatureMotives(pdf, CORE_MOTIVES, await readBestiary(pdf));
        const artwork = includeArtwork ? createBestiaryArtworkStore(pdf, `${storage()}/bestiary-art`) : undefined;
        status.textContent = artwork ? "Importing the bestiary and portraits…" : "Importing the bestiary…";
        const { added, illustrated, updatedDescriptions } = await createMonsters(book, creatures, artwork);
        counts.push(`${added} creatures${illustrated ? ` (${illustrated} existing creatures illustrated)` : ""}`);
        if (updatedDescriptions) counts.push(`${updatedDescriptions} bestiary descriptions added`);
      });
      const artwork = includeArtwork && itemPacks.length
        ? createArtworkStore(pdf, `${storage()}/item-art`) : undefined;
      for (const key of itemPacks) {
        await runPhase(ITEM_PACKS[key], async () => {
          status.textContent = `Importing ${ITEM_PACKS[key]}…`;
          const items = await readItems(pdf, key);
          const { added, illustrated } = await createItems(book, key, items, artwork);
          counts.push(`${added} new in ${ITEM_PACKS[key]}${illustrated ? ` (${illustrated} existing items illustrated)` : ""}`);
        });
      }
      if (key === "core" && (checks || itemPacks.includes("abilities"))) await runPhase("Firebomb reference link", linkFirebombReference);
    });
    if (failures.size) {
      // Rebuild cross-references after a retried content phase succeeds.
      if (failures.has("Chapter journals") || failures.has("Roll tables") || failures.has("Life Path and occult vow tables") || failures.has("Location scenes")) {
        failures.add("Journal links");
      }
      if (locationPins && failures.has("Adventure map references")) failures.add("Chapter journals");
      if (key === "core" && (checks || itemPacks.includes("abilities")) &&
          (failures.has("Check reference") || failures.has(ITEM_PACKS.abilities))) failures.add("Firebomb reference link");
      app.importRetry = { key, selection, phases: failures };
    }
    status.textContent = results.join("\n") || "No import phases ran.";
    app.importReport = { key, text: status.textContent };
    if (failures.size) ui.notifications.warn("Some selections failed. See the importer for details.");
    else ui.notifications.info("Import complete. See the importer for results.");
  } catch (error) {
    console.error(MODULE, error);
    if (!needsPDF && !file) app.importRetry = retry ?? { key, selection, phases: null };
    status.textContent = error.message;
    app.importReport = { key, text: status.textContent };
    ui.notifications.error(error.message);
  } finally {
    importing = false;
    app.updateControls();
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
      window: { title: "Doomsong Importer", resizable: true },
      classes: ["doomsong", "doomsong-importer-window"],
      position: { width: 650 },
      form: { closeOnSubmit: false },
      content: "<p>Opening importer…</p>",
      buttons: [
        { action: "import", label: "Load PDF", default: true, disabled: true,
          callback: (_event, _button, app) => importSelected(app) },
        { action: "retry-import", label: "Retry failed selections", disabled: true,
          callback: (_event, _button, app) => app.importRetry && importSelected(app, app.importRetry) },
        { action: "read", label: "Open reader", disabled: true, callback: (_event, _button, app) =>
          openBook(app.selectedBook).catch(error => ui.notifications.error(error.message)) }
      ]
    });
    importerWindow = this;
    this.selectedBook = key;
    this.addEventListener("render", async () => {
      if (this.adventureAvailable === undefined) {
        this.adventureAvailable = source("adventure")?.path === LOCAL_ADVENTURE &&
          await hasPrivateAdventure().catch(error => {
            console.warn(MODULE, error);
            return false;
          });
      }
      if (this.rendered) this.refreshContent();
    });
    this.addEventListener("close", () => {
      if (importerWindow === this) importerWindow = undefined;
    });
  }

  refreshContent() {
    const content = this.element.querySelector(".dialog-content");
    content.replaceChildren(...importerContent(this.adventureAvailable).childNodes);
    for (const button of content.querySelectorAll("[data-select-book]")) {
      button.addEventListener("click", () => this.selectBook(button.dataset.selectBook));
    }
    for (const panel of content.querySelectorAll("[data-import-book]")) {
      const file = panel.querySelector('[name="pdf"]');
      const server = panel.querySelector('[name="serverPDF"]');
      file?.addEventListener("change", () => {
        if (file.files.length && server) server.value = "";
        this.updateControls();
      });
      server?.addEventListener("input", () => {
        if (server.value.trim() && file) file.value = "";
        this.updateControls();
      });
      panel.addEventListener("change", event => {
        if (event.target.type === "checkbox") this.updateControls();
      });
      panel.querySelector("[data-toggle-chapters]")?.addEventListener("click", () => {
        const chapters = [...panel.querySelectorAll('[name="chapter"]')];
        const checked = !chapters.every(chapter => chapter.checked);
        for (const chapter of chapters) chapter.checked = checked;
        this.updateControls();
      });
      panel.querySelector("[data-browse-pdf]")?.addEventListener("click", () => {
        new foundry.applications.apps.FilePicker.implementation({
          type: "any", current: server.value, callback: path => {
            server.value = path;
            server.dispatchEvent(new Event("input"));
          }
        }).browse().catch(error => ui.notifications.error(error.message));
      });
    }
    this.selectBook(this.selectedBook);
  }

  isBookReady(key) {
    const path = source(key)?.path;
    return key === "adventure" ? path === LOCAL_ADVENTURE && this.adventureAvailable : Boolean(path);
  }

  updateControls() {
    const panel = this.element?.querySelector(`[data-import-book="${this.selectedBook}"]`);
    if (!panel) return;
    const ready = this.isBookReady(this.selectedBook);
    const serverPath = panel.querySelector('[name="serverPDF"]')?.value.trim();
    const file = panel.querySelector('[name="pdf"]')?.files.length;
    const submit = this.element.querySelector('button[data-action="import"]');
    submit.textContent = importing ? "Working…" : file || !ready
      ? (serverPath ? "Use server PDF" : "Load PDF") : "Import selected content";
    submit.disabled = importing || (!ready && !file && !serverPath);
    const reader = this.element.querySelector('button[data-action="read"]');
    reader.hidden = !ready;
    reader.disabled = importing || !ready;
    const retry = this.element.querySelector('button[data-action="retry-import"]');
    retry.hidden = this.importRetry?.key !== this.selectedBook;
    retry.disabled = importing || retry.hidden;

    panel.inert = importing;
    for (const button of this.element.querySelectorAll("[data-select-book]")) button.disabled = importing;
    const chapterCount = panel.querySelector("[data-chapter-count]");
    if (chapterCount) {
      const total = panel.querySelectorAll('[name="chapter"]').length;
      const selected = panel.querySelectorAll('[name="chapter"]:checked').length;
      chapterCount.textContent = `${selected} of ${total} chapters`;
      panel.querySelector("[data-toggle-chapters]").textContent = selected === total ? "Clear chapters" : "Select all chapters";
    }
  }

  selectBook(key) {
    this.selectedBook = key;
    if (!this.rendered) return;
    for (const button of this.element.querySelectorAll("[data-select-book]")) {
      button.setAttribute("aria-pressed", String(button.dataset.selectBook === key));
    }
    for (const panel of this.element.querySelectorAll("[data-import-book]")) {
      panel.hidden = panel.dataset.importBook !== key;
    }
    const status = this.element.querySelector(".doomsong-import-status");
    if (status) status.textContent = this.importReport?.key === key ? this.importReport.text : "";
    this.updateControls();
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
  game.settings.register(MODULE, "darkOmensHistory", { scope: "world", config: false, type: Object, default: { drawn: [] } });
  registerBookSharing(MODULE, openBook);
  registerLocationActions();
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
    ui.notifications.warn(`Could not organize Doomsong compendiums. ${error.message}`);
  });
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (handleLocationSceneLink(event)) return;
    const anchor = event.target.closest?.("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    const adventure = source("adventure");
    const legacyPath = adventure?.path && adventure.path !== LOCAL_ADVENTURE
      ? adventure.path : `${storage()}/${BOOKS.adventure.file}`;
    const privatePage = Number(href.match(/^#doomsong-adventure-page=(\d+)$/)?.[1]) ||
      readerPage(anchor, legacyPath, adventure?.pageCount);
    if (privatePage) {
      event.preventDefault();
      event.stopPropagation();
      openBook("adventure", privatePage).catch(error => ui.notifications.error(error.message));
      return;
    }
    if (href === "#doomsong-dark-omens") {
      event.preventDefault();
      rollDarkOmens().catch(error => ui.notifications.error(error.message));
      return;
    }
    const core = source("core");
    const page = core?.path && readerPage(anchor, core.path, core.pageCount);
    if (page) {
      event.preventDefault();
      event.stopPropagation();
      openBook("core", page).catch(error => ui.notifications.error(error.message));
    }
  }, true);
});
