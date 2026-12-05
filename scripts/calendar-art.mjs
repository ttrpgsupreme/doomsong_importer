import { saveJournalIllustrations, insertJournalIllustrations } from "./journal-art.mjs";
import { daysPerWeek } from "./painyme-time.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { viewerURL } from "./reader.mjs";
import { openWebPStore } from "./scene-assets.mjs";
import { createBookTables } from "./book-tables.mjs";
import { readCalendarDays, readCalendarWeeks } from "./calendar-days.mjs";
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

export const CALENDAR_PDF_SETTING = "calendarPDF";

function sourceLink(path, page) {
  return `<a class="doomsong-reader-link" href="${escapeHTML(viewerURL(path, page))}">PDF page ${page}</a>`;
}

function journalLink(page, label = page.name) {
  return `@UUID[${page.uuid}]{${escapeHTML(label)}}`;
}

async function ensureCalendarJournal(pack, moduleId, flag, name, pages, legacyFlag) {
  const index = await pack.getIndex({ fields: [`flags.${moduleId}.${flag}`, ...(legacyFlag ? [`flags.${moduleId}.${legacyFlag}`] : [])] });
  const entry = index.find(row => row.flags?.[moduleId]?.[flag]) ??
    (legacyFlag && index.find(row => row.flags?.[moduleId]?.[legacyFlag]));
  if (!entry) {
    return pack.documentClass.create({ name, pages, flags: { [moduleId]: { [flag]: true } } }, { pack: pack.collection });
  }
  const journal = await pack.getDocument(entry._id);
  const key = flag === "calendarDays" ? "calendarDay" : "calendarWeek";
  const known = new Set(journal.pages.map(page => page.getFlag(moduleId, key)));
  const missing = pages.filter(page => !known.has(page.flags[moduleId][key]));
  if (missing.length) await journal.createEmbeddedDocuments("JournalEntryPage", missing);
  return journal;
}

async function linkCalendarJournal(journal, moduleId, entries, buildNavigation) {
  const key = entries[0].flags[moduleId].calendarDay === undefined ? "calendarWeek" : "calendarDay";
  const pages = new Map(journal.pages.map(page => [page.getFlag(moduleId, key), page]));
  const updates = [];
  for (const entry of entries) {
    const page = pages.get(entry.flags[moduleId][key]);
    const navigation = await buildNavigation(entry.flags[moduleId]);
    const previous = page.getFlag(moduleId, "calendarNavigation");
    const current = page.text.content ?? "";
    if (previous === navigation || (previous && !current.includes(previous))) continue;
    const content = previous ? current.replace(previous, () => navigation) : navigation + current;
    const wrapped = previous ? content : `<div class="doomsong-journal-copy">${content}</div>`;
    updates.push({ _id: page.id, "text.content": wrapped, [`flags.${moduleId}.calendarNavigation`]: navigation });
  }
  if (updates.length) await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
}

