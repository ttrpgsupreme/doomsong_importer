import { annualTitle, importAnnual, readAnnualContents } from "./annual.mjs";
import { coreBestiaryName, readBestiary } from "./bestiary.mjs";
import { createBestiaryArtworkStore, createCampaignPortraitStore } from "./bestiary-art.mjs";
import { registerBookSharing, showBookPage } from "./book-sharing.mjs";
import { createBookTables, readReferenceTables } from "./book-tables.mjs";
import { importCampaignSchedule, importNativeCalendar, registerCalendarContent } from "./calendar-content.mjs";
import { createCampaignAdventure, updateCampaignAdventurePins } from "./campaign-adventure.mjs";
import { viewCampaignLocationLink } from "./campaign-location-scenes.mjs";
import { catalogBannerSetting, prepareCatalogBanners, renderCatalogBanners, renderWelcomeScene } from "./catalog-art.mjs";
import { actorCatalogIcon, isManagedArtwork, itemCatalogIcon } from "./catalog-icons.mjs";
import {
  campaignSource, readCampaignBestiary, readCampaignConditions, readCampaignEquipment, readCampaignMagic, readCampaignTables
} from "./campaign-catalog.mjs";
import { readAdventureContents, readContents, readUnbookmarkedAdventureLocations } from "./contents.mjs";
import { catalogPackName, hasCatalogFolderOrder, organizeCatalogFolders, readConditions, readHeresyPages, readTraits } from "./core-catalog.mjs";
import { readCreatureMotives, CORE_MOTIVES, ADVENTURE_MOTIVES } from "./creature-motives.mjs";
import { createExtractionPolicy } from "./extraction.mjs";
import { guildPresetSetting, importGuildContract, importGuildPresets, registerGuildPresets } from "./guild-presets.mjs";
import { createArtworkStore } from "./item-art.mjs";
import { importNativeLifePaths, registerNativeLifePaths } from "./native-life-paths.mjs";
import { readItems, ITEM_PACKS } from "./items.mjs";
import { formatJournalHTML } from "./journal-format.mjs";
import { readJournalSection } from "./journal-text.mjs";
import { withPDF } from "./pdf-source.mjs";
import { importPlagueTotems, plagueTotemCondition, registerPlagueTotems } from "./plague-totems.mjs";
import { hasPrivateBook, localPDFPath, privateBookURL, savePrivateBook } from "./private-adventure.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { itemData, npcActions, npcTraits } from "./current-system.mjs";
import { openReader, pdfURL, readerPage, viewerURL } from "./reader.mjs";
import { gridlessScene, openSceneAssetStore } from "./scene-assets.mjs";

const MODULE = "doomsong_importer";
const BOOKS = {
  core: {
    setting: "coreBook", file: "doomsong-core.pdf", title: "Doomsong Core Rulebook",
    read: readContents
  },
  adventure: {
    setting: "lordHaveMercyBook", file: "lord-have-mercy-upon-us.pdf", title: "Lord Have Mercy Upon Us",
    read: readAdventureContents, gmOnly: true
  },
  annual: { setting: "patreonAnnualVol1Book", title: annualTitle, read: readAnnualContents, gmOnly: true }
};
const source = key => ({ ...game.settings.get(MODULE, BOOKS[key].setting), key });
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
  adventures: { name: catalogPackName("adventures"), label: "Adventures", type: "Adventure" }
};
let organizingCorePacks;

async function openBook(key, page = 1) {
  if (!Object.hasOwn(BOOKS, key)) return;
  const definition = BOOKS[key];
  const book = source(key);
  if (!Number.isSafeInteger(page) || page < 1 || page > (book?.pageCount ?? Infinity)) return;
  if (!book?.path) throw new Error(`Upload ${definition.title} before opening its reader.`);
  if (definition.gmOnly && !game.user.isGM) throw new Error("This PDF reader is available to the GM.");
  const path = await bookPath(key);
  await openReader(path, page, {
    title: definition.title,
    showPlayers: key === "core" && game.user.isGM ? current => showBookPage(MODULE, key, current) : undefined
  });
}

async function bookPath(key) {
  const { path } = source(key);
  return path === localPDFPath(key) ? privateBookURL(key) : path;
}

function readBook(key, options, skipBookmarks) {
  return withPDF(options, async pdf => ({
    ...(skipBookmarks ? { skipBookmarks } : { contents: (await BOOKS[key].read(pdf)) ?? [] }),
    pageCount: pdf.numPages
  }));
}

