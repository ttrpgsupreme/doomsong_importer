import { createPDFArtworkStore } from "./pdf-artwork.mjs";

// Rectangles are measured on a 213 × 300 rendering of the core PDF.
export const BESTIARY_CROPS = {
  canine: [169, 105, 38, 177, 130],
  rat: [169, 162, 224, 191, 244],
  militia: [224, 111, 43, 192, 145],
  archer: [225, 23, 26, 107, 147],
  assassin: [225, 121, 66, 200, 147],
  brute: [226, 24, 30, 100, 127],
  rider: [226, 113, 30, 186, 127],
  duellist: [227, 23, 49, 105, 126],
  templar: [227, 123, 27, 187, 127],
  bear: [228, 139, 108, 197, 198],
  wulf: [228, 104, 195, 187, 281],
  bautenlobbe: [232, 78, 16, 171, 139],
  "dire-pike": [234, 121, 40, 192, 68],
  "ancient-dire-pike": [235, 119, 45, 205, 100],
  doldenne: [237, 47, 210, 116, 300],
  cromdenne: [237, 66, 8, 139, 54],
  fennig: [238, 43, 32, 157, 92],
  goutspawn: [240, 41, 27, 192, 101],
  gowenfly: [241, 50, 35, 176, 107],
  hope: [242, 115, 37, 209, 195],
  "laceworker-hatchling": [245, 114, 1, 199, 41],
  portalweb: [247, 38, 9, 114, 99],
  razorblack: [249, 21, 7, 120, 101],
  mannekin: [250, 79, 7, 124, 81],
  monodon: [252, 75, 37, 188, 105],
  muirslang: [253, 79, 32, 172, 105],
  eddervine: [254, 26, 51, 101, 111],
  hyrne: [254, 103, 19, 173, 111],
  natterjack: [256, 38, 37, 162, 104],
  nattmara: [257, 24, 39, 174, 102],
  olm: [258, 23, 44, 110, 129],
  oneirognatha: [258, 108, 169, 180, 201],
  "lesser-sublime": [259, 56, 29, 163, 106],
  "opiri-falsere": [262, 29, 48, 96, 130],
  "opiri-gara": [262, 76, 19, 139, 107],
  "opiri-alect": [265, 33, 16, 101, 113],
  "opiri-squab": [265, 81, 126, 106, 161],
  "opiri-archein": [267, 9, 1, 97, 108],
  scythound: [268, 43, 30, 168, 105],
  seft: [272, 53, 6, 148, 115],
  lythe: [274, 79, 11, 138, 132],
  flodden: [277, 33, 3, 99, 82],
  gloamer: [277, 121, 3, 187, 82],
  husk: [278, 24, 138, 106, 272],
  ylfe: [280, 35, 31, 173, 82]
};

export function bestiaryArtworkKey(name) {
  const key = name.toLowerCase().replaceAll(" ", "-");
  if (Object.hasOwn(BESTIARY_CROPS, key)) return key;
  if (name.startsWith("Bautenlobbe ")) return "bautenlobbe";
  if (name === "Fingerling Swarm") return "dire-pike";
  if (name === "Vermin Swarm") return "rat";
  if (name.startsWith("Fennig ")) return "fennig";
  if (name === "Gowenfly Swarm") return "gowenfly";
  if (name === "Laceworker Hatchling Swarm" || name === "Laceworker Nest") return "laceworker-hatchling";
  if (name.endsWith(" Portalweb")) return "portalweb";
  if (name.endsWith(" Razorblack")) return "razorblack";
  if (["Firkin", "Kilderkin", "Tunkin"].includes(name)) return "mannekin";
  if (name === "Oneirognatha Worm") return "oneirognatha";
  if (name === "Lesser Sublime of Oblivion (—)") return "lesser-sublime";
  if (name === "Opiri-Runt") return "opiri-squab";
  if (name.startsWith("Husk of ")) return "husk";
  if (name.startsWith("Ylfe ")) return "ylfe";
}

export function createBestiaryArtworkStore(pdf, directory) {
  const artwork = createPDFArtworkStore(pdf, directory, BESTIARY_CROPS, { width: 213, height: 300, size: 512 });
  return creature => artwork(bestiaryArtworkKey(creature.name));
}

// Portraits that can be separated cleanly from the campaign's stat blocks.
const CAMPAIGN_CROPS = {
  allardyce: [234, 42, 10, 147, 116],
  "brother-malvern": [235, 56, 10, 143, 122],
  "elder-malice": [237, 68, 16, 125, 115],
  "the-mad-baker": [238, 59, 14, 154, 122],
  snip: [242, 52, 13, 129, 122],
  troizel: [247, 57, 14, 157, 114],
  bellringer: [267, 83, 9, 200, 115],
  modren: [297, 1, 57, 126, 227]
};

export function createCampaignPortraitStore(pdf, directory) {
  const artwork = createPDFArtworkStore(pdf, directory, CAMPAIGN_CROPS, { width: 213, height: 300, size: 512 });
  return creature => artwork(creature.name.toLowerCase().replaceAll(" ", "-"));
}
