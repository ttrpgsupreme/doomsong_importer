import { readBookRuns, positionedLines } from "./book-tables.mjs";
import { cleanText } from "./pdf-text.mjs";

// These labels often live on a family overview, separate from the stat block.
// Map only the actors covered by that description.
export const CORE_MOTIVES = [
  [228, 56, "Bear", "Wulf"], [232, 57, "Bautenlobbe Adult", "Bautenlobbe Cub"],
  [234, 57, "Dire Pike", "Ancient Dire Pike", "Fingerling Swarm"],
  [236, 57, "Cromdenne", "Doldenne"], [238, 57, "Fennig", "Fennig Scoundrel", "Fennig Boss", "Fennig Wycce"],
  [240, 57, "Goutspawn"], [241, 57, "Gowenfly Swarm"], [242, 57, "Hope"],
  [244, 57, "Laceworker Nest", "Laceworker Hatchling Swarm", "Female Portalweb", "Male Portalweb", "Male Razorblack", "Female Razorblack"],
  [250, 57, "Mannekin", "Tunkin", "Firkin", "Kilderkin"], [252, 57, "Monodon"], [253, 56, "Muirslang"],
  [254, 56, "Eddervine"], [254, 247, "Hyrne"], [256, 58, "Natterjack"], [257, 57, "Nattmara"],
  [258, 248, "Olm"], [258, 54, "Oneirognatha Worm"], [259, 57, "Lesser Sublime of Oblivion (—)"],
  [262, 56, "Opiri-falsere"], [262, 247, "Opiri-gara"], [264, 56, "Opiri-squab"], [264, 247, "Opiri-alect"],
  [266, 57, "Opiri-Archein"], [268, 57, "Scythound"], [272, 57, "Seft"], [274, 56, "Lythe"],
  [276, 56, "Flodden"], [276, 246, "Gloamer"], [280, 57, "Ylfe", "Ylfe Hunter", "Ylfe Lord", "Ylfe Trickster"]
];

export const ADVENTURE_MOTIVES = [
  [229, 731, "Father Plague"], [232, 513, "The Puppet-Man"], [234, 57, "Allardyce"], [235, 57, "Brother Malvern"],
  [236, 57, "Elder Malice"], [238, 57, "The Mad Baker"], [239, 58, "Nachrony Malice"],
  [240, 57, "Sinnflut"], [242, 250, "Snip"], [244, 57, "Theote Wallande"], [244, 247, "The Ranting Lord"],
  [246, 57, "Troizel"], [246, 247, "Cresseid"], [266, 57, "Bellringer"], [268, 56, "Bird"], [268, 258, "Valravn"],
  [270, 58, "Boggin Bugge", "Bull Bugge", "Albino Bugge"], [272, 56, "Drosca", "Giant Drosca"],
  [274, 57, "Eotricha"], [276, 57, "Friars"], [278, 57, "Gardener", "Bleddyn"], [280, 57, "Granny Redwork"],
  [282, 57, "Harvestman", "Hispid"], [282, 247, "Hatchery Attendant"], [284, 57, "Hellevore"],
  [286, 56, "Male Bultchweaver", "Female Bultchweaver"], [288, 57, "Lagomorpha", "Lagomorpha Swarm"],
  [289, 57, "Langr-balg"], [290, 57, "Liceborn"], [292, 56, "Aegragus", "Cyprinus", "Glyphis", "Milvus", "Tenebris"],
  [298, 57, "Moth"], [299, 58, "Mustelid"], [300, 57, "Old Greysill"], [301, 57, "Ordwite"],
  [302, 57, "Scrivener"], [306, 57, "Sorg"], [307, 57, "The Strigiforme"], [308, 57, "Grave-sow"],
  [310, 57, "Mad Baker's Lythe"], [312, 247, "Adram Lubentina"], [314, 57, "Husk of Pestilence"],
  [316, 57, "Washerwoman"], [318, 57, "Wasp Swarm"], [320, 57, "Newborn Wyrekin", "Grown Wyrekin"],
  [324, 57, "The Zanvurm"]
];

const labelPattern = /^(?:W\s*ants|Likes|Needs|Hates)\s*:/i;
// Single-column descriptions with action charts alongside them.
const coreDescriptionTops = { 240: 386, 241: 386, 252: 256, 253: 386, 256: 399, 257: 399, 259: 386 };
const adventureDescriptionTops = { 289: 477, 290: 360, 299: 464, 300: 282, 301: 386, 306: 399, 307: 360, 314: 555 };

function labelsOnPage(runs) {
  return runs.flatMap(run => {
    if (labelPattern.test(run.text)) return [{ ...run, valueX: run.x + run.width }];
    if (run.text !== "W") return [];
    const tail = runs.find(other => /^ants:$/i.test(other.text) && Math.abs(other.y - run.y) < 1 &&
      other.x > run.x && other.x - run.x < 14);
    return tail ? [{ ...run, text: "Wants:", valueX: tail.x + tail.width }] : [];
  }).sort((a, b) => b.y - a.y || a.x - b.x);
}

