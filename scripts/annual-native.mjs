import { openAdventureActionReader } from "./adventure-actions.mjs";
import { positionedLines, positionedText, readBookRuns } from "./book-tables.mjs";
import { itemData, npcActions } from "./current-system.mjs";
import { actorCatalogIcon, itemCatalogIcon } from "./catalog-icons.mjs";
import { catalogPackName } from "./core-catalog.mjs";
import { cleanText, escapeHTML } from "./pdf-text.mjs";
import { createPDFArtworkStore } from "./pdf-artwork.mjs";
import { drawPortrait, drawToken } from "./bestiary-art.mjs";

const standardActs = [1, 2, 3, 4, 5, 6];
const defaultActionRail = [240, 280];
const inheritedCharts = { Jorgen: "Bautenlobbe Adult", "Jollie Mab": "Ylfe" };
const definingTraits = {
  "Husks of Hope": ["conniving"],
  Brynne: ["burly"],
  "Bobben, Robben and Cole": ["sharp ears"],
  "Centrinel Lythe": ["frail"],
  "Cyteaen Hound": ["burly"],
  "Jollie Mab": ["graceful"],
  Jorgen: ["large", "burly"]
};
const annualActors = [
  [37, "Alaric Bonvalet", "Seft", 348, [32, 35, 161, 224], "Sword & Spade"],
  [38, "Husks of Hope", "Husks of Hope", 323, [77, 37, 150, 161], "Sword & Spade", [1, 2, 3, 3, 4, 5, 6]],
  [39, "Brynne", "Bear", 498, [46, 41, 145, 193], "Sword & Spade"],
  [40, "Cassian Bonvalet", "Cassian Bonvalet", 357, null, "Sword & Spade", [1, 1, 2, 2, 3, 3, 4, 5, 6]],
  [49, "Bobben, Robben and Cole", "The Triplets", 283, [46, 45, 221, 119], "Dark Labour"],
  [50, "Daunsel", "Daunsel", 313, [91, 47, 174, 124], "Dark Labour", [1, 2, 3, 3, 4, 5, 6]],
  [53, "Centrinel Lythe", "Centrinel Lythe", 324, [49, 14, 222, 146], "Creatures"],
  [55, "Cyteaen Hound", "Cyteaen Hound", 292, [52, 24, 235, 148], "Creatures", [1, 1, 2, 2, 2, 3, 4]],
  [56, "Dwarrowsite", "Dwarrowsite", 326, [46, 36, 272, 145], "Creatures", [1, 2, 3, 3, 4, 5, 6]],
  [57, "Erchylldra", "Erchylldra", 345, [28, 15, 150, 171], "Creatures", [1, 2, 3, 4, 4, 5, 5, 6]],
  [58, "Fouling Beast", "Fouling Beast", 287, [43, 38, 165, 157], "Creatures", [4, 4, 5, 6]],
  [60, "Jollie Mab", "Jollie Mab", 228, [71, 40, 236, 146], "Creatures", [1, 2, 5]],
  [61, "Jorgen", "Jorgen", 198, [32, 47, 264, 143], "Creatures", [1, 3, 6]],
  [62, "Lechenne", "Lechenne", 317, [113, 12, 241, 154], "Creatures", [1, 2, 3, 4, 4, 5, 6]],
  [63, "Wyccefinder General", "Wyccefinder General", 271, [177, 20, 282, 191], "Wyccefinders"],
  [64, "Helot", "Helot", 289, [42, 35, 141, 181], "Wyccefinders", standardActs, [65, 90]],
  [64, "Penitent", "Penitent", 223, [173, 49, 260, 183], "Wyccefinders"]
];

const abilityPages = {
  10: ["Appraisal", "Cavalier", "Desperate Shot"],
  11: ["Elevated Strike", "Freeing Strike", "Horse Trader", "Impeccable Aim"],
  12: ["Locksmith", "Loyal Mount", "Metallurgist"],
  13: ["Quick Draw", "Saboteur", "Supporting Strike"],
  14: ["Trapmaker", "Trick Rider"],
  16: ["Braced Strike", "Eschatologist"],
  17: ["Holy Command", "Proselytise", "Pugilist", "Quieting Strike"],
  18: ["Signature Weapon", "Temptation"],
  19: ["Undying Zeal", "Weapon Expert"]
};

