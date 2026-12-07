import { positionedLines, positionedText, readBookRuns } from "./book-tables.mjs";
import { withPDF } from "./pdf-source.mjs";

const MODULE = "doomsong_importer";
const SETTING = "calendarContent";
const extensionId = "doomsong-pdf-calendar";
let refreshing = Promise.resolve();

function rows(runs) {
  const lines = [];
  for (const run of [...runs].sort((a, b) => b.y - a.y)) {
    const last = lines.at(-1);
    if (last && Math.abs(last[0].y - run.y) < 1.5) last.push(run);
    else lines.push([run]);
  }
  return lines.map(line => line.sort((a, b) => a.x - b.x));
}

function readEntries(runs, bold) {
  const entries = [];
  for (const line of rows(runs)) {
    let end = 0;
    while (line[end]?.font === bold) end++;
    if (end) {
      const title = positionedText(line.slice(0, end)).replace(/\.$/, "");
      entries.push({ title, text: positionedText(line.slice(end)) });
    } else if (entries.length) {
      const entry = entries.at(-1);
      entry.text = [entry.text, positionedText(line)].filter(Boolean).join(" ");
    }
  }
  return entries.filter(entry => entry.title && entry.text);
}

export async function readPainymeCalendar(pdf) {
  if (pdf.numPages < 37 || !/The Calendar of Painyme/i.test(positionedText(await readBookRuns(pdf, 1)))) {
    throw new Error("Choose the Calendar of Painyme PDF.");
  }
  const weeks = [];
  for (let page = 6; page <= 36; page += 2) {
    const left = await readBookRuns(pdf, page);
    const right = await readBookRuns(pdf, page + 1);
    const heading = positionedLines(left.filter(run => run.x > 45 && run.y > 586)).map(line => line.text);
    const label = heading.find(value => /Week of/.test(value));
    const house = heading.find(value => /House of/.test(value))?.match(/House of (.+?)\s+(ascending|descending)/i);
    const sign = heading.find(value => /Sign of/.test(value))?.match(/Sign of (.+)$/i)?.[1];
    const markers = left.filter(run => /^[1-6]$/.test(run.text) && run.x >= 73 && run.x <= 85 &&
      run.y > 440 && run.y < 570).sort((a, b) => b.y - a.y);
    if (!label || !house || !sign || markers.length !== 6 || markers.some((run, i) => Number(run.text) !== i + 1)) {
      throw new Error(`Could not read the week and weather on calendar PDF page ${page}.`);
    }
    const bold = markers[0].font;
    const weather = markers.map((marker, index) => {
      const area = left.filter(run => run.x > 85 && run.height < 8 && run.y <= marker.y + 5 &&
        run.y > (markers[index + 1]?.y ?? 452) + 3);
      const [entry] = readEntries(area, bold);
      if (!entry) throw new Error(`Could not read weather result ${index + 1} on calendar PDF page ${page}.`);
      return { name: entry.title.replace(/\bR (?=ain)/g, "R"), text: entry.text };
    });
    const days = [];
    for (const [runs, tops] of [[left, [404, 224]], [right, [584, 404, 224]]]) {
      for (const top of tops) {
        const name = positionedText(runs.filter(run => run.height >= 16 && Math.abs(run.y - top) < 6));
        if (!name) throw new Error(`Could not identify the date in ${label}.`);
        const body = runs.filter(run => run.y < top - 4 && run.y > top - 175 && run.x > 57 && run.height < 11);
        const day = readEntries(body.filter(run => run.y > top - 107), bold);
        const night = readEntries(body.filter(run => run.y <= top - 107), bold);
        const holiday = day.some(event => /^Sanctum\b/i.test(event.title));
        days.push({ name, day, night, ...(holiday ? { holiday } : {}) });
      }
    }
    const signText = positionedText(left.filter(run => run.x > 45 && run.y > 414 && run.y < 453))
      .replace(/^The Sign of [^.]+\.\s*/i, "");
    const keywords = positionedText(left.filter(run => run.x > 45 && run.y > 550 && run.y < 590 && run.height < 8 &&
      run.y > markers[0].y + 12));
    const prayerIndex = days[0].day.findIndex(event => /week.s prayer/i.test(event.title));
    const prayer = prayerIndex < 0 ? undefined : days[0].day.splice(prayerIndex, 1)[0].text;
    weeks.push({ label, house: house[1], rising: house[2], sign, keywords,
      signText, weather, days, ...(prayer ? { prayer } : {}) });
  }
  return { dayNames: weeks[0].days.map(day => day.name), weeks };
}

export async function readCampaignSchedule(pdf) {
  const runs = await readBookRuns(pdf, 222);
  const stops = [197, 182, 168, 154, 140].map(y => [0, 1].map(column => {
    const left = column ? 273 : 120, right = column ? 423 : 265;
    return positionedText(runs.filter(run => run.x >= left && run.x < right && Math.abs(run.y - y) < 2))
      .replace(/\s*\([^)]*lh:[^)]*\)\s*$/i, "").trim();
  }));
  if (stops.some(pair => pair.some(stop => !stop)) || !runs.some(run => run.text === "daylight")) {
    throw new Error("Could not read the Leech Market route on adventure PDF page 222.");
  }
  return [{ id: "leech-market", label: "The Leech Market", icon: "fa-solid fa-caravan", gm: true,
    days: stops.map(([daylight, nighttime]) => ({ daylight, nighttime })) }];
}

function registerExtension(content) {
  const extensions = globalThis.doomsong?.extensions;
  if (!extensions || !(content?.weeks?.length || content?.recurring?.length)) return;
  const calendar = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(content))}`;
  if (extensions.get(extensionId)?.calendar !== calendar) {
    extensions.register({ id: extensionId, title: "Doomsong PDF Calendar", module: MODULE, calendar });
  }
}

export function registerCalendarContent() {
  game.settings.register(MODULE, SETTING, {
    scope: "world", config: false, type: Object, default: {},
    onChange: content => {
      registerExtension(content);
      if (!game.ready || !globalThis.doomsong?.time) return;
      refreshing = refreshing.catch(() => {}).then(async () => {
        await doomsong.time.loadContent();
        doomsong.time.configureCoreCalendar();
        doomsong.apps?.TimeBand?.refresh();
        const calendar = doomsong.apps?.CalendarApp?.instance;
        if (calendar?.rendered) await calendar.render();
      }).catch(error => console.error(MODULE, error));
    }
  });
  Hooks.once("setup", () => registerExtension(game.settings.get(MODULE, SETTING)));
}

async function saveCalendar(content) {
  const previous = game.settings.get(MODULE, SETTING) ?? {};
  const next = { ...previous, ...content };
  if (JSON.stringify(previous) === JSON.stringify(next)) return;
  await game.settings.set(MODULE, SETTING, next);
  await refreshing;
}

export async function importNativeCalendar(file) {
  if (!globalThis.doomsong?.extensions) throw new Error("This Doomsong system version does not support calendar extensions.");
  await saveCalendar(await withPDF({ data: new Uint8Array(await file.arrayBuffer()) }, readPainymeCalendar));
}

export async function importCampaignSchedule(pdf) {
  if (globalThis.doomsong?.extensions) await saveCalendar({ recurring: await readCampaignSchedule(pdf) });
}
