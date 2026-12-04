import { readCalendarDays } from "./calendar-days.mjs";
import { withPDF } from "./pdf-source.mjs";

export async function calendarArtworkPage(pdf) {
  if (pdf.numPages === 44) {
    const cover = await pdf.getPage(1);
    const title = (await cover.getTextContent()).items.map(item => item.str).join(" ");
    cover.cleanup();
    if (/The Calendar of Painyme/i.test(title)) return pdf.getPage(3);
  }
  throw new Error("Choose the 44-page Calendar of Painyme PDF.");
}

async function renderWheel(pdf) {
  const page = await calendarArtworkPage(pdf);
  const canvas = document.createElement("canvas");
  try {
    // The wheel is above the instructions on this edition's third page.
    const viewport = page.getViewport({ scale: 2400 / page.getViewport({ scale: 1 }).height });
    const x = viewport.width * 53 / 602;
    const y = viewport.height * 72 / 850;
    canvas.width = Math.ceil(viewport.width * 493 / 602);
    canvas.height = Math.ceil(viewport.height * 583 / 850);
    await page.render({
      canvas, canvasContext: canvas.getContext("2d"), viewport, transform: [1, 0, 0, 1, -x, -y]
    }).promise;
    return await new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob?.type === "image/webp") resolve(blob);
      else reject(new Error("Could not encode the calendar artwork."));
    }, "image/webp", 0.95));
  } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}

export function registerCalendarArtworkImporter(moduleId, storage, getJournalPack) {
  let importing = false;
  class CalendarArtworkDialog extends foundry.applications.api.DialogV2 {
    constructor() {
      const content = document.createElement("div");
      content.innerHTML = '<label for="doomsong-calendar-file">Calendar of Painyme PDF</label>' +
        '<input id="doomsong-calendar-file" type="file" name="pdf" accept=".pdf,application/pdf">' +
        '<p class="doomsong-calendar-status" role="status"></p>';
      super({
        window: { title: "Painyme Calendar Artwork" },
        position: { width: 460 },
        content,
        form: { closeOnSubmit: false },
        buttons: [{
          action: "import", label: "Import artwork", default: true,
          callback: async (_event, _button, app) => {
            if (importing) return;
            const status = app.element.querySelector(".doomsong-calendar-status");
            const file = app.element.querySelector('[name="pdf"]')?.files[0];
            if (!file) {
              status.textContent = "Select the Calendar of Painyme PDF.";
              return;
            }
            importing = true;
            try {
              status.textContent = "Reading the calendar artwork…";
              const { image, days } = await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, async pdf => ({
                image: await renderWheel(pdf), days: await readCalendarDays(pdf)
              }));
              const pack = await getJournalPack();
              const index = await pack.getIndex({ fields: [`flags.${moduleId}.calendarArtwork`, `flags.${moduleId}.calendarDays`] });
              if (!index.some(entry => entry.flags?.[moduleId]?.calendarDays)) {
                await pack.documentClass.create({
                  name: "Calendar of Painyme · Daily readings", pages: days,
                  flags: { [moduleId]: { calendarDays: true } }
                }, { pack: pack.collection });
              }
              if (index.some(entry => entry.flags?.[moduleId]?.calendarArtwork)) {
                status.textContent = "Calendar daily readings and wheel are available.";
                return;
              }
              const directory = storage();
              const picker = foundry.applications.apps.FilePicker;
              try { await picker.createDirectory("data", directory); }
              catch { await picker.browse("data", directory); }
              const artwork = new File([image], "painyme-calendar-wheel.webp", { type: "image/webp" });
              const uploaded = await picker.upload("data", directory, artwork, { overwrite: true }, { notify: false });
              if (!uploaded?.path) throw new Error("Foundry could not save the calendar artwork.");
              await pack.documentClass.create({
                name: "Calendar of Painyme",
                ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
                flags: { [moduleId]: { calendarArtwork: true } },
                pages: [{ name: "Calendar Wheel", type: "image", src: uploaded.path }]
              }, { pack: pack.collection });
              status.textContent = "Added calendar daily readings and wheel to the core journal compendium.";
              ui.notifications.info(status.textContent);
            } catch (error) {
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
  game.settings.registerMenu(moduleId, "calendarArtwork", {
    name: "Painyme Calendar Artwork",
    label: "Open Artwork Importer",
    hint: "Import the illustrated calendar wheel into a journal.",
    icon: "fa-solid fa-calendar",
    type: CalendarArtworkDialog,
    restricted: true
  });
}
