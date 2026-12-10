import { cleanText, escapeHTML, joinRuns, textRuns } from "./pdf-text.mjs";
import { abscessExits, positionedLines, randomLoot } from "./book-tables.mjs";

export const JOURNAL_TEXT_VERSION = 3;

const BROKEN_WORDS = new Map([
  ["Suf fering", "Suffering"], ["Bluf f", "Bluff"], ["Ef fects", "Effects"],
  ["Of ficer", "Officer"], ["Lif t", "Lift"], ["br awler", "brawler"],
  ["M inor", "Minor"], ["M urrain", "Murrain"], ["Gif t", "Gift"],
  ["I tems", "Items"], ["T he", "The"], ["Sinnf lut", "Sinnflut"], ["Clif fs", "Cliffs"],
  ["A egr agus", "Aegragus"]
]);
const BROKEN_WORD = new RegExp(`\\b(?:${[...BROKEN_WORDS.keys()].join("|")})\\b`, "g");

function cleanedJournalText(text) {
  return cleanText(text).replace(BROKEN_WORD, match => BROKEN_WORDS.get(match))
    .replace(/\s*\.{5,}\s*(?=\S)/g, " · ")
    .replace(/( · )([\d, -]+)$/, (original, separator, reference) => {
      const compact = reference.replaceAll(" ", "");
      const match = compact.match(/^(\d{1,3}(?:[-,]\d{1,3})?)\1$/);
      return match ? separator + match[1].replaceAll(",", ", ") : original;
    });
}

function distinctDrawings(runs) {
  const kept = [];
  const positions = new Map();
  for (const run of runs) {
    const x = Math.floor(run.x);
    const y = Math.floor(run.y);
    let duplicate;
    for (let dx = -1; dx <= 1 && !duplicate; dx++) {
      for (let dy = -1; dy <= 1 && !duplicate; dy++) {
        duplicate = positions.get(`${x + dx}:${y + dy}`)?.find(previous => {
          if (Math.abs(previous.x - run.x) > 0.75 || Math.abs(previous.y - run.y) > 0.75 ||
              Math.abs(previous.height - run.height) > 0.75) return false;
          const short = previous.text.length < run.text.length ? previous.text : run.text;
          const long = previous.text.length < run.text.length ? run.text : previous.text;
          return short === long || (short.length > 2 && long.startsWith(short) && /^[\s.,:;()\d-]+$/.test(long.slice(short.length)));
        });
      }
    }
    if (duplicate) {
      if (run.text.length > duplicate.text.length) Object.assign(duplicate, run);
      continue;
    }
    const key = `${x}:${y}`;
    if (!positions.has(key)) positions.set(key, []);
    positions.get(key).push(run);
    kept.push(run);
  }
  return kept;
}

function encounterRail(runs, width) {
  return width > 470 && width < 493 && runs.filter(run => run.x >= 460 && /^-{3,}$/.test(run.text)).length >= 18;
}

function abscessGrid(runs) {
  const exits = abscessExits(runs);
  if (exits.length !== 36) return "";
  const faces = [1, 2, 3, 4, 5, 6];
  return `<table><caption>Abscess exits</caption><thead><tr><th scope="col">First die ↓ / Second die →</th>${
    faces.map(face => `<th scope="col">${face}</th>`).join("")
  }</tr></thead><tbody>${faces.map((face, row) => `<tr><th scope="row">${face}</th>${
    exits.slice(row * 6, row * 6 + 6).map(exit => `<td>${escapeHTML(cleanedJournalText(exit.text))}</td>`).join("")
  }</tr>`).join("")}</tbody></table>`;
}

function lootGrid(runs) {
  const loot = randomLoot(runs);
  if (loot.length !== 216) return "";
  const results = new Map(loot.map(row => [row.range[0], row.text]));
  const entries = loot.filter(row => Math.floor(row.range[0] / 100) === 1);
  return '<table><caption>Random Loot</caption><thead><tr><th scope="col">d66</th>' +
    '<th scope="col">1–2</th><th scope="col">3–4</th><th scope="col">5–6</th></tr></thead><tbody>' +
    entries.map(({ range: [roll] }) => {
      const face = roll % 100;
      const cells = [100, 300, 500].map(offset => `<td>${escapeHTML(results.get(offset + face))}</td>`).join("");
      return `<tr><th scope="row">${face}</th>${cells}</tr>`;
    }).join("") + "</tbody></table>";
}

function licebornTable(runs) {
  const cells = [[60, 182], [182, 305], [305, 440]].map(([left, right]) => {
    const entries = runs.filter(run => run.x >= left && run.x < right && run.height < 8);
    return positionedLines(entries).map(({ y }) => {
      const line = entries.filter(run => Math.abs(run.y - y) < 1.6).sort((a, b) => a.x - b.x);
      if (!/^[a-z]$/i.test(line[0]?.text) || !line[1]?.text.endsWith(".")) return "";
      const name = line[0].text + line[1].text.replaceAll(" ", "");
      return `<strong>${escapeHTML(name)}</strong> ${escapeHTML(line.slice(2).map(run => run.text).join(" "))}`;
    });
  });
  if (!cells[0].length || cells.some(column => column.length !== cells[0].length || column.includes(""))) return "";
  return '<table><caption>Liceborn</caption><tbody>' +
    cells[0].map((_, row) => `<tr>${cells.map(column => `<td>${column[row]}</td>`).join("")}</tr>`).join("") +
    "</tbody></table>";
}

