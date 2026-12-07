import { positionedLines, positionedText, readBookRuns } from "./book-tables.mjs";
import { cleanText } from "./pdf-text.mjs";

const traitFolders = {
  O: "Origins", B: "Body", M: "Mind & Manner", S: "Skills & Trades", H: "Heresy"
};

// The printed entries run alphabetically. These classifications reproduce the
// reference compendium's categories without keeping copies of the entries.
const traitColumns = [
  [133, 57, 423, "OHBSSSSBBSBB"], [133, 247, 423, "SSBMMSOMOSBBB"],
  [134, 56, 580, "MBBBBBMSMMMBSMOBMOS"], [134, 247, 580, "SSOMBBSSSSOSMS"],
  [135, 57, 580, "MMSBMMBBBBBMOBMMOMBS"], [135, 248, 423, "SBSSBBBOB"]
];
const conditionColumns = [[136, 57, 476, 9], [136, 247, 307, 6], [137, 57, 580, 6], [137, 247, 411, 8]];

export const catalogPackName = key => `doomsong-catalog-${key}`;

const catalogFolders = {
  equipment: ["Weapons", "Armour", "Trade", "Consumables", "Profane Relics", "Lord Have Mercy Upon Us", "Warding Items"],
  traits: ["Origins", "Body", "Mind & Manner", "Skills & Trades", "Heresy"],
  conditions: ["Conditions", "Injuries", "Permanent Injuries", "Diseases"],
  abilities: ["Lord Have Mercy Upon Us"],
  occult: ["The Wycce", "The Sublime Chance", "The Sublime Feast", "The Sublime Frenzy", "The Dread Honour",
    "The Dread Hope", "The Sublime Justice", "The Sublime Oblivion", "The Dread Panic", "The Sublime Perception",
    "The Dread Rot", "The Dread Toil", "The Dread Voracity", "The Lamentide Pestilence", "Lesser Sublimes"],
  tables: ["Advancement", "Discovery Tables", "Combat Training Tables", "Empowerment", "Lord Have Mercy Upon Us",
    "Diseases", "Plaguescape Encounters"],
  bestiary: ["Humans", "Creatures", "Fennig", "Laceworkers", "Mannekins", "Opiri", "Unquiet Dead", "Ylfe",
    "Lesser Sublimes", "Beasts & Familiars", "Important Characters", "Denizens of the Plaguescape", "Creatures of the Plaguescape"],
  adventures: ["Lord Have Mercy Upon Us"]
};

export function hasCatalogFolderOrder(key) {
  return (catalogFolders[key]?.length ?? 0) > 1;
}

export async function organizeCatalogFolders(pack, key, { createMissing = false } = {}) {
  const existing = new Map(pack.folders.filter(folder => !folder.folder).map(folder => [folder.name, folder]));
  const type = pack.documentName;
  const sorting = key === "traits" || key === "abilities" ? "a" : "m";
  const missing = [], updates = [];
  for (const [index, name] of (catalogFolders[key] ?? []).entries()) {
    const sort = (index + 1) * CONST.SORT_INTEGER_DENSITY;
    const folder = existing.get(name);
    if (folder) {
      if (folder.sort !== sort || folder.sorting !== sorting) updates.push({ _id: folder.id, sort, sorting });
    } else if (createMissing) missing.push({ name, type, sort, sorting });
  }
  if (updates.length) await foundry.documents.Folder.updateDocuments(updates, { pack: pack.collection });
  if (missing.length) await foundry.documents.Folder.createDocuments(missing, { pack: pack.collection });
}

async function readColumns(pdf, columns, type, folderFor) {
  const pages = new Map();
  const items = [];
  for (const [page, x, top, groups] of columns) {
    if (!pages.has(page)) pages.set(page, await readBookRuns(pdf, page));
    const runs = pages.get(page);
    const folio = runs.find(run => Number(run.text) === page - 2 && (run.x < 32 || run.x > 430));
    const column = runs.filter(run => run.x > x - 3 && run.x < x + 183 && run.y >= 38 && run.y <= top);
    const headings = column.filter(run => Math.abs(run.x - x) < 3 && run.height > 8.5 && run.height < 9.6 &&
      run.font === folio?.font).sort((a, b) => b.y - a.y);
    if (headings.length !== (groups.length ?? groups)) throw new Error(`Could not verify the ${type} headings on PDF page ${page}.`);
    for (const [index, heading] of headings.entries()) {
      const bottom = headings[index + 1]?.y ?? 37;
      const body = positionedLines(column.filter(run => run.y > bottom + 1 &&
        (run.y < heading.y - 1 || Math.abs(run.y - heading.y) < 1 && run.x > heading.x + 2) &&
        run.height >= 6 && run.height < 11));
      const name = heading.text.replace(/\.$/, "");
      const text = cleanText(body.map(line => line.text).join(" ")).replace(/^\.\s*/, "");
      if (!text) throw new Error(`Could not read ${name} on PDF page ${page}.`);
      items.push({ name, page, type, folder: folderFor(groups, index), system: {}, notes: [text] });
    }
  }
  return items;
}

export function readTraits(pdf) {
  return readColumns(pdf, traitColumns, "trait", (groups, index) => traitFolders[groups[index]]);
}

export async function readConditions(pdf) {
  const conditions = await readColumns(pdf, conditionColumns, "condition", () => "Conditions");
  const damage = await readBookRuns(pdf, 99);
  const injuries = [
    ["Scar", "", 207, 321, 303, 326],
    ["Smashed Face", "", 94, 207, 263, 286],
    ["Broken Arm", "Arm", 94, 207, 140, 181],
    ["Puncture Wound", "", 320, 440, 95, 128]
  ].map(([name, location, left, right, bottom, top]) => ({
    name, page: 99, type: "condition", folder: "Injuries", system: { kind: "injury", location },
    notes: [positionedText(damage.filter(run => run.x >= left && run.x < right &&
      run.y >= bottom && run.y <= top && run.height >= 6 && run.height <= 7))]
  }));
  const missing = conditions.find(entry => entry.name === "Missing X");
  const burned = (await readTraits(pdf)).find(entry => entry.name === "Burned");
  if (!missing || !burned || injuries.some(entry => !entry.notes[0])) {
    throw new Error("Could not verify the source rules for injuries and permanent injuries.");
  }
  // The book explains missing body parts together under a single heading.
  // Give each reference entry the printed rule and a separate location field.
  const permanent = ["Eye", "Ear", "Hand", "Arm", "Foot", "Leg"].map(location => ({
    ...missing, name: `Missing ${location}`, folder: "Permanent Injuries", system: { kind: "permanent", location }
  }));
  permanent.push({ ...burned, type: "condition", folder: "Permanent Injuries", system: { kind: "permanent" } });
  return [...conditions, ...injuries, ...permanent];
}

export async function readHeresyPages(pdf) {
  const pages = [];
  for (let page = 168; page <= 192; page += 2) {
    const runs = await readBookRuns(pdf, page);
    const titleRuns = runs.filter(run => run.height >= 28 && run.y > 600 && run.x < 400).sort((a, b) => a.x - b.x);
    const title = page === 168 ? titleRuns.map(run => run.text).join("") : titleRuns.map(run => run.text).join(" ");
    if (page === 168 ? title !== "Occult Abilities" : !/^The (?:Sublime|Dread) \S+/.test(title)) {
      throw new Error(`Could not verify the heresy heading on PDF page ${page}.`);
    }
    pages.push({ page, title });
  }
  return pages;
}
