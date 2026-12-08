import { positionedLines, positionedText, readBookRuns } from "./book-tables.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { withPDF } from "./pdf-source.mjs";

const MODULE = "doomsong_importer";
const EXTENSION = "doomsong-pdf-guilds";
export const guildPresetSetting = "guildPresetContent";

const itemAliases = [
  [/tower shield/i, "Shield"], [/billhoo+k/i, "Pike"], [/leather armour/i, "Soft Leather"],
  [/boar spear/i, "Shortspear"], [/guild badges/i, "Guild Badge"], [/gravediggers[’'] spades/i, "Spade"],
  [/\(dry rations\)/i, "Dry Rations"]
];
const normalized = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function area(runs, left, right, bottom, top) {
  return runs.filter(run => run.x >= left && run.x < right && run.y >= bottom && run.y < top);
}

function gear(text, equipment) {
  const amount = text.match(/^(\d*d\d+|\d+)\s+(.+)$/i);
  const printed = (amount?.[2] ?? text).replace(/^flasks\s*[, ]\s*(?:of\s+)?/i, "Flask of ")
    .replace(/^A (?=lean coinpurse)/i, "").replace(/billhoook/i, "billhook");
  const name = printed.replace(/\s*\(dry rations\)/i, "").replace(/\b[a-z]/gi, char => char.toUpperCase())
    .replace(/([’'])[ST]\b/g, value => value.toLowerCase()).replace(/(?<=\s)(Of|With|A|And)(?=\s)/g, value => value.toLowerCase())
    .replace(/-[A-Z]/g, value => value.toLowerCase());
  const key = normalized(printed);
  const alias = itemAliases.find(([pattern]) => pattern.test(printed))?.[1];
  const catalog = equipment.find(item => normalized(item.name) === key) ??
    equipment.find(item => ` ${key} `.includes(` ${normalized(item.name)} `));
  const base = alias ?? catalog?.name;
  const quantity = amount?.[1];
  return { name, ...(base && base !== name ? { base } : {}),
    ...(quantity ? { quantity: /d/i.test(quantity) ? quantity.toLowerCase().replace(/^d/, "1d") : Number(quantity) } : {}) };
}

function readGuildSheet(runs, { id, label, page, itemCount, notes, notePage = page }, equipment) {
  const name = positionedText(area(runs, 106, 246, 636, 648)).replace(/\s*\([^)]*\)$/, "");
  const purpose = positionedText(area(runs, 296, 436, 637, 648));
  const hierarchy = positionedText(area(runs, 296, 436, 623, 635));
  const roster = area(runs, 52, 237, 277, 339);
  const roles = positionedLines(area(roster, 112, 173, 277, 339));
  const members = roles.map(({ y, text: role }) => {
    const row = roster.filter(run => Math.abs(run.y - y) < 1.6);
    return { name: positionedText(row.filter(run => run.x < 112)), role,
      traits: positionedText(row.filter(run => run.x >= 173)), actor: "", status: "active" };
  });
  const printedCells = (bottom, top) => area(runs, 248, 436, bottom, top)
    .filter(run => run.height >= 5.5 && run.height < 6.5).sort((a, b) => b.y - a.y || a.x - b.x).map(run => run.text);
  const supply = printedCells(78, 108);
  const items = printedCells(277, 338).map(text => gear(text, equipment));
  if (!name || !purpose || !hierarchy || members.length !== 6 || members.some(member => !member.name || !member.traits) ||
      supply.length !== 6 || items.length !== itemCount) {
    throw new Error(`Could not read the guild sheet on page ${page} of ${label}.`);
  }
  return { id, name, description: `${label}, p. ${page}`, items,
    system: { purpose, hierarchy, members, supply, notes: `<p>${escapeHTML(notes)}</p><p><em>${label}, p. ${notePage}</em></p>` } };
}

export async function readGuildPresets(corePDF, adventurePDF, equipment) {
  const [talon, gravediggers, overview] = await Promise.all([
    readBookRuns(corePDF, 17), readBookRuns(adventurePDF, 27), readBookRuns(adventurePDF, 26)
  ]);
  return [
    readGuildSheet(talon, { id: "talon", label: "Doomsong", page: 15, itemCount: 12,
      notes: positionedText(area(talon, 53, 235, 118, 146)).replace(/^Notes\s*/i, "") }, equipment),
    readGuildSheet(gravediggers, { id: "gravediggers", label: "Lord Have Mercy Upon Us", page: 25, itemCount: 18, notePage: 24,
      notes: positionedText(area(overview, 245, 441, 210, 308)).replace(/(?<=\.)\s+[^.]+$/, "") }, equipment)
  ];
}

function formatClauses(runs) {
  const blocks = [];
  for (const { text } of positionedLines(runs)) {
    const type = /^\d+\.\s/.test(text) ? "heading" : /^\d+\.\d+\s/.test(text) ? "clause" : /^[a-z]\.\s/.test(text) ? "list" : null;
    if (type) blocks.push({ type, text });
    else if (blocks.length) blocks.at(-1).text += ` ${text}`;
  }
  return blocks;
}

export async function readGuildContract(pdf) {
  for (let n = 1; n <= pdf.numPages; n++) {
    const runs = await readBookRuns(pdf, n);
    const title = positionedLines(area(runs, 55, 565, 710, 743)).find(line => /^Contract of Employment$/i.test(line.text))?.text;
    const intro = positionedText(area(runs, 54, 564, 672, 700));
    if (!title || !/Gravediggers[’'] Guild/i.test(intro)) continue;
    const clauses = [...formatClauses(area(runs, 54, 302, 419, 669)), ...formatClauses(area(runs, 302, 565, 419, 669))];
    if (clauses.filter(block => block.type === "heading").length !== 7) continue;
    let html = `<h3>${escapeHTML(title)}</h3><p>${escapeHTML(intro)}</p>`;
    let list = false;
    for (const [i, block] of clauses.entries()) {
      if (block.type === "list") {
        if (!list) html += '<ol type="a">';
        list = true;
        html += `<li>${escapeHTML(block.text.replace(/^[a-z]\.\s+/, ""))}</li>`;
        if (clauses[i + 1]?.type !== "list") { html += "</ol>"; list = false; }
      } else {
        const tag = block.type === "heading" ? "h4" : "p";
        html += `<${tag}>${escapeHTML(block.text)}</${tag}>`;
      }
    }
    const footer = positionedText(area(runs, 54, 565, 380, 415));
    return html + `<p><em>${escapeHTML(footer)}</em></p>`;
  }
  throw new Error("Could not find the Gravediggers’ employment contract. Choose the Doomsong Guild Sheets PDF.");
}

function registerExtension(data) {
  const extensions = globalThis.doomsong?.extensions;
  if (!extensions || !data?.presets?.length) return;
  const presets = data.presets.map(preset => preset.id === "gravediggers" && data.contract
    ? { ...preset, system: { ...preset.system, contract: data.contract } } : preset);
  extensions.register({ id: EXTENSION, title: "Doomsong PDF Guilds", module: MODULE, guild: { presets } });
}

export function registerGuildPresets() {
  game.settings.register(MODULE, guildPresetSetting, {
    scope: "world", config: false, type: Object, default: {},
    onChange: data => {
      registerExtension(data);
      const Sheet = globalThis.doomsong?.apps?.GuildSheet;
      if (!game.ready || !Sheet) return;
      for (const app of foundry.applications.instances.values()) {
        if (app instanceof Sheet && app.rendered) app.render();
      }
    }
  });
  Hooks.once("setup", () => registerExtension(game.settings.get(MODULE, guildPresetSetting)));
}

async function saveGuildData(content) {
  const previous = game.settings.get(MODULE, guildPresetSetting) ?? {};
  const next = { ...previous, ...content };
  if (JSON.stringify(previous) !== JSON.stringify(next)) await game.settings.set(MODULE, guildPresetSetting, next);
}

export async function importGuildPresets(corePDF, adventurePDF, equipment) {
  if (!globalThis.doomsong?.extensions?.guildPresets) return 0;
  const presets = await readGuildPresets(corePDF, adventurePDF, equipment);
  await saveGuildData({ presets });
  return presets.length;
}

export async function importGuildContract(file) {
  if (!globalThis.doomsong?.extensions?.guildPresets) throw new Error("This Doomsong system version does not support guild presets.");
  const contract = await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, readGuildContract);
  await saveGuildData({ contract });
}
