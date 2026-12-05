import { dayLabel, timestampToDate } from "./painyme-time.mjs";
import { latestRecord, resultText, sessionLog } from "./painyme-session-log.mjs";
import { escapeHTML } from "./pdf-text.mjs";

const MODULE = "doomsong_importer";

export function revealResult({ text }) {
  return foundry.documents.ChatMessage.implementation.create({
    content: `<p>${escapeHTML(text)}</p>`, speaker: foundry.documents.ChatMessage.implementation.getSpeaker()
  }, { messageMode: "public" });
}

function dayNow() {
  return timestampToDate(game.time.worldTime + game.settings.get(MODULE, "painymeCalendarOffset")).index;
}

function action(label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", async event => {
    event.preventDefault();
    if (!game.user.isGM || button.disabled) return;
    button.disabled = true;
    try { await handler(); }
    catch (error) { ui.notifications.error(error.message); }
    finally { button.disabled = false; }
  });
  return button;
}

export function registerLocationActions() {
  CONFIG.TextEditor.enrichers.push({
    id: "doomsong-location-actions",
    pattern: /@DoomsongLocation\[(\d+),(\d+),([01])\]/g,
    enricher: match => {
      const controls = document.createElement("span");
      controls.dataset.locationArgs = match.slice(1, 4).join(",");
      return controls;
    },
    onRender: element => {
      const controls = element.querySelector("[data-location-args]");
      if (!controls) return;
      controls.replaceChildren();
      if (!game.user.isGM) return;
      const [pin, locationPage, hasEncounter] = controls.dataset.locationArgs.split(",").map(Number);
      const location = game.journal.find(note => note.getFlag(MODULE, "adventurePinReference") === pin);
      if (!location) return;
      const locationName = element.closest("section")?.querySelector("h2")?.textContent || location.name;
      const last = document.createElement("span");
      function showVisit() {
        last.replaceChildren();
        const visit = latestRecord(dayNow(), record => record.locationPage === locationPage);
        if (visit) last.append(action(`Last visited · ${dayLabel(visit.day)}`,
          () => visit.page.parent.sheet.render({ force: true, pageId: visit.page.id })));
      }
      async function record(day, extra) {
        await sessionLog(day, { kind: "Visit", label: locationName, location, ...extra, context: { locationPage } });
        showVisit();
      }
      controls.append(action("Record visit", () => record(dayNow(), {})));
      if (hasEncounter) controls.append(action("Roll local encounter", async () => {
        const day = dayNow();
        const pack = game.packs.get("world.doomsong-lord-have-mercy-tables");
        const index = await pack?.getIndex({ fields: [`flags.${MODULE}.pdfTable`] });
        const entry = index?.find(row => row.flags?.[MODULE]?.pdfTable === `encounter-${locationPage + 1}`);
        if (!entry) throw new Error("Import this location’s encounter table first.");
        const table = await pack.getDocument(entry._id);
        const drawn = await table.draw({ messageMode: "gm" });
        if (!drawn.results.length) return;
        const text = drawn.results.map(resultText).join(" · ");
        const choice = await foundry.applications.api.DialogV2.wait({
          window: { title: table.name }, content: `<p>${escapeHTML(text)}</p>`,
          buttons: [
            { action: "log", label: "Record in Session Log", default: true },
            { action: "both", label: "Record and reveal to players" },
            { action: "done", label: "Done" }
          ], rejectClose: false
        });
        if (choice === "log" || choice === "both") {
          await record(day, { kind: "Local encounter", label: table.name, total: drawn.roll?.total, results: drawn.results });
          if (choice === "both") await revealResult({ text });
        }
      }));
      showVisit();
      controls.append(last);
    }
  });
}