const printedEquipment = {
  67: ["The Blithing Mask", "Panic’s Ember Braze", "Caledvwlch"],
  68: ["Aeon’s Vesture", "Nine-toothed Gnash"],
  69: ["Falcon", "Mocking Hound", "Beadsman’s Scales", "The Scales of Saint Asaph"],
  70: ["Sufferance Glass", "Gem Pick", "Dwarrowsite Snuffbox", "Chilensis Beetles"],
  72: ["Grandfather’s Curse, or Kindred Ossen", "The Wycce’s Pang, or Familiar Ossen", "Bonebite, or Sanguinary Ossen"]
};

const annualItemArtwork = {
  "The Blithing Mask": [67, 34, 219, 93, 302],
  "Panic’s Ember Braze": [67, 228, 221, 283, 334],
  "Caledvwlch": [67, 47, 357, 256, 394],
  "Aeon’s Vesture": [68, 151, 31, 273, 205],
  "Nine-toothed Gnash": [68, 49, 222, 140, 277],
  "Falcon": [69, 188, 42, 283, 139],
  "Mocking Hound": [69, 46, 132, 134, 268],
  "Beadsman’s Scales": [69, 206, 253, 265, 330],
  "The Scales of Saint Asaph": [69, 28, 323, 85, 393],
  "Sufferance Glass": [70, 34, 113, 69, 197],
  "Gem Pick": [70, 48, 227, 267, 265],
  "Dwarrowsite Snuffbox": [70, 211, 265, 252, 328],
  "Chilensis Beetles": [70, 84, 304, 206, 356],
  "Grandfather’s Curse, or Kindred Ossen": [72, 211, 109, 265, 178],
  "The Wycce’s Pang, or Familiar Ossen": [72, 36, 190, 82, 247],
  "Bonebite, or Sanguinary Ossen": [72, 71, 349, 270, 386],
  "Hexed Meal": [71, 75, 23, 246, 170]
};

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const compact = name => name.toLowerCase().replace(/[^\p{L}\d]/gu, "");
const sourceID = (kind, page, index) => `pa${kind}${page}${index}`.padStart(16, "0");
const reference = { width: 298, height: 420 };

function splitLabel(text) {
  const dot = text.match(/[.!](?=\s|[A-Z])/);
  if (!dot || dot.index < 1) return null;
  return { name: text.slice(0, dot.index + (dot[0] === "!" ? 1 : 0)).replace(/\b([A-Z]) (?=[a-z])/g, "$1")
    .replace(/([a-z])(?=[A-Z][a-z])/g, "$1 "),
    text: text.slice(dot.index + 1).trim() };
}

function paragraphHTML(text) {
  return `<p>${escapeHTML(text)}</p>`;
}

function nativeDescription(pageHTML, names) {
  const template = document.createElement("template");
  template.innerHTML = pageHTML;
  const entries = new Map();
  let name;
  const root = template.content.querySelector(".doomsong-journal-copy") ?? template.content;
  for (const block of root.children) {
    if (block.tagName === "H4") {
      const title = names.find(value => compact(value) === compact(block.textContent));
      if (title) {
        name = title;
        entries.set(title, []);
        continue;
      }
    }
    if (name) entries.get(name).push(block);
  }
  return entries;
}

function abilityEntry(name, page, blocks, section) {
  const extra = blocks.findIndex(block => block.tagName === "H4");
  const paragraphs = (extra >= 0 ? blocks.slice(0, extra) : blocks).map(block => cleanText(block.textContent)).join("\n");
  const markers = [...paragraphs.matchAll(/\bLevel\s*(\d+)(\+)?\.\s*/gi)];
  if (!markers.length || Number(markers[0][1]) !== 1) throw new Error(`Could not verify the first level of ${name}.`);
  const ranks = Object.fromEntries(markers.map((marker, index) => [marker[1], {
    rank: Number(marker[1]), text: cleanText(paragraphs.slice(marker.index + marker[0].length, markers[index + 1]?.index))
  }]));
  if (Object.values(ranks).some(rank => !rank.text)) throw new Error(`Could not read every level of ${name}.`);
  const notes = [cleanText(paragraphs.slice(0, markers[0].index))].filter(Boolean);
  return { name, page, folder: section, type: "ability", notes,
    details: extra >= 0 ? blocks.slice(extra).map(block => block.outerHTML).join("") : "",
    system: { ranks, page: `PA:${page + 1}`, ...(markers.some(marker => marker[2]) ? { maxLevel: null } : {}) } };
}

