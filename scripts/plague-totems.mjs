import { positionedLines, positionedText, readBookRuns } from "./book-tables.mjs";
import { createPDFArtworkStore } from "./pdf-artwork.mjs";
import { escapeHTML } from "./pdf-text.mjs";

const MODULE = "doomsong_importer";
const SETTING = "plagueTotemDefinition";
export const PLAGUE_TOTEMS = "plague-totems";
const extensionId = "doomsong-pdf-totems";
const totemIds = ["meal", "blood", "doll", "teeth", "tongue", "hand", "vow"];
const fallbackArt = "icons/svg/item-bag.svg";
// The seven illustrations run down the gutter of the first totem chart.
// Bounds measured on the 938.268 × 680.315 PDF spread, from the top left.
const totemArt = {
  meal: [230, 422, 151, 511, 216],
  blood: [230, 445, 222, 475, 283],
  doll: [230, 422, 296, 502, 360],
  teeth: [230, 430, 359, 495, 415],
  tongue: [230, 430, 415, 498, 493],
  hand: [230, 425, 499, 502, 551],
  vow: [230, 421, 541, 506, 624]
};
const consequenceColumns = [
  { id: "retribution", label: "Retribution", icon: "fa-solid fa-fire", left: 54, right: 148 },
  { id: "plaguescape", label: "Plaguescape", icon: "fa-solid fa-mountain-sun", left: 148, right: 243 },
  { id: "puppet", label: "Puppet-Man", icon: "fa-solid fa-user-slash", left: 243, right: 339 },
  { id: "lice", label: "Lice Mother", icon: "fa-solid fa-person-dress", left: 339, right: 436 }
];
let reloading = Promise.resolve();

export function plagueTotemCondition(act, done) {
  const entry = totemIds[act];
  return entry ? { tracker: PLAGUE_TOTEMS, entry, done } : undefined;
}

function area(runs, left, right, top, bottom) {
  return runs.filter(run => run.x >= left && run.x < right && run.y <= top && run.y > bottom);
}

function cell(runs) {
  return positionedText(runs).replace(/\b(Puppet-|Hand-) (Man|Stitched)\b/gi, "$1$2")
    .replace(/\bThe(Puppet-Man|Lice)\b/g, "The $1").replace(/\bLiceMother\b/g, "Lice Mother");
}

function titled(text) {
  const period = text.indexOf(".");
  if (period < 1 || !text.slice(period + 1).trim()) throw new Error("A Plague Totem entry is missing its heading or text.");
  return { name: text.slice(0, period), text: text.slice(period + 1).trim() };
}

function readVisionColumn(runs) {
  const visions = [];
  for (const line of positionedLines(runs.filter(run => run.y > 50 && run.y < 400 && run.height < 11))) {
    if (/^The [^.]{1,24}\.\s/i.test(line.text)) visions.push([line.text]);
    else visions.at(-1)?.push(line.text);
  }
  return visions.map(lines => titled(lines.join(" ")).text);
}

