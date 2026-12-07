import { positionedLines, readBookRuns, readCoreTables } from "./book-tables.mjs";
import { cleanText } from "./pdf-text.mjs";

const normalize = text => cleanText(text).toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const rootName = table => table.name.split(" · ")[0].replace(/ Zodiac$/, "");
const firstId = "life-26-0-0";
const goalIds = ["life-74-1-0", "life-76-0-0", "life-77-0-0", "life-77-1-0", "life-78-0-0", "life-78-1-0"];
const repeatThen = new Map([
  ["life-41-1-0", "life-41-1-1"], ["life-64-0-0", "life-64-0-1"], ["life-66-1-0", "life-66-1-1"],
  ["life-74-0-0", "life-74-0-1"], ["life-75-0-0", "life-75-0-1"]
]);
const originTraits = ["Wealdean", "Slumcaste", "Countryfolk", "Menalty", "Landed"];
const originPages = [28, 29, 30, 31, 32, 33];
const synthetic = new Map([
  ["Marked", { id: "marked", page: 35, name: "Marked" }],
  ["Hanged", { id: "dead-46", page: 46, name: "Hanged" }],
  ["Feed The Pyre", { id: "dead-76", page: 76, name: "Feed The Pyre" }],
  ["Join the Guild", { id: "end", page: 79, name: "Join the Guild" }]
]);

function pathOptions(runs) {
  return runs.filter(run => /\.{6,}/.test(run.text)).flatMap(leader => {
    const nearby = runs.filter(run => Math.abs(run.y - leader.y) < 1.5);
    const start = leader.x < 240 ? 49 : 242;
    const end = leader.x < 240 ? 240 : 443;
    const before = nearby.filter(run => run.x >= start && run.x < leader.x && run.height >= 7.5);
    const text = positionedLines(before).map(line => line.text).join(" ");
    const page = leader.text.match(/(\d{2})$/)?.[1] ?? nearby.find(run => run.x > leader.x && run.x < end &&
      /^\d{2}$/.test(run.text.trim()))?.text;
    const blurb = positionedLines(runs.filter(run => run.x >= start && run.x < end &&
      run.y < leader.y - 3 && run.y >= leader.y - 27 && run.height >= 7.7 && run.height <= 8.5))
      .map(line => line.text).join(" ");
    return page && text ? [{ name: text.replace(/\b([A-Z]) (?=[a-z])/g, "$1"), page: Number(page) + 2, side: start, blurb }] : [];
  });
}

const cultSlots = {
  48: { Toil: [0, 0], Rot: [0, 1], Honour: [0, 2], Voracity: [1, 0], Hope: [1, 1], Panic: [1, 2] },
  49: { Feast: [0, 0], Frenzy: [0, 1], Oblivion: [0, 2], Chance: [1, 0], Justice: [1, 1], Perception: [1, 2] }
};

function cults(runs, page) {
  const bands = [0, 1].map(column => {
    const side = runs.filter(run => (run.x >= 246 ? 1 : 0) === column && run.x > 54 && run.x < 445);
    const starts = positionedLines(side.filter(run => run.y < 345 && run.y > 180 &&
      /^(Cult|Order|Knights)\b/i.test(run.text))).map(line => line.y);
    return starts.slice(0, 3).map((top, index) => positionedLines(side.filter(run => run.y <= top + 1 &&
      run.y > (starts[index + 1] ?? 112) + 2 && run.height >= 4.5 && run.height < 8)).map(line => line.text).join(" "));
  });
  return Object.fromEntries(Object.entries(cultSlots[page]).map(([patron, [side, row]]) => [patron, bands[side][row] ?? ""]));
}

