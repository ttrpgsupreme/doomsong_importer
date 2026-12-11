import { isManagedArtwork, tableCatalogIcon } from "./catalog-icons.mjs";
import { readStrictly } from "./extraction.mjs";
import { cleanText, escapeHTML, joinRuns, textRuns } from "./pdf-text.mjs";

export async function readBookRuns(pdf, number) {
  const page = await pdf.getPage(number);
  try {
    const seen = new Map();
    return textRuns(await page.getTextContent()).filter(run => {
      const key = `${run.x.toFixed(1)}:${run.y.toFixed(1)}:${run.text}`;
      if (!run.text.trim()) return false;
      if (seen.has(key)) {
        seen.get(key).emphasis = true;
        return false;
      }
      seen.set(key, run);
      return true;
    });
  } finally {
    page.cleanup();
  }
}

export function positionedLines(runs) {
  const lines = [];
  for (const run of [...runs].sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && line[0].y - run.y < 1.6) line.push(run);
    else lines.push([run]);
  }
  return lines.map(line => {
    line.sort((a, b) => a.x - b.x);
    return { y: line[0].y, text: cleanText(joinRuns(line).map(run => run.text).join(" ")) };
  });
}

export function positionedText(runs) {
  return cleanText(positionedLines(runs).map(line => line.text).join(" "));
}

function completeGroups(markers, first, last) {
  const groups = [];
  let active = [];
  let next = first;
  for (const marker of markers) {
    if (marker.range[0] === first) {
      active = [];
      next = first;
    }
    if (marker.range[0] !== next || marker.range[1] > last) continue;
    active.push(marker);
    next = marker.range[1] + 1;
    if (next === last + 1) groups.push(active);
  }
  return groups;
}

function ranges(runs, first, last) {
  return completeGroups(runs.filter(run => /^\d+(?:[-–]\d+)?$/.test(run.text.trim()))
    .sort((a, b) => b.y - a.y).map(run => {
      const [low, high = low] = run.text.trim().split(/[-–]/).map(Number);
      return { ...run, range: [low, high] };
    }), first, last);
}

function textGroups(lines, gap) {
  const groups = [];
  for (const line of lines) {
    const current = groups.at(-1);
    if (current && current.at(-1).y - line.y <= gap) current.push(line);
    else groups.push([line]);
  }
  return groups;
}

export { extract as readPositionedTables };

function extract(runs, layout) {
  const { marker: [left, right], body: [start, end], top = 640, bottom = 45, first = 1, last = 6,
    font = 9, bodyFont = 7.7, gap = 10.6 } = layout;
  const markers = runs.filter(r => r.x >= left && r.x < right && r.y < top && r.y > bottom &&
    Math.abs(r.height - font) < 1);
  const lines = positionedLines(runs.filter(r => r.x >= start && r.x < end && r.y <= top && r.y >= bottom &&
    r.height > 4 && r.height < bodyFont));
  const blocks = textGroups(lines, gap);
  return ranges(markers, first, last).flatMap(group => {
    const rows = group.map(({ y, range }) => {
      const block = blocks.find(lines => y <= lines[0].y + 2.5 && y >= lines.at(-1).y - 2.5);
      return { range, text: block?.map(line => line.text).join(" "), block };
    });
    if (rows.some(row => !row.text) || new Set(rows.map(row => row.block)).size !== rows.length) return [];
    return [{ y: group[0].y, rows: rows.map(({ range, text }) => ({ range, text })) }];
  });
}


const fixHeading = text => text.replace(/\b([A-Z]) +(?=[a-z])/g, "$1")
  .replace(/Of ficer/g, "Officer").replace(/Clif fs/g, "Cliffs");