async function importCalendarPDF(pdf, pdfjs, path, directory, moduleId, pack, weatherPack, status) {
  const days = await readCalendarDays(pdf);
  const weekly = await readCalendarWeeks(pdf);
  const source = (_book, page) => sourceLink(path, page);
  const { links } = await createBookTables(weatherPack, weekly.weather, moduleId, "painyme", source,
    message => { status.textContent = message; });
  const tables = new Map(links.map(link => [link.page, link]));
  for (const link of links) {
    const table = await weatherPack.getDocument(link.uuid.split(".").at(-1));
    if (table?.description === `<p>Calendar of Painyme · PDF page ${link.page}</p>`) {
      await table.update({ description: `<p>${sourceLink(path, link.page)}</p>` });
    }
  }
  const daily = await ensureCalendarJournal(pack, moduleId, "calendarDays", "Calendar of Painyme · Daily readings", days);
  const weeks = await ensureCalendarJournal(pack, moduleId, "calendarWeeks", "Calendar of Painyme · Weekly readings",
    weekly.pages, "calendarReference");
  const dailyPages = new Map(daily.pages.map(page => [page.getFlag(moduleId, "calendarDay"), page]));
  const weeklyPages = new Map(weeks.pages.map(page => [page.getFlag(moduleId, "calendarWeek"), page]));
  const save = await openWebPStore(directory);
  const wheelPath = await save("painyme-calendar-wheel", async () => (await renderWheel(pdf)));
  const index = await pack.getIndex({ fields: [`flags.${moduleId}.calendarArtwork`] });
  const wheelEntry = index.find(entry => entry.flags?.[moduleId]?.calendarArtwork);
  const wheel = wheelEntry ? await pack.getDocument(wheelEntry._id) : await pack.documentClass.create({
    name: "Calendar of Painyme", flags: { [moduleId]: { calendarArtwork: true } },
    pages: [{ name: "Calendar Wheel", type: "image", src: wheelPath }]
  }, { pack: pack.collection });
  const wheelPage = wheel.pages.find(page => page.type === "image");
  if (!wheel.pages.some(page => page.getFlag(moduleId, "calendarWheelSource"))) {
    await wheel.createEmbeddedDocuments("JournalEntryPage", [{
      name: "Source PDF", type: "text", text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: `<p>${sourceLink(path, 3)}</p>` },
      flags: { [moduleId]: { calendarWheelSource: true } }
    }]);
  }

  await linkCalendarJournal(daily, moduleId, days, ({ calendarDay, calendarSource }) => {
    const week = Math.floor(calendarDay / daysPerWeek);
    return `<p class="doomsong-calendar-links">${sourceLink(path, calendarSource)} · ${journalLink(weeklyPages.get(week), "Weekly reading and weather")}</p>`;
  });
  await linkCalendarJournal(weeks, moduleId, weekly.pages, async ({ calendarWeek, calendarSource }) => {
    status.textContent = `Reading calendar illustrations · PDF pages ${calendarSource}–${calendarSource + 1}`;
    const images = new Map();
    for (const number of [calendarSource, calendarSource + 1]) {
      const paths = await saveJournalIllustrations(pdf, number, pdfjs, save, "calendar");
      if (paths.length) images.set(`PDF page ${number}`, paths);
    }
    const table = tables.get(calendarSource);
    const dayLinks = Array.from({ length: daysPerWeek }, (_, i) => journalLink(dailyPages.get(calendarWeek * daysPerWeek + i), `Day ${i + 1}`));
    const weather = table ? ` · @UUID[${table.uuid}]{RollTable · ${escapeHTML(table.name)}}` : "";
    const artwork = insertJournalIllustrations("", images,
      label => sourceLink(path, Number(label.match(/\d+$/)[0]))).content;
    return `<div class="doomsong-calendar-links"><p>${sourceLink(path, calendarSource)} · ${sourceLink(path, calendarSource + 1)} · ${journalLink(wheelPage)}${weather}</p><p>${dayLinks.join(" · ")}</p>${artwork}</div>`;
  });
}

export function registerCalendarArtworkImporter(moduleId, storage, getJournalPack, getWeatherPack) {
  let importing = false;
  class CalendarArtworkDialog extends foundry.applications.api.DialogV2 {
    constructor() {
      const content = document.createElement("div");
      content.innerHTML = '<label for="doomsong-calendar-file">Calendar of Painyme PDF</label>' +
        '<input id="doomsong-calendar-file" type="file" name="pdf" accept=".pdf,application/pdf">' +
        '<p class="hint">Foundry stores the PDF for journal source links. Anyone with its direct file URL can open it.</p>' +
        '<p class="doomsong-calendar-status" role="status"></p>';
      super({
        window: { title: "Painyme Calendar Import" },
        position: { width: 460 },
        content,
        form: { closeOnSubmit: false },
        buttons: [{
          action: "import", label: "Import calendar", default: true,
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
              status.textContent = "Validating the calendar PDF…";
              const directory = storage();
              await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, async (pdf, pdfjs) => {
                (await calendarArtworkPage(pdf)).cleanup();
                const picker = foundry.applications.apps.FilePicker;
                try { await picker.createDirectory("data", directory); }
                catch { await picker.browse("data", directory); }
                const name = "painyme-calendar.pdf";
                const { files } = await picker.browse("data", directory);
                let path = files.find(filePath => decodeURIComponent(filePath.split("/").at(-1)) === name);
                if (!path) {
                  const uploaded = await picker.upload("data", directory, new File([file], name, { type: "application/pdf" }),
                    { overwrite: true }, { notify: false });
                  if (!uploaded?.path) throw new Error("Foundry could not save the calendar PDF for source links.");
                  path = uploaded.path;
                }
                if (game.settings.get(moduleId, CALENDAR_PDF_SETTING) !== path) {
                  await game.settings.set(moduleId, CALENDAR_PDF_SETTING, path);
                }
                await importCalendarPDF(pdf, pdfjs, path, directory, moduleId, await getJournalPack(), await getWeatherPack(), status);
              });
              status.textContent = "Imported the Calendar of Painyme journals and weather tables.";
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
  game.settings.register(moduleId, CALENDAR_PDF_SETTING, { scope: "world", config: false, type: String, default: "" });
  game.settings.registerMenu(moduleId, "calendarArtwork", {
    name: "Painyme Calendar Import",
    label: "Open Calendar Importer",
    hint: "Import daily and weekly calendar journals, artwork, and weather tables.",
    icon: "fa-solid fa-calendar",
    type: CalendarArtworkDialog,
    restricted: true
  });
}
