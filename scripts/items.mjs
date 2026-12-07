import { positionedText, readBookRuns } from "./book-tables.mjs";

const PATRONS = [
  "Chance", "Feast", "Frenzy", "Honour", "Hope", "Justice",
  "Oblivion", "Panic", "Perception", "Rot", "Toil", "Voracity"
];

const sublimePatrons = new Set(["Chance", "Feast", "Frenzy", "Justice", "Oblivion", "Perception"]);

export const ITEM_PACKS = {
  equipment: "Equipment",
  abilities: "Abilities",
  occult: "Occult Abilities"
};

async function pageRuns(pdf, number) {
  const page = await pdf.getPage(number);
  const seen = new Set();
  return (await page.getTextContent()).items.flatMap(item => {
    if (!item.str?.trim()) return [];
    const [, , , height, x, y] = item.transform;
    const key = `${Math.round(x)}:${Math.round(y)}:${item.str}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ text: item.str, x, y, height, width: item.width }];
  });
}

function lines(runs) {
  const result = [];
  let previous;
  for (const run of runs) {
    const text = run.text.trim();
    if (!previous || Math.abs(previous.y - run.y) > 1 || run.x < previous.x - 1) {
      result.push(text);
    } else {
      const space = run.x - previous.x - previous.width > 1.3 ? " " : "";
      result[result.length - 1] += space + text;
    }
    previous = run;
  }
  return result;
}

function plain(text) {
  return text.replace(/\s+/g, " ").replace(/\s+([.,;:!?\)])/g, "$1")
    .replace(/\(\s+/g, "(").trim();
}

function abilityBlocks(runs) {
  const blocks = [];
  let block;
  for (const run of runs) {
    if (run.height >= 19) {
      block = { title: run.text.trim(), x: run.x, body: [] };
      blocks.push(block);
    } else if (block && run.height >= 6 && run.y > 38 &&
               !(run.x > 440 && /^\d+$/.test(run.text))) {
      block.body.push(run);
    }
  }
  return blocks;
}

function ability(name, page, body, folder, extraNotes = "") {
  const text = lines(body).join("\n");
  const markers = [...text.matchAll(/^Level\s+(\d+)(\+)?\.\s*/gm)];
  const ranks = {};
  let notes = plain(text.slice(0, markers[0]?.index ?? text.length));
  for (const [index, marker] of markers.entries()) {
    const rank = Number(marker[1]);
    const next = markers[index + 1]?.index ?? text.length;
    ranks[`rank${rank}`] = { rank, text: plain(text.slice(marker.index + marker[0].length, next)) };
  }
  if (!ranks.rank1) {
    ranks.rank1 = { rank: 1, text: notes };
    notes = "";
  }
  return {
    name, page, folder, type: "ability", notes: [notes, extraNotes].filter(Boolean),
    system: { rank: 1, ranks, page: `DS:${page - 2}`, ...(markers.some(marker => marker[2]) ? { maxLevel: null } : {}) }
  };
}

async function standardAbilities(pdf) {
  const result = [];
  for (let page = 138; page <= 149; page++) {
    const blocks = abilityBlocks(await pageRuns(pdf, page));
    const usable = page === 138 ? blocks.slice(blocks.findIndex(block => block.title === "Adaptable")) : blocks;
    for (const { title, body } of usable) {
      if (title === "Aspect of the Opiri") continue;
      if (title === "Phlegethary") {
        const table = body.findIndex(run => run.text.startsWith("Misfire"));
        if (table !== -1) {
          result.push(ability(title, page, body.slice(0, table), undefined, "See the firebomb effect table on the source page."));
          continue;
        }
      }
      const item = ability(title, page, body);
      if (title === "Favoured Foe") item.system.maxLevel = null;
      result.push(item);
    }
  }
  return result;
}

async function occultAbilities(pdf) {
  const result = [];
  for (let page = 168; page <= 193; page++) {
    const runs = await pageRuns(pdf, page);
    const blocks = abilityBlocks(runs);
    const patron = PATRONS[Math.floor((page - 170) / 2)];
    for (const { title, body } of blocks) {
      if (page === 168 && title !== "Hex") continue;
      if (page >= 170 && (title === patron || /^The (Sublime|Dread)$/.test(title) ||
          ["Familiar", "Vow", "Forgetting", "Bultchmatter", "Maker's Mark", "Voracity's Abilities"].includes(title) ||
          (title === "Burn" && page === 184) || title === "Commune")) continue;

      const name = plain(title).replace("M inds", "Minds").replace("Gif ted", "Gifted")
        .replace("Ref lect", "Reflect").replace("Kincraf t", "Kincraft").replaceAll("'", "’");
      let text = body;
      if (page === 169) {
        const general = blocks.find(block => block.title === "Familiar")?.body;
        if (general) text = [...general.filter(run => run.x < 243), ...body];
      }
      if (page === 191) {
        // The art and the two text columns are interleaved in PDF drawing order.
        const legion = blocks.find(block => block.title === "Toil's Legion").body;
        const rankTwo = legion.findIndex(run => /^Level 2\./.test(run.text));
        text = name === "Kincraft"
          ? [...body, ...legion.slice(rankTwo), ...runs.slice(0, runs.findIndex(run => run.text === title))
            .filter(run => run.x < 440 && run.y > 100)]
          : legion.slice(0, rankTwo);
      }

      const deity = page < 170 ? undefined : patron;
      const folder = deity ? `The ${sublimePatrons.has(deity) ? "Sublime" : "Dread"} ${deity}` : "The Wycce";
      const notes = page === 193 ? "See Voracity’s Abilities on printed page 190 for rules on limited uses." : "";
      const item = ability(name, page, text, folder, notes);
      if ((page === 193 && !["Voracity’s Promise", "Succulent Strength"].includes(name)) || name === "Toil’s Legion") {
        item.system.maxLevel = null;
      }
      result.push(item);
    }
  }
  const opiri = await pageRuns(pdf, 260);
  const aspect = abilityBlocks(opiri.filter(run => run.x >= 248)).find(block => block.title === "Aspect of the Opiri");
  if (!aspect) throw new Error("Could not verify Aspect of the Opiri on PDF page 260.");
  result.splice(result.findIndex(item => item.folder === "The Sublime Frenzy"), 0,
    ability(aspect.title, 260, aspect.body, "The Sublime Frenzy"));
  return result;
}

function equipmentExamples(runs, page, armour) {
  const result = [];
  const statStart = armour ? 310 : 300;
  const tagsStart = armour ? 330 : 320;
  const tableStart = armour ? 322 : 475;
  let names = [];
  let record;
  let tags = [];

  for (const run of runs.filter(run => run.x >= 248 && run.x < 440 && run.y < tableStart)) {
    if (run.x < statStart) {
      if (record) {
        record.system.tags = plain(lines(tags).join(" "));
        result.push(record);
        record = undefined;
        tags = [];
      }
      names.push(run);
    } else if (run.x < tagsStart) {
      const name = plain(lines(names).join(" ")).replace(/\b\w/g, letter => letter.toUpperCase());
      const shield = armour && run.text === "-";
      const type = shield ? "gear" : armour ? "armor" : "weapon";
      const system = shield ? {} : armour ? { protection: Number(run.text) } :
        { attack_type: `attack_${{ B: "b", S: "s", P: "p", "-": "i" }[run.text]}` };
      record = { name, page, folder: armour ? "Armour" : "Weapons", type, system, notes: [] };
      names = [];
    } else if (record) tags.push(run);
  }
  if (record) {
    const properties = plain(lines(tags).join(" "));
    if (record.type === "gear") record.notes.push(properties);
    else record.system.tags = properties;
    result.push(record);
  }
  return result;
}

function gearEntries(runs, page, folder, labels) {
  const text = lines(runs).join("\n").replace(/^R ations\./m, "Rations.");
  const markers = [...text.matchAll(new RegExp(`^(${labels.join("|")})\\.\\s*`, "gmi"))];
  return markers.map((match, index) => ({
    name: plain(match[1]), page, folder, type: "gear", system: {},
    notes: [plain(text.slice(match.index + match[0].length, markers[index + 1]?.index ?? text.length))]
  }));
}

async function equipment(pdf) {
  const trade = await pageRuns(pdf, 125);
  const alchemy = await pageRuns(pdf, 130);
  const slice = (runs, x1, x2, y1, y2) => positionedText(runs.filter(run =>
    run.x >= x1 && run.x < x2 && run.y >= y1 && run.y <= y2 && run.height >= 5.9 && run.height < 10));
  const item = (name, page, notes, { folder = "Consumables", type = "gear", system = {} } = {}) =>
    ({ name, page, notes: [notes], folder, type, system });
  const relics = await readBookRuns(pdf, 131);
  const fire = await readBookRuns(pdf, 146);
  const study = await readBookRuns(pdf, 149);
  const catalog = [
    ...equipmentExamples(await pageRuns(pdf, 127), 127, false),
    ...equipmentExamples(await pageRuns(pdf, 129), 129, true),
    ...gearEntries(trade.filter(run => run.x < 240 && run.y >= 250 && run.y <= 486), 125, "Trade",
      ["Lean Coinpurse", "Average Coinpurse", "Fat Coinpurse"]),
    ...gearEntries(trade.filter(run => run.x >= 245 && run.x < 440 && run.y >= 55 && run.y <= 473), 125, "Consumables",
      ["Rations", "Dry Rations", "Fine Rations", "Jars of Leeches", "Alchemical Reagents", "Ammunition"])
      .filter(entry => entry.name !== "Rations"),
    ...gearEntries(alchemy.filter(run => run.x < 240 && run.y >= 89 && run.y <= 226), 130, "Consumables",
      ["Flasks of Phlegethene Fire", "Vials of Quicklime", "Mercurial Tonic"]),
    item("Poison", 130, slice(alchemy, 245, 440, 68, 291)),
    item("Phlegethene Firebomb", 146, slice(fire, 123, 350, 330, 402).replace(/^Level 2\.\s*/, "")),
    item("Phlegethene Teardrop", 146, slice(fire, 123, 353, 243, 311).replace(/^Level 3\.\s*/, "")),
    item("Nameless Book", 149, slice(study, 63, 245, 163, 309).replace(/^Level 1\.\s*/, "")),
    item("Dire Toth", 131, slice(relics, 245, 440, 235, 291).replace(/^Dire Toth\.\s*/, ""),
      { folder: "Profane Relics", type: "weapon", system: { attack_type: "attack_p", tags: "Light", material: "Opiri fang" } }),
    item("Wealdean Dew", 131, slice(relics, 245, 440, 158, 213).replace(/^Wealdean Dew\.\s*/, ""),
      { folder: "Profane Relics", system: { consumable: true } }),
    item("Bultchling", 131, slice(relics, 245, 440, 106, 135).replace(/^Bultchling\.\s*/, ""),
      { folder: "Profane Relics" }),
    item("Fortune's Trove-coin", 131, slice(relics, 245, 440, 54, 83).replace(/^Fortune’s Trove-coin\.\s*/, ""),
      { folder: "Profane Relics" })
  ];
  const names = { "Jars of Leeches": "Jar of Leeches", "Flasks of Phlegethene Fire": "Flask of Phlegethene Fire",
    "Vials of Quicklime": "Vial of Quicklime", Ammunition: "Quiver" };
  return catalog.map(entry => ({ ...entry, name: names[entry.name] ?? entry.name }));
}

export async function readItems(pdf, pack) {
  const items = await { equipment, abilities: standardAbilities, occult: occultAbilities }[pack](pdf);
  const expected = { equipment: 60, abilities: 44, occult: 71 }[pack];
  if (items.length !== expected || items.some(item => !item.name || (item.type === "armor" && !item.system.protection) ||
      (item.type === "weapon" && item.system.attack_type === "attack_undefined") ||
      (item.type === "ability" && Object.values(item.system.ranks).some((rank, index) => !rank.text || rank.rank !== index + 1)))) {
    throw new Error(`Could not read all entries in ${ITEM_PACKS[pack]}.`);
  }
  return items;
}

export async function readAdventureAbilities(pdf) {
  const result = [];
  for (let page = 36; page <= 41; page++) {
    const runs = await pageRuns(pdf, page);
    const headings = runs.filter(run => run.height >= 19 && run.height < 22);
    for (const heading of headings) {
      const left = heading.x < 247 ? 52 : 245;
      const right = left === 52 ? 245 : 440;
      const next = Math.max(45, ...headings.filter(run => run.x >= left && run.x < right && run.y < heading.y - 4)
        .map(run => run.y));
      const body = runs.filter(run => run.x >= left && run.x < right && run.y < heading.y - 8 && run.y > next + 3 &&
        run.height >= 5 && run.height < 14);
      const name = plain(heading.text).replace("M isenmeist", "Misenmeist")
        .replace("M ummer", "Mummer").replace("Gif t", "Gift").replace("craf ter", "crafter");
      const item = ability(name, page, body, "Adventure Abilities");
      item.system.page = `LH:${page - 2}`;
      if (item.system.ranks.rank1.text) result.push(item);
    }
  }
  return result;
}
