import { createBookTables, positionedText, readBookRuns } from "./book-tables.mjs";
import { formatJournalHTML } from "./journal-format.mjs";
import { pageTextHTML } from "./journal-text.mjs";
import { renderPDFCrop } from "./pdf-artwork.mjs";
import { cleanText, escapeHTML } from "./pdf-text.mjs";
import { encodeWebP, openWebPStore } from "./scene-assets.mjs";

export const annualTitle = "Doomsong Patreon Annual Vol. 1";

const sections = {
  "Guilds & Characters": [
    [5, "Guilds & Characters"], [7, "Feed the Pyre"], [9, "Tinker, Rider & Sharpshooter"],
    [15, "Devout & Specialist"], [20, "Revelations"], [21, "Wycces’ Familiars"]
  ],
  Adventures: [[25, "Sword & Spade"], [41, "Dark Labour"]],
  "Allies & Adversaries": [
    [51, "Allies & Adversaries"], [53, "Centrinel Lythe"], [54, "Cildregast"], [55, "Cyteaen Hound"],
    [56, "Dwarrowsite"], [57, "Erchylldra"], [58, "Fouling Beast"], [59, "Igni"], [60, "Jollie Mab"],
    [61, "Jorgen"], [62, "Lechenne"], [63, "Wyccefinders"]
  ],
  Equipment: [
    [65, "Equipment"], [67, "Confiscated Relics"], [69, "Common Cyteaen Items"], [70, "Common Stygian Items"],
    [71, "Hexed Meals"], [72, "Ossens"], [73, "Six & Thirty Spades"], [75, "Two & Seventy Boots"]
  ]
};

const adventures = {
  25: [[25, "Sword & Spade"], [26, "Overview"], [27, "Strackon-by-Wick"], [28, "The Story So Far"],
    [29, "Market Square"], [31, "The Drunken Duck"], [33, "Drumlin’s Bog"], [35, "Manor House"],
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
  33: ["Drumlin’s Bog map", 47, 90, 251, 203],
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
const titles = Object.values(sections).flat();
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

function pageProse(content, page, width, { top = Infinity, bottom = 0, column, ordered = false } = {}) {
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
    return Math.abs(dy) > .75 ? dy : a.transform[4] - b.transform[4];
  });
  return pageTextHTML({ ...content, items }, page, width)
    .replace(/<h4>([A-Z]) (?=[a-z])/g, "<h4>$1");
}

async function readPage(pdf, number, parts, links, sourceLink) {
  const page = await pdf.getPage(number);
  try {
    const width = page.getViewport({ scale: 1 }).width;
    const content = await page.getTextContent();
    let html = "";
    if (parts.length) {
      let top = Infinity;
      for (const part of parts) {
        const prose = pageProse(content, number, width, { top, bottom: part.top, ordered: true });
        html += prose + rollTableHTML(part, links.get(part.id), !prose.includes(`<h4>${escapeHTML(part.name)}</h4>`));
        top = part.bottom;
      }
      html += pageProse(content, number, width, { top, ordered: true });
    } else if (number >= 53 && number <= 62) {
      html = pageProse(content, number, width, { column: "left", ordered: true }) +
        pageProse(content, number, width, { column: "right", ordered: true });
    } else html = pageProse(content, number, width);
    if (!html) throw new Error("Could not read text on this PDF page.");
    const linked = html.replace(/\b(ds|lh):(\d+)(?:[–-](\d+))?/gi, (label, key, printed) =>
      sourceLink(key.toLowerCase(), Number(printed) + 2, label));
    return `<h3>${sourceLink("annual", number)}</h3>${linked}`;
  } finally {
    page.cleanup();
  }
}

async function createPacks(folder) {
  const variants = [["journals", "Journals", "JournalEntry"], ["tables", "Roll Tables", "RollTable"]];
  const packs = {};
  for (const [key, label, type] of variants) {
    const existing = game.packs.get(`world.doomsong-annual-vol1-${key}`);
    if (existing && (existing.documentName !== type || existing.locked)) {
      throw new Error(`Check the type and lock on the Patreon Annual Vol. 1 ${label} compendium.`);
    }
  }
  for (const [key, label, type] of variants) {
    const name = `doomsong-annual-vol1-${key}`;
    packs[key] = game.packs.get(`world.${name}`) ??
      await foundry.documents.collections.CompendiumCollection.createCompendium({
        name, label, type, ownership: { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "OWNER" }
      });
    if (packs[key].folder?.id !== folder.id) await packs[key].setFolder(folder);
  }
  return packs;
}

export async function importAnnual(pdf, { folder, moduleId, directory, extract, progress, sourceLink, ops }) {
  const { tables, parts } = await readTables(pdf, extract);
  const packs = await createPacks(folder);
  // Keep journal UUIDs valid when a deleted Annual table is restored.
  const tableSources = tables.map(table => ({ ...table, documentId: table.id.replaceAll("-", "").padStart(16, "0") }));
  const saved = await createBookTables(packs.tables, tableSources, moduleId, "annual", sourceLink, progress);
  const links = new Map(saved.links.map(table => [table.id, table.uuid]));
  const pack = packs.journals;
  const index = await pack.getIndex({ fields: [`flags.${moduleId}.annualSection`] });
  const existing = new Map(index.filter(entry => entry.flags?.[moduleId]?.annualSection)
    .map(entry => [entry.flags[moduleId].annualSection, entry._id]));
  const folders = new Map(pack.folders.map(entry => [entry.name, entry.id]));
  let added = 0, restored = 0, restoredArt = 0, saveImage;
  const insertArt = (html, art) => html.includes("</h3>") ? html.replace(/<\/h3>/, `</h3>${art}`) : art + html;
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
  for (const [category, entries] of Object.entries(sections)) {
    if (!folders.has(category)) {
      const folder = await foundry.documents.Folder.create({ name: category, type: "JournalEntry", sorting: "m",
        sort: (Object.keys(sections).indexOf(category) + 1) * CONST.SORT_INTEGER_DENSITY }, { pack: pack.collection });
      folders.set(category, folder.id);
    }
    for (const [start, name] of entries) {
      const end = titles[titles.findIndex(([page]) => page === start) + 1]?.[0] ?? 77;
      const journal = existing.has(start) ? await pack.getDocument(existing.get(start)) : undefined;
      const current = new Map(journal ? Array.from(journal.pages, page => [page.getFlag(moduleId, "annualPage"), page]) : []);
      const divisions = adventures[start] ?? [[start, name]];
      const pages = [];
      progress(`Reading Annual · ${name}`);
      for (let number = start; number < end; number++) {
        const previous = current.get(number);
        if (previous) {
          if (previous.getFlag(moduleId, "annualMissingArtwork")) {
            const art = await pageArt(number);
            if (art) {
              await previous.update({ "text.content": insertArt(previous.text.content, art),
                [`flags.${moduleId}.annualMissingArtwork`]: false });
              restoredArt++;
            }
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
          flags: { [moduleId]: { annualPage: number, ...(images[number] && !art ? { annualMissingArtwork: true } : {}) } },
          text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
            content: formatJournalHTML(insertArt(html, art)) } });
      }
      if (!pages.length) continue;
      if (journal) {
        await journal.createEmbeddedDocuments("JournalEntryPage", pages);
        restored += pages.length;
      } else {
        await pack.documentClass.create({ name, pages, sort: start * CONST.SORT_INTEGER_DENSITY,
          folder: folders.get(category), flags: { [moduleId]: { annualSection: start } } }, { pack: pack.collection });
        added++;
      }
    }
  }
  return { added, restored, restoredArt, tables: saved.added };
}
