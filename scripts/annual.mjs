import { createBookTables, positionedText, readBookRuns } from "./book-tables.mjs";
import { importAnnualNative } from "./annual-native.mjs";
import { catalogBannerSetting, renderIllustratedBanner } from "./catalog-art.mjs";
import { annualJournalLayout, formatAnnualJournal, insertAnnualArt, retainAnnualEdits } from "./annual-journal-format.mjs";
import { formatJournalHTML } from "./journal-format.mjs";
import { pageTextHTML } from "./journal-text.mjs";
import { renderPDFCrop } from "./pdf-artwork.mjs";
import { cleanText, escapeHTML, textRuns } from "./pdf-text.mjs";
import { encodeWebP, openWebPStore } from "./scene-assets.mjs";

export const annualTitle = "Doomsong Patreon Annual Vol. 1";

const journalPacks = {
  "adventure-guide": { label: "Adventures", entries: [[25, "Sword & Spade", 38], [41, "Dark Labour", 50]] },
  templates: { label: "Creature Templates", entries: [[54, "Cildregast", 55], [59, "Igni", 60]] },
  "character-guide": { label: "Character Options", entries: [[5, "Guilds & Characters", 7], [7, "Feed the Pyre", 9]] },
  "heresy-guide": { label: "Heresy & Familiars", entries: [[20, "Revelations", 21], [21, "Wycces’ Familiars", 22]] }
};
const nativePacks = {
  npcs: { label: "Bestiary", type: "Actor" },
  abilities: { label: "Abilities", type: "Item" },
  items: { label: "Equipment & Relics", type: "Item" },
  tables: { label: "Roll Tables", type: "RollTable" }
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
  54: [54, 92, 23, 259, 154],
  59: [59, 58, 27, 193, 170],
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
const annualPackName = key => `doomsong-annual-vol1-${key}`;
const retiredJournalKeys = ["journals", "adventures", "bestiary", "characters", "heresy", "equipment"];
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
      tables.push({ id: found[0].id, name, page, folder: "Equipment", formula: "1d6 * 10 + 1d6", drawOnce: true,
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
  variants.push(...Object.entries(nativePacks).map(([key, { label, type }]) => [key, label, type]));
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
        name, label, type, ownership: { PLAYER: key === "abilities" ? "OBSERVER" : "NONE",
          TRUSTED: key === "abilities" ? "OBSERVER" : "NONE", ASSISTANT: "OWNER" }
      });
    if (packs[key].folder?.id !== folder.id) await packs[key].setFolder(folder);
    const sort = (order + 1) * CONST.SORT_INTEGER_DENSITY;
    if (packs[key].sort !== sort) await packs[key].configure({ sort });
  }
  return packs;
}