async function uploadBook(key, file, skipBookmarks) {
  const definition = BOOKS[key];
  const book = await readBook(key, { data: new Uint8Array(await file.arrayBuffer()) }, skipBookmarks);
  if (definition.gmOnly) {
    await savePrivateBook(key, file);
    await game.settings.set(MODULE, definition.setting, { ...book, path: localPDFPath(key) });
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

async function useServerBook(key, path, skipBookmarks) {
  const definition = BOOKS[key];
  const book = await readBook(key, serverPDFOptions(path), skipBookmarks);
  await game.settings.set(MODULE, definition.setting, { ...book, path });
}

function serverPDFOptions(path) {
  const url = pdfURL(path);
  if (!/\.pdf$/i.test(url.pathname)) throw new Error("Select a PDF from Foundry’s data storage.");
  return { url: url.href };
}

function readerLink(book, page, label) {
  const href = BOOKS[book.key].gmOnly ? `#doomsong-${book.key}-page=${page}` : viewerURL(book.path, page);
  return `<a class="doomsong-reader-link" href="${escapeHTML(href)}" target="_blank" rel="noopener">${escapeHTML(label)}</a>`;
}

function bookReference(code, page, label) {
  const book = source(code === "core" || code === "ds" ? "core" : "adventure");
  return book.path ? readerLink(book, page, label) : escapeHTML(label);
}

async function compendiumFolder(name, data = {}) {
  const existing = game.folders.find(folder => folder.type === "Compendium" && !folder.folder &&
    folder.name.toLowerCase() === name.toLowerCase());
  return existing ?? foundry.documents.Folder.create({ name, type: "Compendium", ...data });
}

async function placePack(pack, key) {
  const folder = await compendiumFolder("Doomsong", { sorting: "m", color: "#3a0f0c" });
  if (folder.sorting !== "m") await folder.update({ sorting: "m" });
  await pack.setFolder(folder);
  const sort = (Object.keys(CORE_PACKS).indexOf(key) + 1) * CONST.SORT_INTEGER_DENSITY;
  if (pack.sort !== sort) await pack.configure({ sort });
}

async function applyCatalogViewOrder() {
  const current = game.settings.get("core", "collectionSortingModes");
  const modes = { ...current };
  const changed = [];
  for (const [key, { name }] of Object.entries(CORE_PACKS)) {
    const pack = game.packs.get(`world.${name}`);
    if (pack && hasCatalogFolderOrder(key) && modes[pack.collection] !== "m") {
      modes[pack.collection] = "m";
      changed.push(pack);
    }
  }
  if (!changed.length) return;
  await game.settings.set("core", "collectionSortingModes", modes);
  for (const pack of changed) pack.initializeTree();
}

async function organizeExistingCorePacks() {
  for (const [key, { type, name }] of Object.entries(CORE_PACKS)) {
    const pack = game.packs.get(`world.${name}`);
    if (pack?.documentName === type) {
      await placePack(pack, key);
      if (!pack.locked) {
        await organizeCatalogFolders(pack, key);
        if (key === "adventures") await updateCampaignAdventurePins(pack);
      }
    }
    const previous = game.packs.get(`world.doomsong-core-${key}`);
    if (previous?.documentName === type && previous.folder?.name === "Doomsong") {
      await previous.setFolder(null);
    }
  }
  await applyCatalogViewOrder();
}

async function getPack(key) {
  await organizingCorePacks;
  const { name, label, type } = CORE_PACKS[key];
  const playerAccess = !["Actor", "Scene", "Adventure"].includes(type);
  const pack = game.packs.get(`world.${name}`) ??
    await foundry.documents.collections.CompendiumCollection.createCompendium({
      name, label, type, ownership: { PLAYER: playerAccess ? "OBSERVER" : "NONE", ASSISTANT: "OWNER" }
    });
  if (pack.documentName !== type) throw new Error(`The ${label} compendium name is already in use.`);
  if (pack.locked) throw new Error(`Unlock the ${label} compendium before importing into it.`);
  await placePack(pack, key);
  await organizeCatalogFolders(pack, key, { createMissing: true });
  return pack;
}

async function journalContent(pdf, book, start, end = start + 1) {
  const content = await readJournalSection(pdf, { start, end },
    (page, label) => readerLink(book, page, label), book.key === "adventure" ? 10 : 6);
  if (!content) throw new Error(`Could not extract journal text on PDF page ${start}.`);
  return formatJournalHTML(content);
}

async function createHeresyJournal(pack, pdf, book, name, contents, extract) {
  if ((await pack.getIndex()).some(entry => entry.name === name)) return 0;
  const pages = await extract(name, async () => {
    const result = [];
    for (const [order, { title, page, end }] of contents.entries()) {
      result.push({
        name: title, sort: (order + 1) * CONST.SORT_INTEGER_DENSITY, type: "text",
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: await journalContent(pdf, book, page, end) }
      });
    }
    return result;
  });
  if (!pages?.length) return 0;
  await pack.documentClass.create({ name, pages }, { pack: pack.collection });
  return 1;
}

async function createCoreScene(pack, pdf, extract) {
  const index = await pack.getIndex();
  const entry = index.find(entry => entry.name === "Doomsong");
  const sceneDocument = entry ? await pack.getDocument(entry._id) : undefined;
  const directory = `${storage()}/core-scene`;
  const legacy = `${directory}/welcome-cover.webp`;
  const levels = sceneDocument?.toObject().levels;
  if (sceneDocument && !levels?.some(level => level.background?.src === legacy)) return 0;
  const save = await openSceneAssetStore(directory);
  const width = 2560, height = 1440;
  const asset = await save("welcome-title", () => extract("Welcome scene artwork", () => renderWelcomeScene(pdf, width, height)));
  if (!asset.src || !asset.thumb) return 0;
  if (sceneDocument) {
    const thumb = isManagedArtwork(sceneDocument.thumb, directory) ? asset.thumb : sceneDocument.thumb;
    await sceneDocument.update({ thumb, levels: levels.map(level => level.background?.src === legacy
      ? { ...level, background: { ...level.background, src: asset.src } } : level) });
    return 0;
  }
  const scene = gridlessScene({ ...asset, width, height }, "Doomsong");
  scene.levels[0].background.color = "#1e0e0b";
  await pack.documentClass.create({ ...scene, navName: "Welcome", environment: { cycle: false } }, { pack: pack.collection });
  return 1;
}

function plagueTotemMove(move) {
  const variant = /^(Totem uncleansed|Totem cleansed) · (.+)$/.exec(move.name);
  const when = variant && plagueTotemCondition(Number(move.act), variant[1] === "Totem cleansed");
  return when ? { ...move, name: variant[2], when: move.when?.tracker ? move.when : when } : move;
}

async function createMonsters(pack, book, creatures, artwork, baseCreatures = []) {
  const core = book.key === "core";
  const entries = await pack.getIndex({ fields: ["img", "prototypeToken.texture.src", `flags.${MODULE}.creature`] });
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
        `<p>${readerLink(book, creature.descriptionPage, `Description source, p. ${creature.descriptionPage - 2}`)}</p>`
      : "";
    const id = `${core ? "" : "adventure:"}${page}:${creature.name}`;
    const entry = existing.get(id) ?? (core ? entries.find(row => !row.flags?.[MODULE]?.creature &&
      row.name.toLowerCase() === name.toLowerCase()) : undefined);
    const portraitDirectory = `${storage()}/${core ? "bestiary-art" : "campaign-portraits"}`;
    const canSetImage = isManagedArtwork(entry?.img, portraitDirectory, pack.documentClass.DEFAULT_ICON, CONST.DEFAULT_TOKEN);
    const currentToken = entry?.prototypeToken?.texture?.src;
    const canSetToken = isManagedArtwork(currentToken, `${storage()}/bestiary-tokens`, CONST.DEFAULT_TOKEN, "icons/svg/mystery-man.svg");
    const icon = actorCatalogIcon(name);
    const assets = !icon && artwork && (canSetImage || canSetToken) ? await artwork(creature, name) : undefined;
    const img = canSetImage ? icon ?? assets?.portrait : undefined;
    const token = canSetToken ? icon ?? assets?.token : undefined;
    const base = byName.get(creature.inherits?.toLowerCase());
    const fatherPlague = !core && creature.name === "Father Plague";
    const rawMoves = npcActions([...(base?.moves ?? []), ...creature.moves]);
    const moves = fatherPlague ? rawMoves.map(plagueTotemMove) : rawMoves;
    if (entry) {
      const changes = {};
      if (img && img !== entry.img) changes.img = img;
      if (token && token !== currentToken) changes["prototypeToken.texture.src"] = token;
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
        } else if (fatherPlague && actor.system.moves?.length) {
          const publishedMoves = new Set(rawMoves.map(move => `${move.act}:${move.name}`));
          const migrated = actor.system.moves.map(move => publishedMoves.has(`${move.act}:${move.name}`)
            ? plagueTotemMove(move) : move);
          if (migrated.some((move, index) => move !== actor.system.moves[index])) {
            changes["system.moves"] = migrated;
            updatedActions++;
          }
        }
        if (fatherPlague && actor.system.extraDice?.length === 1 && actor.system.extraDice[0].count === 1 &&
            !actor.system.extraDice[0].when?.tracker && (changes["system.moves"] || moves.some(move => move.when))) {
          changes["system.extraDice"] = [{ ...actor.system.extraDice[0], when: plagueTotemCondition(0, false) }];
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
    const related = creature.relatedPage ? `<p>${readerLink(book, creature.relatedPage, "Shared action chart")}</p>` : "";
    actors.push({
      name, type: "npc", folder: folders.get(folder),
      ...(img ? { img } : {}),
      ...(token ? { prototypeToken: { texture: { src: token } } } : {}),
      flags: { [MODULE]: { creature: id, ...(description ? { bookDescription: { version: 2, html: description } } : {}) } },
      system: {
        toughness: { value: toughness, max: toughness },
        footing: { value: footing, max: footing },
        moves, traits,
        abilities: Array.from(abilities, ([name, text]) => ({name, text: `<p>${escapeHTML(text)}</p>`})),
        large: /\blarge\b/i.test(creature.vibes ?? ""),
        major: Boolean(dice),
        extraDice: dice === "three" ? [{ count: 1, ...(fatherPlague ? { when: plagueTotemCondition(0, false) } : {}) }] : [],
        description,
        notes: `${motives}${notes}<p>${readerLink(book, page, `${BOOKS[core ? "core" : "adventure"].title}, p. ${page - 2}`)}</p>${related}`
      }
    });
  }
  const operation = { pack: pack.collection };
  if (actorUpdates.length) await pack.documentClass.updateDocuments(actorUpdates, operation);
  const added = actors.length ? (await pack.documentClass.createDocuments(actors, operation)).length : 0;
  return { added, illustrated: actorUpdates.filter(update => update.img).length, updatedActions, updatedDescriptions };
}

async function createItems(pack, book, items, category, artwork) {
  const core = book.key === "core";
  const entries = await pack.getIndex({ fields: ["img", "type", `flags.${MODULE}.item`] });
  const existing = new Map(entries.map(entry => [entry.flags?.[MODULE]?.item, entry]));
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const documents = [];
  const imageUpdates = [];
  for (const item of items) {
    const id = `${core ? "" : "adventure:"}${item.page}:${item.type}:${item.name}`;
    const entry = existing.get(id) ?? entries.find(row => !row.flags?.[MODULE]?.item &&
      row.name.toLowerCase() === item.name.toLowerCase());
    const canSetImage = isManagedArtwork(entry?.img, `${storage()}/item-art`, pack.documentClass.DEFAULT_ICON,
      CONFIG.DOOMSONG.ITEM_ICONS?.[entry?.type]);
    const img = canSetImage ? itemCatalogIcon(category, item.name) ?? await artwork?.(item) : undefined;
    if (entry) {
      if (img && img !== entry.img) imageUpdates.push({ _id: entry._id, img });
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
      ...itemData(item, readerLink(book, item.page, `${BOOKS[core ? "core" : "adventure"].title}, p. ${item.page - 2}`)),
      ...(img ? { img } : {}),
      folder: folders.get(item.folder) ?? null,
      flags: { [MODULE]: { item: id }, ...(item.noDowntime ? { "doomsong-rpg": { noDowntime: true } } : {}) }
    });
  }
  const operation = { pack: pack.collection };
  if (imageUpdates.length) await pack.documentClass.updateDocuments(imageUpdates, operation);
  const added = documents.length ? (await pack.documentClass.createDocuments(documents, operation)).length : 0;
  return { added, illustrated: imageUpdates.length };
}