function entryTraits(runs, table, siblingCount) {
  if (!(table.y > 0) || table.id.endsWith("-1") || table.page < 28 || table.page >= 74 ||
      /Mishap|Relic|A Place in the World/.test(table.name)) return { choices: [], instructions: "" };
  const section = table.id.split("-")[2];
  const above = runs.filter(run => run.y > Math.max(table.y + 17, 375) && run.y < 490 &&
    run.height >= 8.6 && run.height < 9.8 && run.x >= 55 && run.x < 442 &&
    ((siblingCount === 1 && table.page !== 36) || (run.x >= 245 ? "1" : "0") === section));
  const choices = [...new Set(above.map(run => run.text.trim()).filter(text =>
    /^[A-Z][a-z-]+(?: [A-Z][a-z-]+){0,2}$/.test(text) && !/^(?:Paths?|Pick a Trait)$/.test(text)))];
  const instructions = positionedLines(above.filter(run => !choices.includes(run.text.trim()))).map(line => line.text).join(" ");
  if (/Gain one of the following traits/i.test(instructions)) {
    const listed = instructions.match(/(?:^|[\s:,])([A-Z][a-z]+)(?=,|\s+or\b)/g) ?? [];
    choices.push(...listed.map(name => name.replace(/^[\s:,]+/, "")));
  }
  return { choices, instructions };
}

