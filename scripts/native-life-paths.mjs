import { positionedLines, positionedText, readBookRuns, readPositionedTables } from "./book-tables.mjs";
import { readCharacterSources } from "./character-paths.mjs";
import { importLifePathArtwork } from "./life-path-art.mjs";
import { escapeHTML } from "./pdf-text.mjs";

const MODULE = "doomsong_importer";
const SETTING = "lifePathContent";
const EXTENSION = "doomsong-pdf-life-paths";
const CAMPAIGN = "Lord Have Mercy Upon Us";
const pathId = name => name.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const goalPaths = ["do-your-duty", "clear-your-debt", "sate-your-wrath", "seek-knowledge", "seek-absolution", "fill-your-pockets"];
const origins = ["Wealdean", "Slumcaste", "Countryfolk", "Menalty", "Landed"];
const campaignGear = ["Lantern", "Prayerbook", "Incense", "Key-shaped Metal Mould", "Spyglass", "Walking Stick",
  "Compass", "Writing Materials", "Painyme Calendar", "Flint and Tinder", "Feathered Hat"];
const manualPaths = [
  { id: "avatar-of-destruction", name: "Avatar of Destruction", page: 34, side: 0 },
  { id: "hanged", name: "Hanged", page: 44, side: 1, dead: true },
  { id: "feed-the-pyre", name: "Feed the Pyre", page: 74, side: 1, dead: true },
  { id: "join-the-guild", name: "Join the Guild", page: 77, side: 0, final: true }
];

const safe = text => escapeHTML(text).replace(/[{}|]/g, char => ({ "{": "&#123;", "}": "&#125;", "|": "&#124;" })[char]);
const token = (type, arg, label = arg) => `{${type}${arg ? `:${arg.replace(/[{}|<>]/g, "")}` : ""}${label ? `|${safe(label)}` : ""}}`;
const area = (runs, left, right, top, bottom) => runs.filter(run =>
  run.x >= left && run.x < right && run.y <= top && run.y > bottom);
const normalize = name => pathId(name).replace(/-/g, "");