function valueFor(runs, labels, label, columnEnd = Infinity) {
  const right = Math.min(...labels.filter(other => other.x > label.x + 120 && Math.abs(other.y - label.y) < 32)
    .map(other => other.x), columnEnd);
  const line = positionedLines(runs.filter(run => run.x >= label.valueX - 0.6 && run.x < right &&
    Math.abs(run.y - label.y) < 1.7 && run.height < 10.5)).map(row => row.text).join(" ");
  const values = [line];
  for (let y = label.y - 13; y > Math.max(37, label.y - 40) && !/[.!?]$/.test(values.at(-1)); y -= 13) {
    if (labels.some(other => Math.abs(other.x - label.x) < 5 && Math.abs(other.y - y) < 2)) break;
    const continuation = runs.filter(run => run.x >= label.x - 2 && run.x < right &&
      Math.abs(run.y - y) < 1.7 && run.height < 10.5);
    if (!continuation.some(run => Math.abs(run.x - label.x) < 4)) break;
    values.push(positionedLines(continuation).map(row => row.text).join(" "));
  }
  return values.join(" ").trim().replace(/^T\s+o\b/, "To");
}

function descriptionFor(runs, labels, label, columnEnd, bounds) {
  if (!label) return [];
  const left = label.x - 3;
  const right = bounds?.right ?? Math.min(columnEnd, ...labels.filter(other => other.x > label.x + 120 &&
    Math.abs(other.y - label.y) < 32).map(other => other.x));
  const heading = runs.filter(run => run.x >= left - 25 && run.x < right && run.height >= 18 &&
    run.y > label.y + 20).sort((a, b) => a.y - b.y)[0];
  const top = bounds?.top ?? (heading ? heading.y - 5 : Math.min(585, label.y + 300));
  const footnotes = /^\d+$|^(?:wants|likes|needs|hates|dislikes):/i;
  const body = runs.filter(run => run.x >= left && run.x < (bounds?.wideAbove && run.y > bounds.wideAbove ? 445 : right) &&
    run.y > label.y + 8 && run.y < top &&
    run.height >= 5 && run.height <= 10 && !footnotes.test(run.text));
  const paragraphs = [];
  let previous;
  for (const line of positionedLines(body)) {
    if (!previous || previous.y - line.y > 17) paragraphs.push([]);
    paragraphs.at(-1).push(line.text);
    previous = line;
  }
  return paragraphs.map(lines => cleanText(lines.join(" "))).filter(text => text.length >= 35 && /[.!?]/.test(text));
}

export async function readCreatureMotives(pdf, assignments, creatures) {
  const names = new Set(creatures.map(creature => creature.name));
  const pages = new Map();
  const result = new Map();
  for (const [number, x, ...actors] of assignments) {
    if (!actors.some(name => names.has(name))) continue;
    if (!pages.has(number)) {
      const runs = await readBookRuns(pdf, number);
      pages.set(number, { runs, labels: labelsOnPage(runs) });
    }
    const { runs, labels } = pages.get(number);
    const local = labels.filter(label => Math.abs(label.x - x) < 5);
    for (const [index, name] of actors.entries()) {
      if (!names.has(name)) continue;
      const wants = local.filter(label => !/^Hates/i.test(label.text));
      const hates = local.filter(label => /^Hates/i.test(label.text));
      const pair = { wants: wants[0], hates: hates[0] };
      if (number === 278) {
        pair.wants = wants[index];
        pair.hates = hates[index];
      } else if (number === 282 && x === 57) {
        pair.wants = index === 0 ? wants.at(-1) : wants.find(label => Math.abs(label.y - 199) < 21);
        pair.hates = index === 0 ? hates.at(-1) : hates[0];
      } else if (number === 312) {
        pair.wants = wants.at(-1);
        pair.hates = hates.at(-1);
      }
      const columnEnd = number === 282 && x === 57 ? 244 : Infinity;
      const values = Object.fromEntries(Object.entries(pair).filter(([, label]) => label)
        .map(([key, label]) => [key, valueFor(runs, labels, label, columnEnd)]));
      const shared = assignments === ADVENTURE_MOTIVES && number === 244;
      const label = shared ? { x: 57, y: 225 } : pair.wants ?? pair.hates;
      const top = (assignments === CORE_MOTIVES ? coreDescriptionTops : adventureDescriptionTops)[number];
      let bounds;
      if (shared) bounds = { right: 444, top: 415 };
      else if (number === 229) bounds = { top: 585 };
      else if (top) bounds = { right: 244, top, ...(number === 314 ? { wideAbove: 500 } : {}) };
      const description = descriptionFor(runs, labels, label, columnEnd, bounds);
      result.set(name, { ...values, description, descriptionPage: number });
    }
  }
  if (assignments === ADVENTURE_MOTIVES) {
    for (const [number, name] of [[250, "Birdcatcher"], [256, "Orphan"]]) {
      if (!names.has(name)) continue;
      const runs = await readBookRuns(pdf, number);
      const description = descriptionFor(runs, [], { x: 56, y: 35 }, 443, { top: 327 });
      result.set(name, { description, descriptionPage: number });
    }
  }
  return creatures.map(creature => ({ ...creature, ...result.get(creature.name) }));
}
