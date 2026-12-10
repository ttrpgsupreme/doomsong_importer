import { createBookTables, positionedText, readBookRuns } from "./book-tables.mjs";
import { catalogBannerSetting, renderIllustratedBanner } from "./catalog-art.mjs";
import { annualJournalLayout, formatAnnualJournal, insertAnnualArt, retainAnnualEdits } from "./annual-journal-format.mjs";
import { formatJournalHTML } from "./journal-format.mjs";
import { pageTextHTML } from "./journal-text.mjs";
import { renderPDFCrop } from "./pdf-artwork.mjs";
import { cleanText, escapeHTML, textRuns } from "./pdf-text.mjs";
import { encodeWebP, openWebPStore } from "./scene-assets.mjs";

export const annualTitle = "Doomsong Patreon Annual Vol. 1";

const journalPacks = {
  adventures: { label: "Adventures", entries: [[25, "Sword & Spade"], [41, "Dark Labour"]] },
  bestiary: { label: "Bestiary", entries: [
    [51, "Allies & Adversaries"], [53, "Centrinel Lythe"], [54, "Cildregast"], [55, "Cyteaen Hound"],
    [56, "Dwarrowsite"], [57, "Erchylldra"], [58, "Fouling Beast"], [59, "Igni"], [60, "Jollie Mab"],
    [61, "Jorgen"], [62, "Lechenne"], [63, "Wyccefinders"]
  ] },
  characters: { label: "Character Options", entries: [
    [5, "Guilds & Characters"], [7, "Feed the Pyre"], [9, "Tinker, Rider & Sharpshooter"], [15, "Devout & Specialist"]
  ] },
  heresy: { label: "Heresy & Hexes", entries: [
    [20, "Revelations"], [21, "Wycces’ Familiars"], [71, "Hexed Meals"], [72, "Ossens"]
  ] },
  equipment: { label: "Equipment & Relics", entries: [
    [65, "Equipment"], [67, "Confiscated Relics"], [69, "Common Cyteaen Items"], [70, "Common Stygian Items"],
    [73, "Six & Thirty Spades"], [75, "Two & Seventy Boots"]
  ] }
};

const adventures = {
  25: [[25, "Sword & Spade"], [26, "Overview"], [27, "Strackon-by-Wick"], [28, "The Story So Far"],
    [29, "Market Square"], [31, "The Drunken Duck"], [33, "Drumlins Bog"], [35, "Manor House"],
    [37, "Allies & Adversaries"]],
  41: [[41, "Dark Labour"], [42, "Overview"], [43, "Silt King Hideout"], [44, "The Story So Far"],
    [45, "Upper Mineshafts"], [47, "Lower Mineshafts"], [49, "Allies & Adversaries"]]
};

const images = {
  5: ["Guilds & Characters", 89, 23, 216, 244],
  21: ["Familiars", 46, 47, 249, 103],
  25: ["Sword & Spade", 57, 76, 242, 242],
  27: ["Strackon-by-Wick map", 44, 59, 258, 194],
  29: ["Market Square map", 42, 88, 251, 204],
  31: ["The Drunken Duck map", 62, 98, 247, 202],
  33: ["Drumlins Bog map", 47, 90, 251, 203],
  35: ["Manor House map", 47, 90, 247, 198],
  41: ["Dark Labour", 85, 34, 227, 242],
  43: ["Silt King Hideout map", 39, 58, 261, 239],
  45: ["Upper Mineshafts map", 34, 84, 263, 231],
  47: ["Lower Mineshafts map", 34, 84, 263, 212],
  51: ["Allies & Adversaries", 61, 24, 212, 244],
  55: ["Cyteaen Hound", 52, 24, 235, 148],
  56: ["Dwarrowsite", 46, 36, 272, 145],
  60: ["Jollie Mab", 71, 40, 236, 146],
  61: ["Jorgen", 32, 47, 264, 143],
  62: ["Lechenne", 113, 12, 241, 154],
  65: ["Equipment", 92, 49, 203, 244],
  71: ["Hexed Meals", 75, 23, 246, 170],
  73: ["Spades", 74, 48, 229, 169],
  75: ["Boots", 28, 48, 258, 170]
};
const bannerOnly = {
  10: [10, 150, 79, 267, 219],
  69: [69, 188, 42, 283, 139]
};