let importing = false;
let importerWindow;


function sourceFields(key, { title, saved, hint = "", action = "" }) {
  const id = `doomsong-import-${key}`;
  return `<section class="doomsong-import-source" data-import-book="${key}">
    <div class="doomsong-import-source-heading">
      <h2><label for="${id}">${title}</label></h2>
      <span class="doomsong-import-saved" hidden><i class="fa-solid fa-check" aria-hidden="true"></i> ${saved}</span>
    </div>
    ${hint ? `<p class="doomsong-import-hint" id="${id}-hint">${hint}</p>` : ""}
    <div class="doomsong-import-controls">
      <input type="file" id="${id}" name="${key}PDF" accept=".pdf,application/pdf"${hint ? ` aria-describedby="${id}-hint"` : ""}>
      ${action}
    </div>
    <details class="doomsong-import-disclosure">
      <summary>Use a PDF from Foundry storage</summary>
      <div class="doomsong-import-server">
        <input name="${key === "core" ? "serverPDF" : `${key}ServerPDF`}" type="text" aria-label="${title} PDF data path" placeholder="Foundry data path">
        <button type="button" data-browse-pdf>Browse Files</button>
      </div>
      ${BOOKS[key]?.gmOnly ? '<p class="doomsong-import-hint">Access to server PDFs follows your Foundry storage permissions.</p>' : ""}
    </details>
  </section>`;
}