function createEffects(items, paths, extraGear = []) {
  const names = new Map(items.map(item => [normalize(item.name), item]));
  for (const name of extraGear) {
    if (!names.has(normalize(name))) names.set(normalize(name), { name, type: "gear" });
  }
  const escapePattern = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const genericTraits = items.filter(item => item.type === "trait" && /\bX\b/.test(item.name))
    .map(item => new RegExp(`^${escapePattern(item.name).replace(/\bX\b/g, ".+?")}s?$`, "i"));
  const itemToken = (name, types, label = name, quantity = "") => {
    const item = names.get(normalize(name));
    if (!item || !types.includes(item.type)) {
      if (types.includes("trait") && genericTraits.some(pattern => pattern.test(name))) return token("trait", name, label);
      return;
    }
    const type = ["ability", "trait"].includes(item.type) ? item.type : "gear";
    return token(type, item.name + quantity, label);
  };
  const sideByPage = Map.groupBy(paths, path => path.page);
  return text => {
    const replacements = [];
    const add = (start, length, value) => {
      const end = start + length;
      if (!replacements.some(part => part.start < end && start < part.end)) replacements.push({ start, end, value });
    };
    for (const match of text.matchAll(/\(p\.\s*(\d{1,2})\)/g)) {
      const candidates = sideByPage.get(Number(match[1])) ?? [];
      const before = text.slice(Math.max(0, match.index - 75), match.index);
      const named = candidates.map(path => ({
        path, match: before.match(new RegExp(`\\b(${path.name.split(/[ .-]+/).map(escapePattern).join("[ .-]+")})(?: path)?\\s*$`, "i"))
      })).find(entry => entry.match);
      if (named) {
        const label = named.match[0].trimEnd();
        add(match.index - named.match[0].length, match[0].length + named.match[0].length, token("path", named.path.id, label));
      }
    }
    for (const match of text.matchAll(/\b(?:gain|lose)\s+([+-]?\d+)\s+(?:max\s+)?(toughness|footing)(?:\s*\(to a min(?:imum)? of (\d+)\))?|\bgain\s+(up to max|\d+)\s*xp\b/gi)) {
      const value = match[4] ? match[4].replace(/^up to max$/i, "max") :
        `${/^lose/i.test(match[0]) ? "-" : Number(match[1]) >= 0 ? "+" : "-"}${Math.abs(Number(match[1]))}${match[3] ? ` min ${match[3]}` : ""}`;
      add(match.index, match[0].length, token(match[2]?.toLowerCase() ?? "xp", value, match[0]));
    }
    for (const match of text.matchAll(/\b(?:add|write)\s+[‘“](.+?)[’”]\s+under\s+[‘“](Goal|Birth Name|Vow|Heresy)[’”]/gi)) {
      add(match.index, match[0].length, token(match[2].toLowerCase().replace(" ", ""), match[1], match[0]));
    }
    for (const match of text.matchAll(/\b(?:gain|this is)\s+(?:(?:one of )?either |the )?([^.;:]{1,90}?)\s+(traits?|abilit(?:y|ies))\b/gi)) {
      const body = match[1];
      const offset = match.index + match[0].indexOf(body);
      for (const name of body.matchAll(/(?:^|,\s*|\s+(?:and|or)\s+)([^,]+?)(?=\s+(?:and|or)\s+|,|$)/gi)) {
        const label = name[1].trim().replace(/^the\s+/i, "");
        const value = itemToken(label, [/^trait/i.test(match[2]) ? "trait" : "ability"]);
        if (value) add(offset + name.index + name[0].indexOf(label), label.length, value);
      }
    }
    for (const match of text.matchAll(/\b(?:gain|add)(?:\s+either\s*:?)?\s+([^.;]{1,175}?)(?=\s+as gear\b|[.;])/gi)) {
      const body = match[1].replace(/\bflint and tinder\b/gi, "flint-and-tinder");
      for (const name of body.matchAll(/(?:^|,\s*|\s+and\s+|\s+or\s+)(?:(?:a|an|the|either)\s+)*([^,]+?)(?=,|\s+and\s+|\s+or\s+|$)/gi)) {
        const label = name[1].trim().replace(/flint-and-tinder/gi, "flint and tinder");
        const quantity = label.match(/^(\d+|d\d+)\s+(.+)/i);
        const base = quantity?.[2] ?? label;
        const canonical = /^(?:dry )?rations$/i.test(base) ? "Dry Rations" :
          /^bundle of copper keys$/i.test(base) ? "Copper Keys" : /^hard leather armour$/i.test(base) ? "Hard Leather" : base;
        const alias = /^gravedigger[’']s spade$/i.test(base) ? names.get("spade") : null;
        const value = alias ? token("gear", `${base}@${alias.name}`, label) :
          itemToken(canonical, ["gear", "weapon", "armour", "armor"], label, quantity ? `*${quantity[1].toLowerCase()}` : "");
        if (value) add(match.index + match[0].indexOf(match[1]) + name.index + name[0].indexOf(name[1]) +
          name[1].indexOf(name[1].trimStart()), label.length, value);
      }
    }
    for (const match of text.matchAll(/\b(?:flip (?:the |a )?doomcoin|re-roll(?: it| on this table)|roll\s+(?:1)?d6|choose your birth name)\b\*?/gi)) {
      const type = /^flip/i.test(match[0]) ? (/rest of character creation/i.test(text) ? "seaborn" : "coin") :
        /^re-roll/i.test(match[0]) ? "reroll" :
        /^choose/i.test(match[0]) ? "birthname" : "roll";
      add(match.index, match[0].length, token(type, type === "roll" ? "1d6" : type === "birthname" ? "?" : "", match[0]));
    }
    let cursor = 0;
    let output = "";
    for (const part of replacements.sort((a, b) => a.start - b.start)) {
      output += safe(text.slice(cursor, part.start)) + part.value;
      cursor = part.end;
    }
    return output + safe(text.slice(cursor));
  };
}

function result(text, effects) {
  const split = text.search(/\.(?=\s|$)/);
  return split > 0 && split < 75 ? `${text.slice(0, split).replaceAll("|", " ")}|${effects(text.slice(split + 1).trim())}` : effects(text);
}

function tableData(table, prompt, effects, settings = {}) {
  return {
    prompt: safe(prompt), ranges: table.rows.map(({ range: [low, high] }) => low === high ? String(low) : `${low}-${high}`),
    results: table.rows.map(row => result(row.text, effects)), ...settings
  };
}

function corePathParts(runs, path, start, end, italic) {
  const first = path.tables?.[0]?.y;
  const lines = positionedLines(area(runs, start, end, 620, first ? first + 10 : 60)
    .filter(run => run.font === italic && run.height >= 7.7 && run.height < 9));
  const promptIndex = lines.findIndex(line => /^Tell us\b/i.test(line.text));
  const prose = (promptIndex < 0 ? lines : lines.slice(0, promptIndex)).filter(line =>
    !/^(Pick|Choose|Roll|Gain|[a-z]+$)/i.test(line.text));
  const intro = prose.filter((line, i) => !i || prose[0].y - line.y < 40).map(line => line.text).join(" ");
  return { intro, prompt: lines[promptIndex]?.text };
}

function coreSources(sources, items) {
  const grouped = new Map();
  for (const table of sources.tables) {
    const name = table.name.split(" · ")[0].replace(/ Zodiac$/, "");
    const id = pathId(name);
    if (!grouped.has(id)) grouped.set(id, { id, name, page: table.page - 2, tables: [],
      side: Number(table.id.split("-")[2] ?? 0) });
    grouped.get(id).tables.push(table);
  }
  const paths = [...grouped.values(), ...manualPaths];
  const traitNames = new Map(items.filter(item => item.type === "trait").map(item => [normalize(item.name), item.name]));
  const effects = createEffects(items, paths);
  const italic = sources.pages.get(28).find(run => /^Tell us\b/i.test(run.text))?.font;
  const lookup = new Map(paths.map(path => [path.id, path]));
  for (const path of paths) {
    const runs = sources.pages.get(path.page + 2);
    const neighbors = paths.filter(other => other.page === path.page);
    const split = neighbors.length > 1 || path.id === "a-place-in-the-world" || path.id === "sublime-relic";
    const left = split && path.side ? 240 : 52;
    const right = split && !path.side ? 240 : 443;
    const { intro, prompt } = corePathParts(runs, path, left, right, italic);
    const raw = path.tables ?? [];
    const firstTraits = sources.traits.get(raw[0]?.id);
    const choices = [...new Set((firstTraits?.choices ?? []).map(name => traitNames.get(normalize(name))).filter(Boolean))];
    const routes = new Map(raw.flatMap(table => (sources.options.get(table.id) ?? [])
      .map(option => [pathId(option.name), option.blurb])).filter(([id]) => lookup.has(id)));
    const controls = raw.map((table, i) => ({
      ...(path.id === "marked" ? { coin: table.name.endsWith("Crest") ? "crest" : "skull" } : {}),
      ...(path.id === "mishap" && i === 1 ? { optional: true } : {}),
      ...(path.id === "a-place-in-the-world" ? { twice: "lower" } : {}),
      ...(goalPaths.includes(path.id) ? { choose: true } : {})
    }));
    if (path.id === "origin") path.names = Object.fromEntries(origins.map((name, i) => [name, sources.pools[i]]));
    if (path.id === "marked") {
      path.grants = [token("coin", "", "Flip the Doomcoin")];
      path.grantsAfter = [`If the printed result sends you there, go to ${token("path", "avatar-of-destruction", "Avatar of Destruction")}.`];
    }
    if (path.final) {
      const lines = positionedLines(area(runs, 58, 445, 430, 248)).filter(line => line.text);
      path.grants = lines.map(line => effects(line.text));
      path.grantsAfter = [token("defining", "?", "Choose a defining trait"), token("nickname"), token("sign")];
    } else if (!path.dead && firstTraits?.instructions && /\b(?:gain|choose|roll)\b/i.test(firstTraits.instructions)) {
      path.grants = [effects(firstTraits.instructions)];
    }
    if (intro) path.intro = effects(intro);
    if (choices.length) path.traits = choices;
    path.group = path.page <= 33 ? "Origins" : goalPaths.includes(path.id) || path.final ? "Join the Guild" : "Life Paths";
    if (raw.length) {
      path.tables = raw.map((table, i) => tableData(table, i === 0 && prompt || table.name, effects, controls[i]));
      if (raw[0].id.startsWith("zodiac-")) {
        path.tables[0].results = raw[0].rows.map(({ text }) =>
          `${text}|${token("heresy", text)} ${token("ability", "Hex")} ${effects(sources.factions[raw[0].page]?.[text] ?? "")} ${token("path", pathId(text), text)}`);
      }
    }
    const addRoute = id => { if (!routes.has(id)) routes.set(id, ""); };
    if (goalPaths.includes(path.id) || ["beg-sanctuary", "find-adventure", "broken", "grow-old"].includes(path.id)) addRoute("join-the-guild");
    if (path.id === "avatar-of-destruction") addRoute("origin");
    if (path.id === "mishap" || path.id === "sublime-relic") {
      addRoute("find-adventure");
      addRoute("a-place-in-the-world");
    }
    if (path.id === "a-place-in-the-world") {
      addRoute("beg-sanctuary");
      addRoute("vagrant");
    }
    if (routes.size) path.paths = [...routes];
    delete path.side;
  }
  if (paths.length !== 95) throw new Error("Could not reconstruct the 95 core Life Paths from this PDF.");
  return { start: "origin", paths };
}

async function campaignSources(pdf, items) {
  const [start, road] = await Promise.all([20, 21].map(page => readBookRuns(pdf, page)));
  const effects = createEffects(items, [], campaignGear);
  const column = (runs, side, top, bottom) => readPositionedTables(runs, {
    marker: side ? [247, 272] : [56, 71], body: side ? [272, 440] : [78, 242], top, bottom
  });
  const first = column(start, 0, 340, 48);
  const guild = column(start, 1, 280, 48);
  const roadTables = [];
  for (const right of [0, 1]) {
    const headings = positionedLines(area(road, right ? 245 : 55, right ? 441 : 241, 480, 116)
      .filter(run => run.height >= 6 && run.height < 6.45 && run.text.toLowerCase() === run.text));
    for (const table of column(road, right, 468, 47)) {
      const heading = headings.filter(line => line.y > table.y + 14).at(-1)?.text;
      const prompt = heading?.replace(/adr am/i, "Adram").replace(/\b\w/g, letter => letter.toUpperCase());
      roadTables.push(tableData(table, prompt || "Roll for your current location", effects, { optional: true }));
    }
  }
  if (first.length !== 1 || guild.length !== 1 || roadTables.length !== 7) {
    throw new Error("Could not read the adventure’s character-start tables.");
  }
  const make = (id, name, page, intro, tables, extra = {}) => ({ id, name, page, intro: effects(intro), tables,
    book: CAMPAIGN, group: CAMPAIGN, final: true, ...extra });
  return {
    extend: [{ path: "join-the-guild", paths: [["lhmuu-start", CAMPAIGN]] }],
    paths: [
      make("lhmuu-start", "Start Your Adventure", 18, positionedText(area(start, 55, 440, 585, 491)),
        [tableData(first[0], "Rank and Gear", effects)], {
          paths: [["lhmuu-guildhall", ""], ["lhmuu-road", ""]], grants: [token("gear", "Guild Badge")]
        }),
      make("lhmuu-guildhall", "Meeting at the Guildhall", 18, positionedText(area(start, 246, 442, 462, 390)),
        [tableData(guild[0], "Before you joined the party", effects)], { grantsAfter: [token("sign")] }),
      make("lhmuu-road", "Meeting on the Road", 19, positionedText(area(road, 54, 442, 580, 558)), roadTables,
        { grants: [token("sign")] })
    ]
  };
}

function registerLifePathSource(data) {
  const extensions = globalThis.doomsong?.extensions;
  if (!extensions || !data?.paths?.length) return;
  const paths = data.paths.map(path => path.img && !/^https?:\/\//i.test(path.img)
    ? { ...path, img: foundry.utils.getRoute(path.img) } : path);
  const lifePaths = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ ...data, paths }))}`;
  if (extensions.get(EXTENSION)?.lifePaths === lifePaths) return;
  extensions.register({ id: EXTENSION, title: "Doomsong PDF Life Paths", module: MODULE, lifePaths });
}

export function registerNativeLifePaths() {
  game.settings.register(MODULE, SETTING, {
    scope: "world", config: false, type: Object, default: {},
    onChange: data => {
      registerLifePathSource(data);
      if (game.ready) globalThis.doomsong?.apps?.LifePathWizard?.reload?.();
    }
  });
  Hooks.once("setup", () => registerLifePathSource(game.settings.get(MODULE, SETTING)));
}

export async function importNativeLifePaths(corePDF, adventurePDF, items, directory, progress) {
  const wizard = globalThis.doomsong?.apps?.LifePathWizard;
  if (!wizard || !globalThis.doomsong.extensions) return;
  const core = coreSources(await readCharacterSources(corePDF), items);
  let campaign;
  try {
    campaign = await campaignSources(adventurePDF, items);
  } catch (error) {
    console.warn(MODULE, error);
  }
  const artwork = await importLifePathArtwork(corePDF, directory, core.paths, progress);
  const data = { ...core, paths: [...core.paths, ...(campaign?.paths ?? [])], extend: campaign?.extend ?? [] };
  if (JSON.stringify(game.settings.get(MODULE, SETTING)) !== JSON.stringify(data)) {
    await game.settings.set(MODULE, SETTING, data);
  }
  return { core: core.paths.length, campaign: campaign?.paths.length ?? 0, ...artwork };
}
