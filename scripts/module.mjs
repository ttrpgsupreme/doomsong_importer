import {
  ADVENTURE_JOURNALS, ADVENTURE_SCENES, adventureLocations, createAdventurePins, createAdventureScenes,
  supplementalLocations
} from "./adventure-maps.mjs";
import { readAdventureActors, readAdventureQuest, readRelics } from "./adventure-content.mjs";
import { ADVENTURE_MOTIVES, CORE_MOTIVES, readCreatureMotives } from "./creature-motives.mjs";
import { BESTIARY, readBestiary } from "./bestiary.mjs";
import { createBestiaryArtworkStore } from "./bestiary-art.mjs";
import { registerBookSharing, showBookPage } from "./book-sharing.mjs";
import { createBookTables, positionedLines, readAdventureTables, readBookRuns, readCoreTables } from "./book-tables.mjs";
import { registerCalendarArtworkImporter } from "./calendar-art.mjs";
import { ensureCharacterMacro } from "./character-macro.mjs";
import { readAdventureContents, readContents } from "./contents.mjs";
import { createArtworkStore } from "./item-art.mjs";
import { readAdventureAbilities, readItems, ITEM_PACKS } from "./items.mjs";
import { formatJournalHTML } from "./journal-format.mjs";
import { JOURNAL_TEXT_VERSION, journalSections, readJournalSection } from "./journal-text.mjs";
import { insertJournalIllustrations, saveJournalIllustrations } from "./journal-art.mjs";
import { withPDF } from "./pdf-source.mjs";
import { LOCAL_ADVENTURE, privateAdventureURL, savePrivateAdventure } from "./private-adventure.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { ensureGMPlaguescapeScene, hasPlaguescapeMap, registerPlaguescapeImporter } from "./plaguescape.mjs";
import { openReader, pdfURL, readerPage, viewerURL } from "./reader.mjs";
import { openWebPStore } from "./scene-assets.mjs";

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
  tables: { label: "Doomsong Life Path Roll Tables", type: "RollTable" },
  ...Object.fromEntries(Object.entries(ITEM_PACKS).map(([key, label]) => [key, { label, type: "Item" }]))
};
const CALENDAR_PACKS = {
  "painyme-journals": { name: "doomsong-painyme-journals", label: "Painyme Journals", type: "JournalEntry" },
  "painyme-weather": { name: "doomsong-painyme-weather", label: "Painyme Weather", type: "RollTable" }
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
  if (!Number.isSafeInteger(page) || page < 1 || page > definition.pageCount) return;
  const book = source(key);
  if (!book?.path) throw new Error(`Upload ${definition.title} before opening its reader.`);
  const path = key === "adventure" ? await privateAdventureURL() : book.path;
  await openReader(path, page, {
    title: definition.title,
    showPlayers: key === "core" && game.user.isGM ? current => showBookPage(MODULE, key, current) : undefined
  });
}

async function uploadBook(key, file) {
  const definition = BOOKS[key];
  const contents = await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, definition.read);
  if (key === "adventure") {
    await savePrivateAdventure(file);
    await game.settings.set(MODULE, definition.setting, { path: LOCAL_ADVENTURE, contents });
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
  await game.settings.set(MODULE, definition.setting, { path: uploaded.path, contents });
}

async function useServerBook(key, path) {
  const definition = BOOKS[key];
  const url = pdfURL(path);
  if (!/\.pdf$/i.test(url.pathname)) throw new Error("Select a PDF from Foundry’s data storage.");
  const contents = await withPDF({ url: url.href }, definition.read);
  await game.settings.set(MODULE, definition.setting, { path, contents });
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
  const calendar = CALENDAR_PACKS[key];
  const { name, label, type } = adventure ?? calendar ?? { name: `doomsong-core-${key}`, ...CORE_PACKS[key] };
  const pack = game.packs.get(`world.${name}`) ??
    await foundry.documents.collections.CompendiumCollection.createCompendium({
      name, label, type, ownership: { PLAYER: "NONE" }
    });
  if (pack.documentName !== type) throw new Error(`The ${label} compendium name is already in use.`);
  await pack.setFolder(await compendiumFolder(calendar ? "Calendar of Painyme" : adventure ? BOOKS.adventure.title : "Doomsong Core"));
  if (pack.locked) throw new Error(`Unlock the ${label} compendium before importing into it.`);
  return pack;
}