const hasSelection = ({ file, server }) => Boolean(file.files.length || server.value.trim());

function clearSelection({ file, server }) {
  file.value = "";
  server.value = "";
}

async function saveBookSelection(key, { file, server }, skipBookmarks) {
  if (server.value.trim()) await useServerBook(key, server.value.trim(), skipBookmarks);
  else if (file.files[0]) await uploadBook(key, file.files[0], skipBookmarks);
}

async function readCatalog(corePDF, adventurePDF, pdfjs, extract) {
  const campaign = campaignSource(adventurePDF);
  const coreActors = await extract("core Bestiary", () => readBestiary(corePDF, extract)) ?? [];
  const adventureActors = await extract("campaign Bestiary", () => readCampaignBestiary(adventurePDF, pdfjs, campaign)) ?? [];
  const coreBestiary = await extract("core creature descriptions and motives", () =>
    readCreatureMotives(corePDF, CORE_MOTIVES, coreActors)) ?? coreActors;
  const adventureBestiary = await extract("campaign creature descriptions and motives", () =>
    readCreatureMotives(adventurePDF, ADVENTURE_MOTIVES, adventureActors)) ?? adventureActors;
  const { conditions, treatments } = await extract("campaign diseases and treatments", () => readCampaignConditions(campaign)) ??
    { conditions: [], treatments: [] };
  const magic = await extract("campaign abilities", () => readCampaignMagic(adventurePDF, campaign)) ?? {};
  const coreItems = {};
  for (const [key, label] of Object.entries(ITEM_PACKS)) {
    coreItems[key] = await extract(`core ${label}`, () => readItems(corePDF, key)) ?? [];
  }
  coreItems.traits = await extract("core Traits", () => readTraits(corePDF)) ?? [];
  coreItems.conditions = await extract("core Conditions & Injuries", () => readConditions(corePDF)) ?? [];
  return {
    coreItems,
    adventureItems: { equipment: await extract("campaign Equipment", () => readCampaignEquipment(adventurePDF, campaign)) ?? [],
      conditions, ...magic },
    coreTables: await readReferenceTables(corePDF, extract), adventureTables: await readCampaignTables(campaign, treatments, extract),
    coreBestiary, adventureBestiary, heresy: await extract("core heresy headings", () => readHeresyPages(corePDF)) ?? []
  };
}

async function prepareCampaignMap(pack, pdf, book, status, skipBookmarks, extract) {
  const contents = await extract("Plaguescape location index", () => skipBookmarks || book.skipBookmarks
    ? readUnbookmarkedAdventureLocations(pdf)
    : book.contents?.length ? book.contents : readAdventureContents(pdf));
  const description = await extract("Plaguescape Adventure description", () => journalContent(pdf, book, 48));
  return createCampaignAdventure(pack, pdf, contents, `${storage()}/campaign-adventure`,
    (page, title) => readerLink(book, page, title), description ?? "",
    text => { status.textContent = text; }, extract);
}