const physicalTypes = {
  "Caledvwlch": ["weapon", { properties: ["twoHanded"], damageType: "bludgeoning", slots: 2 }],
  "Nine-toothed Gnash": ["weapon", {}],
  "Aeon’s Vesture": ["armour", { material: "Wealdwood", properties: ["heavy"] }],
  "Bonebite, or Sanguinary Ossen": ["weapon", {}]
};

function equipmentEntry(name, page, blocks) {
  const [type, mechanics] = physicalTypes[name] ?? ["gear", {}];
  const folder = page <= 68 ? "Confiscated Relics" : page === 69 ? "Cyteaen Gear" : page === 70 ? "Stygian Gear" : "Ossens";
  return { name, page, type, folder, system: { ...mechanics }, details: blocks.map(block => block.outerHTML).join("") };
}

async function readItems(readPage, extract) {
  const abilities = [], equipment = [];
  for (const [number, names] of Object.entries(abilityPages)) {
    const page = Number(number);
    const entries = await extract(`Annual abilities on page ${page + 1}`, async () => {
      const blocks = nativeDescription(await readPage(page), names);
      return names.map((name, index) => {
        const body = blocks.get(name);
        if (!body?.length) throw new Error(`Could not find ${name}.`);
        return { ...abilityEntry(name, page, body, page < 15 ? "Tinker, Rider & Sharpshooter" : "Devout & Specialist"),
          documentId: sourceID("ability", page, index) };
      });
    });
    if (entries) abilities.push(...entries);
  }
  for (const [number, names] of Object.entries(printedEquipment)) {
    const page = Number(number);
    const entries = await extract(`Annual equipment on page ${page + 1}`, async () => {
      const blocks = nativeDescription(await readPage(page), names);
      return names.map((name, index) => {
        const body = blocks.get(name);
        if (!body?.length) throw new Error(`Could not find ${name}.`);
        return { ...equipmentEntry(name, page, body), documentId: sourceID("item", page, index) };
      });
    });
    if (entries) equipment.push(...entries);
  }
  const meals = await extract("Hexed Meals", async () => {
    const template = document.createElement("template");
    template.innerHTML = await readPage(71);
    const effects = [...template.content.querySelectorAll("p")].filter(block => block.firstElementChild?.tagName === "STRONG");
    const notes = [...template.content.querySelectorAll("p")].find(block => !block.querySelector("a, strong") &&
      /ability.*creat/i.test(block.textContent));
    if (effects.length < 12) throw new Error("Could not verify the printed meal hexes.");
    return effects.map((block, index) => {
      const patron = block.firstElementChild.textContent.trim().replace(/\.$/, "");
      return { name: `Hexed Meal · ${patron}`, page: 71, folder: "Hexed Meals", type: "gear", art: "Hexed Meal",
        system: { consumable: true }, details: (notes?.outerHTML ?? "") + block.outerHTML,
        documentId: sourceID("meal", 71, index) };
    });
  });
  if (meals) equipment.push(...meals);
  return { abilities, equipment };
}

function statsAndTraits(runs, name, chartName, rail) {
  const left = rail[0], right = left < 100 ? 238 : 445;
  const pair = runs.filter(run => run.x > right - 43 && run.x < right - 15 && run.height >= 14 &&
    /^\d{1,2}$/.test(run.text)).sort((a, b) => b.y - a.y);
  const heading = runs.find(run => run.x > left && run.x < right && run.height >= 19 && compact(run.text) === compact(chartName));
  if (!heading || pair.length !== 2 || pair[0].y - pair[1].y < 17 || pair[0].y - pair[1].y > 27) {
    throw new Error(`Could not verify toughness and footing for ${name}.`);
  }
  const traitRuns = runs.filter(run => run.x > left + 8 && run.x < right - 15 &&
    run.y <= heading.y - 8 && run.y >= heading.y - 31 && run.height <= 8)
    .sort((a, b) => Math.abs(b.y - a.y) <= 1.15 ? a.x - b.x : b.y - a.y);
  const lines = [];
  let lineY;
  for (const run of traitRuns) {
    if (lineY === undefined || lineY - run.y > 3) {
      lines.push([]);
      lineY = run.y;
    }
    lines.at(-1).push(run.text);
  }
  const traits = cleanText(lines.map(line => line.join(" ")).join(" • ")).replace(/\bbr a(nded|wler)\b/g, "bra$1")
    .split("•").map(text => text.trim()).filter(Boolean);
  return { heading, right, traits, stats: pair.map(run => Number(run.text)) };
}