const referenceTableLayouts = [
  [117, "Advancement", [["Training", 0], ["Discovery", 1]]],
  [118, "Discovery Tables", [["Alchemical Discovery", 0], ["Erudite Discovery", 1], ["Medical Discovery", 2]]],
  [119, "Combat Training Tables", ["Finesse", "Brutality", "Skirmishing", "Support", "Warfare"]
    .map((name, group) => [`${name} Combat Training`, group])],
  [170, "Empowerment", [["Chance: Skull", 0, 77, 157], ["Chance: Crest", 0, 157, 246]]],
  [172, "Empowerment", [["Feast", 0]]],
  [174, "Empowerment", [["Frenzy: Sacrament", 0, 79, 254], ["Frenzy: Vengeful Sacrament", 0, 254, 436]]],
  [182, "Empowerment", [["Oblivion", 0]]],
  [184, "Empowerment", [["Panic: Bonfire", 0, 77, 245]]],
  [190, "Empowerment", [["Toil: The Wheel", 0]]],
  [192, "Empowerment", [["Voracity: Other", 0, 80, 198], ["Voracity: Landed", 0, 198, 314], ["Voracity: Royalty", 0, 314, 441]]]
];

export async function readReferenceTables(pdf, extract = readStrictly) {
  const tables = [];
  for (const [page, folder, layouts] of referenceTableLayouts) {
    const source = await extract(`${folder} tables on PDF page ${page}`, async () => {
      const runs = await readBookRuns(pdf, page);
      const markers = runs.filter(run => run.x >= 55 && run.x < 73 && run.y >= 51 && run.height >= 8.2 && run.height < 10);
      const groups = ranges(markers, 1, 6);
      if (groups.length !== Math.max(...layouts.map(([, group]) => group)) + 1) {
        throw new Error(`Could not verify the roll table ranges on PDF page ${page}.`);
      }
      return { runs, groups };
    });
    if (!source) continue;
    const { runs, groups } = source;
    for (const [name, group, left = 77, right = 439] of layouts) {
      const parsed = await extract(`${name} table on PDF page ${page}`, () => {
        const boundaries = name === "Discovery" ? [140, 128, 67, 51] : null;
        const rows = groups[group].map(({ y, range }, index, marks) => {
          const upper = boundaries?.[index] ?? (index ? (marks[index - 1].y + y) / 2 : y + (page <= 119 ? 7 : 12));
          const lower = boundaries?.[index + 1] ?? (index < marks.length - 1 ? (marks[index + 1].y + y) / 2 : y - 12);
          const body = runs.filter(run => run.x >= left && run.x < right && run.y <= upper && run.y > lower &&
            (run.height >= 4 && run.height < 7.7 || page === 117 && run.height < 10));
          const text = positionedText(body);
          const label = boundaries && index === 1 ? name : text.split(/\.(?: |$)/)[0];
          return { range, text, label };
        });
        if (rows.some(row => !row.text)) throw new Error(`Could not read all results for ${name} on PDF page ${page}.`);
        const combined = [];
        for (const row of rows) {
          const prior = combined.at(-1);
          if (name === "Chance: Skull" && prior?.text === row.text) prior.range = [prior.range[0], row.range[1]];
          else combined.push(row);
        }
        return { id: `reference-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`,
          name, page, folder, formula: "1d6", rows: combined };
      });
      if (parsed) tables.push(parsed);
    }
  }
  return tables;
}

function lifePathName(runs, start, end, y) {
  const headings = runs.filter(r => r.x >= start && r.x < end && r.y > y + 7 && r.height >= 26 &&
    r.height <= 53 && r.text !== "Paths" && r.text.length > 1).sort((a, b) => a.y - b.y);
  if (!headings.length) return "";
  const top = Math.max(...headings.map(heading => heading.y));
  return fixHeading(positionedLines(headings.filter(heading => heading.y > top - 24)).map(line => line.text).join(" "));
}

