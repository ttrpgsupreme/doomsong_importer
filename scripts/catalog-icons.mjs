import { actorIcons, actorPortraits, itemIcons, tableIcons } from "./catalog-icon-layout.mjs";

const iconPath = path => path ? `icons/${path}` : undefined;
const nameKey = name => name.toLowerCase().replaceAll("’", "'");
const lookup = entries => new Map(Object.entries(entries).map(([name, asset]) => [nameKey(name), asset]));
const items = Object.fromEntries(Object.entries(itemIcons).map(([key, entries]) => [key, lookup(entries)]));
const actors = lookup(actorIcons);
const portraits = lookup(actorPortraits);
const tables = lookup(tableIcons);

export const itemCatalogIcon = (pack, name) => iconPath(items[pack]?.get(nameKey(name)));
export const actorCatalogIcon = name => iconPath(actors.get(nameKey(name)));
export const actorPortraitKey = name => portraits.get(nameKey(name));

export function tableCatalogIcon(name, range) {
  const entry = tables.get(nameKey(name));
  return iconPath((range && entry?.results?.[range.join(":")]) ?? entry?.img);
}

export function isManagedArtwork(path, directory, ...defaults) {
  return !path || defaults.includes(path) || (directory && (path.startsWith(`${directory}/`) ||
    path.startsWith(`/${directory}/`)));
}
