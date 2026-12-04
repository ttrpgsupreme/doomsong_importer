import { escapeHTML } from "./pdf-text.mjs";

const MODULE = "doomsong_importer";
const CORE = "world.doomsong-core-";
const ORIGINS = [
  ["life-28-0-0", "Wealdean"], ["life-29-0-0", "Slumcaste"], ["life-30-0-0", "Countryfolk"],
  ["life-31-0-0", "Menalty"], ["life-32-0-0", "Landed"], ["life-33-0-0", ""]
];

function resultText(result) {
  const doc = new DOMParser().parseFromString(result.description ?? "", "text/html");
  return doc.querySelector("p")?.textContent.trim() || result.name;
}

function linkedTables(result, choices, pack) {
  const byUuid = new Map(choices.map(choice => [pack.getUuid(choice._id), choice]));
  return [...new Set(Array.from((result.description ?? "").matchAll(/@UUID\[([^\]]+)\]/g),
    match => byUuid.get(match[1])).filter(Boolean))];
}

async function drawOnce(pack, entry) {
  const table = await pack.getDocument(entry._id);
  const roll = await new foundry.dice.Roll(table.formula).evaluate();
  const result = table.results.find(row => roll.total >= row.range[0] && roll.total <= row.range[1]);
  if (!result) throw new Error(`The ${table.name} table has no result for ${roll.total}.`);
  return { table, roll, result };
}

async function nextPath(choices, links, outcome) {
  const linked = new Set(links.map(entry => entry._id));
  const options = entries => entries.map(entry =>
    `<option value="${escapeHTML(entry._id)}">${escapeHTML(entry.name)}</option>`).join("");
  const preferred = links.length ? `<optgroup label="Linked from this result">${options(links)}</optgroup>` : "";
  const { table, roll, result } = outcome;
  return foundry.applications.api.DialogV2.wait({
    window: { title: `Life Path · ${table.name}` },
    position: { width: 550 },
    content: `<p><strong>Roll ${roll.total}</strong> · ${escapeHTML(resultText(result))}</p>
      ${table.description ?? ""}
      <label>Next Life Path <select name="path"><option value="">Choose a path</option>${preferred}
        <optgroup label="Other paths">${options(choices.filter(entry => !linked.has(entry._id)))}</optgroup></select></label>
      <p class="hint">Use the printed instructions for choices, Doomcoin flips, and special roll rules. Use “Record a roll” when you resolved the dice separately.</p>`,
    buttons: [
      { action: "roll", label: "Roll next path", default: true, callback: (_event, button) =>
        ({ path: button.form.elements.path.value }) },
      { action: "manual", label: "Record a roll", callback: (_event, button) =>
        ({ path: button.form.elements.path.value, manual: true }) },
      { action: "finish", label: "Finish character", callback: () => ({ finish: true }) }
    ]
  });
}

async function chooseFace(entry, pack) {
  const table = await pack.getDocument(entry._id);
  const min = Math.min(...table.results.map(result => result.range[0]));
  const max = Math.max(...table.results.map(result => result.range[1]));
  const face = await foundry.applications.api.DialogV2.wait({
    window: { title: `Record a roll · ${table.name}` },
    content: `<label>Result <input type="number" name="face" min="${min}" max="${max}" value="${min}" required></label>`,
    buttons: [{ action: "record", label: "Record", default: true, callback: (_event, button) =>
      button.form.elements.face.valueAsNumber }]
  });
  if (face == null) return null;
  const result = table.results.find(row => face >= row.range[0] && face <= row.range[1]);
  return result ? { table, roll: { total: face }, result } : null;
}

async function reviewCharacter(originTrait, record) {
  return foundry.applications.api.DialogV2.wait({
    window: { title: "Join the Guild" },
    position: { width: 570 },
    content: `<p>Apply the changes listed in your Life Path results before creating the actor.</p>
      <details><summary>Review Life Path rolls</summary><ol>${record}</ol></details>
      <label>Birth name <input name="birth" required></label>
      <label>Nickname <input name="nickname"></label>
      <label>Goal <input name="goal"></label>
      <label>Heresy <input name="heresy"></label>
      <label>Max toughness <input name="toughness" type="number" min="1" step="1" value="4" required></label>
      <label>Max footing <input name="footing" type="number" min="0" step="1" value="4" required></label>
      <label>XP <input name="xp" type="number" min="0" max="10" step="1" value="0" required></label>
      <label>Traits, comma-separated <input name="traits" value="${escapeHTML(originTrait)}"></label>
      <label>Defining trait <input name="defining" placeholder="Name one of the traits above"></label>
      <label>Abilities and gear, one compendium item name per line <textarea name="items" rows="4"></textarea></label>
      <label><input type="checkbox" name="birthday"> Roll an optional Painyme birthday</label>`,
    buttons: [{ action: "create", label: "Create character", default: true, callback: (_event, button) => {
      const fields = button.form.elements;
      return {
        birth: fields.birth.value.trim(), nickname: fields.nickname.value.trim(), goal: fields.goal.value.trim(),
        heresy: fields.heresy.value.trim(), toughness: fields.toughness.valueAsNumber, footing: fields.footing.valueAsNumber,
        xp: fields.xp.valueAsNumber, traits: fields.traits.value.split(",").map(value => value.trim()).filter(Boolean),
        defining: fields.defining.value.trim().toLowerCase(), items: fields.items.value.split("\n").map(value => value.trim()).filter(Boolean),
        birthday: fields.birthday.checked
      };
    } }]
  });
}