export async function readCharacterSources(pdf) {
  const tables = (await readCoreTables(pdf, () => {})).filter(table => /^(life|zodiac)-/.test(table.id));
  const options = new Map();
  const factions = {};
  const traits = new Map();
  const pages = new Map();
  for (let page = 26; page <= 79; page++) {
    const runs = await readBookRuns(pdf, page);
    pages.set(page, runs);
    const paths = pathOptions(runs);
    const pathsHeadings = runs.filter(run => run.text === "Paths" && run.height > 18);
    const siblings = tables.filter(table => table.page === page);
    for (const table of siblings) {
      const side = table.id.split("-")[2];
      const shared = siblings.length === 1 && !(side === "1" && page === 36);
      const selected = paths.filter(option => shared || (option.side === 49 ? "0" : "1") === side);
      if (pathsHeadings.length && selected.length) options.set(table.id, selected);
      traits.set(table.id, entryTraits(runs, table, siblings.length));
    }
    if (page === 48 || page === 49) factions[page] = cults(runs, page);
  }
  const names = await readBookRuns(pdf, 27);
  const pools = [[55, 125], [125, 196], [196, 271], [271, 348], [348, 435]].map(([left, right]) =>
    positionedLines(names.filter(run => run.x >= left && run.x < right && run.y > 280 && run.y < 567 &&
      run.height >= 6 && run.height < 8.5)).map(({ text }) => text).filter(name => /^\p{L}[\p{L} '’-]+$/u.test(name)));
  return { tables, options, factions, pools, traits, pages };
}

function referenceTargets(text, locate) {
  return [...text.matchAll(/\bp\.\s*(\d{1,2})\b/g)].flatMap(match => {
    const nearby = text.slice(Math.max(0, match.index - 60), match.index);
    const target = locate(Number(match[1]) + 2, nearby);
    return target ? [{ target, start: match.index, end: match.index + match[0].length, text: nearby }] : [];
  });
}

function choiceEntries(text) {
  return text.replace(/^either\s+|^one of(?: either)?\s+/i, "").split(/\s*,\s*|\s+(?:and|or)\s+/)
    .map(value => value.replace(/^(?:the|a|an)\s+/i, "").trim());
}

async function chooseTextBranches(text, roll) {
  const sentences = text.split(/(?<!\bSt)(?<=\.)\s+(?=[A-Z])/);
  const selected = [];
  for (const sentence of sentences) {
    const split = sentence.match(/(?:[;,.]\s*|\s+)or\s+(?=(?:(?:else|instead)\s+)?(?:gain|lose|go|become|join|refuse|accept|roll|re-roll)\b)/i);
    if (!split) { selected.push(sentence); continue; }
    const prefix = sentence.match(/\beither\b\s*:?\s*/i);
    const at = prefix ? prefix.index + prefix[0].length : 0;
    const chooseLeft = await roll(2) === 1;
    selected.push(sentence.slice(0, at) + (chooseLeft
      ? sentence.slice(at, split.index) : sentence.slice(split.index + split[0].length)));
  }
  return selected.join(" ");
}

async function applyEffects(text, state, roll, addTrait) {
  for (const match of text.matchAll(/\b(?:gain|lose)\s+([+-]?\d+)\s+(?:max\s+)?(toughness|footing)(?:\s*\(to a min(?:imum)? of (\d+)\))?/gi)) {
    const [, amount, key, floor] = match;
    const change = /^lose/i.test(match[0]) ? -Math.abs(Number(amount)) : Number(amount);
    state[key.toLowerCase()] = Math.max(Number(floor ?? (key.toLowerCase() === "toughness" ? 1 : 0)),
      state[key.toLowerCase()] + change);
  }
  const maxXp = /gain up to max xp/i.test(text);
  if (maxXp) state.xp = 10;
  for (const match of text.matchAll(/\b(gain|lose)\s+(\d+)\s*xp\b/gi)) {
    state.xp = Math.max(0, Math.min(10, state.xp + Number(match[2]) * (/^lose$/i.test(match[1]) ? -1 : 1)));
  }
  for (const match of text.matchAll(/\b[Gg]ain\s+(?:the following traits:\s*|(?:one of )?either\s+|the\s+|)([A-Z][\w’'*, -]{1,95}?)(?:\s+as (?:a |an )?(defining )?traits?|\s+(traits?|abilit(?:y|ies))|(?<=\w)\.(?=\s|$))/g)) {
    const [, names, defining, type] = match;
    if (!type && !/as (?:a |an )?(?:defining )?trait|following traits:/i.test(match[0])) continue;
    let picked = choiceEntries(names);
    if (!picked.every(name => /^[A-Z][\w’'*-]*(?: [A-Z][\w’'*-]*| (?:of|the|by|and))*$/.test(name))) continue;
    if (/\bor\b/.test(names)) picked = [picked[await roll(picked.length) - 1]];
    for (const name of picked) {
      const clean = name.replaceAll("*", "");
      if (/^abilit/i.test(type ?? "")) {
        if (state.items.has(clean)) state.xp = Math.min(10, state.xp + 2);
        else state.items.add(clean);
      } else addTrait(clean, !!defining);
    }
  }
  for (const match of text.matchAll(/\b[Gg]ain\s+(?:(\d+)\s+|(?:an?|the)\s+)?([^.!?;]+?)\s+as gear\b/g)) {
    const name = match[2].trim();
    if (name.length > 70) continue;
    state.gear.set(name, (state.gear.get(name) ?? 0) + Number(match[1] ?? 1));
  }
  const specific = text.match(/\b(?:this is the|gain the) (Marked by [A-Z][a-z]+) ability/i)?.[1];
  if (specific) state.items.add(specific);
  const goal = text.match(/(?:add|write)\s+[‘“](.+?)[’”]\s+under\s+[‘“]Goal[’”]/i)?.[1];
  if (goal) state.goal = goal;
  const birth = text.match(/Under [‘“]Birth Name[’”], write\s+[‘“]([^’”]+)[’”]/i)?.[1] ??
    text.match(/write\s+[‘“]([^’”]+)[’”]\s+under\s+[‘“]Birth Name[’”]/i)?.[1];
  if (birth) state.birth = birth;
  if (/birth name[^.]{0,35}number from 1 to 6/i.test(text)) state.birth = String(await roll(6));
  if (/next trait you receive.{0,40}defining/i.test(text)) state.defineNext = true;
}

export async function generateCharacter(sources, roll, crossedOut = []) {
  const { tables, options, factions, pools } = sources;
  const byId = new Map(tables.map(table => [table.id, table]));
  for (const table of synthetic.values()) byId.set(table.id, table);
  const locate = (page, name) => {
    const words = normalize(name);
    const candidates = [...byId.values()].filter(table => table.page === page);
    const scored = candidates.map(table => {
      const title = normalize(rootName(table));
      const position = (" " + words + " ").lastIndexOf(" " + title + " ");
      return { table, score: words === title ? 1000 : position < 0 ? -1 : position + title.length };
    }).sort((a, b) => b.score - a.score);
    if (scored[0]?.score >= 0) return scored[0].table;
    const named = [...byId.values()].find(table => words.endsWith(" " + normalize(rootName(table))));
    if (named) return named;
    if (candidates.length === 1) return candidates[0];
  };
  const pick = async choices => choices.length ? choices[choices.length === 1 ? 0 : await roll(choices.length) - 1] : undefined;
  const state = { birth: "", goal: "", heresy: "", toughness: 4, footing: 4, xp: 0, defineNext: false,
    traits: new Map(), items: new Set(), gear: new Map(), specialItems: new Map(), unique: new Set(),
    history: [], die: null, dead: false };
  const addTrait = (name, defining = false) => {
    if (!name) return;
    const key = normalize(name);
    if (state.traits.has(key)) state.xp = Math.min(10, state.xp + 2);
    else {
      state.traits.set(key, { text: name, level: defining || state.defineNext ? 1 : 0, notes: "" });
      state.defineNext = false;
    }
  };
  let current = byId.get(firstId);
  let steps = 0;
  let previousId;
  let pendingInjury;
  const claimed = new Set(crossedOut);
  const nextAfterMishap = async () => byId.get(await pick(["life-66-1-0", "life-57-1-0"]));
  const tableRoll = async () => {
    const first = await roll(6);
    if (!state.die) return first;
    const second = await roll(6);
    return state.die === "high" ? Math.max(first, second) : Math.min(first, second);
  };
  const printedNext = async table => pick((options.get(table.id) ?? []).map(option => locate(option.page, option.name)).filter(Boolean));
  while (current && current.id !== "end" && steps++ < 75) {
    if (current.id.startsWith("dead-")) {
      state.history.push({ name: current.name, page: current.page, text: "Life Path ended before joining the Guild." });
      state.dead = true;
      break;
    }
    if (current.id === "marked") {
      const crest = await roll(2) === 1;
      state.history.push({ name: "Doomcoin", page: 35, text: crest ? "Crest" : "Skull" });
      current = byId.get(crest ? "life-35-0-0" : "life-35-1-0");
      continue;
    }
    const { id } = current;
    if (id !== previousId) {
      const entry = sources.traits?.get(id);
      if (entry) {
        const choice = await pick(entry.choices);
        if (choice) addTrait(choice);
        const requirement = entry.instructions.match(/^If you (do not )?have the ([\w -]+?) trait,\s*/i);
        if (!requirement || state.traits.has(normalize(requirement[2])) !== Boolean(requirement[1])) {
          const text = entry.instructions.replace(/^If you have the [\w -]+? trait,\s*/i, "");
          await applyEffects(text, state, roll, addTrait);
        } else if (requirement[1] && /gain it/i.test(entry.instructions)) {
          addTrait("Historian");
        }
        if (requirement?.[1] && !state.traits.has(normalize(requirement[2]))) addTrait(requirement[2]);
      }
    }
    previousId = id;
    let face = await tableRoll();
    if (id.startsWith("life-57-1-")) {
      const second = await tableRoll();
      const pickHigher = state.traits.has("landed") || id.endsWith("-1") && state.traits.has("menalty");
      face = pickHigher ? await pick([face, second]) : Math.min(face, second);
    }
    const row = current.rows.find(({ range }) => face >= range[0] && face <= range[1]);
    if (!row) throw Error(`Missing Life Path result for ${current.name}, roll ${face}.`);
    let text = row.text;
    state.history.push({ name: current.name, page: current.page, face, text });
    if (id === firstId) {
      if (originTraits[face - 1]) addTrait(originTraits[face - 1]);
      state.birth ||= await pick(pools[face - 1] ?? []) ?? "";
      current = locate(originPages[face - 1], face === 6 ? "Uncommon" :
        ["Weald", "Slums", "Petty Baronies", "Middle Class", "Privileged"][face - 1]);
      continue;
    }
    if (id === "life-33-0-0" && face <= 2) {
      if (face === 1) state.birth = "Unknown";
      else {
        state.die = await roll(2) === 1 ? "high" : "low";
        state.history.push({ name: "Doomcoin", text: state.die === "high" ? "Crest · keep the higher die" : "Skull · keep the lower die" });
      }
      current = byId.get(firstId);
      continue;
    }
    if (id.startsWith("zodiac-")) {
      state.heresy = text;
      state.items.add("Hex");
      text = factions[current.page]?.[text] ?? "";
      if (text) {
        const face = await roll(2);
        state.history.push({ name: "Heresy", page: current.page, text });
        state.history.push({ name: "Doomcoin", text: face === 1 ? "Crest" : "Skull" });
        if (face === 2) text = text.split(/Flip the Doomcoin/i)[0];
      }
    }
    if (id.includes("life-35-")) {
      const marked = text.match(/Marked by ([A-Za-z]+) ability/i)?.[0];
      const key = `marked-${id}-${face}`;
      if (claimed.has(key)) addTrait("Haunted");
      else {
        claimed.add(key);
        state.unique.add(key);
        if (marked) state.specialItems.set(marked.replace(/ ability$/i, ""), { type: "ability", text, page: current.page });
        await applyEffects(text, state, roll, addTrait);
      }
      current = byId.get(firstId);
      continue;
    }
    if (/^(?:Sublime Relic|Dread Relic)$/.test(current.name)) {
      const name = text.split(".")[0];
      const key = `relic-${id}-${face}`;
      if (!claimed.has(key)) {
        claimed.add(key);
        state.unique.add(key);
        state.specialItems.set(name, { type: "gear", text, page: current.page });
      } else {
        const purse = current.name === "Sublime Relic" ? "fat coinpurse" : "average coinpurse";
        state.gear.set(purse, (state.gear.get(purse) ?? 0) + 1);
      }
      current = current.name === "Sublime Relic" ? await nextAfterMishap() : await printedNext(current);
      continue;
    }
    if (id === "life-56-0-0") {
      pendingInjury = text;
      if (await roll(2) === 1) current = byId.get("life-56-0-1");
      else {
        await applyEffects(text.split(/unless you undergo surgery/i)[0], state, roll, addTrait);
        current = await nextAfterMishap();
      }
      continue;
    }
    if (id === "life-56-0-1") {
      if (face === 1) { current = byId.get("life-56-0-0"); continue; }
      const landed = state.traits.has("landed");
      const privileged = landed || state.traits.has("menalty");
      const accepted = face === 6 && await roll(2) === 1;
      const success = face === 2 && landed || [3, 4].includes(face) && privileged || face === 5 || accepted;
      if (success && !accepted) await applyEffects(text, state, roll, addTrait);
      if (!success && pendingInjury) {
        const failure = pendingInjury.match(/If surgery fails,\s*(.+)$/i)?.[1] ?? "";
        if (!/\binstead\b/i.test(failure)) await applyEffects(pendingInjury.split(/unless you undergo surgery/i)[0], state, roll, addTrait);
        if (failure) await applyEffects(failure, state, roll, addTrait);
        if (face === 6) addTrait("Righteous");
      }
      current = accepted && !privileged && await roll(2) === 1 ? locate(58, "Hope") : await nextAfterMishap();
      if (current?.name === "Hope") state.heresy = "Hope";
      continue;
    }
    text = await chooseTextBranches(text, roll);
    const refs = referenceTargets(text, locate);
    const direct = await pick(refs);
    const competing = refs.length > 1 && /\b(?:either|or)\b/i.test(text);
    if (competing && direct) {
      const branchStart = text.lastIndexOf(". ", refs[0].start) + 2;
      const selectedStart = direct === refs[0] ? branchStart : refs[refs.indexOf(direct) - 1].end;
      await applyEffects(text.slice(0, branchStart) + " " + text.slice(selectedStart, direct.end), state, roll, addTrait);
    } else await applyEffects(text, state, roll, addTrait);
    if (id === "life-57-1-0" && face === 1) {
      current = byId.get("life-57-1-1");
      continue;
    }
    if (!direct && /\b(?:re-roll|roll again) on this table\b/i.test(text)) continue;
    if (direct) {
      const patron = direct.text.match(/\bwycce of ([A-Z][a-z]+)/)?.[1];
      if (patron && patron === direct.target.name) state.heresy = patron;
      current = direct.target;
    } else {
      current = byId.get(repeatThen.get(id)) ?? await printedNext(current);
    }
    if (!current && !goalIds.includes(id) && !state.goal) {
      state.history.push({ name: "Guild motive", text: "No further path was resolved. A Guild motive is rolled to finish the character." });
      current = byId.get(await pick(goalIds));
    }
  }
  if (steps >= 75 && !state.dead) {
    state.history.push({ name: "Join the Guild", text: "The Life Path reached the automatic roll limit." });
  }
  if (!state.birth) state.birth = await pick(pools.flat()) ?? "Unnamed Gravedigger";
  if (!state.goal && !state.dead) {
    const goal = byId.get(await pick(goalIds));
    const face = await tableRoll();
    const row = goal?.rows.find(({ range }) => face >= range[0] && face <= range[1]);
    if (row) {
      state.history.push({ name: goal.name, page: goal.page, face, text: row.text });
      await applyEffects(row.text, state, roll, addTrait);
    }
  }
  const traits = [...state.traits.values()];
  if (traits.length && !traits.some(trait => trait.level)) (await pick(traits)).level = 1;
  return state;
}
