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

export function resultText(result) {
  const doc = new DOMParser().parseFromString(result.description ?? "", "text/html");
  const description = doc.body.textContent.trim();
  const name = result.name ?? "";
  return description.startsWith(name) ? description : [name, description].filter(Boolean).join(" · ");
}

export function latestRecord(day, match) {
  let latest;
  for (const journal of game.journal) {
    const date = journal.getFlag(MODULE, "painymeSessionLog");
    if (!Number.isSafeInteger(date) || date > day || !journal.visible) continue;
    for (const page of journal.pages) {
      const record = page.getFlag(MODULE, "campaignRecord");
      if (record && match(record) && (!latest || date > latest.day ||
          (date === latest.day && page.sort >= latest.page.sort))) latest = { day: date, page, record };
    }
  }
  return latest;
}

export async function sessionLog(day, record) {
  if (!game.user.isGM || !Number.isSafeInteger(day)) return;
  const operation = pending.then(async () => {
    const journal = await dayJournal(day);
    if (record) {
      const results = (record.results ?? []).map(resultText);
      const total = Number.isFinite(record.total) ? `<p>Roll total: ${record.total}</p>` : "";
      await journal.createEmbeddedDocuments("JournalEntryPage", [{
        name: [record.kind, record.label ?? record.table?.name].filter(Boolean).join(" · "), type: "text",
        flags: { [MODULE]: { campaignRecord: { kind: record.kind, ...record.context } } },
        sort: Math.max(0, ...journal.pages.map(page => page.sort)) + CONST.SORT_INTEGER_DENSITY,
        text: { format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML, content: (record.location ? `<p>@UUID[${record.location.uuid}]{${escapeHTML(record.location.name)}}</p>` : "") + total +
          (results.length ? `<ul>${results.map(result => `<li>${escapeHTML(result)}</li>`).join("")}</ul>` : `<p>${escapeHTML(record.label ?? record.kind)}</p>`) }
      }]);
    }
    return journal;
  });
  pending = operation.catch(() => {});
  return operation;
}