async function findItems(names) {
  const packs = ["abilities", "occult", "equipment"].map(key => game.packs.get(CORE + key)).filter(Boolean);
  const indexes = await Promise.all(packs.map(pack => pack.getIndex()));
  const items = [], missing = [];
  for (const name of names) {
    const hits = indexes.flatMap((index, i) => [...index.values()].filter(entry =>
      entry.name.toLowerCase() === name.toLowerCase()).map(entry => ({ entry, pack: packs[i] })));
    if (hits.length !== 1) {
      missing.push(name);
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

let inProgress = false;

export async function rollDoomsongCharacter() {
  if (inProgress) return;
  inProgress = true;
  try {
    if (game.system.id !== "doomsong" || !game.user.can("ACTOR_CREATE")) {
      throw new Error("Run this macro as a user who can create actors in a Doomsong world.");
    }
    const pack = game.packs.get(CORE + "tables");
    if (!pack) throw new Error("Import the core Life Path roll tables first.");
    const index = await pack.getIndex({ fields: [`flags.${MODULE}.pdfTable`] });
    const entries = [...index.values()];
    const byKey = new Map(entries.map(entry => [entry.flags?.[MODULE]?.pdfTable, entry]));
    const choices = entries.filter(entry => /^(life|zodiac)-/.test(entry.flags?.[MODULE]?.pdfTable ?? "") &&
      entry.flags[MODULE].pdfTable !== "life-26-0-0").sort((a, b) => a.name.localeCompare(b.name));
    const origin = byKey.get("life-26-0-0");
    if (!origin) throw new Error("Reimport the core Life Path tables to restore Origin.");
    let current = await drawOnce(pack, origin);
    const history = [current];
    const [first, originTrait] = ORIGINS[current.roll.total - 1] ?? [];
    let linked = byKey.has(first) ? [byKey.get(first)] : [];
    while (true) {
      const action = await nextPath(choices, linked, current);
      if (!action) return;
      if (action.finish) break;
      const entry = choices.find(choice => choice._id === action.path);
      if (!entry) {
        ui.notifications.warn("Choose the next Life Path first.");
        continue;
      }
      const next = action.manual ? await chooseFace(entry, pack) : await drawOnce(pack, entry);
      if (!next) continue;
      current = next;
      history.push(current);
      linked = linkedTables(current.result, choices, pack);
    }
    const record = history.map(({ table, roll, result }) =>
      `<li><strong>${escapeHTML(table.name)} · ${roll.total}</strong><p>${escapeHTML(resultText(result))}</p></li>`).join("");
    const details = await reviewCharacter(originTrait ?? "", record);
    if (!details) return;
    if (!details.birth) throw new Error("Enter a birth name for the character.");
    const { items, missing } = await findItems(details.items);
    const birthday = details.birthday ? (await new foundry.dice.Roll("1d80").evaluate()).total : null;
    const traitEntries = [...new Map(details.traits.map(trait => [trait.toLowerCase(), trait])).values()];
    const actor = await foundry.documents.Actor.create({
      name: details.nickname || details.birth, type: "player", items,
      system: {
        birth_name: details.birth, nickname: details.nickname, player_name: game.user.name, goal: details.goal,
        heresy: details.heresy, xp: details.xp,
        toughness: { value: details.toughness, max: details.toughness },
        footing: { value: details.footing, max: details.footing },
        traits: Object.fromEntries(traitEntries.map(text => [foundry.utils.randomID(),
          { text, level: text.toLowerCase() === details.defining ? 1 : 0, notes: "" }])),
        biography: `<h2>Life Paths</h2><ol>${record}</ol>` +
          (birthday ? `<p>Painyme birthday · ${birthday}</p>` : "") +
          (missing.length ? `<p>Items to add manually · ${escapeHTML(missing.join(", "))}</p>` : "")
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
