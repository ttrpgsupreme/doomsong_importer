import { readStrictly } from "./extraction.mjs";
import { readAdventureActors, readRelics } from "./adventure-content.mjs";
import { positionedLines, positionedText, randomLoot, readBookRuns } from "./book-tables.mjs";
import { readAdventureAbilities } from "./items.mjs";

const campaign = "Lord Have Mercy Upon Us";
const pestilence = "The Lamentide Pestilence";
const apostrophes = name => name.replaceAll("'", "’");
const regionText = (runs, left, right, bottom, top, min = 6, max = 11) => positionedText(runs.filter(run =>
  run.x >= left && run.x < right && run.y >= bottom && run.y <= top && run.height >= min && run.height < max));

const diseases = [
  ["Toothworms", 44, 56, 246, 399, 220, 175, 70],
  ["Murrain’s Grippe", 44, 246, 440, 399, 175, 165, 62],
  ["Gilded Choler", 45, 56, 246, 589, 224, 211, 77],
  ["Hare Pox", 45, 246, 440, 589, 224, 211, 77]
];
const encounterPages = [
  ["Birdcatcher", 251], ["Orphan", 257], ["Bellringer", 266], ["Boggin Bugge", 270], ["Drosca", 272],
  ["Friar", 276], ["Hellevore", 284], ["Lagomorpha", 288], ["Moth", 298], ["Mustelid", 299],
  ["Mad Baker’s Lythe", 310], ["Husk", 314], ["Washerwoman", 316], ["Wasp", 319], ["Newborn Wyrekin", 320], ["Zanvurm", 324]
];

export function campaignSource(pdf) {
  const cache = new Map();
  return page => {
    if (!cache.has(page)) cache.set(page, readBookRuns(pdf, page));
    return cache.get(page);
  };
}

function item(name, page, type, folder, text, system = {}) {
  if (!text) throw new Error(`Could not read ${name} on PDF page ${page}.`);
  return { name, page, type, folder, notes: [text], system };
}

export async function readCampaignEquipment(pdf, read) {
  const replacements = new Map([
    ["Poppet Dollies", ["Poppet Dolly"]], ["Puppet-Man’s Chisels", ["Puppet-Man’s Chisel"]],
    ["Tarnished Hammer & Bell", ["Tarnished Hammer", "Tarnished Bell"]],
    ["Silver Signacula", ["Glyphis", "Milvus", "Tenebris", "Aegragus", "Cyprinus"].map(name => `Signacula of ${name}`)]
  ]);
  const equipment = (await readRelics(pdf)).filter(entry => entry.folder !== "Blessing Stones").flatMap(entry => {
    const name = apostrophes(entry.name);
    return (replacements.get(name) ?? [name]).map(title => title === "Feast’s Blade" ?
      { ...entry, name: title, type: "weapon", system: { attack_type: "attack_s", tags: "Castle-forged" } } : { ...entry, name: title });
  });
  const signacula = await read(336);
  const cultists = ["Glyphis", "Milvus", "Tenebris", "Aegragus", "Cyprinus"];
  for (const [index, name] of cultists.entries()) {
    const heading = signacula.find(run => run.text === `${name}.`);
    if (!heading) throw new Error(`Could not find the Signacula of ${name} on PDF page 336.`);
    const low = index < 4 ? signacula.find(run => run.text === `${cultists[index + 1]}.`).y + 2 : 288;
    const entry = equipment.find(entry => entry.name === `Signacula of ${name}`);
    entry.notes = [regionText(signacula, 55, 441, low, heading.y + 1)];
  }
  const opening = await read(20);
  equipment.unshift(item("Guild Badge", 20, "gear", campaign, regionText(opening, 80, 441, 466, 525)),
    item("Copper Keys", 20, "gear", campaign, regionText(opening, 80, 242, 196, 235)));
  if (equipment.length !== 24) throw new Error("Could not verify the 24 campaign equipment entries.");
  return equipment;
}

