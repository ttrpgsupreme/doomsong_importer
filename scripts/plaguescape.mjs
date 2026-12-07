import { withPDF } from "./pdf-source.mjs";
import { gridlessScene, renderSceneImages } from "./scene-assets.mjs";

const SETTING = "plaguescapeMap";
const ROLES = ["players", "gm"];
const TITLE = "The Plaguescape";

export async function mapViewport(pdf, maxWidth = 4096) {
  const wrongSource = () => new Error("Choose the single-page Doomsong Map of the Plaguescape PDF.");
  if (pdf.numPages !== 1) throw wrongSource();
  const page = await pdf.getPage(1);
  const { width, height } = page.getViewport({ scale: 1 });
  if (Math.abs(width - 963.36) > 1 || Math.abs(height - 680.4) > 1) throw wrongSource();
  return { page, viewport: page.getViewport({ scale: maxWidth / width }) };
}

export async function prepareMap(file, directory) {
  const picker = foundry.applications.apps.FilePicker;
  return withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, async pdf => {
    const { page, viewport } = await mapViewport(pdf);
    try {
      await picker.createDirectory("data", directory);
    } catch {
      await picker.browse("data", directory);
    }
    async function upload(blob, name) {
      const asset = new File([blob], name, { type: "image/webp" });
      return (await picker.upload("data", directory, asset, { overwrite: true }, { notify: false }))?.path;
    }
    // Hosted Foundry installations can enforce a lower request limit than Foundry itself.
    for (const size of [4096, 3072, 2048, 1536]) {
      const current = size === 4096 ? viewport : page.getViewport({ scale: viewport.scale * size / 4096 });
      const { image, thumb, width, height } = await renderSceneImages(page, current);
      const src = await upload(image, "plaguescape.webp");
      if (!src) continue;
      const thumbnail = await upload(thumb, "plaguescape-thumb.webp");
      return { src, thumb: thumbnail ?? src, width, height };
    }
    throw new Error("Foundry rejected the Plaguescape map upload at all supported sizes. Check the server's upload limit and world file permissions.");
  });
}

export function plaguescapeScene(asset, role, moduleId) {
  const gm = role === "gm";
  const { NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  return {
    ...gridlessScene(asset, TITLE),
    name: gm ? `${TITLE} (GM)` : TITLE,
    navigation: !gm,
    ownership: { default: gm ? NONE : OBSERVER },
    flags: { [moduleId]: { plaguescape: { role, page: 1 } } }
  };
}

export function gmPlaguescapeScene(moduleId) {
  return game.scenes.find(scene => scene.getFlag(moduleId, "plaguescape")?.role === "gm");
}

export function hasPlaguescapeMap(moduleId) {
  return Boolean(gmPlaguescapeScene(moduleId) || game.settings.get(moduleId, SETTING)?.src);
}

export async function ensureGMPlaguescapeScene(moduleId) {
  const scene = gmPlaguescapeScene(moduleId);
  if (scene) return scene;
  const asset = game.settings.get(moduleId, SETTING);
  if (!asset?.src) throw new Error("Import the Map of the Plaguescape before adding location pins.");
  return foundry.documents.Scene.create(plaguescapeScene(asset, "gm", moduleId));
}

export function registerPlaguescapeImporter(moduleId, storage) {
  let importing = false;
  game.settings.register(moduleId, SETTING, { scope: "world", config: false, type: Object, default: {} });

  class PlaguescapeDialog extends foundry.applications.api.DialogV2 {
    constructor(options = {}) {
      const hasMap = Boolean(game.settings.get(moduleId, SETTING)?.src);
      const content = document.createElement("div");
      content.innerHTML = `<header class="doomsong-import-heading">
        <h1 class="blackletter">The Plaguescape</h1>
        <p>Create a GM scene and a player scene from the overview map.</p>
      </header>
      <div class="doomsong-import-source ${hasMap ? "is-ready" : ""}">
        <span class="doomsong-import-source-icon" aria-hidden="true"><i class="fa-solid ${hasMap ? "fa-check" : "fa-map"}"></i></span>
        <div>${hasMap ? "<h2>Map ready</h2><p class=\"doomsong-import-hint\">Foundry will create any missing overview scenes.</p>" :
          '<h2><label for="doomsong-plaguescape-file">Choose the map PDF</label></h2><input type="file" id="doomsong-plaguescape-file" name="map" accept=".pdf,application/pdf">'}</div>
      </div>
        <p class="doomsong-map-status" role="status"></p>`;
      super({
        ...options,
        window: { title: "Plaguescape Scene Importer" },
        classes: ["doomsong", "doomsong-importer-window"],
        position: { width: 520 },
        form: { closeOnSubmit: false },
        content,
        buttons: [{
          action: "import", label: "Create GM and player scenes", default: true, disabled: !hasMap,
          callback: async (_event, button, app) => {
            if (importing) return;
            const status = app.element.querySelector(".doomsong-map-status");
            const file = app.element.querySelector('[name="map"]')?.files[0];
            let asset = game.settings.get(moduleId, SETTING);
            if (!asset?.src && !file) {
              status.textContent = "Select the Map of the Plaguescape PDF.";
              return;
            }
            importing = true;
            button.disabled = true;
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
              button.disabled = false;
            }
          }
        }]
      });
      this.addEventListener("render", () => {
        const input = this.element.querySelector('[name="map"]');
        input?.addEventListener("change", () => {
          this.element.querySelector('[data-action="import"]').disabled = importing || !input.files.length;
        });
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