export async function readCoreTables(pdf, progress) {
  const result = [];
  for (let page = 26; page <= 78; page++) {
    progress(`Reading Life Paths · page ${page - 2}`);
    const runs = await readBookRuns(pdf, page);
    const columns = [{ marker: [58, 71], body: [73, 439], heading: [40, 239] },
      { marker: [246, 269], body: [270, 438], heading: [239, 442] }];
    for (const [column, layout] of columns.entries()) {
      if (page <= 32 && column) continue;
      if (page >= 33 && !column) layout.body[1] = 239;
      const sections = extract(runs, { ...layout, top: page === 26 ? 380 : 470,
        bottom: page === 26 ? 195 : 53 });
      for (const [index, section] of sections.entries()) {
        const title = page === 26 ? "Origin" : page === 35 ? "Marked" :
          page === 57 && column ? "A Place in the World" : lifePathName(runs, ...layout.heading, section.y);
        if (!title) continue;
        const suffix = page === 35 ? (column ? "Skull" : "Crest") :
          page === 56 ? (index ? "Treatment" : "Injury") :
          sections.length > 1 ? `${index + 1}` : "";
        const name = suffix ? `${title} · ${suffix}` : title;
        const note = page === 35 ? "Follow the Doomcoin branch in the book. Mark used results and consult the printed rule when one repeats." :
          page === 57 && column ? (index
            ? "Roll twice. Choose a result for Menalty or Landed characters. Use the lower result for other characters."
            : "Roll twice. Choose a result for Landed characters. Use the lower result for other characters.") : "";
        result.push({ ...section, id: `life-${page}-${column}-${index}`, page, name, note,
          folder: "Life Paths", formula: "1d6", drawOnce: page === 35 || (page === 57 && !column) || title === "Dread Relic" });
      }
    }
  }
  // The printed zodiac uses outlined numerals and names embedded in its illustrations.
  for (const [page, name, patrons] of [
    [48, "Dread Heresy Zodiac", ["Toil", "Rot", "Honour", "Panic", "Hope", "Voracity"]],
    [49, "Sublime Heresy Zodiac", ["Feast", "Frenzy", "Oblivion", "Perception", "Justice", "Chance"]]
  ]) {
    result.push({ page, name, id: `zodiac-${page}`, folder: "Life Paths", formula: "1d6",
      rows: patrons.map((text, index) => ({ text, range: [index + 1, index + 1] })) });
  }
  for (const [page, name, top, bottom] of [
    [172, "Feast Vow", 360, 272], [182, "Oblivion Vow", 166, 68], [184, "Panic Vow", 138, 61],
    [190, "Toil Vow", 101, 54], [192, "Voracity Vow", 205, 65]
  ]) {
    const [table] = extract(await readBookRuns(pdf, page), { marker: [56, 72], body: [77, 239], top, bottom });
    if (table) result.push({ ...table, page, name, id: `vow-${page}`, folder: "Occult Vows", formula: "1d6" });
  }
  return result;
}