const training = {
  9: ["Tinker Discovery", "Rider Combat Training", "Sharpshooter Combat Training"],
  15: ["Devout Discovery", "Specialist Combat Training"]
};
const familiars = {
  22: ["Chance", "Feast", "Frenzy", "Honour"],
  23: ["Hope", "Justice", "Perception", "Oblivion"],
  24: ["Panic", "Rot", "Toil", "Voracity"]
};
const gearTables = [[73, "Six & Thirty Spades"], [75, "Two & Seventy Boots"]];
const titles = Object.values(journalPacks).flatMap(pack => pack.entries).sort(([a], [b]) => a - b);
const annualPackName = key => `doomsong-annual-vol1-${key}`;
const legacyAnnualPack = () => game.packs.get(`world.${annualPackName("journals")}`);
const compact = text => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const tableId = (page, index) => `annual-${page}-${index}`;
const d66 = Array.from({ length: 36 }, (_, i) => 10 * (1 + Math.floor(i / 6)) + 1 + i % 6);

export async function readAnnualContents(pdf) {
  if (pdf.numPages < 76) throw new Error("Choose Doomsong Patreon Annual Vol. 1.");
  for (const [number, required] of [[4, ["Feed the Pyre", "Sword & Spade", "Centrinel Lythe", "Confiscated Relics"]],
    [25, ["Sword & Spade"]], [41, ["Dark Labour"]], [73, ["Six & Thirty Spades"]], [75, ["Two & Seventy Boots"]]]) {
    const page = await pdf.getPage(number);
    try {
      const text = compact((await page.getTextContent()).items.map(item => item.str ?? "").join(""));
      if (!required.every(title => text.includes(compact(title)))) {
        throw new Error("Could not verify the printed layout of Doomsong Patreon Annual Vol. 1.");
      }
    } finally {
      page.cleanup();
    }
  }
}

function markers(runs) {
  return runs.filter(run => run.x >= 55 && run.x <= 72 && run.y > 50 && /^[1-6]{1,2}$/.test(run.text))
    .sort((a, b) => b.y - a.y);
}

function resultLabels(runs, marks) {
  const labels = runs.filter(run => run.font === marks[0]?.font && run.x >= 80 && run.x <= 85 &&
    run.height < 8).sort((a, b) => b.y - a.y);
  if (labels.length !== marks.length || labels.some((label, index) =>
    label.y < marks[index].y - 1.5 || label.y - marks[index].y > 30)) {
    throw new Error("Could not pair the printed dice results with their labels.");
  }
  return labels;
}

function tableRows(runs, selected, values, labels, bottom) {
  if (selected.length !== values.length || selected.some((run, index) => Number(run.text) !== values[index])) {
    throw new Error("Could not verify the printed dice results.");
  }
  const rows = labels.map((label, index) => {
    const limit = labels[index + 1]?.y ?? bottom;
    const source = positionedText(runs.filter(run => run.x >= 77 && run.x < 445 && run.y <= label.y + 1.6 && run.y > limit + 1.6));
    const name = positionedText(runs.filter(run => run.x >= label.x - 1 && run.x < 445 &&
      run.font === label.font && Math.abs(run.y - label.y) < 1.1)).match(/^[^.]+\./)?.[0];
    if (!name || !source.startsWith(name)) throw new Error("A printed result is missing its label.");
    const heading = cleanText(name.slice(0, -1)).replace(/\b([A-Z]) (?=[a-z])/g, "$1");
    const text = `${heading}. ${source.slice(name.length).trimStart()}`;
    return { range: [values[index], values[index]], text, label: heading };
  });
  if (rows.some(row => !row.text.startsWith(row.label + ".") || row.text.length <= row.label.length + 2)) {
    throw new Error("Could not read all printed dice results.");
  }
  return rows;
}