export async function readCampaignMagic(pdf, read) {
  const abilities = (await readAdventureAbilities(pdf)).map(entry => ({
    ...entry, name: apostrophes(entry.name), folder: campaign, noDowntime: true
  }));
  if (abilities.length !== 20) throw new Error("Could not verify the 20 campaign abilities.");
  const spells = [];
  for (const [page, layouts] of [
    [42, [["Fevered Resurrection", 245, 443, 54, 180]]],
    [43, [["Plague Bearer", 57, 244, 427, 579], ["Moth Messengers", 247, 442, 377, 568],
      ["Gift of Contagion", 57, 244, 215, 414], ["The Father’s Prayer", 247, 442, 210, 363],
      ["Bonepowder Tincture", 57, 244, 55, 198], ["Children of Pestilence", 247, 442, 55, 196]]],
    [322, [["Sense Twin", 247, 442, 50, 129]]]
  ]) {
    const runs = await read(page);
    for (const [name, left, right, low, high] of layouts) {
      const levels = regionText(runs, left, right, low, high);
      const marks = [...levels.matchAll(/\bLevel (\d+)\.\s*/g)];
      const ranks = Object.fromEntries(marks.map((mark, index) => {
        const rank = Number(mark[1]);
        return [`rank${rank}`, { rank, text: levels.slice(mark.index + mark[0].length, marks[index + 1]?.index).trim() }];
      }));
      spells.push(item(name, page, "ability", page === 322 ? "Lesser Sublimes" : pestilence,
        marks.length ? levels.slice(0, marks[0].index).trim() || `Level ${marks[0][1]}` : levels,
        { page: `LH:${page - 2}`, ranks }));
      if (marks.length && !levels.slice(0, marks[0].index).trim()) spells.at(-1).notes = [];
    }
  }
  return { abilities, occult: spells };
}

function sixRows(runs, { marker, left, right, floor = 43, ceiling = 610, count = 6, height = 7.7 }) {
  const dice = runs.filter(run => run.x >= marker && run.x < marker + 15 && run.height > 8 && run.height < 10 &&
    run.y > floor && run.y < ceiling && /^[1-6](?:[-–][1-6])?$/.test(run.text)).sort((a, b) => b.y - a.y);
  const last = dice.findIndex(run => /^6$|^5[-–]6$/.test(run.text));
  if (last < count - 1) return [];
  const group = dice.slice(last + 1 - count, last + 1);
  return group.map((run, i) => {
    const high = i ? (group[i - 1].y + run.y) / 2 : Math.min(ceiling, run.y + 15);
    const low = i < group.length - 1 ? (group[i + 1].y + run.y) / 2 : Math.max(floor, run.y - 22);
    const text = regionText(runs, left, right, low + .01, high, 4.2, height);
    const [first, end = first] = run.text.split(/[-–]/).map(Number);
    return { range: [first, end], text, label: text.split(/\.(?: |$)/)[0] };
  });
}

function table(name, page, folder, rows, formula = "1d6") {
  if (!rows.length || rows.some(row => !row.text)) throw new Error(`Could not read the ${name} table on PDF page ${page}.`);
  return { name, page, folder, rows, formula, id: `campaign-${name.toLowerCase().replace(/[^a-z]+/g, "-")}` };
}

export async function readCampaignConditions(read) {
  const conditions = [], treatments = [];
  for (const [name, page, left, right, top, low, tableTop, floor] of diseases) {
    const runs = await read(page);
    const rules = positionedLines(runs.filter(run => run.x >= left && run.x < right && run.y >= low &&
      run.y < top - 4 && run.height >= 7.8 && run.height < 10)).map(line => line.text).join(" ");
    const stages = [...rules.matchAll(/\bStage\s+(\d+)\.\s*/g)];
    if (stages.length !== (name === "Murrain’s Grippe" ? 4 : 5)) throw new Error(`Could not read the stages for ${name}.`);
    const treatment = `${name}: Treatment`;
    conditions.push(item(name, page, "condition", "Diseases", rules, {
      kind: "disease", disease: { stage: 1, resist: 5, interval: "1d6", treatment,
        stages: stages.map((stage, i) => ({ text: rules.slice(stage.index + stage[0].length, stages[i + 1]?.index).trim() })) }
    }));
    treatments.push(table(treatment, page, "Diseases",
      sixRows(runs, { marker: left, left: left + 26, right, floor, ceiling: tableTop, count: 3 })));
  }
  const toothworms = conditions[0].system.disease.stages.find(stage => /tooth agony/i.test(stage.text));
  const harePox = conditions[3].system.disease.stages.find(stage => /blind trait/i.test(stage.text));
  conditions.push(item("Tooth Agony", 44, "condition", "Conditions", toothworms?.text),
    item("Blind", 45, "condition", "Conditions", harePox?.text));
  return { conditions, treatments };
}

