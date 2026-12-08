import { readStrictly } from "./extraction.mjs";
import { cleanText, joinRuns, textRuns } from "./pdf-text.mjs";

export const BESTIARY = "Doomsong Bestiary";

// Action cells are marked by drawn dice, which are absent from the text layer.
// Read the action text from the PDF and use this edition's printed Act order.
const six = "123456";
const blocks = {
  221: [["Laceworker", six]],
  224: [["Militia", six]],
  225: [["Archer", six], ["Assassin", six]],
  226: [["Rider", six], ["Brute", six]],
  227: [["Duellist", six], ["Templar", six]],
  229: [["Vermin Swarm", six], ["Wulf", six], ["Bear", six]],
  233: [["Bautenlobbe Adult", "11234566"], ["Bautenlobbe Cub", six]],
  234: [["Dire Pike", six]],
  235: [["Ancient Dire Pike", six], ["Fingerling Swarm", "11234456"]],
  237: [["Cromdenne", six], ["Doldenne", six]],
  239: [["Fennig", six], ["Fennig Scoundrel", "34", "Fennig"], ["Fennig Boss", "34", "Fennig"], ["Fennig Wycce", "35", "Fennig"]],
  240: [["Goutspawn", six]],
  241: [["Gowenfly Swarm", six]],
  243: [["Hope", "12234566"]],
  245: [["Laceworker Nest", "1233456"], ["Laceworker Hatchling Swarm", six]],
  247: [["Female Portalweb", "1234456"], ["Male Portalweb", "11223344556"]],
  249: [["Male Razorblack", six], ["Female Razorblack", six]],
  251: [["Mannekin", six], ["Tunkin", "45", "Mannekin"], ["Firkin", "35", "Mannekin"], ["Kilderkin", "4", "Mannekin"]],
  252: [["Monodon", six]],
  253: [["Muirslang", six]],
  255: [["Hyrne", "1234556"], ["Eddervine", "1234456"]],
  256: [["Natterjack", six]],
  257: [["Nattmara", six]],
  259: [["—", six]],
  263: [["Opiri-gara", six], ["Opiri-falsere", six]],
  265: [["Opiri-squab", "45"], ["Opiri-alect", six]],
  267: [["Opiri-Archein", six + six]],
  269: [["Scythound", "1223456"]],
  273: [["Seft", six]],
  275: [["Lythe", "12334566"]],
  277: [["Flodden", "1234456"], ["Gloamer", six]],
  278: [["Husk", six]],
  281: [["Ylfe Hunter", "4", "Ylfe"], ["Ylfe", "1223456"], ["Ylfe Lord", "24", "Ylfe"], ["Ylfe Trickster", "15", "Ylfe"]]
};

const animalActs = {
  230: "424435541223",
  231: "6431323003435332213544"
};
const huskActs = "366313662414352";

// Printed trait underlines are also graphics. Digits correspond to the traits
// in PDF order, with 1 for a single underline and 2 for a double underline.
const traitLevels = {
  "Vermin Swarm": "100", Bear: "0010", Bat: "1000", Cat: "1000", Crab: "1000", Falcon: "0010",
  Firefly: "100", Fish: "102", Fox: "1100", "Giant Snail": "202", Gowenfly: "1000", Hare: "100",
  Horse: "1010", "Laceworker Hatchling": "022", Mouse: "200", Olm: "001", "Oneirognatha Worm": "20",
  "Opiri-Runt": "010", Otter: "100", Ox: "101", Rat: "010", Snake: "100", Sparrow: "102",
  Warhorse: "101", Wisp: "010", "Bautenlobbe Adult": "100010", "Ancient Dire Pike": "100",
  "Fingerling Swarm": "100", Cromdenne: "22", Doldenne: "11", "Gowenfly Swarm": "100", Hope: "112",
  "Laceworker Nest": "010", "Laceworker Hatchling Swarm": "1002", "Female Portalweb": "0002",
  "Male Portalweb": "0002", "Male Razorblack": "1002", "Female Razorblack": "0002", Firkin: "10",
  Monodon: "20", Natterjack: "10", "Opiri-gara": "00200", "Opiri-alect": "10200", "Opiri-Archein": "2020",
  "Husk of Chance": "12", "Husk of Fecundity": "10", "Husk of Hope": "1", "Husk of Languor": "10",
  "Husk of Panic": "10", "Husk of Perception": "20", "Ylfe Hunter": "001", "Ylfe Lord": "002", "Ylfe Trickster": "010"
};

function bodyText(runs) {
  return cleanText(joinRuns(runs).map(line => line.text).join(" "));
}