function readActions(runs, name, firstY, rail, right, dice, expected, page) {
  const verified = dice.filter(icon => icon.x >= rail[0] && icon.x < rail[1]).sort((a, b) => b.center - a.center);
  const acts = [...new Set(expected)];
  // The resized dice on Erchylldra's card differ from the other glyphs, but the
  // readable faces still verify the start, middle, and end of the printed chart.
  const needed = page === 57 ? [1, 3, 5] : acts;
  if (verified.map(icon => icon.act).join() !== needed.join()) throw new Error(`Could not verify the Act dice for ${name}.`);
  const left = Math.min(...verified.map(icon => icon.x)) + 18;
  const start = runs.find(run => run.x > left - 2 && run.x < left + 3 && Math.abs(run.y - firstY) < 1.5 &&
    run.height >= 5 && run.height < 7.65);
  if (!start) throw new Error(`Could not locate action text for ${name}.`);
  const bottom = page === 57 ? 57 : verified.at(-1).center - 35;
  const body = runs.filter(run => run.x >= start.x - 1.4 && run.x < right - 15 &&
    run.y <= start.y + 1.5 && run.y > bottom && run.height >= 4.5 && run.height < 7.65);
  const starts = body.filter(run => run.x < start.x + 1.8 && run.font === start.font)
    .sort((a, b) => b.y - a.y).filter((run, index, rows) => !index || rows[index - 1].y - run.y > 1);
  if (starts.length !== expected.length) throw new Error(`Could not match every printed action for ${name} (${starts.length}/${expected.length}).`);
  const moves = starts.map(({ y }, i) => {
    const line = positionedText(body.filter(run => run.y <= y + 1.5 && run.y > (starts[i + 1]?.y ?? bottom) + 1.5));
    const action = splitLabel(line);
    if (!action?.text) throw new Error(`Could not read action ${i + 1} for ${name}.`);
    return { ...action, act: expected[i] };
  });
  return { moves, labelFont: start.font };
}

function narrative(runs, number) {
  const bottom = number === 39 ? 243 : 43;
  const lines = positionedLines(runs.filter(run => run.x >= 49 && run.x < 240 && run.y >= bottom &&
    run.y < 590 && run.height >= 5 && run.height < 14));
  const blocks = [];
  let previous;
  for (const line of lines) {
    if (!previous || previous.y - line.y > 15 || /^(?:Wants|Hates):/i.test(line.text)) blocks.push(line.text);
    else blocks[blocks.length - 1] += " " + line.text;
    previous = line;
  }
  return blocks.map(block => paragraphHTML(cleanText(block.replace(/\b-\s+(?=[a-z])/g, "-")))
    .replace(/<p>(Wants|Hates):/i, "<p><strong>$1:</strong>")).join("");
}

function blockAbilities(runs, heading, firstY, rail, right, labelFont) {
  const body = runs.filter(run => run.x >= rail[0] + 5 && run.x < right - 15 && run.y < heading.y - 22 &&
    run.y > firstY + 4 && run.height >= 4.5 && run.height <= 10);
  const anchors = body.filter(run => run.font === labelFont && run.x < rail[0] + 35).sort((a, b) => b.y - a.y)
    .filter((run, index, rows) => !index || rows[index - 1].y - run.y > 1);
  const abilities = anchors.flatMap(({ y }, i) => {
    const row = positionedText(body.filter(run => run.y <= y + 1.5 && run.y > (anchors[i + 1]?.y ?? firstY + 3) + 1.5));
    const ability = splitLabel(row);
    return ability?.text ? [{ name: ability.name, text: paragraphHTML(ability.text) }] : [];
  });
  return abilities;
}

