import { createPDFArtworkStore } from "./pdf-artwork.mjs";

// Crop rectangles in a 149 × 210 reference view of this edition of the core PDF.
// Where the book has no individual illustration, use its category or patron art.
export const ART_CROPS = {
  gear: [125, 15, 138, 70, 194],
  coin: [124, 78, 76, 102, 106],
  blades: [126, 83, 146, 134, 160],
  blunt: [126, 15, 34, 34, 88],
  polearms: [126, 44, 22, 69, 106],
  ranged: [126, 24, 166, 66, 190],
  improvised: [127, 19, 169, 70, 193],
  armour: [128, 14, 27, 50, 110],
  heavyArmour: [128, 92, 10, 135, 114],
  shield: [129, 22, 32, 48, 58],
  alchemy: [130, 27, 29, 125, 89],
  ability: [138, 19, 32, 130, 69],
  study: [149, 17, 74, 69, 102],
  hex: [168, 23, 32, 129, 69],
  familiar: [169, 85, 28, 119, 91],
  Chance: [167, 104, 53, 129, 79],
  Feast: [164, 104, 51, 129, 77],
  Frenzy: [165, 104, 51, 129, 77],
  Honour: [162, 17, 51, 44, 78],
  Hope: [161, 104, 51, 129, 77],
  Justice: [167, 17, 53, 44, 79],
  Oblivion: [166, 17, 51, 44, 77],
  Panic: [162, 104, 51, 130, 78],
  Perception: [166, 104, 51, 129, 77],
  Rot: [163, 104, 51, 129, 77],
  Toil: [163, 17, 51, 44, 78],
  Voracity: [161, 17, 51, 44, 78]
};

export function artworkKey(item) {
  if (item.type === "weapon") {
    if (/\branged\b/i.test(item.system.tags)) return "ranged";
    if (/spear|pike|pitchfork/i.test(item.name)) return "polearms";
    return { attack_b: "blunt", attack_p: "blades", attack_s: "blades", attack_i: "improvised" }[item.system.attack_type];
  }
  if (item.type === "armor") return item.system.protection >= 3 ? "heavyArmour" : "armour";
  if (item.type === "gear") {
    if (item.name === "Shield") return "shield";
    if (item.folder === "Trade") return "coin";
    if (item.page === 130 || item.name === "Alchemical Reagents") return "alchemy";
    return "gear";
  }
  const patron = item.folder?.replace(/^The (?:Sublime|Dread) /, "");
  if (Object.hasOwn(ART_CROPS, patron)) return patron;
  return {
    Hex: "hex", Familiar: "familiar", Study: "study",
    Iatrochemistry: "alchemy", Phlegethary: "alchemy", Quicklime: "alchemy", "Mercurial Tonic": "alchemy"
  }[item.name] ?? "ability";
}

export function createArtworkStore(pdf, directory) {
  const artwork = createPDFArtworkStore(pdf, directory, ART_CROPS, { width: 149, height: 210, size: 256 });
  return item => artwork(artworkKey(item));
}