const ADVENTURE_CHECKS = [
  [44, "Toothworms Cures", [58, 68], [80, 237], 172, 65],
  [44, "Murrain’s Grippe Cures", [247, 258], [271, 435], 172, 65],
  [45, "Gilded Choler Cures", [55, 68], [78, 237], 218, 65],
  [45, "Hare Pox Cures", [249, 260], [270, 435], 218, 65],
  [59, "Aegragus’ Fury", [55, 68], [79, 441], 319, 245],
  [83, "Collow’s Gogge Weather", [59, 70], [76, 441], 467, 351],
  [83, "Collow’s Gogge Minor Locations", [59, 70], [76, 441], 212, 64],
  [121, "Nithemest Wasp Dreams", [59, 70], [76, 441], 391, 235],
  [121, "Nithemest Minor Locations", [59, 70], [76, 441], 201, 56],
  [207, "Bultchways Passages", [59, 70], [76, 441], 199, 63],
  [57, "Adram’s Wode Minor Locations", [58, 71], [77, 443], 248, 91],
  [101, "Forest of Modren Minor Locations", [58, 71], [77, 443], 224, 80],
  [141, "No-Fly Forest Minor Locations", [58, 71], [77, 443], 208, 53],
  [189, "Wyrekin Wood Minor Locations", [58, 71], [77, 443], 224, 88],
  [103, "Abandoned Well Disturbing Noises", [58, 71], [77, 443], 397, 251],
  [123, "Hidden Spring Cache", [58, 71], [77, 443], 187, 64],
  [127, "Pest House Items", [58, 71], [77, 443], 259, 119],
  [131, "Shrine of the Blood Nests", [58, 71], [77, 443], 450, 320],
  [173, "Langr-balg’s Mood and Toll", [58, 71], [77, 443], 535, 393],
  [225, "Leech Market On Watch", [58, 71], [77, 443], 588, 439, 7],
  [225, "Leech Market Sit and Talk", [58, 71], [77, 443], 193, 54],
  [20, "First Session", [58, 71], [77, 239], 327, 62],
  [20, "Meeting at the Guildhall", [251, 263], [268, 444], 258, 55],
  [21, "Meeting on the Road · Adram’s Wode", [55, 69], [77, 238], 468, 376],
  [21, "Meeting on the Road · No-Fly Forest", [246, 260], [264, 444], 468, 376],
  [21, "Meeting on the Road · Collow’s Gogge", [55, 69], [77, 238], 352, 261],
  [21, "Meeting on the Road · Wyrekin Wood", [246, 260], [264, 444], 352, 261],
  [21, "Meeting on the Road · Forest of Modren", [55, 69], [77, 238], 237, 144],
  [21, "Meeting on the Road · Nithemest", [246, 260], [264, 444], 237, 144],
  [21, "Meeting on the Road · The Bultchways", [55, 69], [77, 444], 124, 52],
  [91, "Flothering Downs Treasure", [58, 71], [77, 443], 561, 449],
  [91, "Silver Hooks", [58, 71], [77, 443], 373, 249],
  [105, "Convent Sarcophagi", [58, 71], [77, 443], 281, 221],
  [123, "Hidden Spring Hex Effects", [111, 121], [134, 442], 457, 311],
  [137, "Varp Sect Meeting", [58, 71], [77, 443], 344, 209],
  [161, "Burnt House Search", [59, 71], [77, 443], 485, 390, 7],
  [183, "Mad Baker’s Activity · Fields", [58, 71], [77, 326], 526, 389],
  [183, "Mad Baker’s Mood · Fields", [58, 71], [328, 443], 526, 389],
  [185, "Mad Baker’s Activity · Mill", [58, 71], [77, 325], 530, 393],
  [185, "Mad Baker’s Mood · Mill", [58, 71], [325, 443], 530, 393],
  [197, "Pillory Cliffs Dangers", [58, 71], [77, 443], 518, 365],
  [199, "Ranting Lord’s Feeding", [58, 71], [77, 443], 403, 318],
  [199, "Pillory Cliffs Abscess Event", [58, 71], [77, 443], 286, 175]
];

const ADVENTURE_REGION_GUIDES = [
  [57, "Adram’s Wode"], [83, "Collow’s Gogge"], [101, "Forest of Modren"], [121, "Nithemest"],
  [141, "No-Fly Forest"], [157, "River Gredge"], [189, "Wyrekin Wood"], [207, "The Bultchways"]
];

function encounterRows(runs, cover) {
  const lines = positionedLines(runs.filter(r => r.x >= 444 && r.x < 461 && r.height > 7 && r.height < 8.9));
  const dashes = runs.filter(r => r.x >= 460 && /^-{3,}$/.test(r.text)).sort((a, b) => b.y - a.y);
  if (cover.length !== dashes.length) return [];
  return ranges(lines.map(line => ({ ...line, text: line.text.replace(/\s/g, "") })), 2, 12)
    .map(group => group.map(({ y, range }) => {
      const position = dashes.findIndex(dash => Math.abs(dash.y - y) < 2.7);
      return { range, ...cover[position] };
    })).find(rows => rows.every(row => row.text)) ?? [];
}