async function prepareCampaignCalendar(pdf) {
  const [schedule, tracker] = await Promise.allSettled([
    importCampaignSchedule(pdf), importPlagueTotems(pdf, `${storage()}/plague-totem-art`)
  ]);
  const messages = [];
  if (schedule.status === "rejected") {
    console.warn(MODULE, schedule.reason);
    messages.push("Could not read the Leech Market route for the calendar.");
  }
  if (tracker.status === "rejected") {
    console.warn(MODULE, tracker.reason);
    messages.push(`Could not load the Plague Totems tracker. ${tracker.reason.message}`);
  } else if (tracker.value.ready) {
    messages.push("Plague Totems ready on the GM’s date bar.");
    if (tracker.value.missingArtwork.length) {
      messages.push(`Could not save artwork for ${tracker.value.missingArtwork.join(", ")}. Rerun the import to retry.`);
    }
  }
  return messages;
}

async function importCatalogArt(pdfs, keys, ops) {
  try {
    return await prepareCatalogBanners(MODULE, `${storage()}/catalog-banners`, pdfs, keys, ops);
  } catch (error) {
    console.warn(MODULE, error);
    return ["catalog banners"];
  }
}

async function writeCatalog(corePDF, adventurePDF, pdfjs, status, skipBookmarks, extract) {
  const core = source("core"), adventure = source("adventure");
  status.textContent = "Reading both books…";
  const data = await readCatalog(corePDF, adventurePDF, pdfjs, extract);
  // Check collisions and locks before creating any compendium.
  for (const { name, label, type } of Object.values(CORE_PACKS)) {
    const pack = game.packs.get(`world.${name}`);
    if (pack && (pack.locked || pack.documentName !== type)) throw new Error(`Check the type and lock on the ${label} compendium.`);
  }
  const results = [];
  const artwork = createArtworkStore(corePDF, `${storage()}/item-art`);
  const portraits = createBestiaryArtworkStore(corePDF, `${storage()}/bestiary-art`, `${storage()}/bestiary-tokens`, pdfjs.OPS);
  const campaignPortraits = createCampaignPortraitStore(adventurePDF, `${storage()}/campaign-portraits`);
  for (const [key, definition] of Object.entries(CORE_PACKS)) {
    status.textContent = `Importing ${definition.label}…`;
    const pack = await getPack(key);
    let added = 0;
    if (data.coreItems[key]) {
      const first = await createItems(pack, core, data.coreItems[key], key, key in ITEM_PACKS ? artwork : undefined);
      const second = await createItems(pack, adventure, data.adventureItems[key] ?? [], key);
      added = first.added + second.added;
    } else if (key === "heresy") {
      added = await createHeresyJournal(pack, corePDF, core, "The Traitor Gods", data.heresy, extract);
      added += await createHeresyJournal(pack, adventurePDF, adventure, "The Lamentide Pestilence", [
        { title: "The Lamentide Pestilence", page: 42, end: 44 }, { title: "Diseases", page: 44, end: 46 }
      ], extract);
    } else if (key === "tables") {
      const progress = text => { status.textContent = text; };
      const first = await createBookTables(pack, data.coreTables, MODULE, "core", bookReference, progress,
        { pageCount: corePDF.numPages });
      const second = await createBookTables(pack, data.adventureTables, MODULE, "adventure", bookReference, progress);
      added = first.added + second.added;
    } else if (key === "bestiary") {
      added = (await createMonsters(pack, core, data.coreBestiary, portraits)).added;
      added += (await createMonsters(pack, adventure, data.adventureBestiary, campaignPortraits, data.coreBestiary)).added;
    } else if (key === "scenes") {
      added = await createCoreScene(pack, corePDF, extract);
    } else if (key === "adventures") {
      const prepared = await prepareCampaignMap(pack, adventurePDF, adventure, status, skipBookmarks, extract);
      results.push(`${definition.label} · ${prepared.adventures} added, ${prepared.maps} location maps added`);
      continue;
    }
    results.push(`${definition.label} · ${added} added`);
  }
  await applyCatalogViewOrder();
  status.textContent = "Extracting compendium banners…";
  const missingArt = await importCatalogArt({ core: corePDF, adventure: adventurePDF }, undefined, pdfjs.OPS);
  if (missingArt.length) results.push(`Artwork could not be saved for ${missingArt.join(", ")}. Rerun the import to retry.`);
  results.push(...await prepareCampaignCalendar(adventurePDF));
  status.textContent = "Preparing guild presets…";
  try {
    const guilds = await importGuildPresets(corePDF, adventurePDF,
      [...data.coreItems.equipment, ...data.adventureItems.equipment]);
    if (guilds) results.push(`Guild presets · ${guilds} ready on guild sheets.`);
  } catch (error) {
    console.warn(MODULE, error);
    results.push(`Could not prepare guild presets. ${error.message}`);
  }
  status.textContent = "Preparing Life Paths for the character sheet…";
  try {
    const items = [...Object.values(data.coreItems).flat(), ...Object.values(data.adventureItems).flat()];
    const paths = await importNativeLifePaths(corePDF, adventurePDF, items, `${storage()}/life-path-art`,
      text => { status.textContent = text; });
    if (paths) results.push(`Life Paths · ${paths.core} core and ${paths.campaign} campaign paths ready, ${paths.illustrated} illustrated.`);
    if (paths && !paths.campaign) results.push("Could not read the adventure’s Life Path branches.");
    if (paths?.missingArt.length) {
      results.push(`Could not save artwork for ${paths.missingArt.join(", ")}. Rerun the import to retry.`);
    }
  } catch (error) {
    console.warn(MODULE, error);
    results.push(`Could not prepare Life Paths. ${error.message}`);
  }
  return results.join("\n");
}