async function createJournals(key, book, selected, pdf, status, artChapters, pdfjs) {
  const definition = BOOKS[key];
  const pack = await getPack(key === "core" ? "journals" : "adventure");
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.chapter, entry._id]));
  let added = 0;
  let textPages = 0;
  let illustrations = 0;
  let saveArt;
  for (const [index, chapter] of book.contents.entries()) {
    if (!selected.has(chapter.page)) continue;
    status.textContent = `Reading chapter text · ${chapter.title}`;
    const document = existing.has(chapter.page) ? await pack.getDocument(existing.get(chapter.page)) : undefined;
    const imported = new Map(document?.pages.map(page => [page.getFlag(MODULE, "sourceText"), page]));
    const sections = journalSections(chapter, book.contents[index + 1]?.page ?? pdf.numPages + 1);
    const pages = [];
    for (const [position, section] of sections.entries()) {
      const previous = imported.get(section.start);
      const read = (legacy, version) => readJournalSection(pdf, section,
        (number, label) => readerLink(book.path, number, label), definition.firstNumberedPage, legacy, version);
      let html = previous?.text.content ?? "";
      let refresh = !previous;
      const version = previous?.getFlag(MODULE, "journalLayoutVersion");
      if (previous && version !== JOURNAL_TEXT_VERSION) {
        const original = await read(!version, version);
        refresh = html === formatJournalHTML(original, { grid: section.grid });
        if (!version && !refresh) refresh = html === formatJournalHTML(await read(false, 1), { grid: section.grid });
      }
      if (refresh) {
        const content = await read(false);
        if (content) html = formatJournalHTML(content, { grid: section.grid });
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
      if (previous) {
        if (html !== previous.text.content || refresh) {
          await previous.update({ "text.content": html,
            ...(refresh ? { [`flags.${MODULE}.journalLayoutVersion`]: JOURNAL_TEXT_VERSION } : {}) });
        }
        continue;
      }
      pages.push({
        name: section.name,
        sort: (position + 1) * CONST.SORT_INTEGER_DENSITY,
        type: "text",
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: html },
        flags: { [MODULE]: {
          journalLayoutVersion: JOURNAL_TEXT_VERSION,
          sourceText: section.start,
          ...(section.grid ? { plaguescapeLocation: { grid: section.grid, name: section.name } } : {})
        } }
      });
    }
    if (document) {
      if (pages.length) await document.createEmbeddedDocuments("JournalEntryPage", pages);
    } else {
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
    }
    textPages += pages.length;
  }
  return { added, textPages, illustrations };
}