function coverEncounters(runs) {
  return runs.filter(r => r.x > 1245 && r.x < 1270 && /^-{4,}$/.test(r.text))
    .sort((a, b) => b.y - a.y).map(dash => {
      const name = positionedText(runs.filter(r => r.x > 1273 && r.x < 1374 && Math.abs(r.y - dash.y) < 3));
      const reference = runs.find(r => r.x >= 1374 && Math.abs(r.y - dash.y) < 3 &&
        /^(lh|ds):\d+$/i.test(r.text.replace(/\s/g, "")));
      return { text: name, source: reference?.text.replace(/\s/g, "") };
    });
}

export function randomLoot(runs) {
  const markers = runs.filter(r => r.x >= 60 && r.x < 69 && r.y < 565 && /^[1-6]{2}$/.test(r.text));
  if (markers.length !== 36) return [];
  const rows = [];
  for (const [index, [left, right]] of [[78, 195], [195, 312], [312, 444]].entries()) {
    for (const marker of markers) {
      const wide = Number(marker.text) >= 65;
      const text = positionedText(runs.filter(r => r.x >= (wide ? 78 : left) && r.x < (wide ? 444 : right) &&
        r.y > marker.y - 4 && r.y < marker.y + 5 && r.height < 8));
      if (!text) return [];
      const value = (index * 2 + 1) * 100 + Number(marker.text);
      rows.push({ text, range: [value, value + 100] });
    }
  }
  // The two selector faces share a column. Use separate ranges so they cannot overlap other d66 results.
  return rows.flatMap(({ text, range: [low, high] }) => [{ text, range: [low, low] }, { text, range: [high, high] }]);
}

export function abscessExits(runs) {
  const columns = [70, 129, 188, 248, 308, 368, 434];
  const rows = runs.filter(run => run.x >= 56 && run.x <= 62 && run.y >= 72 && run.y < 195 &&
    /^[1-6]$/.test(run.text)).sort((a, b) => b.y - a.y);
  if (rows.length !== 6) return [];
  return rows.flatMap(row => columns.slice(0, -1).map((left, column) => {
    const value = Number(row.text) * 10 + column + 1;
    const text = positionedText(runs.filter(run => run.x >= left && run.x < columns[column + 1] &&
      run.y >= row.y - 9 && run.y <= row.y + 5 && run.height < 8));
    return { text, range: [value, value] };
  })).filter(row => row.text);
}

