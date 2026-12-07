import { withPDF } from "./pdf-source.mjs";
import { pdfURL, viewerURL } from "./reader.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { generateCharacter, readCharacterSources } from "./character-paths.mjs";
import { catalogPackName } from "./core-catalog.mjs";
import { itemData, npcTraits } from "./current-system.mjs";
import { readItems } from "./items.mjs";

const MODULE = "doomsong_importer";

async function findItems(names, pdfItems, book) {
  if (!names.size) return { items: [], missing: [] };
  const packs = ["abilities", "occult", "equipment"].map(key => (game.packs.get(`world.${catalogPackName(key)}`) ?? game.packs.get(`world.doomsong-core-${key}`)))
    .filter(pack => pack && pack.visible !== false);
  const indexes = await Promise.all(packs.map(pack => pack.getIndex()));
  const items = [], missing = [];
  for (const name of names) {
    const hits = indexes.flatMap((index, i) => [...index.values()].filter(entry =>
      entry.name.toLowerCase() === name.toLowerCase()).map(entry => ({ entry, pack: packs[i] })));
    if (hits.length !== 1) {
      const matches = pdfItems.filter(item => item.name.toLowerCase() === name.toLowerCase());
      if (matches.length === 1) {
        const item = matches[0];
        items.push({ name: item.name, ...itemData(item, sourceNote(book, item.page)) });
      } else missing.push(name);
      continue;
    }
    const { entry, pack } = hits[0];
    const item = (await pack.getDocument(entry._id)).toObject();
    delete item._id;
    delete item.folder;
    items.push(item);
  }
  return { items, missing };
}

function sourceNote(book, page) {
  return `<a class="doomsong-reader-link" href="${escapeHTML(viewerURL(book.path, page))}">Core rulebook, p. ${page - 2}</a>`;
}

let inProgress = false;
let cached;

export async function rollDoomsongCharacter() {
  if (inProgress) return;
  inProgress = true;
  try {
    if (game.system.id !== "doomsong-rpg" || !game.user.can("ACTOR_CREATE")) {
      throw new Error("Run this macro as a user who can create actors in a Doomsong world.");
    }
    const book = game.settings.get(MODULE, "coreBook");
    if (!book?.path) throw new Error("Upload the Doomsong core rulebook before rolling a character.");
    if (cached?.path !== book.path) {
      cached = await withPDF({ url: pdfURL(book.path).href }, async pdf => ({
        path: book.path,
        sources: await readCharacterSources(pdf),
        items: (await Promise.all(["abilities", "occult", "equipment"].map(key => readItems(pdf, key)))).flat()
      }));
    }
    const roll = async faces => (await new foundry.dice.Roll(`1d${faces}`).evaluate()).total;
    const crossedOut = [...game.actors.values()].flatMap(actor => actor.getFlag(MODULE, "lifePathRewards") ?? []);
    const failures = [];
    let character;
    for (let attempt = 0; attempt < 12; attempt++) {
      const result = await generateCharacter(cached.sources, roll, crossedOut);
      if (!result.dead) { character = result; break; }
      failures.push(result.birth);
    }
    if (!character) throw new Error("No character survived the Life Paths. Run the macro again.");
    const { items, missing } = await findItems(new Set([...character.items, ...character.gear.keys()]), cached.items, book);
    for (const [name, quantity] of character.gear) {
      const item = items.find(entry => entry.type === "gear" && entry.name.toLowerCase() === name.toLowerCase());
      const gear = item ?? { name, type: "gear", system: {} };
      for (let copy = item ? 1 : 0; copy < quantity; copy++) {
        items.push(foundry.utils.deepClone(gear));
      }
      const unresolved = missing.indexOf(name);
      if (unresolved >= 0) missing.splice(unresolved, 1);
    }
    for (const [name, { type, text, page }] of character.specialItems) {
      items.push({ name, type, system: {
        description: `<p>${escapeHTML(text)}</p>${sourceNote(book, page)}`,
        ...(type === "ability" ? { level: 1, maxLevel: 1, source: `DS:${page - 2}` } : {})
      } });
    }
    const history = character.history.map(({ name, page, face, text }) => {
      const title = page
        ? `<a class="doomsong-reader-link" href="${escapeHTML(viewerURL(book.path, page))}">${escapeHTML(name)}</a>`
        : escapeHTML(name);
      return `<li><strong>${title}${face ? ` · ${face}` : ""}</strong><p>${escapeHTML(text)}</p></li>`;
    }).join("");
    const actor = await foundry.documents.Actor.create({
      name: character.birth, type: "character", items: [...items, ...npcTraits([...character.traits.values()]).map(({ name, defining }) =>
        ({ name, type: "trait", system: { defining } }))],
      flags: { [MODULE]: { lifePathRewards: [...character.unique] } },
      system: {
        details: { birthName: character.birth, player: game.user.name, goal: character.goal, heresy: character.heresy },
        xp: Math.min(10, character.xp),
        toughness: { value: character.toughness, max: character.toughness },
        footing: { value: character.footing, max: character.footing },
        biography: `<h2>Life Paths</h2><ol>${history}</ol>` +
          (missing.length ? `<p>Rolled items without a matching compendium entry · ${escapeHTML(missing.join(", "))}</p>` : "") +
          (failures.length ? `<p>Life Paths restarted after ${failures.length} failed attempt${failures.length === 1 ? "" : "s"}.</p>` : "")
      }
    });
    actor?.sheet?.render(true);
  } catch (error) {
    console.error(MODULE, error);
    ui.notifications.error(error.message);
  } finally {
    inProgress = false;
  }
}

export async function ensureCharacterMacro() {
  if (game.macros.some(macro => macro.getFlag(MODULE, "characterMacro"))) return;
  await foundry.documents.Macro.create({
    name: "Roll Up a Doomsong Character", type: "script", img: "icons/svg/d20.svg",
    command: 'const { rollDoomsongCharacter } = await import(foundry.utils.getRoute("modules/doomsong_importer/scripts/character-macro.mjs"));\nawait rollDoomsongCharacter();',
    flags: { [MODULE]: { characterMacro: true } }
  });
}