function labelText(value) {
  return cleanText(value).replace(/\b([A-Z])\s+(?=[a-z])/g, "$1")
    .replace(/Gowenf ly/g, "Gowenfly").replace(/Sef t/g, "Seft").replace(/gr aceful/g, "graceful")
    .replace(/br awler/g, "brawler").replace(/vor acity/gi, "voracity")
    .replace(/\s+\.$/, "").replace(/^[.\s]+|[.\s]+$/g, "");
}

function statements(runs, isLabel) {
  const result = [];
  let label = [];
  let body = [];
  function flush() {
    const name = labelText(bodyText(label));
    const text = bodyText(body);
    if (name && text) result.push({ name, text });
    label = [];
    body = [];
  }
  for (const run of runs) {
    if (isLabel(run)) {
      if (body.length && label.length) flush();
      label.push(run);
    } else if (label.length) body.push(run);
  }
  if (label.length) flush();
  return result;
}

function statsFor(runs, heading, name) {
  if (name === "Laceworker Nest" || name === "Husk") return [0, 0];
  const stats = runs.filter(run => Math.abs(run.height - 15) < 0.75 && /^\d+$/.test(run.text));
  const pairs = stats.flatMap(top => stats.filter(bottom => Math.abs(top.x - bottom.x) < 9 &&
    top.y - bottom.y > 17 && top.y - bottom.y < 26).map(bottom => ({ top, bottom })));
  const score = ({ top, bottom }) => Math.abs((top.y + bottom.y) / 2 - heading.y) +
    0.45 * Math.abs(top.x - heading.x - 100);
  pairs.sort((a, b) => score(a) - score(b));
  if (!pairs.length) throw new Error(`No toughness and footing found for ${name}.`);
  return [Number(pairs[0].top.text), Number(pairs[0].bottom.text)];
}

function creatureFolder(page) {
  if (page === 221) return "Laceworkers";
  if (page <= 227) return "Humans";
  if (page === 230 || page === 231) return "Beasts & Familiars";
  if (page === 239) return "Fennig";
  if (page === 243 || page === 259) return "Lesser Sublimes";
  if (page >= 245 && page <= 249) return "Laceworkers";
  if (page === 251) return "Mannekins";
  if (page >= 263 && page <= 267) return "Opiri";
  if (page >= 273 && page <= 279) return "Unquiet Dead";
  if (page === 281) return "Ylfe";
  return "Creatures";
}

function fullBlocks(runs, page) {
  const actions = statements(runs.filter(run => run.height < 7.25 && run.y > 40 &&
    (page !== 221 || run.x < 235)), run => run.font === runs[0].font);
  // Text drawing order differs from the on-page layout on some spreads.
  let offset = 0;
  const actors = blocks[page].map(([name, acts, inherits]) => {
    const words = name === "Laceworker Nest" ? ["Laceworker", "Nest"] :
      name === "Laceworker Hatchling Swarm" ? ["Laceworker", "Hatchling Swarm"] : [name];
    const index = runs.findIndex((run, i) => Math.abs(run.height - 20) < 0.8 && words.every((word, j) =>
      labelText(runs[i + j]?.text ?? "").replace(/^–$|^-$/, "—") === word));
    if (index < 0) throw new Error(`Could not find the ${name} heading on PDF page ${page}.`);
    const heading = runs[index];
    const header = [];
    for (const run of runs.slice(index + words.length)) {
      if (run.height >= 14 || run.y < 38 ||
          run.x < Math.max(0, heading.x - 185) || (header.length && run.y > header.at(-1).y + 2)) break;
      header.push(run);
    }
    const firstAbility = header.findIndex(run => Math.abs(run.height - 8) < 0.8 && !run.text.includes("\uF0AD"));
    const traitRuns = firstAbility < 0 ? header : header.slice(0, firstAbility);
    const traits = joinRuns(traitRuns).flatMap(line => cleanText(line.text).split("•").map(labelText).filter(Boolean))
      .filter(trait => !/^choose a tr\s*ait$|^see table/i.test(trait));
    const abilities = firstAbility < 0 ? [] : statements(header.slice(firstAbility), run => run.font === header[firstAbility].font &&
      Math.abs(run.height - 8) < 0.8);
    const moves = [...acts].map((act, i) => ({ act: Number(act), ...actions[offset + i] }));
    if (moves.some(move => !move.name)) throw new Error(`Could not read all actions for ${name}.`);
    if (name === "Opiri-Archein") {
      moves.forEach((move, i) => { move.name = `${i < 6 ? "Grounded" : "Airborne"} · ${move.name}`; });
    }
    offset += acts.length;
    return {
      name: name === "—" ? "Lesser Sublime of Oblivion (—)" : name,
      page, folder: creatureFolder(page), stats: statsFor(runs, heading, name), traits, abilities,
      moves, inherits,
      ...(name === "Militia" ? { note: "Choose a trait for this militia NPC." } :
        name === "Husk" ? { note: "Use a patron variant to set this template’s toughness, footing, traits, ability, and extra action." } : {})
    };
  });
  if (offset !== actions.length) throw new Error(`The action block count on PDF page ${page} did not match the core rulebook (${actions.length}/${offset}).`);
  return actors;
}