export async function readAdventureTables(pdf, locations, progress) {
  const result = [];
  const pages = new Map();
  async function read(page) {
    if (!pages.has(page)) pages.set(page, await readBookRuns(pdf, page));
    return pages.get(page);
  }
  const front = await read(2);
  const key = coverEncounters(front);
  const loot = extract(front, { marker: [27, 34], body: [38, 151], first: 2, last: 12, font: 7 });
  for (const [index, table] of loot.entries()) {
    const name = ["Plague Corpse Loot", "Bultchways Loot", "Lethean Treasures"][index];
    result.push({ ...table, page: 2, id: `cover-loot-${index}`, name, folder: "Loot", formula: "2d6" });
  }
  const extraLoot = randomLoot(await read(339));
  if (extraLoot.length) result.push({ page: 339, id: "random-loot", name: "Random Loot", folder: "Loot",
    formula: "1d6 * 100 + 1d6 * 10 + 1d6", rows: extraLoot });
  const exits = abscessExits(await read(209));
  if (exits.length === 36) result.push({ page: 209, id: "abscess-exits", name: "Bultchways Abscess Exits",
    folder: "The Bultchways", formula: "1d6 * 10 + 1d6",
    note: "The first die selects the row and the second selects the column.", rows: exits });
  for (const [page, name, marker, body, top, bottom, font] of ADVENTURE_CHECKS) {
    const details = name === "Hidden Spring Hex Effects" ? { gap: 12.5, bodyFont: 9.7 } : {};
    const [table] = extract(await read(page), { marker, body, top, bottom, font, ...details });
    if (table) result.push({ ...table, page, id: `check-${page}-${name}`, name, folder: "Adventure Events", formula: "1d6" });
  }
  const omens = await read(25);
  for (const [index, [top, bottom]] of [[530, 400], [389, 250], [240, 105]].entries()) {
    const [table] = extract(omens, { marker: [58, 69], body: [77, 440], top, bottom });
    if (table) result.push({ ...table, page: 25, id: `omen-${index}`, name: `Dark Omens · ${index + 1}`,
      folder: "Dark Omens", formula: "1d6", drawOnce: true });
  }
  result.push({ page: 25, id: "omen-finale", name: "Dark Omens · Finale", folder: "Dark Omens", formula: "1d1",
    rows: [{ range: [1, 1], text: positionedText(omens.filter(r => r.x >= 60 && r.x < 440 && r.y >= 67 && r.y <= 94 && r.height < 8)) }] });
  for (const [page, region] of ADVENTURE_REGION_GUIDES) {
    const rows = encounterRows(await read(page), key);
    if (rows.length) result.push({ id: `region-${page}`, page, name: `${region} Regional Encounters`,
      folder: region, formula: "2d6", rows });
  }
  for (const location of locations.values()) {
    const page = location.page + 1;
    progress(`Reading encounters · ${location.title}`);
    const runs = await read(page);
    const rows = encounterRows(runs, key);
    if (rows.length) result.push({ id: `encounter-${page}`, page, name: `${location.title} Encounters`,
      chapter: location.chapter, folder: location.region, formula: "2d6", rows });
    const visitors = runs.find(r => r.text === "Visitors" && r.height >= 19 && r.x < 70);
    if (visitors) {
      const next = Math.max(51, ...runs.filter(r => r.height >= 19 && r.x < 70 && r.y < visitors.y - 5).map(r => r.y));
      const [table] = extract(runs, { marker: [58, 71], body: [77, 443], top: visitors.y - 7, bottom: next + 8 });
      if (table) result.push({ ...table, id: `visitors-${page}`, page, name: `${location.title} Visitors`,
        chapter: location.chapter, folder: location.region, formula: "1d6" });
    }
  }
  return result;
}

function resultReference(text, pageLink) {
  const source = text.match(/^(lh|ds):(\d+)$/i);
  return source ? pageLink(source[1].toLowerCase(), Number(source[2]) + 2, text) : "";
}

function resultHTML(row, book, pageLink, targets, pageCount) {
  const references = [];
  const text = escapeHTML(row.text).replace(/\b(lh|ds):(\d+)\b/gi, match => resultReference(match, pageLink));
  if (book === "core") {
    const seen = new Set();
    for (const match of row.text.matchAll(/\bp\.\s*(\d+)\b/g)) {
      const page = Number(match[1]) + 2;
      if (seen.has(page) || page < 6 || page > pageCount) continue;
      seen.add(page);
      const candidates = targets.get(page) ?? [];
      const context = row.text.slice(Math.max(0, match.index - 70), match.index).toLowerCase();
      const named = candidates.filter(candidate => context.includes(candidate.name.split(" · ")[0].toLowerCase()));
      const options = named.length ? named : candidates.length === 1 ? candidates : [];
      if (options.length) references.push(...options.map(({ uuid, name }) => `@UUID[${uuid}]{${escapeHTML(name)}}`));
      else references.push(pageLink(book, page, `Book page ${match[1]}`));
    }
  }
  if (row.source) references.push(resultReference(row.source, pageLink));
  if (row.link) references.push(`@UUID[${row.link}]{${escapeHTML(row.label ?? "Open entry")}}`);
  return `<p>${text}</p>${references.length ? `<p>${references.join(" · ")}</p>` : ""}`;
}

