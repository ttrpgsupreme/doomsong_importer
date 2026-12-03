import { withPDF } from "./pdf-source.mjs";

const SETTING = "plaguescapeMap";
const ROLES = ["players", "gm"];
const TITLE = "The Plaguescape";

export async function mapViewport(pdf) {
  const wrongSource = () => new Error("Choose the single-page Doomsong Map of the Plaguescape PDF.");
  if (pdf.numPages !== 1) throw wrongSource();
  const page = await pdf.getPage(1);
  const { width, height } = page.getViewport({ scale: 1 });
  if (Math.abs(width - 963.36) > 1 || Math.abs(height - 680.4) > 1) throw wrongSource();
  return { page, viewport: page.getViewport({ scale: 4096 / width }) };
}

function encodeWebP(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === "image/webp") resolve(blob);
    else reject(new Error("Could not encode the Plaguescape map as WebP."));
  }, "image/webp", 0.94));
}

async function renderMap(pdf) {
  const { page, viewport } = await mapViewport(pdf);
  const canvas = document.createElement("canvas");
  const thumbnail = document.createElement("canvas");
  try {
    const width = canvas.width = Math.round(viewport.width);
    const height = canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
    thumbnail.width = 480;
    thumbnail.height = Math.round(height * thumbnail.width / width);
    thumbnail.getContext("2d").drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
    const [image, thumb] = await Promise.all([encodeWebP(canvas), encodeWebP(thumbnail)]);
    return { image, thumb, width, height };
  } finally {
    canvas.width = canvas.height = thumbnail.width = thumbnail.height = 0;
    page.cleanup();
  }
}

async function prepareMap(file, directory) {
  const { image, thumb, width, height } = await withPDF(
    { data: new Uint8Array(await file.arrayBuffer()) }, renderMap
  );
  const picker = foundry.applications.apps.FilePicker;
  try {
    await picker.createDirectory("data", directory);
  } catch {
    await picker.browse("data", directory);
  }
  async function upload(blob, name) {
    const file = new File([blob], name, { type: "image/webp" });
    const response = await picker.upload("data", directory, file, { overwrite: true }, { notify: false });
    if (!response?.path) throw new Error(`Foundry could not save ${name}.`);
    return response.path;
  }
  const src = await upload(image, "plaguescape.webp");
  const thumbnail = await upload(thumb, "plaguescape-thumb.webp");
  return { src, thumb: thumbnail, width, height };
}

export function plaguescapeScene(asset, role, moduleId) {
  const gm = role === "gm";
  const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  return {
    name: gm ? `${TITLE} (GM)` : TITLE,
    thumb: asset.thumb,
    width: asset.width,
    height: asset.height,
    padding: 0,
    shiftX: 0,
    shiftY: 0,
    active: false,
    navigation: !gm,
    ownership: { default: gm ? NONE : OBSERVER },
    grid: { type: CONST.GRID_TYPES.GRIDLESS, size: 100, distance: 1, units: "" },
    tokenVision: false,
    fog: { mode: CONST.FOG_EXPLORATION_MODES.DISABLED },
    levels: [{ name: TITLE, elevation: { bottom: 0, top: 1000000 }, background: { src: asset.src, color: "#ffffff" } }],
    flags: { [moduleId]: { plaguescape: { role, page: 1 } } }
  };
}

export function registerPlaguescapeImporter(moduleId, storage) {
  let importing = false;
  game.settings.register(moduleId, SETTING, { scope: "world", config: false, type: Object, default: {} });

  class PlaguescapeDialog extends foundry.applications.api.DialogV2 {
    constructor(options = {}) {
      const hasMap = Boolean(game.settings.get(moduleId, SETTING)?.src);
      const content = document.createElement("div");
      content.innerHTML = `${hasMap ? "<p>The map is already stored in this world.</p>" :
        '<label for="doomsong-plaguescape-file">Map of the Plaguescape PDF</label><input type="file" id="doomsong-plaguescape-file" name="map" accept=".pdf,application/pdf">'}
        <p class="doomsong-map-status" role="status"></p>`;
      super({
        ...options,
        window: { title: "Plaguescape Scene Importer" },
        position: { width: 460 },
        form: { closeOnSubmit: false },
        content,
        buttons: [{
          action: "import", label: "Create GM and player scenes", default: true,
          callback: async (_event, _button, app) => {
            if (importing) return;
            const status = app.element.querySelector(".doomsong-map-status");
            const file = app.element.querySelector('[name="map"]')?.files[0];
            let asset = game.settings.get(moduleId, SETTING);
            if (!asset?.src && !file) {
              status.textContent = "Select the Map of the Plaguescape PDF.";
              return;
            }
            importing = true;
            try {
              if (!asset?.src) {
                status.textContent = "Rendering and uploading the map…";
                asset = await prepareMap(file, storage());
                await game.settings.set(moduleId, SETTING, asset);
              }
              const existing = new Set(game.scenes.map(scene => scene.getFlag(moduleId, "plaguescape")?.role));
              const scenes = ROLES.filter(role => !existing.has(role)).map(role => plaguescapeScene(asset, role, moduleId));
              status.textContent = "Creating Plaguescape scenes…";
              const created = scenes.length ? await foundry.documents.Scene.createDocuments(scenes) : [];
              status.textContent = created.length
                ? `Created ${created.map(scene => scene.name).join(" and ")}.`
                : "Both Plaguescape scenes already exist.";
              ui.notifications.info(status.textContent);
            } catch (error) {
              console.error(moduleId, error);
              status.textContent = error.message;
              ui.notifications.error(error.message);
            } finally {
              importing = false;
            }
          }
        }]
      });
    }
  }

  game.settings.registerMenu(moduleId, "plaguescape", {
    name: "Plaguescape Scenes",
    label: "Open Map Importer",
    hint: "Create a GM scene and a player scene from the Map of the Plaguescape PDF.",
    icon: "fa-solid fa-map",
    type: PlaguescapeDialog,
    restricted: true
  });
}