function effectCards(runs, number) {
  const opening = number === 294 ? 510 : Infinity;
  const cards = [];
  for (const [start, end, effectStart] of [[0, 244, 92], [244, Infinity, 282]]) {
    const column = runs.filter(run => run.y <= opening && run.x >= start && run.x < end);
    const headings = positionedLines(column.filter(run => run.height >= 18 && run.height <= 24));
    for (const [index, title] of headings.entries()) {
      const bottom = (headings[index + 1]?.y ?? 37) + 2;
      const body = column.filter(run => run.y < title.y - 3 && run.y > bottom);
      const effects = body.filter(run => run.x >= effectStart && run.height >= 4.5 && run.height < 8);
      const groups = [];
      for (const line of positionedLines(effects)) {
        const group = groups.at(-1);
        if (!group || group.at(-1).y - line.y > 11.1) groups.push([line]);
        else group.push(line);
      }
      const rows = groups.filter(group => effects.some(run => run.height >= 6.45 && run.y <= group[0].y + 1.6 &&
        run.y >= group.at(-1).y - 1.6));
      const markers = body.filter(run => run.x < effectStart && /^(under|equal|over)$/i.test(run.text));
      if (rows.length !== 5 || !["under", "equal", "over"].every((label, index) => markers.some(run =>
        run.text.toLowerCase() === label && run.y <= rows[index + 1][0].y + 1.6 &&
        run.y >= rows[index + 1].at(-1).y - 2.8))) return "";
      const introduction = positionedLines(body.filter(run => run.y > rows[0][0].y + 2));
      cards.push({ title: title.text, introduction, rows });
    }
  }
  if (cards.length !== 4) return "";
  const introduction = positionedLines(runs.filter(run => run.y > opening));
  const intro = introduction.length ? `<h4>${escapeHTML(cleanedJournalText(introduction[0].text))}</h4><p>${
    escapeHTML(cleanedJournalText(introduction.slice(1).map(line => line.text).join(" ")))
  }</p>` : "";
  return intro + cards.map(({ title, introduction, rows }) => {
    const text = lines => escapeHTML(cleanedJournalText(lines.map(line => line.text).join(" ")));
    const labels = ["Skull", "Under", "Equal", "Over", "Crest"];
    return `<h4>${escapeHTML(cleanedJournalText(title))}</h4><p>${text(introduction)}</p>` +
      `<table><thead><tr><th scope="col">Check result</th><th scope="col">Effect</th></tr></thead><tbody>${
        rows.map((lines, index) => `<tr><th scope="row">${labels[index]}</th><td>${text(lines)}</td></tr>`).join("")
      }</tbody></table>`;
  }).join("");
}

function cleanQuestBanners(runs) {
  const fragments = new Set();
  for (const title of runs.filter(run => /^I{1,3}\.[A-Z]\s*~\s*\S/.test(run.text))) {
    const prefix = title.text.split(".")[0];
    const suffix = title.text.slice(prefix.length);
    for (const run of runs) {
      if (Math.abs(run.y - title.y) > 1.1 || Math.abs(run.x - title.x) > 25) continue;
      if (run.text === prefix || run.text === suffix) fragments.add(run);
    }
    title.height = 14;
  }
  return runs.filter(run => !fragments.has(run));
}

export function journalSections(chapter, end) {
  const starts = new Map([[chapter.page, { name: chapter.title }]]);
  function add(sections) {
    for (const section of sections) {
      if (section.page >= chapter.page && section.page < end) {
        const existing = starts.get(section.page);
        if (existing && existing.name !== section.title) existing.name += ` / ${section.title}`;
        else starts.set(section.page, { name: section.title });
        if (section.grid) starts.get(section.page).grid = section.grid;
      }
      add(section.sections);
    }
  }
  add(chapter.sections);
  const ordered = [...starts.entries()].sort(([a], [b]) => a - b);
  return ordered.map(([start, data], index) => ({ ...data, start, end: ordered[index + 1]?.[0] ?? end }));
}

