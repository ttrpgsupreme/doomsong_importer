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
  const markers = [...text.matchAll(/^Level\s+(\d+)\.\s*/gm)];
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
    system: { rank: 1, ranks, page: `DS:${page - 2}` }
  };
}

async function standardAbilities(pdf) {
  const result = [];
  for (let page = 138; page <= 149; page++) {
    const blocks = abilityBlocks(await pageRuns(pdf, page));
    const usable = page === 138 ? blocks.slice(blocks.findIndex(block => block.title === "Adaptable")) : blocks;
    for (const { title, body } of usable) {
      if (title === "Phlegethary") {
        const table = body.findIndex(run => run.text.startsWith("Misfire"));
        if (table !== -1) {
          result.push(ability(title, page, body.slice(0, table), "See the firebomb effect table on the source page."));
          continue;
        }
      }
      result.push(ability(title, page, body));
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
    for (const { title, x, body } of blocks) {
      if (page === 168 && title !== "Hex") continue;
      if (page >= 170 && (title === patron || /^The (Sublime|Dread)$/.test(title) ||
          ["Familiar", "Vow", "Forgetting", "Bultchmatter", "Maker's Mark", "Voracity's Abilities"].includes(title) ||
          (title === "Burn" && page === 184) || (title === "Commune" && x < 100))) continue;

      const name = plain(title).replace("M inds", "Minds").replace("Gif ted", "Gifted")
        .replace("Ref lect", "Reflect").replace("Kincraf t", "Kincraft");
      let text = body;
      if (page === 191) {
        // The art and the two text columns are interleaved in PDF drawing order.
        const legion = blocks.find(block => block.title === "Toil's Legion").body;
        const rankTwo = legion.findIndex(run => /^Level 2\./.test(run.text));
        text = name === "Kincraft"
          ? [...body, ...legion.slice(rankTwo), ...runs.slice(0, runs.findIndex(run => run.text === title))
            .filter(run => run.x < 440 && run.y > 100)]
          : legion.slice(0, rankTwo);
      }

      const familiarPatron = { "Rat Familiar": "Voracity", "Laceworker Familiar": "Chance", "Canine Familiar": "Justice" };
      const deity = page < 170 ? familiarPatron[name] : patron;
      const folder = deity ? `The ${sublimePatrons.has(deity) ? "Sublime" : "Dread"} ${deity}` : "The Wycce";
      const notes = page === 193 ? "See Voracity’s Abilities on printed page 190 for rules on limited uses." : "";
      result.push(ability(name, page, text, folder, notes));
    }
  }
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
  return [
    ...equipmentExamples(await pageRuns(pdf, 127), 127, false),
    ...equipmentExamples(await pageRuns(pdf, 129), 129, true),
    ...gearEntries(trade.filter(run => run.x < 240 && run.y >= 250 && run.y <= 486), 125, "Trade",
      ["Lean Coinpurse", "Average Coinpurse", "Fat Coinpurse"]),
    ...gearEntries(trade.filter(run => run.x >= 245 && run.x < 440 && run.y >= 55 && run.y <= 473), 125, "Consumables",
      ["Rations", "Dry Rations", "Fine Rations", "Jars of Leeches", "Alchemical Reagents", "Ammunition"]),
    ...gearEntries(alchemy.filter(run => run.x < 240 && run.y >= 89 && run.y <= 226), 130, "Consumables",
      ["Flasks of Phlegethene Fire", "Vials of Quicklime", "Mercurial Tonic"])
  ];
}

export async function readItems(pdf, pack) {
  const items = await { equipment, abilities: standardAbilities, occult: occultAbilities }[pack](pdf);
  const expected = { equipment: 53, abilities: 45, occult: 71 }[pack];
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
