import { escapeHTML } from "./pdf-text.mjs";
import { dayLabel, moonForDay, seasonForWeek, dayToDate } from "./painyme-time.mjs";

const MODULE = "doomsong_importer";
let pending = Promise.resolve();

async function dayJournal(day) {
  const existing = game.journal.find(entry => entry.getFlag(MODULE, "painymeSessionLog") === day);
  if (existing) return existing;
  const folder = game.folders.find(f => f.type === "JournalEntry" && !f.folder && f.name === "Session Log") ??
    await foundry.documents.Folder.create({ name: "Session Log", type: "JournalEntry" });
  const moon = moonForDay(day);
  const context = [seasonForWeek(dayToDate(day).month), moon.phase, moon.name].filter(Boolean).join(" · ");
  const content = `<p><strong>${escapeHTML(dayLabel(day))}</strong><br>${escapeHTML(context)}</p>` +
    "<h2>Party and location</h2><p></p><h2>What happened</h2><p></p>" +
    "<h2>NPCs, clues and discoveries</h2><p></p><h2>Consequences and next steps</h2><p></p>";
  return foundry.documents.JournalEntry.create({
    name: dayLabel(day), folder: folder.id,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    pages: [{ name: "Session Notes", type: "text", text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content } }],
    flags: { [MODULE]: { painymeDay: day, painymeSessionLog: day } }
  });
}

export async function sessionLog(day, record) {
  if (!game.user.isGM || !Number.isSafeInteger(day)) return;
  const operation = pending.then(async () => {
    const journal = await dayJournal(day);
    if (record?.results.length) {
      const results = record.results.map(result => {
        const doc = new DOMParser().parseFromString(result.description ?? "", "text/html");
        const description = doc.body.textContent.trim();
        const name = result.name ?? "";
        return description.startsWith(name) ? description : [name, description].filter(Boolean).join(" · ");
      });
      const total = Number.isFinite(record.total) ? `<p>Roll total: ${record.total}</p>` : "";
      await journal.createEmbeddedDocuments("JournalEntryPage", [{
        name: `${record.kind} · ${record.table.name}`, type: "text",
        sort: Math.max(0, ...journal.pages.map(page => page.sort)) + CONST.SORT_INTEGER_DENSITY,
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: total +
          `<ul>${results.map(result => `<li>${escapeHTML(result)}</li>`).join("")}</ul>` }
      }]);
    }
    return journal;
  });
  pending = operation.catch(() => {});
  return operation;
}