async function addJournalReferences(pack, book, links) {
  const entries = await pack.getIndex({ fields: [`flags.${MODULE}.chapter`] });
  for (const entry of entries.values()) {
    const chapter = entry.flags?.[MODULE]?.chapter;
    const chapterIndex = book.contents.findIndex(section => section.page === chapter);
    if (chapterIndex < 0) continue;
    const end = book.contents[chapterIndex + 1]?.page ?? Infinity;
    const relevant = links.filter(link => (link.chapter ?? link.page) >= chapter && (link.chapter ?? link.page) < end);
    if (!relevant.length) continue;
    const journal = await pack.getDocument(entry._id);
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
  const abilities = game.packs.get("world.doomsong-core-abilities");
  if (!journals || !abilities || abilities.locked) return;
  const index = await journals.getIndex({ fields: [`flags.${MODULE}.checkReferences`] });
  const entry = index.find(row => row.flags?.[MODULE]?.checkReferences);
  if (!entry) return;
  const journal = await journals.getDocument(entry._id);
  const reference = journal.pages.find(page => page.name === "Phlegethary Firebomb Effects");
  const ability = (await abilities.getIndex()).find(row => row.name === "Phlegethary");
  if (!reference || !ability) return;
  const item = await abilities.getDocument(ability._id);
  const notes = item.system.notes ?? "";
  if (notes.includes(reference.uuid)) return;
  await item.update({ "system.notes": `${notes}<p>@UUID[${reference.uuid}]{Firebomb effect lookup}</p>` });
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
  let updatedMotives = 0;
  let updatedDescriptions = 0;
  for (const creature of creatures) {
    const { name, page, folder, stats: [toughness, footing] } = creature;
    const description = creature.description?.length
      ? `<h3>Book Description</h3>${creature.description.map(text => `<p>${escapeHTML(text)}</p>`).join("")}` +
        `<p>${readerLink(book.path, creature.descriptionPage, `Description source, p. ${creature.descriptionPage - 2}`)}</p>`
      : "";
    const id = `${page}:${name}`;
    const entry = existing.get(id);
    const defaultImage = !entry?.img || entry.img === pack.documentClass.DEFAULT_ICON;
    const img = artwork && defaultImage ? await artwork(creature) : undefined;
    const base = byName.get(creature.inherits?.toLowerCase());
    const moves = {};
    for (const { act, name, text } of [...(base?.moves ?? []), ...creature.moves]) {
      moves[act] ??= {};
      moves[act][foundry.utils.randomID()] = { name, text };
    }
    if (entry) {
      const changes = {};
      if (img) changes.img = img;
      if (description || creature.wants || creature.hates || (!core && Object.keys(moves).length)) {
        const actor = await pack.getDocument(entry._id);
        const missing = ["wants", "hates"].filter(key => creature[key] && !actor.system[key]?.trim());
        for (const key of missing) changes[`system.${key}`] = creature[key];
        if (missing.length) updatedMotives++;
        const previous = actor.getFlag(MODULE, "bookDescription");
        const notes = actor.system.notes ?? "";
        const canRefresh = typeof previous?.html === "string" && previous.html && notes.includes(previous.html);
        if (description && ((!previous && !notes.includes("<h3>Book Description</h3>")) ||
            (canRefresh && previous.html !== description))) {
          changes["system.notes"] = canRefresh ? notes.replace(previous.html, () => description) : notes + description;
          changes[`flags.${MODULE}.bookDescription`] = { version: 2, html: description };
          updatedDescriptions++;
        }
        if (!core && Object.keys(moves).length && !Object.values(actor.system.moves ?? {}).some(act => Object.keys(act).length)) {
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
    const minimum = mechanics.match(/minimum value of (\d+)/i)?.[1];
    const traits = Object.fromEntries(creature.traits.map(trait => [foundry.utils.randomID(), trait]));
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
        base_action_dice: dice === "three" ? 3 : dice === "two" ? 2 : 1,
        min_difficulty: Number(minimum) || 0,
        vibes: creature.vibes ?? "",
        wants: creature.wants ?? "", hates: creature.hates ?? "",
        notes: `${description}${notes}<p>${readerLink(book.path, page, `${BOOKS[core ? "core" : "adventure"].title}, p. ${page - 2}`)}</p>${related}`
      },
      items: Array.from(abilities, ([name, text]) => ({
        name, type: "ability", system: { rank: 1, page: `${core ? "DS" : "LH"}:${page - 2}`, ranks: { rank1: { rank: 1, text } } }
      }))
    });
  }
  const operation = { pack: pack.collection };
  if (actorUpdates.length) await pack.documentClass.updateDocuments(actorUpdates, operation);
  const added = actors.length ? (await pack.documentClass.createDocuments(actors, operation)).length : 0;
  return { added, illustrated: actorUpdates.filter(update => update.img).length, updatedActions, updatedMotives, updatedDescriptions };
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
        notes: `${notes}<p>${readerLink(book.path, item.page, `${BOOKS[ADVENTURE_PACKS[key] ? "adventure" : "core"].title}, p. ${item.page - 2}`)}</p>`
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


function importerContent() {
  const content = document.createElement("div");
  const choices = Object.entries(BOOKS).map(([key, book]) =>
    `<option value="${key}">${book.title}</option>`).join("");
  const panels = Object.entries(BOOKS).map(([key, book]) => {
    const uploaded = source(key);
    if (key === "adventure" && uploaded?.path !== LOCAL_ADVENTURE) {
      return `<section data-import-book="${key}" hidden>
        <label for="doomsong-import-${key}">${book.title} PDF</label>
        <input id="doomsong-import-${key}" type="file" accept=".pdf,application/pdf" name="pdf">
        <p class="hint">Stored privately in this GM browser.${uploaded?.path ? " Remove the old server copy from Foundry data storage." : ""}</p>
      </section>`;
    }
    if (!uploaded?.path) {
      return `<section data-import-book="${key}" hidden>
        <label for="doomsong-import-${key}">${book.title} PDF</label>
        <input id="doomsong-import-${key}" type="file" accept=".pdf,application/pdf" name="pdf">
        <label for="doomsong-server-${key}">Or use a PDF already on the server</label>
        <input id="doomsong-server-${key}" name="serverPDF" type="text" placeholder="Foundry data path">
        <button type="button" data-browse-pdf>Browse server PDFs</button>
        <p class="hint">Anyone with the core PDF’s Foundry file URL can open it. Show Players uses this file.</p>
      </section>`;
    }
    const chapters = uploaded.contents.map(chapter =>
      `<label><input type="checkbox" name="chapter" value="${chapter.page}" checked> ${escapeHTML(chapter.title)}</label>`).join("");
    const canPin = key === "adventure" && hasPlaguescapeMap(MODULE);
    const packs = key === "core" ? `<fieldset class="doomsong-chapters">
      <legend>Compendiums</legend>
      <label><input type="checkbox" name="bestiary" checked> ${BESTIARY}</label>
      <label><input type="checkbox" name="tables" checked> Life Path and occult vow roll tables</label>
      <label><input type="checkbox" name="checks" checked> Check and damage reference journal</label>
      ${Object.entries(ITEM_PACKS).map(([pack, label]) => `<label><input type="checkbox" name="itemPack" value="${pack}" checked> ${label}</label>`).join("")}
      <label><input type="checkbox" name="artwork" checked> Use PDF artwork for items and creatures</label>
      </fieldset>` : `<fieldset class="doomsong-chapters">
        <legend>Adventure maps</legend>
        <label><input type="checkbox" name="locationScenes" checked> Create the location scene compendium</label>
        <label><input type="checkbox" name="locationPins" ${canPin ? "checked" : "disabled"}> Add location pins to the GM Plaguescape map</label>
        <p class="hint">${canPin ? "Adding pins also imports the regional journals they link to." :
          "Import the Map of the Plaguescape to enable overview pins."}</p>
      </fieldset><fieldset class="doomsong-chapters">
        <legend>Adventure compendiums</legend>
        <label><input type="checkbox" name="tables" checked> Adventure roll tables</label>
        <label><input type="checkbox" name="questTracker" checked> Quest and totem tracker journal</label>
        <label><input type="checkbox" name="adventureActors" checked> Important characters and denizens</label>
        <label><input type="checkbox" name="adventureAbilities" checked> Adventure abilities</label>
        <label><input type="checkbox" name="adventureRelics" checked> Profane relics and warding items</label>
      </fieldset>`;
    return `<section data-import-book="${key}" hidden>
      ${key === "adventure" ? '<label>Choose the adventure PDF again on this browser <input type="file" accept=".pdf,application/pdf" name="pdf"></label>' : ""}
      <fieldset class="doomsong-chapters"><legend>Chapter journals</legend>${chapters}
        <label><input type="checkbox" name="journalArtwork"> Include major illustrations in journal text</label>
      </fieldset>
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
  const needsPDF = key === "adventure" ? book?.path !== LOCAL_ADVENTURE : !book?.path;
  const status = app.element.querySelector(".doomsong-import-status");
  const choice = app.element.querySelector('[name="book"]');
  const panel = app.element.querySelector(`[data-import-book="${key}"]`);
  const file = panel.querySelector('[name="pdf"]')?.files[0];
  const serverPath = panel.querySelector('[name="serverPDF"]')?.value.trim();
  const selected = new Set(Array.from(panel.querySelectorAll('[name="chapter"]:checked'), input => Number(input.value)));
  const itemPacks = Array.from(panel.querySelectorAll('[name="itemPack"]:checked'), input => input.value);
  const bestiary = panel.querySelector('[name="bestiary"]')?.checked;
  const includeArtwork = panel.querySelector('[name="artwork"]')?.checked;
  const locationScenes = panel.querySelector('[name="locationScenes"]')?.checked;
  const locationPins = panel.querySelector('[name="locationPins"]')?.checked;
  const journalArtwork = panel.querySelector('[name="journalArtwork"]')?.checked;
  const artChapters = journalArtwork ? new Set(selected) : new Set();
  const tables = panel.querySelector('[name="tables"]')?.checked;
  const checks = panel.querySelector('[name="checks"]')?.checked;
  const questTracker = panel.querySelector('[name="questTracker"]')?.checked;
  const adventureActors = panel.querySelector('[name="adventureActors"]')?.checked;
  const adventureItems = [
    ["adventureAbilities", "adventure-abilities", readAdventureAbilities],
    ["adventureRelics", "adventure-relics", readRelics]
  ].filter(([name]) => panel.querySelector(`[name="${name}"]`)?.checked);
  if (needsPDF && !file && !serverPath) {
    status.textContent = `Select the ${BOOKS[key].title} PDF.`;
    return;
  }
  if (!needsPDF && !file && !selected.size && !itemPacks.length && !bestiary && !locationScenes && !locationPins &&
      !tables && !checks && !questTracker && !adventureActors && !adventureItems.length) {
    status.textContent = "Select at least one chapter or compendium.";
    return;
  }
  importing = true;
  choice.disabled = true;
  try {
    if (needsPDF || (key === "adventure" && file)) {
      if (serverPath) {
        status.textContent = "Reading the PDF from the server…";
        await useServerBook(key, serverPath);
      } else {
        status.textContent = key === "adventure" ? "Reading the private adventure PDF…" : "Reading the PDF and uploading it…";
        await uploadBook(key, file);
      }
      app.refreshContent();
      app.element.querySelector(".doomsong-import-status").textContent = "PDF ready. Select the content to import.";
      return;
    }

    const counts = [];
    const failures = [];
    const runPhase = async (label, work) => {
      try {
        await work();
      } catch (error) {
        console.error(MODULE, label, error);
        failures.push(`${label} — ${error.message}`);
      }
    };
    const url = key === "adventure" ? await privateAdventureURL() : pdfURL(book.path).href;
    await withPDF({ url, ...(adventureActors ? {
      isOffscreenCanvasSupported: false, isImageDecoderSupported: false
    } : {}) }, async (pdf, pdfjs) => {
      const progress = message => { status.textContent = message; };
      let locations;
      let sceneLocations = new Map();
      if (key === "adventure" && (locationScenes || locationPins || tables)) await runPhase("Adventure map references", async () => {
        const mapped = adventureLocations(book.contents);
        sceneLocations = new Map([...mapped, ...supplementalLocations(book.contents).map(location => [location.page, location])]);
        locations = mapped;
      });
      const links = [];
      let importedTables;
      if (locationPins && locations) for (const location of locations.values()) selected.add(location.chapter);
      if (selected.size) await runPhase("Chapter journals", async () => {
        const { added, textPages, illustrations } = await createJournals(key, book, selected, pdf, status, artChapters, pdfjs);
        counts.push(`${added} journals, ${textPages} text pages`);
        if (journalArtwork) counts.push(`${illustrations} inline journal illustrations`);
      });
      if (locationScenes && locations) await runPhase("Location scenes", async () => {
        const pack = await getPack("adventure-scenes");
        const count = await createAdventureScenes(pdf, sceneLocations, pack, MODULE, `${storage()}/adventure-maps`, progress);
        counts.push(`${count} location scenes`);
      });
      if (tables) await runPhase("Roll tables", async () => {
        const pack = await getPack(key === "core" ? "tables" : "adventure-tables");
        const parsed = key === "core" ? await readCoreTables(pdf, progress)
          : await readAdventureTables(pdf, sceneLocations, progress);
        importedTables = await createBookTables(pack, parsed, MODULE, key, bookReference, progress);
        counts.push(`${importedTables.added} roll tables`);
        if (key === "core") await ensureCharacterMacro();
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
        const { added, updatedActions, updatedMotives, updatedDescriptions } = await createMonsters(book, creatures, undefined,
          "adventure-actors", base);
        counts.push(`${added} adventure actors, ${updatedActions} existing actors given actions`);
        if (updatedMotives) counts.push(`${updatedMotives} adventure actors given motives`);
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
      if (journalPack && !journalPack.locked && (selected.size || tables || locationScenes)) await runPhase("Journal links", async () => {
        const tablePack = game.packs.get(`world.${key === "core" ? "doomsong-core-tables" : ADVENTURE_PACKS["adventure-tables"].name}`);
        if (importedTables) links.push(...importedTables.links);
        else if (tablePack) {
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
      if (locationPins && locations) await runPhase("GM map pins", async () => {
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
        const { added, illustrated, updatedMotives, updatedDescriptions } = await createMonsters(book, creatures, artwork);
        counts.push(`${added} creatures${illustrated ? ` (${illustrated} existing creatures illustrated)` : ""}`);
        if (updatedMotives) counts.push(`${updatedMotives} bestiary actors given motives`);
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
    const added = counts.length ? `Import results · ${counts.join(", ")}.` : "";
    status.textContent = [added, ...failures].filter(Boolean).join("\n");
    if (failures.length) ui.notifications.warn(status.textContent);
    else ui.notifications.info(status.textContent);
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
          openBook(app.selectedBook).catch(error => ui.notifications.error(error.message)) }
      ]
    });
    importerWindow = this;
    this.selectedBook = key;
    this.addEventListener("render", () => this.refreshContent());
    this.addEventListener("close", () => {
      if (importerWindow === this) importerWindow = undefined;
    });
  }

  refreshContent() {
    const content = this.element.querySelector(".dialog-content");
    content.replaceChildren(...importerContent().childNodes);
    const choice = content.querySelector('[name="book"]');
    choice.addEventListener("change", () => this.selectBook(choice.value));
    for (const button of content.querySelectorAll("[data-browse-pdf]")) {
      const input = button.closest("section").querySelector('[name="serverPDF"]');
      button.addEventListener("click", () => {
        new foundry.applications.apps.FilePicker.implementation({
          type: "any", current: input.value, callback: path => {
            input.value = path;
            input.dispatchEvent(new Event("input"));
          }
        }).browse().catch(error => ui.notifications.error(error.message));
      });
      input.addEventListener("input", () => this.selectBook(this.selectedBook));
    }
    content.querySelector('[data-import-book="adventure"] [name="pdf"]')
      .addEventListener("change", () => this.selectBook(this.selectedBook));
    this.selectBook(this.selectedBook);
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
    const stored = source(key)?.path;
    const uploaded = key === "adventure" ? stored === LOCAL_ADVENTURE : Boolean(stored);
    const panel = this.element.querySelector(`[data-import-book="${key}"]`);
    const serverPath = panel.querySelector('[name="serverPDF"]')?.value.trim();
    const localFile = panel.querySelector('[name="pdf"]')?.files.length;
    this.element.querySelector('button[data-action="import"]').textContent =
      key === "adventure" && (!uploaded || localFile) ? "Load private PDF" :
        uploaded ? "Import selected content" : serverPath ? "Use server PDF" : "Upload PDF";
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
  game.settings.register(MODULE, "darkOmensHistory", { scope: "world", config: false, type: Object, default: { drawn: [] } });
  registerBookSharing(MODULE, openBook);
  registerPlaguescapeImporter(MODULE, storage);
  registerCalendarArtworkImporter(MODULE, storage, () => getPack("painyme-journals"), () => getPack("painyme-weather"));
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
    const href = anchor.getAttribute("href");
    const adventure = source("adventure");
    const legacyPath = adventure?.path && adventure.path !== LOCAL_ADVENTURE
      ? adventure.path : `${storage()}/${BOOKS.adventure.file}`;
    const privatePage = Number(href.match(/^#doomsong-adventure-page=(\d+)$/)?.[1]) ||
      readerPage(anchor, legacyPath, BOOKS.adventure.pageCount);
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
    const page = core?.path && readerPage(anchor, core.path, BOOKS.core.pageCount);
    if (page) {
      event.preventDefault();
      event.stopPropagation();
      openBook("core", page).catch(error => ui.notifications.error(error.message));
    }
  }, true);
});