async function refreshTableArtwork(pack, id, name, img) {
  const table = await pack.getDocument(id);
  if (img !== table.img && isManagedArtwork(table.img, null, pack.documentClass.DEFAULT_ICON, "icons/svg/d20-grey.svg")) {
    await table.update({ img });
  }
  const results = [];
  for (const result of table.results) {
    const icon = tableCatalogIcon(name, result.range);
    if (icon !== result.img && isManagedArtwork(result.img, null, "icons/svg/d20-black.svg", "icons/svg/dice-target.svg")) {
      results.push({ _id: result.id, img: icon });
    }
  }
  if (results.length) await table.updateEmbeddedDocuments("TableResult", results);
}

export async function createBookTables(pack, tables, moduleId, book, sourceLink, progress, { pageCount = Infinity } = {}) {
  const entries = await pack.getIndex({ fields: [`flags.${moduleId}.pdfTable`] });
  const ids = new Map(entries.map(entry => [entry.flags?.[moduleId]?.pdfTable, entry._id]));
  const targets = new Map();
  for (const table of tables) {
    // Core branch references remain valid when a missing table is restored later.
    const id = ids.get(table.id) ?? table.documentId ?? (book === "core" && !table.id.startsWith("reference-")
      ? table.id.replaceAll("-", "").padStart(16, "0") : foundry.utils.randomID());
    if (!targets.has(table.page)) targets.set(table.page, []);
    targets.get(table.page).push({ id, key: table.id, name: table.name, uuid: pack.getUuid(id) });
  }
  const folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const documents = [];
  for (const table of tables) {
    const img = tableCatalogIcon(table.name);
    if (ids.has(table.id)) {
      if (img) await refreshTableArtwork(pack, ids.get(table.id), table.name, img);
      continue;
    }
    progress(`Preparing table · ${table.name}`);
    if (!folders.has(table.folder)) {
      const folder = await foundry.documents.Folder.create({ name: table.folder, type: "RollTable" }, { pack: pack.collection });
      folders.set(table.folder, folder.id);
    }
    const source = sourceLink(book, table.page, table.page > 2 ? `Book page ${table.page - 2}` : "Inside cover");
    const omen = table.id.startsWith("omen-") && table.drawOnce
      ? "<p>Roll a single d6. If that omen is already drawn, advance to the next Dark Omens table, or use the Finale after table 3.</p>"
      : "";
    documents.push({
      _id: targets.get(table.page).find(target => target.key === table.id).id,
      name: table.name, formula: table.formula, replacement: !table.drawOnce, displayRoll: true,
      ...(img ? { img } : {}),
      folder: folders.get(table.folder),
      description: `<p>${source}</p>${table.note ? `<p>${escapeHTML(table.note)}</p>` : ""}${omen}`,
      flags: { [moduleId]: { pdfTable: table.id, sourcePage: table.page } },
      results: table.rows.map(row => {
        const name = row.label ?? (row.source || row.text.length < 66 ? row.text : row.text.split(/\.(?: |$)/)[0].slice(0, 65));
        const img = tableCatalogIcon(table.name, row.range);
        return { type: row.documentUuid ? "document" : "text", weight: 1, range: row.range, name,
          ...(row.documentUuid ? { documentUuid: row.documentUuid } : {}),
          ...(img ? { img } : {}),
          description: resultHTML(row, book, sourceLink, targets, pageCount) };
      })
    });
  }
  const created = documents.length ? await pack.documentClass.createDocuments(documents, {
    pack: pack.collection, keepId: true
  }) : [];
  for (const table of created) ids.set(table.flags[moduleId].pdfTable, table.id);
  return { added: created.length, links: tables.filter(table => ids.has(table.id)).map(table => ({
    id: table.id, name: table.name, page: table.page, chapter: table.chapter, uuid: pack.getUuid(ids.get(table.id))
  })) };
}