export function pageTextHTML(content, number, width, legacy = false, checkColumns = false, version = JOURNAL_TEXT_VERSION,
  adventure = false, wordGap) {
  const raw = textRuns(content);
  const revised = !legacy && version >= 2;
  const hasEncounterRail = revised && adventure && encounterRail(raw, width);
  let runs = raw.filter((run, index, all) => {
    const pageNumber = /^\d+$/.test(run.text) && Number(run.text) === number - 2;
    const outerMargin = run.x < width * 0.07 || run.x > width * 0.91;
    if (run.y <= 33 || (pageNumber && outerMargin)) return false;
    if (legacy) return true;
    if (hasEncounterRail && run.x >= 443 && run.y >= 155 && run.y < 592 && /^[\d\s–-]+$/.test(run.text)) return false;
    if (revised) return !(outerMargin && /^-{3,}$/.test(run.text));
    if (outerMargin && /^-{3,}$/.test(run.text)) return false;
    return !all.slice(Math.max(0, index - 18), index).some(previous => previous.text === run.text &&
      Math.abs(previous.x - run.x) < 0.55 && Math.abs(previous.y - run.y) < 0.55);
  });
  if (revised) runs = distinctDrawings(runs);
  if (revised && adventure) runs = cleanQuestBanners(runs);

  // A decorative drop cap can be drawn after the rest of its heading.
  for (const run of runs.filter(run => run.height > 35 && /^[A-Z]$/.test(run.text))) {
    const heading = runs.find(part => part.height >= 24 && part.height < 35 && Math.abs(part.y - run.y) < 4 &&
      part.x > run.x && part.x - run.x < 65);
    if (!heading) continue;
    heading.text = run.text + heading.text;
    runs.splice(runs.indexOf(run), 1);
  }
  if (revised && version >= 3 && adventure && number === 291) {
    const table = licebornTable(runs);
    if (table) return table;
  }
  if (revised && version >= 3 && adventure && number === 339) {
    const table = lootGrid(runs);
    if (table) return table;
  }
  let structured = "";
  if (revised && checkColumns) {
    const cards = effectCards(runs, number);
    if (cards) return cards;
  }
  if (revised && adventure && number === 209) {
    structured = abscessGrid(runs);
    if (structured) runs = runs.filter(run => run.y > 215);
  }
  if (revised && !adventure && number === 98) {
    const marks = [{ min: 350, max: 365, name: "Difficulty" }, { min: 223, max: 238, name: "Modifiers" }];
    for (const mark of marks) {
      const label = runs.find(run => run.x >= 315 && run.x < 340 && run.y >= mark.min && run.y <= mark.max &&
        /^\d$/.test(run.text));
      if (!label) continue;
      runs = runs.filter(run => !(run.y >= mark.min && run.y <= mark.max && run.x >= 151 && run.x < 340) || run === label);
      label.text = `${label.text}. ${mark.name}`;
      runs.splice(runs.indexOf(label), 1);
      const body = runs.findIndex(run => run.x >= 159 && run.x < 177 && run.y < mark.min && run.y > mark.min - 28);
      runs.splice(body < 0 ? runs.length : body, 0, label);
    }
  }

  const blocks = [];
  let paragraph = [];
  let previous;
  function flush() {
    const text = (revised ? cleanedJournalText : cleanText)(paragraph.join(" "));
    if (text) blocks.push(`<p>${escapeHTML(text)}</p>`);
    paragraph = [];
  }
  // Example Effects prints independent lookup cards in two columns. Some
  // right-hand cards precede the left-hand ones in the PDF drawing order.
  const opening = number === 294 ? 510 : Infinity;
  const flows = !legacy && checkColumns
    ? [runs.filter(run => run.y > opening), runs.filter(run => run.y <= opening && run.x < 244),
      runs.filter(run => run.y <= opening && run.x >= 244)]
    : [runs];
  for (const line of flows.flatMap(flow => joinRuns(flow, wordGap))) {
    const text = (revised ? cleanedJournalText : cleanText)(line.text);
    if (!text) continue;
    if (revised && /\.{5,}/.test(line.text)) {
      flush();
      blocks.push(`<p>${escapeHTML(text)}</p>`);
    } else if (line.height >= 14 && text.length > 1 && !/^\d+$/.test(text)) {
      flush();
      blocks.push(`<h4>${escapeHTML(text)}</h4>`);
    } else {
      if (previous && (previous.y - line.y > Math.max(15, line.height * 1.8) ||
          line.y > previous.y + 2 || Math.abs(line.x - previous.x) > width * 0.25)) flush();
      paragraph.push(text);
    }
    previous = line;
  }
  flush();
  return blocks.join("") + structured;
}

export async function readJournalSection(pdf, section, pageLink, firstNumberedPage = 6, legacy = false, version = JOURNAL_TEXT_VERSION) {
  const chunks = [];
  for (let number = section.start; number < section.end; number++) {
    const page = await pdf.getPage(number);
    try {
      const width = page.getViewport({ scale: 1 }).width;
      const checkColumns = firstNumberedPage === 6 && number >= 294 && number <= 297;
      const html = pageTextHTML(await page.getTextContent(), number, width, legacy, checkColumns, version, firstNumberedPage !== 6);
      if (!html) continue;
      const label = number < firstNumberedPage ? `PDF page ${number}` : `Page ${number - 2}`;
      chunks.push(`<h3>${pageLink(number, label)}</h3>${html}`);
    } finally {
      page.cleanup();
    }
  }
  return chunks.join("");
}