async function readTables(pdf, extract) {
  const tables = [], parts = new Map();
  for (const [number, names] of Object.entries({ ...training, ...familiars })) {
    const page = Number(number), isTraining = Object.hasOwn(training, page);
    const found = await extract(`Annual roll tables on page ${page + 1}`, async () => {
      const runs = await readBookRuns(pdf, page);
      const marks = markers(runs);
      if (marks.length !== names.length * 6) throw new Error("Unexpected number of printed dice results.");
      const labels = resultLabels(runs, marks);
      return names.map((title, i) => {
        const selected = marks.slice(i * 6, i * 6 + 6);
        const rowLabels = labels.slice(i * 6, i * 6 + 6);
        const bottom = rowLabels.at(-1).y - (isTraining ? 7 : 17);
        const rows = tableRows(runs, selected, [1, 2, 3, 4, 5, 6], rowLabels, bottom);
        return { id: tableId(page, i), name: isTraining ? title : `${title} Familiars`, page,
          folder: isTraining ? "Training & Discovery" : "Wycces’ Familiars", formula: "1d6",
          top: rowLabels[0].y + 13, bottom, rows };
      });
    });
    if (found) {
      parts.set(page, found);
      tables.push(...found);
    }
  }
  for (const [page, name] of gearTables) {
    const found = await extract(name, async () => {
      const id = tableId(page, 0);
      const read = async (number, values) => {
        const runs = await readBookRuns(pdf, number);
        const selected = markers(runs).filter(run => run.text.length === 2);
        const labels = resultLabels(runs, selected);
        return { id, name, top: labels[0]?.y + 13, bottom: 52, rows: tableRows(runs, selected, values, labels, 52) };
      };
      return [await read(page, d66.slice(0, 14)), await read(page + 1, d66.slice(14))];
    });
    if (found) {
      parts.set(page, [found[0]]);
      parts.set(page + 1, [found[1]]);
      tables.push({ id: found[0].id, name, page, folder: "Equipment", formula: "1d6 * 10 + 1d6", drawOnce: page === 73,
        rows: found.flatMap(part => part.rows) });
    }
  }
  return { tables, parts };
}

function rollTableHTML(table, uuid, heading) {
  const name = escapeHTML(table.name);
  return `${heading ? `<h4>${name}</h4>` : ""}<p>@UUID[${uuid}]{${name}}</p>
    <table><thead><tr><th scope="col">Roll</th><th scope="col">Result</th></tr></thead><tbody>
    ${table.rows.map(row => `<tr><th scope="row">${row.range[0]}</th><td>${escapeHTML(row.text)}</td></tr>`).join("")}</tbody></table>`;
}