const bannerArt = {
  "adventure-guide": { colors: ["#231610", "#4a2219"], crops: [[25, 422, 188], [41, 625, 196, 200, "#d4b990"]] },
  npcs: { colors: ["#25151a", "#4a222a"], crops: [[55, 404, 143], [51, 624, 197]] },
  "character-guide": { colors: ["#221a12", "#4b331c"], crops: [[5, 542, 195]] },
  "heresy-guide": { colors: ["#1c1a24", "#382842"], crops: [[21, 392, 96, 112], [71, 580, 153]] },
  templates: { colors: ["#1f1d1a", "#3e322f"], crops: [[54, 425, 165], [59, 647, 183, 200, "#d4b990"]] },
  abilities: { colors: ["#231b16", "#413027"], crops: [[10, 548, 187]] },
  items: { colors: ["#231a11", "#4c2c18"], crops: [[65, 523, 195], [69, 647, 149, 200, "#d4b990"]] },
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
      failures.push((journalPacks[key] ?? nativePacks[key]).label);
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

const additionalTables = {
  7: ["Divine Intervention"], 8: ["Sinner Goals", "Deceiver Goals"],
  32: ["Drunken Gossip"], 36: ["Overhear at the Manor House"], 44: ["Silt King Hideout · Random NPCs"],
  46: ["Terrible Sights, Terrible Deeds · Upper Mineshafts"],
  48: ["Terrible Sights, Terrible Deeds · Lower Mineshafts"],
  68: ["Aeon’s Vesture · Old Age", "Nine-toothed Gnash · Mind", "Nine-toothed Gnash · Body"]
};

function printedResultContents(table) {
  const columns = [...table.querySelectorAll("thead th")].slice(1).map(cell => cell.textContent);
  return [...table.querySelectorAll("tbody tr")].map(row => {
    const [number, ...cells] = [...row.cells].map(cell => cleanText(cell.textContent));
    return { number: Number(number), name: cells[0], text: cells.map((cell, j) =>
      cells.length > 1 ? `${columns[j]}. ${cell}` : cell).join("\n") };
  });
}

async function readAdditionalTables(pdf, extract, sourceLink) {
  const tables = [];
  for (const [number, names] of Object.entries(additionalTables)) {
    const page = Number(number);
    const found = await extract(`Annual dice tables on page ${page + 1}`, async () => {
      const template = document.createElement("template");
      template.innerHTML = formatJournalHTML(await readPage(pdf, page, [], new Map(), sourceLink));
      const sources = [...template.content.querySelectorAll("table")];
      if (sources.length !== names.length) throw new Error("Could not verify the printed table layout.");
      return sources.map((source, index) => {
        const rows = printedResultContents(source).map(({ number, name, text }, i) => {
          if (number !== i + 1 || !name || !text) throw new Error("A printed dice result is missing.");
          return { range: [number, number], label: name.split(/\.\s/)[0].slice(0, 65), text };
        });
        if (rows.length !== 6) throw new Error("Could not verify all six dice results.");
        const folder = page < 9 ? "Feed the Pyre" : page < 41 ? "Sword & Spade" : page < 51 ? "Dark Labour" : "Equipment";
        return { id: `annual-inline-${page}-${index}`, page, name: names[index], folder, formula: "1d6", rows };
      });
    });
    if (found) tables.push(...found);
  }
  return tables;
}

function compendiumLink(uuid, label) {
  return `@UUID[${uuid}]{${escapeHTML(label)}}`;
}

function nativeList(entries) {
  return entries.length ? `<ul>${entries.map(([name, entry]) =>
    `<li>${compendiumLink(entry.uuid, name)}</li>`).join("")}</ul>` : "";
}

function appendTableLinks(content, links, title) {
  const missing = links.filter(link => !content.includes(link.uuid));
  if (!missing.length) return content;
  const template = document.createElement("template");
  template.innerHTML = content;
  const root = template.content.querySelector(".doomsong-journal-copy") ?? template.content;
  const group = document.createElement("section");
  group.innerHTML = `<h4>${escapeHTML(title)}</h4>${nativeList(missing.map(link => [link.name, link]))}`;
  root.append(group);
  return template.innerHTML;
}

function addFamiliarLinks(content, links) {
  return appendTableLinks(content, links.filter(table => table.page >= 22 && table.page <= 24), "Familiar Roll Tables");
}

function addTrainingLinks(content, links) {
  return appendTableLinks(content, links.filter(table => table.page === 9 || table.page === 15), "Training & Discovery");
}

async function swordBodyguards(pdf) {
  const page = await pdf.getPage(39);
  try {
    return pageProse(await page.getTextContent(), 39, page.getViewport({ scale: 1 }).width,
      { top: 244, wordGap: .65 });
  } finally {
    page.cleanup();
  }
}

function linkPrintedTables(html, tables, keepEdits = false) {
  if (!tables.length) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const drawn = [...template.content.querySelectorAll("table")];
  if (drawn.length !== tables.length) return html;
  if (tables.some(table => template.content.textContent.includes(table.uuid))) return html;
  for (const [index, table] of drawn.entries()) {
    const linked = tables[index];
    const paragraph = document.createElement("p");
    paragraph.className = "doomsong-annual-table-link";
    paragraph.innerHTML = compendiumLink(linked.uuid, linked.name);
    const rows = keepEdits ? printedResultContents(table) : [];
    const customized = keepEdits && (rows.length !== linked.rows.length || rows.some((row, i) =>
      row.number !== linked.rows[i].range[0] || row.text !== linked.rows[i].text));
    if (customized) table.before(paragraph);
    else table.replaceWith(paragraph);
  }
  return template.innerHTML;
}

async function refreshAnnualResults(pack, tables, moduleId) {
  const index = await pack.getIndex({ fields: [`flags.${moduleId}.pdfTable`] });
  const ids = new Map(index.map(entry => [entry.flags?.[moduleId]?.pdfTable, entry._id]));
  for (const table of tables) {
    if (!table.drawOnce && !table.rows.some(row => row.documentUuid || row.link)) continue;
    const document = await pack.getDocument(ids.get(table.id));
    if (!document) continue;
    if (table.drawOnce && document.replacement) await document.update({ replacement: false });
    const updates = [];
    for (const row of table.rows) {
      const result = Array.from(document.results).find(result => result.name === row.label && result.range.join() === row.range.join());
      if (!result || result.documentUuid) continue;
      if (row.documentUuid && result.type === "text") {
        updates.push({ _id: result.id, type: "document", documentUuid: row.documentUuid });
      } else if (row.link && !result.description?.includes(row.link)) {
        updates.push({ _id: result.id, description: `${result.description ?? ""}<p>${compendiumLink(row.link, row.label)}</p>` });
      }
    }
    if (updates.length) await document.updateEmbeddedDocuments("TableResult", updates);
  }
}

export async function importAnnual(pdf, { folder, archiveFolder, moduleId, directory, extract, progress, sourceLink, pdfjs }) {
  const { OPS: ops } = pdfjs;
  const { tables, parts } = await readTables(pdf, extract);
  const additional = await readAdditionalTables(pdf, extract, sourceLink);
  const packs = await createPacks(folder);
  const indexedTables = await packs.tables.getIndex({ fields: [`flags.${moduleId}.pdfTable`] });
  const tableIds = new Map(indexedTables.map(entry => [entry.flags?.[moduleId]?.pdfTable, entry._id]));
  const tableSources = [...tables, ...additional].map(table => ({ ...table, documentId: table.id.replaceAll("-", "").padStart(16, "0") }));
  const extraFor = page => additional.filter(table => table.page === page).map(table => ({
    ...table, uuid: packs.tables.getUuid(tableIds.get(table.id) ?? tableSources.find(source => source.id === table.id).documentId)
  }));
  progress("Reading native Annual actors, equipment and abilities…");
  const native = await importAnnualNative(pdf, pdfjs, { packs, moduleId, directory, extract, sourceLink,
    gearTables: tables.filter(table => table.drawOnce),
    readPage: async number => linkPrintedTables(formatJournalHTML(await readPage(pdf, number, [], new Map(), sourceLink)), extraFor(number))
  });
  for (const table of tableSources) {
    if (native.gearResults.has(table.id)) {
      table.rows = table.rows.map((row, i) => ({ ...row, documentUuid: native.gearResults.get(table.id)[i] }));
    } else if (table.folder === "Training & Discovery") {
      table.rows = table.rows.map(row => ({ ...row, link: native.playerAbilities.linked.get(row.label)?.uuid }));
    }
  }
  const saved = await createBookTables(packs.tables, tableSources, moduleId, "annual", sourceLink, progress);
  await refreshAnnualResults(packs.tables, tableSources, moduleId);
  const links = new Map(saved.links.map(table => [table.id, table.uuid]));
  const previousPacks = retiredJournalKeys.map(key => game.packs.get(`world.${annualPackName(key)}`))
    .filter(pack => pack?.documentName === "JournalEntry");
  const previousJournals = new Map();
  for (const pack of previousPacks) {
    for (const [start, id] of await annualIndex(pack, moduleId)) previousJournals.set(start, { pack, id });
  }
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
    for (const [start, name, end] of entries) {
      let journal = existing.has(start) ? await pack.getDocument(existing.get(start)) : undefined;
      if (!journal && previousJournals.has(start)) {
        const { pack: previousPack, id } = previousJournals.get(start);
        const old = (await previousPack.getDocument(id)).toObject();
        old.pages = old.pages.filter(page => {
          const number = page.flags?.[moduleId]?.annualPage;
          return !number || (number >= start && number < end && number !== 37 && number !== 49);
        });
        journal = await pack.documentClass.create({ ...old, folder: null },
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
          html = linkPrintedTables(html, extraFor(number), true);
          if (number === 21) html = addFamiliarLinks(html, saved.links);
          if (number === 6) html = addTrainingLinks(html, saved.links);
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
        const html = await extract(`${name} (page ${number + 1})`, async () => {
          if (number === 37 || number === 49) {
            const scene = Array.from(native.npc.linked).filter(([, actor]) => actor.folder === name);
            const legacyText = number === 37 && scene.length === 4 ? await swordBodyguards(pdf) : "";
            if (scene.length === (number === 37 ? 4 : 2)) return `<h3>${sourceLink("annual", number)}</h3>${nativeList(scene)}${legacyText}`;
            // A partial import still points the GM to each printed actor page.
            const sourcePages = number === 37 ? [37, 38, 39, 40] : [49, 50];
            return `<h3>${sourceLink("annual", number)}</h3>${nativeList(scene)}<p>${sourcePages
              .map(page => sourceLink("annual", page)).join(" · ")}</p>${number === 37 ? await swordBodyguards(pdf) : ""}`;
          }
          let content = formatJournalHTML(await readPage(pdf, number, parts.get(number) ?? [], links, sourceLink));
          content = linkPrintedTables(content, extraFor(number));
          if (number === 21) content = addFamiliarLinks(content, saved.links);
          if (number === 6) content = addTrainingLinks(content, saved.links);
          return content;
        });
        if (!html) continue;
        const art = await pageArt(number);
        const [first, title] = divisions.findLast(([page]) => page <= number);
        const pageTitle = number === first ? title : `${title} · p. ${number + 1}`;
        pages.push({ name: pageTitle, type: "text", sort: number * CONST.SORT_INTEGER_DENSITY,
          flags: { [moduleId]: { annualPage: number, annualJournalLayout,
            ...(images[number] && !art ? { annualMissingArtwork: true } : {}) } },
          text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
            content: await formatAnnualJournal(insertAnnualArt(formatJournalHTML(html), art), { pdf, number, ops, label: pageTitle }) } });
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
  for (const legacy of previousPacks) {
    if (legacy.folder?.id === folder.id) await legacy.setFolder(await archiveFolder());
  }
  await sortJournals(packs);
  progress("Extracting Annual compendium banners…");
  const missingBanners = await prepareBanners(packs, pdf, directory, moduleId, ops);
  return { added, migrated, restored, restoredArt, missingBanners, tables: saved.added,
    actors: native.npc.added, abilities: native.playerAbilities.added, items: native.items.added };
}