async function readActors(pdf, pdfjs, extract) {
  const readDice = await extract("Annual printed Act dice", () => openAdventureActionReader(pdf, pdfjs, 53));
  if (!readDice) return [];
  const result = [];
  for (const [index, [page, name, chart, firstY, art, folder, expected = standardActs, rail = defaultActionRail]] of annualActors.entries()) {
    const actor = await extract(name, async () => {
      const runs = await readBookRuns(pdf, page);
      const { heading, traits, stats: [toughness, footing], right } = statsAndTraits(runs, name, chart, rail);
      const { moves, labelFont } = readActions(runs, name, firstY, rail, right, await readDice(page), expected, page);
      const abilities = blockAbilities(runs, heading, firstY, rail, right, labelFont);
      const description = narrative(page === 64 ? await readBookRuns(pdf, 63) : runs, page);
      return { name, page, folder, art, type: "npc", documentId: sourceID("npc", page, index), system: {
        toughness: { value: toughness, max: toughness },
        footing: { value: footing, max: footing },
        moves: npcActions(moves),
        traits: traits.map(trait => ({ name: trait, defining: definingTraits[name]?.includes(trait) ?? false })),
        abilities,
        large: traits.some(trait => /^large$/i.test(trait)),
        major: abilities.some(ability => ability.name === "Major"),
        description
      } };
    });
    if (actor) result.push(actor);
  }
  return result;
}

async function indexByFlag(pack, moduleId) {
  const index = await pack.getIndex({ fields: [`flags.${moduleId}.annualNative`, `flags.${moduleId}.annualBasePending`] });
  return new Map(index.map(entry => [entry.flags?.[moduleId]?.annualNative, entry]));
}

async function writePack(pack, entries, moduleId, build, refresh) {
  const index = await indexByFlag(pack, moduleId);
  const linked = new Map(), folders = new Map(pack.folders.map(folder => [folder.name, folder.id]));
  const documents = [];
  for (const entry of entries) {
    const key = entry.documentId;
    const existing = index.get(key);
    const id = existing?._id ?? entry.documentId;
    linked.set(entry.name, { uuid: pack.getUuid(id), page: entry.page, folder: entry.folder });
    if (existing) {
      if (refresh) await refresh(existing, entry);
      continue;
    }
    if (!folders.has(entry.folder)) {
      const folder = await foundry.documents.Folder.create({ name: entry.folder, type: pack.documentName }, { pack: pack.collection });
      folders.set(entry.folder, folder.id);
    }
    const data = await build(entry);
    documents.push({ ...data, _id: id, sort: (documents.length + 1) * CONST.SORT_INTEGER_DENSITY,
      folder: folders.get(entry.folder), flags: { [moduleId]: { ...data.flags?.[moduleId], annualNative: key } } });
  }
  const created = documents.length ? await pack.documentClass.createDocuments(documents, { pack: pack.collection, keepId: true }) : [];
  return { added: created.length, linked };
}

async function readCoreCharts() {
  const core = game.packs.get(`world.${catalogPackName("bestiary")}`);
  const index = await core?.getIndex();
  const charts = new Map();
  for (const [annual, base] of Object.entries(inheritedCharts)) {
    const entry = index?.find(actor => actor.name === base);
    const actor = entry && await core.getDocument(entry._id);
    if (actor) charts.set(annual, actor.system.toObject?.() ?? actor.system);
  }
  return charts;
}

function inheritChart(system, base) {
  const names = new Set(system.moves.map(move => `${move.act}:${move.name}`));
  const abilities = new Set(system.abilities.map(ability => ability.name));
  return {
    moves: [...system.moves, ...base.moves.filter(move => !names.has(`${move.act}:${move.name}`))]
      .sort((a, b) => a.act - b.act),
    abilities: [...system.abilities, ...base.abilities.filter(ability => !abilities.has(ability.name))]
  };
}

