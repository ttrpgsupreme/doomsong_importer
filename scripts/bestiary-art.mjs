import { actorPortraitKey } from "./catalog-icons.mjs";
import { clearOutsidePaper, createPDFArtworkStore } from "./pdf-artwork.mjs";

export const bestiaryArtReference = { width: 241, height: 340 };

// Bounds on a 241 × 340 PDF preview. Optional dimensions select an embedded illustration
// where artwork overlaps rules or a stat block. The final flag mirrors the print illustration.
export const bestiaryCrops = {
  archein: [267, 47, 0, 96, 56],
  archer: [225, 24, 23, 108, 168],
  assassin: [225, 145, 85, 224, 168],
  bautenlobbe: [232, 28, 16, 230, 213, [1118, 1109]],
  bear: [228, 148, 119, 226, 230, [854, 1166], true],
  brute: [226, 42, 40, 117, 147],
  cromdenne: [237, 76, 7, 166, 64],
  doldenne: [237, 53, 238, 132, 340],
  duellist: [227, 26, 51, 113, 145],
  eddervine: [254, 32, 60, 132, 126],
  fennig: [238, 48, 34, 190, 105],
  flodden: [277, 43, 1, 121, 93],
  gloamer: [277, 125, 1, 198, 93],
  goutspawn: [240, 45, 17, 198, 121, [838, 574], true],
  gowenfly: [241, 40, 11, 198, 121, [868, 611]],
  hope: [242, 130, 42, 236, 216],
  husk: [278, 22, 153, 121, 314],
  hyrne: [254, 110, 18, 204, 129],
  laceworker: [221, 0, 0, 145, 96],
  lythe: [274, 92, 18, 149, 148],
  mannekin: [250, 89, 15, 147, 90],
  militia: [224, 117, 34, 219, 165],
  monodon: [252, 1, 3, 240, 198, [2162, 1633]],
  muirslang: [253, 82, 34, 198, 119],
  natterjack: [256, 43, 13, 186, 122, [1165, 948]],
  nattmara: [257, 32, 45, 208, 118],
  olm: [258, 40, 49, 112, 148],
  opiri: [262, 83, 15, 167, 147],
  "opiri-alect": [265, 29, 6, 133, 149],
  portalweb: [247, 36, 5, 132, 111],
  razorblack: [249, 24, 8, 139, 116],
  rider: [226, 129, 42, 215, 146],
  scythound: [268, 54, 38, 193, 119],
  seft: [272, 61, 8, 172, 130],
  "sublime-oblivion": [259, 51, 16, 180, 125, [1067, 976]],
  templar: [227, 137, 30, 209, 144],
  wulf: [228, 100, 213, 237, 319, [854, 1166], true],
  ylfe: [280, 41, 3, 207, 91],
  "ylfe-hunter": [280, 152, 40, 207, 91],
  "ylfe-lord": [280, 41, 20, 95, 92],
  "ylfe-trickster": [280, 97, 3, 150, 91]
};

export function drawPortrait(context, crop, size) {
  clearOutsidePaper(crop);
  context.drawImage(crop, (size - crop.width) / 2, (size - crop.height) / 2);
}

export function drawToken(context, crop, size) {
  const center = size / 2;
  const parchment = context.createRadialGradient(center, center, 26, center, center, center);
  parchment.addColorStop(0, "#f1e5c8");
  parchment.addColorStop(1, "#b7a17e");
  for (const [inset, fill] of [[1, "#49120d"], [5, "#771a11"], [14, "#2c1e17"], [18, parchment]]) {
    context.fillStyle = fill;
    context.beginPath();
    context.arc(center, center, center - inset, 0, 2 * Math.PI);
    context.fill();
  }
  context.save();
  context.clip();
  clearOutsidePaper(crop);
  context.drawImage(crop, (size - crop.width) / 2, (size - crop.height) / 2);
  context.restore();
}

export function createBestiaryArtworkStore(pdf, directory, tokenDirectory, ops) {
  const reference = { ...bestiaryArtReference, ops, transparent: true };
  const portraits = Object.fromEntries(Object.entries(bestiaryCrops).map(([key, bounds]) => [`portrait-${key}`, bounds]));
  const portrait = createPDFArtworkStore(pdf, directory, portraits, { ...reference, size: 512, decorate: drawPortrait });
  const token = createPDFArtworkStore(pdf, tokenDirectory, bestiaryCrops, { ...reference, size: 400, decorate: drawToken });
  return async (_creature, name) => {
    const key = actorPortraitKey(name);
    if (!key) return undefined;
    return { portrait: await portrait(`portrait-${key}`), token: await token(key) };
  };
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
  return async creature => ({ portrait: await artwork(creature.name.toLowerCase().replaceAll(" ", "-")) });
}
