import { escapeHTML } from "./pdf-text.mjs";

export function itemData(item, source) {
  const type = item.type === "armor" ? "armour" : item.type;
  const legacy = item.system;
  const notes = item.notes.map(note => `<p>${escapeHTML(note)}</p>`).join("");
  const ranks = Object.values(legacy.ranks ?? {});
  const description = notes + ranks.map(({ rank, text }) =>
    `<p>${ranks.length > 1 ? `<strong>Level ${rank}.</strong> ` : ""}${escapeHTML(text)}</p>`).join("") + `<p>${source}</p>`;
  const system = { description };
  if (type === "trait" || type === "condition") Object.assign(system, legacy);
  if (type === "ability") Object.assign(system, { level: 1,
    maxLevel: Object.hasOwn(legacy, "maxLevel") ? legacy.maxLevel : ranks.at(-1)?.rank ?? 1,
    source: legacy.page });
  if (type === "weapon" || type === "armour") {
    const config = CONFIG.DOOMSONG;
    const properties = type === "weapon" ? config.WEAPON_PROPERTIES : config.ARMOUR_PROPERTIES;
    const normalize = text => text.toLowerCase().replace(/[^a-z]/g, "");
    const tags = normalize(legacy.tags ?? "");
    system.properties = Object.entries(properties).filter(([, { label }]) => tags.includes(normalize(label))).map(([key]) => key);
    if (type === "weapon") {
      system.damageType = { attack_b: "bludgeoning", attack_s: "slashing", attack_p: "piercing" }[legacy.attack_type] ?? "none";
      system.slots = system.properties.includes("twoHanded") ? 2 : 1;
      if (legacy.material) system.material = legacy.material;
    } else if (Number.isFinite(legacy.protection)) {
      system.bonus = legacy.protection - config.BASE_PROTECTION -
        system.properties.reduce((sum, key) => sum + (properties[key].protection ?? 0), 0);
    }
  }
  if (type === "gear" && (item.folder === "Consumables" || legacy.consumable)) system.consumable = true;
  if (type === "gear" && item.folder === "Armour") return { type: "armour", system: { ...system, shield: true } };
  return { type, system };
}

export function npcTraits(traits) {
  return traits.filter(trait => trait.text?.trim()).map(trait => ({ name: trait.text.trim(), defining: trait.level > 0 }));
}

export function npcActions(moves) {
  return moves.map(({ act, name, text }) => ({ act: Number(act), name, text: `<p>${escapeHTML(text)}</p>` }));
}