function tableActors(runs, page) {
  const husks = page === 279;
  const acts = husks ? huskActs : animalActs[page];
  const stats = runs.filter(run => /^\d+\/\d+$/.test(run.text));
  if (stats.length !== acts.length) throw new Error(`Could not read all NPC table rows on PDF page ${page}.`);

  const boundaries = stats.map(stat => {
    let start = runs.indexOf(stat);
    while (start > 0 && runs[start - 1].x < 98 && Math.abs(runs[start - 1].y - stat.y) < 21) start--;
    return start;
  });
  return stats.map((stat, index) => {
    const split = runs.indexOf(stat);
    const record = runs.slice(boundaries[index], boundaries[index + 1]);
    const titleFont = record[0].font;
    const title = runs.slice(boundaries[index], split).filter(run => run.font === titleFont && !run.text.includes("/"));
    const name = bodyText(title).replace(/\*/g, "").replace(/^([a-z]) /i, "$1")
      .replace(/\b([a-z]) (?=[a-z]{2,}\b)/gi, "$1")
      .replace(/cr ab/i, "crab").replace(/squ\s*irrel/i, "squirrel").replace(/vor acity/i, "voracity")
      .trim().toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
    const detail = runs.slice(split + 1, boundaries[index + 1]).filter(run => run.y > 45);
    const traitLimit = husks ? 158 : 209;
    const traits = joinRuns(detail.filter(run => run.x < traitLimit &&
      (Math.abs(run.height - 4.55) < 0.1 || run.text.includes("\uF0AD")))).flatMap(line =>
      cleanText(line.text).split("•").map(labelText).filter(Boolean));
    const text = detail.filter(run => run.x >= traitLimit);
    const actionStart = husks ? 294 : 222;
    const abilities = husks ? statements(text.filter(run => run.x < actionStart), run => run.font === runs[0].font) : [];
    const moveRuns = text.filter(run => run.x >= actionStart);
    const act = Number(acts[index]);
    const moves = act ? statements(moveRuns, run => run.font === runs[0].font)
      .map(move => ({ act, ...move })) : [];
    if (!name || (act && !moves.length)) throw new Error(`Could not read an NPC row on PDF page ${page}.`);
    return {
      name: husks ? `Husk of ${name}` : name,
      page, folder: creatureFolder(page), stats: stat.text.split("/").map(Number), traits, abilities, moves,
      ...(husks ? {
        inherits: "Husk",
        vibes: bodyText(record.filter(run => run.x < 98 && run.font !== titleFont))
      } : {}),
      ...(act ? {} : { note: bodyText(text) })
    };
  });
}

export function coreBestiaryName(name) {
  return {
    Laceworker: "Laceworker (Familiar)",
    "Laceworker Hatchling Swarm": "Hatchling Swarm",
    "Lesser Sublime of Oblivion (—)": "Lesser Sublime of Oblivion",
    "Opiri-Runt": "Opiri-runt"
  }[name] ?? name;
}

export async function readBestiary(pdf, extract = readStrictly) {
  const result = [];
  const pages = [...Object.keys(blocks).map(Number), 230, 231, 279].sort((a, b) => a - b);
  for (const number of pages) {
    const creatures = await extract(`core Bestiary PDF page ${number}`, async () => {
      const page = await pdf.getPage(number);
      try {
        const runs = textRuns(await page.getTextContent());
        return blocks[number] ? fullBlocks(runs, number) : tableActors(runs, number);
      } finally {
        page.cleanup();
      }
    });
    if (creatures) result.push(...creatures);
  }
  const verified = [];
  for (const creature of result) {
    const entry = await extract(creature.name, () => {
      const levels = traitLevels[creature.name];
      if (levels && levels.length !== creature.traits.length) {
        throw new Error(`The trait count for ${creature.name} did not match the core rulebook.`);
      }
      return {
        ...creature,
        traits: creature.traits.map((text, index) => ({ text, level: Number(levels?.[index] ?? 0), notes: "" }))
      };
    });
    if (entry) verified.push(entry);
  }
  return verified;
}