export async function readCampaignTables(read, treatments, extract = readStrictly) {
  const tables = [];
  const add = async (label, readTable) => {
    const result = await extract(label, readTable);
    if (result) tables.push(result);
  };
  await add("Random Loot table", async () => {
    const loot = randomLoot(await read(339)).filter(row => Math.floor(row.range[0] / 100) % 2 === 1).map(row => {
      const [roll] = row.range;
      const tens = Math.floor(roll % 100 / 10), units = roll % 10, column = Math.floor(roll / 200) + 1;
      const result = (tens - 1) * 18 + (units - 1) * 3 + column;
      return { ...row, range: [result, result] };
    });
    return table("Random Loot", 339, campaign, loot, "(1d6 - 1) * 18 + (1d6 - 1) * 3 + 1d3");
  });
  await add("Guild Duties table", async () =>
    table("Guild Duties", 69, campaign, sixRows(await read(69), { marker: 56, left: 80, right: 440, ceiling: 245 })));
  tables.push(...treatments);
  const encounters = "Plaguescape Encounters";
  for (const [name, page] of [...encounterPages, ["Wycce", 263], ["Aging", 243]]) {
    await add(`${name} table on PDF page ${page}`, async () => {
      const rightColumn = name === "Aging";
      const rows = sixRows(await read(page), { marker: rightColumn ? 251 : 56, left: rightColumn ? 275 : 78,
        right: 441, ceiling: name === "Wycce" ? 219 : 610 });
      return table(name === "Aging" ? name : `${name} Encounters`, page, name === "Aging" ? campaign : encounters, rows);
    });
  }
  await add("Denizen Encounters table", async () => {
    const denizens = [];
    for (const page of [262, 263]) {
      const runs = await read(page);
      const dice = runs.filter(run => run.x >= 55 && run.x < 74 && run.height >= 8.5 && /^[1-6]{2}$/.test(run.text))
        .sort((a, b) => b.y - a.y);
      for (const [index, run] of dice.entries()) {
        const high = index ? (dice[index - 1].y + run.y) / 2 : run.y + 13;
        const low = index + 1 < dice.length ? (dice[index + 1].y + run.y) / 2 : run.y - 15;
        const text = regionText(runs, 75, 440, low + .01, high, 4.2, 8);
        denizens.push({ range: [Number(run.text), Number(run.text)], text, label: text.split(/\.(?: |$)/)[0] });
      }
    }
    if (denizens.length !== 36) throw new Error("Could not verify the Denizen Encounters roll ranges.");
    return table("Denizen Encounters", 262, encounters, denizens, "1d6 * 10 + 1d6");
  });
  return tables;
}

export async function readCampaignBestiary(pdf, pdfjs, read) {
  const actors = (await readAdventureActors(pdf, pdfjs)).map(actor => ({ ...actor,
    name: apostrophes(actor.name).replace("Detatched Limb", "Detached Limb"),
    folder: actor.page <= 247 ? "Important Characters" : actor.page <= 257 ? "Denizens of the Plaguescape" : "Creatures of the Plaguescape"
  }));
  const lorme = actors.find(actor => actor.name === "Lorme");
  if (!lorme || actors.length !== 70) throw new Error("Could not verify the campaign stat blocks.");
  const friar = { ...lorme, name: "Friar", inherits: undefined, abilities: [], moves: lorme.sharedMoves ?? [],
    note: regionText(await read(277), 56, 238, 430, 570) };
  const moth = { name: "Albino Moth", page: 42, folder: "Beasts & Familiars", stats: [1, 8], traits: [],
    abilities: [], moves: [], note: regionText(await read(42), 55, 243, 210, 241) };
  return [moth, ...actors, friar];
}
