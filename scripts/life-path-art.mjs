import { createPDFArtworkStore } from "./pdf-artwork.mjs";
import { lifePathCrops } from "./life-path-art-layout.mjs";

const tall = new Set(["avatar-of-destruction", "hanged", "feed-the-pyre"]);
const wide = new Set(["marked", "dread-heresy", "sublime-heresy", "join-the-guild"]);

export async function importLifePathArtwork(pdf, directory, paths, progress) {
  const pictures = paths.filter(path => Object.hasOwn(lifePathCrops, path.id));
  const save = createPDFArtworkStore(pdf, directory, lifePathCrops, { width: 241, height: 340, size: 680, square: false });
  const missingArt = [];
  for (const [index, path] of pictures.entries()) {
    progress(`Preparing Life Path artwork · ${index + 1} of ${pictures.length}`);
    try {
      path.img = await save(path.id);
      if (tall.has(path.id)) {
        path.art = "tall";
        path.artTitle = true;
      } else if (wide.has(path.id)) path.art = "wide";
    } catch (error) {
      missingArt.push(path.name);
      console.warn("doomsong_importer", `Could not save Life Path artwork for ${path.name}.`, error);
    }
  }
  return { illustrated: pictures.length - missingArt.length, missingArt };
}