export async function importAnnualNative(pdf, pdfjs, { packs, readPage, moduleId, directory, extract, sourceLink, gearTables }) {
  const actors = await readActors(pdf, pdfjs, extract);
  const { abilities, equipment } = await readItems(readPage, extract);
  const charts = await readCoreCharts();
  const gearByTable = new Map();
  for (const table of gearTables) {
    const results = [];
    for (const [i, entry] of table.rows.entries()) {
      // Preserve the printed result label. Prefixing the category gives results distinct item names.
      const name = `${table.page === 73 ? "Spade" : "Boots"} · ${entry.label}`;
      const property = table.page === 73 ? entry.text.match(/\b(light|heavy) weapon property\b/i)?.[1].toLowerCase() : undefined;
      const page = table.page + Number(entry.range[0] >= 33);
      equipment.push({ name, page, type: property ? "weapon" : "gear", folder: table.page === 73 ? "Spades" : "Boots",
        details: paragraphHTML(entry.text), system: property ? { properties: [property] } : {},
        documentId: sourceID("gear", table.page, i) });
      results.push(name);
    }
    gearByTable.set(table.id, results);
  }
  const rectangles = Object.fromEntries(actors.filter(actor => actor.art).map(actor => [slug(actor.name), [actor.page, ...actor.art]]));
  const portrait = createPDFArtworkStore(pdf, `${directory}/portraits`, rectangles,
    { ...reference, ops: pdfjs.OPS, transparent: true, size: 512, decorate: drawPortrait });
  const token = createPDFArtworkStore(pdf, `${directory}/tokens`, rectangles,
    { ...reference, ops: pdfjs.OPS, transparent: true, size: 400, decorate: drawToken });
  const itemStore = createPDFArtworkStore(pdf, `${directory}/item-art`, Object.fromEntries(
    Object.entries(annualItemArtwork).map(([name, bounds]) => [slug(name), bounds])),
    { ...reference, ops: pdfjs.OPS, transparent: true, size: 256, decorate: drawPortrait });

  const npc = await writePack(packs.npcs, actors, moduleId, async actor => {
    const key = slug(actor.name);
    const images = await extract(`${actor.name} artwork`, async () => ({ img: await portrait(key), token: await token(key) }));
    const img = images?.img ?? actorCatalogIcon(actor.name);
    const texture = images?.token ?? img;
    const description = actor.system.description.replace(/\b(ds|lh):\s*(\d+)\b/gi, (label, code, page) =>
      sourceLink(code.toLowerCase(), Number(page) + 2, label));
    const chart = charts.get(actor.name);
    return { name: actor.name, type: actor.type, ...(img ? { img } : {}),
      ...(texture ? { prototypeToken: { texture: { src: texture } } } : {}),
      system: { ...actor.system, ...(chart ? inheritChart(actor.system, chart) : {}), description,
        notes: `${description}<p>${sourceLink("annual", actor.page)}</p>` },
      ...(Object.hasOwn(inheritedCharts, actor.name) && !chart ? { flags: { [moduleId]: { annualBasePending: true } } } : {}) };
  }, async (existing, entry) => {
    const chart = charts.get(entry.name);
    if (!existing.flags?.[moduleId]?.annualBasePending || !chart) return;
    const actor = await packs.npcs.getDocument(existing._id);
    const system = actor.system.toObject?.() ?? actor.system;
    const { moves, abilities } = inheritChart(system, chart);
    await actor.update({ "system.moves": moves, "system.abilities": abilities, [`flags.${moduleId}.annualBasePending`]: false });
  });
  const playerAbilities = await writePack(packs.abilities, abilities, moduleId, async entry => {
    const data = itemData(entry, sourceLink("annual", entry.page));
    const img = itemCatalogIcon("abilities", entry.name);
    return { name: entry.name, ...data, ...(img ? { img } : {}),
      system: { ...data.system, description: data.system.description + entry.details } };
  });
  const items = await writePack(packs.items, equipment, moduleId, async entry => {
    const key = slug(entry.art ?? entry.name);
    const img = await extract(`${entry.name} artwork`, () => itemStore(key));
    return { name: entry.name, type: entry.type, ...(img ? { img } : {}),
      system: { ...entry.system, description: `${entry.details}<p>${sourceLink("annual", entry.page)}</p>` } };
  });
  const gearResults = new Map([...gearByTable].map(([id, names]) => [id, names.map(name => items.linked.get(name)?.uuid)]));
  return { npc, playerAbilities, items, gearResults };
}