function readRituals(runs) {
  const rituals = [];
  for (const [left, right] of [[54, 246], [246, 440]]) {
    for (const line of positionedLines(area(runs, left, right, 530, 65))) {
      if (/^iii\.[a-g]\s*~/i.test(line.text)) rituals.push([]);
      else rituals.at(-1)?.push(line.text);
    }
  }
  return rituals.map(lines => {
    const text = lines.join(" ").replace(/Hand- Stitched/gi, "Hand-Stitched");
    const details = text.match(/^(.+?)\s+(?:It can be cleansed|The first character)(.*)$/i)?.[1];
    const ritual = text.match(/\bIt can be cleansed (.+?)(?=\s+The first character)/i)?.[1];
    const ability = text.match(/\bgains (?:the )?(.+?) ability\s*\(/)?.[1];
    if (!details || !ritual || !ability) throw new Error("Could not read a location, ritual, or ability in the Plague Totems section.");
    return { location: details.replace(/^.+? is located /i, ""), ritual: `Cleansed ${ritual}`, ability };
  });
}

export async function readPlagueTotems(pdf) {
  const [visions, descriptions, outcomes, overview, ritualPage] = await Promise.all(
    [24, 230, 231, 332, 333].map(page => readBookRuns(pdf, page)));
  const rituals = readRituals(ritualPage);
  const prophecies = [...readVisionColumn(visions.filter(run => run.x < 240)),
    ...readVisionColumn(visions.filter(run => run.x >= 240))];
  const shrines = cell(area(overview, 54, 441, 475, 442));
  const shrineRules = cell(area(overview, 54, 245, 398, 314));
  const totemRules = cell(area(overview, 54, 245, 267, 223));
  const firstTouch = titled(cell(area(overview, 54, 245, 202, 170)));
  const ending = cell(area(overview, 245, 440, 216, 158));
  const delay = ending.match(/\b(?:([0-9]+)\s*)?D([0-9]+)\s+(days?|weeks?)\b/i);
  const major = titled(cell(area(descriptions, 52, 415, 511, 493)));
  if (rituals.length !== totemIds.length || prophecies.length !== totemIds.length || !delay ||
      !/seven shrines/i.test(shrines) || !descriptions.some(run => run.text === "Totem") ||
      !outcomes.some(run => run.text === "Retribution")) {
    throw new Error("Could not verify the seven Plague Totem entries and their finale in this adventure PDF.");
  }
  const entries = totemIds.map((id, index) => {
    const row = 500.5 - index * 66.82;
    const description = titled(cell(area(descriptions, 510, 703, row + 2, row - 30)));
    const { name: rite } = titled(cell(area(descriptions, 799, 898, row + 2, row - 30)));
    const { location, ritual, ability } = rituals[index];
    const consequences = Object.fromEntries(consequenceColumns.map(({ id: key, left, right }) => {
      const { name, text } = titled(cell(area(outcomes, left, right, row + 7, row - 34)));
      return [key, { name, text: escapeHTML(text) }];
    }));
    consequences.father = index
      ? { name: `Act ${index}`, text: "Use the cleansed column of Father Plague’s action block (lh:228)." }
      : { ...major, text: escapeHTML(major.text) };
    return {
      id, name: (/^The /i.test(description.name) ? description.name : `The ${description.name}`).replace(/-stitched\b/, "-Stitched"),
      text: escapeHTML(description.text), location: escapeHTML(location.charAt(0).toUpperCase() + location.slice(1)),
      ritual: escapeHTML(`${rite}. ${ritual}`), ability, prophecy: prophecies[index], consequences
    };
  });
  return {
    id: PLAGUE_TOTEMS, title: "The Plague Totems", icon: "fa-solid fa-place-of-worship",
    book: "Lord Have Mercy Upon Us", page: 330, entryLabel: "Totem",
    intro: [shrines, shrineRules, totemRules].map(text => `<p>${escapeHTML(text)}</p>`).join(""),
    labels: { location: "Location", ritual: "Cleansing", prophecy: "Prophecy of Cleansing", consequences: "Once cleansed" },
    states: [
      { id: "shrine", label: "On its shrine", icon: "fa-solid fa-place-of-worship" },
      { id: "taken", label: "Taken", icon: "fa-solid fa-hand-holding", holder: true },
      { id: "cleansed", label: "Cleansed", icon: "fa-solid fa-sun", done: true }
    ],
    first: { label: "First to touch it", text: escapeHTML(firstTouch.text) },
    consequences: [
      { id: "father", label: "Father Plague", icon: "fa-solid fa-mask" },
      ...consequenceColumns.map(({ id, label, icon }) => ({ id, label, icon }))
    ],
    complete: { formula: `${delay[1] ?? 1}d${delay[2]}`, unit: delay[3].toLowerCase(),
      title: "The Plaguescape Ends", icon: "fa-solid fa-hurricane", text: escapeHTML(ending), gm: true },
    entries
  };
}

function registerExtension(definition) {
  const extensions = globalThis.doomsong?.extensions;
  if (!extensions || !definition?.entries?.length) return;
  const entries = definition.entries.map(entry => {
    const img = entry.img || fallbackArt;
    return { ...entry, img: /^https?:\/\//i.test(img) ? img : foundry.utils.getRoute(img) };
  });
  const trackers = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ trackers: [{ ...definition, entries }] }))}`;
  if (extensions.get(extensionId)?.trackers !== trackers) {
    extensions.register({ id: extensionId, title: definition.title, module: MODULE, trackers });
  }
}

export function registerPlagueTotems() {
  game.settings.register(MODULE, SETTING, {
    scope: "world", config: false, type: Object, default: {},
    onChange: definition => {
      registerExtension(definition);
      if (!game.ready || !globalThis.doomsong?.trackers) return;
      reloading = reloading.catch(() => {}).then(async () => {
        await doomsong.trackers.loadTrackers();
        doomsong.apps?.TimeBand?.refresh();
        const app = foundry.applications.instances?.get(`ds-tracker-${PLAGUE_TOTEMS}`);
        const tracker = doomsong.trackers.get(PLAGUE_TOTEMS);
        if (app?.rendered && tracker) {
          app.tracker = tracker;
          await app.render();
        }
      });
      reloading.catch(error => console.error(MODULE, error));
    }
  });
  Hooks.once("setup", () => registerExtension(game.settings.get(MODULE, SETTING)));
}

export async function importPlagueTotems(pdf, directory) {
  const missingArtwork = [];
  if (!globalThis.doomsong?.trackers?.loadTrackers || !doomsong.extensions) return { ready: false, missingArtwork };
  const definition = await readPlagueTotems(pdf);
  const artwork = createPDFArtworkStore(pdf, directory, totemArt, { width: 938.268, height: 680.315, size: 256 });
  // Keep the renders sequential because each crop uses the same PDF page.
  for (const entry of definition.entries) {
    try {
      entry.img = await artwork(entry.id);
    } catch (error) {
      console.warn(MODULE, `Could not save the artwork for ${entry.name}.`, error);
      missingArtwork.push(entry.name);
    }
  }
  if (JSON.stringify(game.settings.get(MODULE, SETTING)) !== JSON.stringify(definition)) {
    await game.settings.set(MODULE, SETTING, definition);
  }
  await reloading;
  return { ready: Boolean(doomsong.trackers.get(PLAGUE_TOTEMS)), missingArtwork };
}