class ImporterDialog extends foundry.applications.api.DialogV2 {
  constructor(options = {}) {
    if (importerWindow) {
      importerWindow.bringToFront();
      return importerWindow;
    }
    super({
      ...options,
      window: { title: "Doomsong Importer", resizable: true },
      classes: ["doomsong", "doomsong-importer-window"],
      position: { width: 620 },
      form: { closeOnSubmit: false },
      content: "<p>Opening importer…</p>",
      buttons: [
        { action: "import", label: "Import Doomsong", default: true, disabled: true,
          callback: (_event, _button, app) => app.importBooks() }
      ]
    });
    importerWindow = this;
    this.addEventListener("render", async () => {
      this.renderSources();
      this.localBooks = new Set();
      await Promise.all(["adventure", "annual"].map(async key => {
        if (source(key).path === localPDFPath(key) && await hasPrivateBook(key).catch(() => false)) this.localBooks.add(key);
      }));
      if (this.rendered) this.updateControls();
    });
    this.addEventListener("close", () => {
      if (importerWindow === this) importerWindow = undefined;
    });
  }

  renderSources() {
    const content = this.element.querySelector(".dialog-content");
    content.innerHTML = `<header class="doomsong-import-heading">
      <h1 class="blackletter">Source PDFs</h1>
      <p>Choose the core and adventure PDFs for Import Doomsong. Supplemental imports run separately.</p>
    </header>
    <div class="doomsong-import-sources">${sourceFields("core", {
      title: BOOKS.core.title, saved: "Available in Foundry"
    })}
    ${sourceFields("adventure", {
      title: BOOKS.adventure.title, saved: "PDF source saved",
      action: '<button type="button" data-action="map" disabled>Prepare Plaguescape Map</button>'
    })}
    ${sourceFields("calendar", {
      title: "Calendar of Painyme", saved: "Loaded in this world",
      hint: "Optional. Adds readings and weather to the system calendar.",
      action: '<button type="button" data-action="calendar" disabled>Load Calendar Data</button>'
    })}
    ${sourceFields("guildSheets", {
      title: "Doomsong Guild Sheets", saved: "Contract loaded in this world",
      hint: "Optional. Adds the Gravediggers’ employment contract to their guild preset.",
      action: '<button type="button" data-action="guild-contract" disabled>Load Guild Contract</button>'
    })}
    ${sourceFields("annual", {
      title: annualTitle, saved: "PDF source saved",
      hint: "Optional. Adds Annual NPCs, equipment, abilities, roll tables, and GM journals.",
      action: '<button type="button" data-action="annual" disabled>Import Patreon Annual</button>'
    })}
    <div class="doomsong-import-source">
      <label class="doomsong-import-checkbox">
        <input type="checkbox" name="skipBookmarks" aria-describedby="doomsong-import-bookmark-hint"> Skip PDF bookmark checks
      </label>
      <p class="doomsong-import-hint" id="doomsong-import-bookmark-hint">Try the rulebook and adventure import using their printed layouts.</p>
      <label class="doomsong-import-checkbox">
        <input type="checkbox" name="skipExtractionFailures"> Skip content that fails to extract
      </label>
      <p class="doomsong-import-hint">Continue with readable content and list skipped sections when finished.</p>
    </div></div>`;
    this.element.querySelector(".form-footer").insertAdjacentHTML("afterbegin",
      '<p class="doomsong-import-status" role="status"></p>');
    const inputs = this.inputs();
    for (const [key, { row, file, server }] of Object.entries(inputs)) {
      file.addEventListener("change", () => {
        if (file.files.length) server.value = "";
        this.updateControls();
      });
      server.addEventListener("input", () => {
        if (server.value.trim()) file.value = "";
        this.updateControls();
      });
      row.querySelector("[data-browse-pdf]").addEventListener("click", () => {
        const saved = Object.hasOwn(BOOKS, key) ? source(key).path ?? "" : "";
        new foundry.applications.apps.FilePicker.implementation({
          type: "any", extensions: [".pdf"], current: server.value || (saved !== localPDFPath(key) ? saved : ""),
          callback: path => {
            server.value = path;
            server.dispatchEvent(new Event("input"));
          }
        }).browse().catch(error => ui.notifications.error(error.message));
      });
    }
    content.querySelector('[data-action="map"]').addEventListener("click", () => this.importBooks({ mapOnly: true }));
    content.querySelector('[data-action="calendar"]').addEventListener("click", () => this.importSupplement(
      inputs.calendar, importNativeCalendar, "the Calendar of Painyme", "The system calendar has its imported days, signs, and weather."));
    content.querySelector('[data-action="guild-contract"]').addEventListener("click", () => this.importSupplement(
      inputs.guildSheets, importGuildContract, "Doomsong Guild Sheets", "The Gravediggers’ contract is saved for their guild preset."));
    content.querySelector('[data-action="annual"]').addEventListener("click", () => this.importPatreonAnnual());
    this.updateControls();
  }