function printedDiceTable(content, { left, top, bottom, title, parallel }) {
  const runs = textRuns(content).filter(run => run.y <= top && run.y > bottom);
  const marks = runs.filter(run => run.x >= left && run.x <= left + 12 && run.height >= 8.6 && /^[1-6]$/.test(run.text))
    .sort((a, b) => b.y - a.y);
  if (marks.length !== 6 || marks.some((mark, index) => Number(mark.text) !== index + 1)) return null;
  const columns = parallel ? [[left + 17, 243], [243, 446]] : [[left + 17, left + 190]];
  const [body, ...otherColumns] = columns.map(([start, end]) => runs.filter(run => run.x >= start && run.x < end));
  const anchors = body.filter(run => run.x <= left + 25 && run.font === marks[0].font && run.height < 8)
    .sort((a, b) => b.y - a.y)
    .filter((row, index, rows) => !index || rows[index - 1].y - row.y > 1);
  if (anchors.length !== 6 || anchors.some((row, index) => row.y < marks[index].y - 1)) return null;
  const rows = anchors.map(({ y }, index) => [body, ...otherColumns].map(column => positionedText(column.filter(run =>
    run.y <= y + 1.5 && run.y > (anchors[index + 1]?.y ?? bottom) + 1.5))));
  if (rows.flat().some(cell => !/\p{L}/u.test(cell))) return null;
  const headings = (parallel ?? ["Result"]).map(heading => `<th scope="col">${escapeHTML(heading)}</th>`).join("");
  return `${title ? `<h4>${escapeHTML(title)}</h4>` : ""}
    <table><thead><tr><th scope="col">Roll</th>${headings}</tr></thead><tbody>
    ${rows.map((row, i) => `<tr><th scope="row">${i + 1}</th>${row.map(cell => `<td>${escapeHTML(cell)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
}

const parallelTables = {
  44: { top: 220, bottom: 53, parallel: ["Silt Kings", "Fennig"] },
  46: { top: 437, bottom: 51, parallel: ["Mineshaft Chamber", "Noteworthy Event"] },
  48: { top: 444, bottom: 156, parallel: ["Mineshaft Chamber", "Noteworthy Event"] }
};

function printedTablePage(content, number, proseFor) {
  const left = { left: 60 }, right = { left: 250 };
  const dice = options => printedDiceTable(content, options);
  if (Object.hasOwn(parallelTables, number)) {
    const layout = parallelTables[number];
    const table = dice({ ...left, ...layout });
    if (table) return proseFor({ bottom: layout.top }) + table + proseFor({ top: layout.bottom });
  }
  if (number === 7) {
    const results = dice({ ...right, top: 355, bottom: 54 });
    if (results) return proseFor({ column: "left", ordered: true }) +
      proseFor({ column: "right", bottom: 355, ordered: true }) + results;
  } else if (number === 8) {
    const sinner = dice({ ...left, top: 316, bottom: 190 });
    const deceiver = dice({ ...right, top: 273, bottom: 147 });
    if (sinner && deceiver) return proseFor({ column: "left", bottom: 316, ordered: true }) + sinner +
      proseFor({ column: "left", top: 190, ordered: true }) +
      proseFor({ column: "right", bottom: 273, ordered: true }) + deceiver +
      proseFor({ column: "right", top: 147, ordered: true });
  } else if (number === 68) {
    const vesture = dice({ ...left, top: 488, bottom: 369 });
    const mind = dice({ ...left, top: 203, bottom: 57, title: "Mind" });
    const body = dice({ ...right, top: 203, bottom: 57, title: "Body" });
    if (vesture && mind && body) return proseFor({ bottom: 488, ordered: true }) + vesture +
      proseFor({ top: 369, bottom: 215, ordered: true }) + mind + body;
  }
  return null;
}

function pageProse(content, page, width, { top = Infinity, bottom = 0, column, ordered = false, wordGap } = {}) {
  const printed = String(page + 1);
  const items = content.items.filter(item => {
    if (!item.transform) return false;
    const [, , , , x, y] = item.transform;
    const text = item.str.trim();
    if ((x < 42 || x > width - 42) && (text === printed || text === printed.repeat(2))) return false;
    return y <= top && y > bottom && (!column || (x < width / 2) === (column === "left"));
  });
  if (ordered) items.sort((a, b) => {
    const dy = b.transform[5] - a.transform[5];
    return Math.abs(dy) > (wordGap === undefined ? .75 : 1.25) ? dy : a.transform[4] - b.transform[4];
  });
  return pageTextHTML({ ...content, items }, page, width, false, false, undefined, false, wordGap)
    .replace(/<h4>([A-Z]) (?=[a-z])/g, "<h4>$1");
}

async function readPage(pdf, number, parts, links, sourceLink, layout = annualJournalLayout) {
  const page = await pdf.getPage(number);
  try {
    const width = page.getViewport({ scale: 1 }).width;
    const content = await page.getTextContent();
    const wordGap = layout >= 2 ? .65 : undefined;
    const proseFor = options => pageProse(content, number, width, { wordGap, ...options });
    let html = "";
    if (parts.length) {
      let top = Infinity;
      for (const part of parts) {
        const prose = proseFor({ top, bottom: part.top, ordered: true });
        html += prose + rollTableHTML(part, links.get(part.id), !prose.includes(`<h4>${escapeHTML(part.name)}</h4>`));
        top = part.bottom;
      }
      html += proseFor({ top, ordered: true });
    } else if (layout >= 2 && ([7, 8, 68].includes(number) || Object.hasOwn(parallelTables, number))) {
      html = printedTablePage(content, number, proseFor) ?? proseFor();
    } else if (number >= 53 && number <= 62) {
      html = proseFor({ column: "left", ordered: true }) + proseFor({ column: "right", ordered: true });
    } else html = proseFor();
    if (!html) throw new Error("Could not read text on this PDF page.");
    const reference = layout >= 2 ? /\b(ds|lh):\s*(\d+)(?:[–-](\d+))?/gi : /\b(ds|lh):(\d+)(?:[–-](\d+))?/gi;
    const linked = html.replace(reference, (label, key, printed) =>
      sourceLink(key.toLowerCase(), Number(printed) + 2, label));
    return `<h3>${sourceLink("annual", number)}</h3>${linked}`;
  } finally {
    page.cleanup();
  }
}

async function createPacks(folder) {
  const variants = Object.entries(journalPacks).map(([key, { label }]) => [key, label, "JournalEntry"]);
  variants.push(["tables", "Roll Tables", "RollTable"]);
  const packs = {};
  for (const [key, label, type] of variants) {
    const existing = game.packs.get(`world.${annualPackName(key)}`);
    if (existing && (existing.documentName !== type || existing.locked)) {
      throw new Error(`Check the type and lock on the Patreon Annual Vol. 1 ${label} compendium.`);
    }
  }
  for (const [order, [key, label, type]] of variants.entries()) {
    const name = annualPackName(key);
    packs[key] = game.packs.get(`world.${name}`) ??
      await foundry.documents.collections.CompendiumCollection.createCompendium({
        name, label, type, ownership: { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "OWNER" }
      });
    if (packs[key].folder?.id !== folder.id) await packs[key].setFolder(folder);
    const sort = (order + 1) * CONST.SORT_INTEGER_DENSITY;
    if (packs[key].sort !== sort) await packs[key].configure({ sort });
  }
  return packs;
}

const bannerArt = {
  adventures: { colors: ["#231610", "#4a2219"], crops: [[25, 422, 188], [41, 625, 196, 200, "#d4b990"]] },
  bestiary: { colors: ["#25151a", "#4a222a"], crops: [[55, 404, 143], [51, 624, 197]] },
  characters: { colors: ["#221a12", "#4b331c"], crops: [[5, 477, 195], [10, 628, 178]] },
  heresy: { colors: ["#1c1a24", "#382842"], crops: [[21, 392, 96, 112], [71, 580, 153]] },
  equipment: { colors: ["#231a11", "#4c2c18"], crops: [[65, 523, 195], [69, 647, 149, 200, "#d4b990"]] },
  tables: { colors: ["#1a1c1b", "#303b34"], crops: [[75, 397, 106, 129], [73, 612, 142]] }
};

async function prepareBanners(packs, pdf, directory, moduleId, ops) {
  const banners = { ...game.settings.get(moduleId, catalogBannerSetting) };
  const failures = [];
  let save, changed = false;
  for (const [key, { colors, crops }] of Object.entries(bannerArt)) {
    const pack = packs[key];
    if (banners[pack.collection] || pack.metadata.banner !== undefined) continue;
    try {
      save ??= await openWebPStore(`${directory}/banners`);
      const illustrations = crops.map(([page, left, height, bottom, ink]) => ({
        bounds: bannerOnly[page] ?? [page, ...images[page].slice(1)], left, height, bottom, ink
      }));
      banners[pack.collection] = await save(key, () =>
        renderIllustratedBanner(pdf, illustrations, { width: 298, height: 420, ops }, colors));
      changed = true;
    } catch (error) {
      console.warn(moduleId, `Could not prepare the ${key} Annual banner.`, error);
      failures.push(journalPacks[key]?.label ?? "Roll Tables");
    }
  }
  if (changed) await game.settings.set(moduleId, catalogBannerSetting, banners);
  return failures;
}

async function annualIndex(pack, moduleId) {
  const entries = await pack?.getIndex({ fields: [`flags.${moduleId}.annualSection`] }) ?? [];
  return new Map(entries.filter(entry => entry.flags?.[moduleId]?.annualSection)
    .map(entry => [entry.flags[moduleId].annualSection, entry._id]));
}

async function sortJournals(packs) {
  const modes = { ...game.settings.get("core", "collectionSortingModes") };
  const changed = Object.keys(journalPacks).map(key => packs[key]).filter(pack => modes[pack.collection] !== "m");
  if (!changed.length) return;
  for (const pack of changed) modes[pack.collection] = "m";
  await game.settings.set("core", "collectionSortingModes", modes);
  for (const pack of changed) pack.initializeTree();
}

export async function importAnnual(pdf, { folder, archiveFolder, moduleId, directory, extract, progress, sourceLink, ops }) {
  const { tables, parts } = await readTables(pdf, extract);
  const packs = await createPacks(folder);
  // Keep journal UUIDs valid when a deleted Annual table is restored.
  const tableSources = tables.map(table => ({ ...table, documentId: table.id.replaceAll("-", "").padStart(16, "0") }));
  const saved = await createBookTables(packs.tables, tableSources, moduleId, "annual", sourceLink, progress);
  const links = new Map(saved.links.map(table => [table.id, table.uuid]));
  const legacy = legacyAnnualPack();
  const previousJournals = await annualIndex(legacy, moduleId);
  let added = 0, migrated = 0, restored = 0, restoredArt = 0, saveImage;
  async function pageArt(number) {
    if (!images[number]) return "";
    const [label, ...bounds] = images[number];
    const path = await extract(label, async () => {
      saveImage ??= await openWebPStore(directory);
      return saveImage(`page-${number}`, async () => {
        const crop = await renderPDFCrop(pdf, [number, ...bounds], {
          width: 298, height: 420, ops: label.endsWith(" map") ? undefined : ops
        }, 1100);
        try { return await encodeWebP(crop); }
        finally { crop.width = crop.height = 0; }
      });
    });
    return path ? `<figure><img src="${escapeHTML(path)}" alt="${escapeHTML(label)}" loading="lazy"></figure>` : "";
  }
  for (const [key, { entries }] of Object.entries(journalPacks)) {
    const pack = packs[key];
    const existing = await annualIndex(pack, moduleId);
    for (const [start, name] of entries) {
      const end = titles[titles.findIndex(([page]) => page === start) + 1]?.[0] ?? 77;
      let journal = existing.has(start) ? await pack.getDocument(existing.get(start)) : undefined;
      if (!journal && previousJournals.has(start)) {
        const old = await legacy.getDocument(previousJournals.get(start));
        journal = await pack.documentClass.create({ ...old.toObject(), folder: null },
          { pack: pack.collection, keepId: true, keepEmbeddedIds: true });
        migrated++;
      }
      const current = new Map(journal ? Array.from(journal.pages, page => [page.getFlag(moduleId, "annualPage"), page]) : []);
      const divisions = adventures[start] ?? [[start, name]];
      const pages = [];
      const updates = [];
      progress(`Reading Annual · ${name}`);
      for (let number = start; number < end; number++) {
        const previous = current.get(number);
        if (previous) {
          const values = { _id: previous.id };
          let html = previous.text.content;
          let reflowText = false;
          if (previous.getFlag(moduleId, "annualJournalLayout") !== annualJournalLayout) {
            const revised = await extract(`layout for ${previous.name}`, async () => {
              const tableParts = parts.get(number) ?? [];
              const original = await readPage(pdf, number, tableParts, links, sourceLink, 1);
              const updated = await readPage(pdf, number, tableParts, links, sourceLink);
              return retainAnnualEdits(html, formatJournalHTML(original), formatJournalHTML(updated));
            });
            reflowText = Boolean(revised && revised !== html);
            if (revised) html = revised;
          }
          if (previous.getFlag(moduleId, "annualMissingArtwork")) {
            const art = await pageArt(number);
            if (art) {
              html = insertAnnualArt(html, art);
              values[`flags.${moduleId}.annualMissingArtwork`] = false;
              restoredArt++;
            }
          }
          if (previous.getFlag(moduleId, "annualJournalLayout") !== annualJournalLayout || html !== previous.text.content) {
            values["text.content"] = await formatAnnualJournal(html, { pdf, number, ops, label: previous.name, reflowText });
            values[`flags.${moduleId}.annualJournalLayout`] = annualJournalLayout;
            updates.push(values);
          }
          continue;
        }
        const html = await extract(`${name} (page ${number + 1})`,
          () => readPage(pdf, number, parts.get(number) ?? [], links, sourceLink));
        if (!html) continue;
        const art = await pageArt(number);
        const [first, title] = divisions.findLast(([page]) => page <= number);
        const pageTitle = number === first ? title : `${title} · p. ${number + 1}`;
        pages.push({ name: pageTitle, type: "text", sort: number * CONST.SORT_INTEGER_DENSITY,
          flags: { [moduleId]: { annualPage: number, annualJournalLayout,
            ...(images[number] && !art ? { annualMissingArtwork: true } : {}) } },
          text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
            content: await formatAnnualJournal(formatJournalHTML(insertAnnualArt(html, art)), { pdf, number, ops, label: pageTitle }) } });
      }
      if (updates.length) await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
      if (!pages.length) continue;
      if (journal) {
        await journal.createEmbeddedDocuments("JournalEntryPage", pages);
        restored += pages.length;
      } else {
        await pack.documentClass.create({ name, pages, sort: start * CONST.SORT_INTEGER_DENSITY,
          flags: { [moduleId]: { annualSection: start } } }, { pack: pack.collection });
        added++;
      }
    }
  }
  if (legacy?.folder?.id === folder.id) await legacy.setFolder(await archiveFolder());
  await sortJournals(packs);
  progress("Extracting Annual compendium banners…");
  const missingBanners = await prepareBanners(packs, pdf, directory, moduleId, ops);
  return { added, migrated, restored, restoredArt, missingBanners, tables: saved.added };
}