  inputs() {
    return Object.fromEntries([...this.element.querySelectorAll("[data-import-book]")].map(row => [
      row.dataset.importBook, { row, file: row.querySelector('input[type="file"]'), server: row.querySelector('input[type="text"]') }
    ]));
  }

  hasSavedBook(key) {
    const { path } = source(key);
    return path === localPDFPath(key) ? this.localBooks?.has(key) : Boolean(path);
  }

  updateControls() {
    const inputs = this.inputs();
    if (!inputs.core) return;
    this.element.querySelector(".doomsong-import-sources").inert = importing;
    const saved = {
      core: source("core").path,
      adventure: this.hasSavedBook("adventure"),
      annual: this.hasSavedBook("annual"),
      calendar: game.settings.get(MODULE, "calendarContent")?.weeks?.length,
      guildSheets: game.settings.get(MODULE, guildPresetSetting)?.contract
    };
    for (const [key, available] of Object.entries(saved)) {
      inputs[key].row.querySelector(".doomsong-import-saved").hidden = !available || hasSelection(inputs[key]);
    }
    const adventureReady = hasSelection(inputs.adventure) || this.hasSavedBook("adventure");
    const coreReady = hasSelection(inputs.core) || source("core").path;
    this.element.querySelector('button[data-action="import"]').disabled = importing || !adventureReady || !coreReady;
    this.element.querySelector('button[data-action="map"]').disabled = importing || !adventureReady;
    this.element.querySelector('button[data-action="calendar"]').disabled = importing || !hasSelection(inputs.calendar);
    this.element.querySelector('button[data-action="guild-contract"]').disabled = importing || !hasSelection(inputs.guildSheets);
    this.element.querySelector('button[data-action="annual"]').disabled =
      importing || (!hasSelection(inputs.annual) && !this.hasSavedBook("annual"));
  }

  async importPatreonAnnual() {
    const { annual } = this.inputs();
    if (!game.user.isGM || importing || (!hasSelection(annual) && !this.hasSavedBook("annual"))) return;
    importing = true;
    this.updateControls();
    const status = this.element.querySelector(".doomsong-import-status");
    const skipped = [];
    const extract = createExtractionPolicy(this.element.querySelector('[name="skipExtractionFailures"]').checked, skipped);
    try {
      status.textContent = "Opening the Patreon Annual PDF…";
      await saveBookSelection("annual", annual, false);
      if (annual.file.files.length) this.localBooks.add("annual");
      const progress = message => { status.textContent = message; };
      const sourceLink = (key, page, label) => key === "annual"
        ? readerLink(source("annual"), page, `Page ${page + 1}`) : bookReference(key, page, label);
      const result = await withPDF({
        url: pdfURL(await bookPath("annual")).href, isOffscreenCanvasSupported: false, isImageDecoderSupported: false
      }, async (pdf, pdfjs) => {
        await readAnnualContents(pdf);
        const folder = await compendiumFolder("Patreon Annual Vol. 1", { sorting: "m", color: "#3a0f0c" });
        return importAnnual(pdf, { folder, moduleId: MODULE, directory: `${storage()}/annual-vol1`,
          archiveFolder: () => compendiumFolder("Patreon Annual Vol. 1 Archive", { color: "#3a0f0c" }),
          extract, progress, sourceLink, pdfjs });
      });
      clearSelection(annual);
      const summary = `Patreon Annual Vol. 1 · ${result.actors} NPCs, ${result.items} equipment items, ${result.abilities} abilities, ${result.tables} roll tables, ${result.added} journals added.`;
      status.textContent = [summary, ...(result.migrated ? [`${result.migrated} journals copied to the new packs.`] : []),
        ...(result.restored ? [`${result.restored} journal pages restored.`] : []),
        ...(result.restoredArt ? [`${result.restoredArt} illustrations restored.`] : []),
        ...(result.missingBanners.length ? [`Could not save banners for ${result.missingBanners.join(", ")}. Rerun the import to retry.`] : []),
        ...skipped].join("\n");
      if (skipped.length || result.missingBanners.length) {
        ui.notifications.warn("Annual import finished with warnings. See the importer for details.");
      }
      else ui.notifications.info("Patreon Annual import complete.");
    } catch (error) {
      console.error(MODULE, error);
      status.textContent = [error.message, ...skipped].join("\n");
      ui.notifications.error(error.message);
    } finally {
      importing = false;
      if (this.rendered) this.updateControls();
    }
  }

  async importSupplement(input, read, title, success) {
    if (!game.user.isGM || importing) return;
    if (!hasSelection(input)) return;
    importing = true;
    this.updateControls();
    const status = this.element.querySelector(".doomsong-import-status");
    try {
      status.textContent = `Reading ${title}…`;
      const path = input.server.value.trim();
      const options = path ? serverPDFOptions(path) : { data: new Uint8Array(await input.file.files[0].arrayBuffer()) };
      await withPDF(options, read);
      clearSelection(input);
      status.textContent = success;
    } catch (error) {
      console.error(MODULE, error);
      status.textContent = error.message;
      ui.notifications.error(error.message);
    } finally {
      importing = false;
      if (this.rendered) this.updateControls();
    }
  }

  async importBooks({ mapOnly = false } = {}) {
    if (!game.user.isGM || importing) return;
    // Foundry temporarily disables dialog buttons before running the callback.
    const { core, adventure } = this.inputs();
    if (!adventure || (!hasSelection(adventure) && !this.hasSavedBook("adventure"))) return;
    if (!mapOnly && !hasSelection(core) && !source("core").path) return;
    const skipBookmarks = this.element.querySelector('[name="skipBookmarks"]').checked;
    const skipExtractionFailures = this.element.querySelector('[name="skipExtractionFailures"]').checked;
    const skipped = [];
    const extract = createExtractionPolicy(skipExtractionFailures, skipped);
    const localAdventure = Boolean(adventure.file.files.length);
    importing = true;
    this.updateControls();
    const status = this.element.querySelector(".doomsong-import-status");
    try {
      status.textContent = mapOnly ? "Preparing the adventure PDF…" : "Preparing the two source PDFs…";
      if (!mapOnly) await saveBookSelection("core", core, skipBookmarks);
      await saveBookSelection("adventure", adventure, skipBookmarks);
      if (localAdventure) this.localBooks.add("adventure");
      const adventureURL = pdfURL(await bookPath("adventure")).href;
      if (mapOnly) {
        status.textContent = "Preparing The Plaguescape in Adventures…";
        const pack = await getPack("adventures");
        const messages = [];
        const missingArt = await withPDF({ url: adventureURL }, async pdf => {
          await prepareCampaignMap(pack, pdf, source("adventure"), status, skipBookmarks, extract);
          messages.push(...await prepareCampaignCalendar(pdf));
          return importCatalogArt({ adventure: pdf }, ["adventures"]);
        });
        if (missingArt.length) messages.push("Could not save the Adventures compendium banner.");
        const entry = (await pack.getIndex()).find(entry => entry.name === "The Plaguescape");
        if (entry) {
          const document = await pack.getDocument(entry._id);
          await document.sheet.render({ force: true });
          messages.unshift("Use Import Adventure to add the overview, location maps, and linked journal.");
        } else messages.unshift("The Plaguescape Adventure could not be created.");
        clearSelection(adventure);
        status.textContent = [...messages, ...skipped].join("\n");
        if (skipped.length) ui.notifications.warn("Some content was skipped. See the importer for details.");
        return;
      }
      const coreURL = pdfURL(source("core").path).href;
      const summary = await withPDF({ url: coreURL }, corePDF =>
        withPDF({ url: adventureURL, isOffscreenCanvasSupported: false, isImageDecoderSupported: false },
          (adventurePDF, pdfjs) => writeCatalog(corePDF, adventurePDF, pdfjs, status, skipBookmarks, extract)));
      clearSelection(core);
      clearSelection(adventure);
      status.textContent = [summary, ...skipped].join("\n");
      if (skipped.length) ui.notifications.warn("Import finished with skipped content. See the importer for details.");
      else ui.notifications.info("Doomsong compendium import complete.");
    } catch (error) {
      console.error(MODULE, error);
      status.textContent = [error.message, ...skipped].join("\n");
      ui.notifications.error(error.message);
    } finally {
      importing = false;
      if (this.rendered) this.updateControls();
    }
  }
}

Hooks.once("init", () => {
  for (const book of Object.values(BOOKS)) {
    game.settings.register(MODULE, book.setting, { scope: "world", config: false, type: Object, default: {} });
  }
  game.settings.register(MODULE, catalogBannerSetting, {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => { if (game.ready) ui.compendium?.render(); }
  });
  Hooks.on("renderCompendiumDirectory", (_app, element) => renderCatalogBanners(MODULE, element));
  registerBookSharing(MODULE, openBook);
  registerCalendarContent();
  registerNativeLifePaths();
  registerGuildPresets();
  registerPlagueTotems();
  game.settings.registerMenu(MODULE, "importer", {
    name: "Doomsong Import", label: "Open Importer",
    hint: "Use the core and Lord Have Mercy Upon Us PDFs to build the Doomsong compendiums.",
    icon: "fa-solid fa-book-open", type: ImporterDialog, restricted: true
  });
});

Hooks.once("ready", () => {
  if (game.user.isGM && game.users.activeGM?.id === game.user.id) organizingCorePacks = organizeExistingCorePacks().catch(error => {
    console.error(MODULE, error);
    ui.notifications.warn(`Could not organize Doomsong compendiums. ${error.message}`);
  });
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (viewCampaignLocationLink(event)) return;
    const anchor = event.target.closest?.("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    const adventure = source("adventure");
    const legacyPath = adventure?.path && adventure.path !== localPDFPath("adventure")
      ? adventure.path : `${storage()}/${BOOKS.adventure.file}`;
    const privatePage = Number(href.match(/^#doomsong-adventure-page=(\d+)$/)?.[1]) ||
      readerPage(anchor, legacyPath, adventure?.pageCount);
    if (privatePage) {
      event.preventDefault();
      event.stopPropagation();
      openBook("adventure", privatePage).catch(error => ui.notifications.error(error.message));
      return;
    }
    const annualPage = Number(href.match(/^#doomsong-annual-page=(\d+)$/)?.[1]);
    if (annualPage) {
      event.preventDefault();
      event.stopPropagation();
      openBook("annual", annualPage).catch(error => ui.notifications.error(error.message));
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
