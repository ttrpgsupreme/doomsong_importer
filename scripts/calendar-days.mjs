import { readBookRuns, positionedLines, positionedText } from "./book-tables.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { pageTextHTML } from "./journal-text.mjs";
import { dayLabel, weeks } from "./painyme-time.mjs";

export async function readCalendarDays(pdf) {
  const pages = [];
  for (let number = 6; number <= 37; number++) {
    const runs = await readBookRuns(pdf, number);
    // Each spread has two day panels on the left and three on the right.
    const tops = number % 2 ? [584, 404, 224] : [404, 224];
    for (const [i, top] of tops.entries()) {
      const day = pages.length;
      const bottom = tops[i + 1] ?? 35;
      const lines = positionedLines(runs.filter(run => run.y < top - 4 && run.y > bottom + 5 &&
        run.x > 45 && run.height < 13));
      const paragraphs = [];
      for (const [j, line] of lines.entries()) {
        if (!j || lines[j - 1].y - line.y > 14) paragraphs.push([]);
        paragraphs.at(-1).push(line.text);
      }
      pages.push({
        name: dayLabel(day), type: "text",
        text: { format: 1, content: paragraphs.map(lines => `<p>${escapeHTML(lines.join(" "))}</p>`).join("") },
        flags: { doomsong_importer: { calendarDay: day } }
      });
    }
  }
  return pages;
}

export async function readCalendarReferences(pdf) {
  const weather = [];
  const pages = [];
  for (const [week, { name }] of weeks.entries()) {
    const page = 6 + week * 2;
    const runs = await readBookRuns(pdf, page);
    const markers = runs.filter(run => /^[1-6]$/.test(run.text) && run.x >= 73 && run.x <= 85 &&
      run.y > 440 && run.y < 570).sort((a, b) => b.y - a.y);
    if (markers.length !== 6 || markers.some((run, i) => Number(run.text) !== i + 1)) {
      throw new Error(`Could not read the six weather results on calendar page ${page}.`);
    }
    const rows = markers.map(({ y }, i) => ({
      range: [i + 1, i + 1],
      text: positionedText(runs.filter(run => run.x > 85 && run.y <= y + 2 &&
        run.y > (markers[i + 1]?.y ?? 425) + 2 && run.height < 13))
    }));
    if (rows.some(row => !row.text)) throw new Error(`A weather result is empty on calendar page ${page}.`);
    weather.push({ id: `painyme-weather-${week}`, page, name: `Weather · ${name}`, folder: "Painyme Weather", formula: "1d6", rows });
    const table = `<h3>Weather · 1d6</h3><table><thead><tr><th>Roll</th><th>Result</th></tr></thead><tbody>` +
      rows.map(row => `<tr><td>${row.range[0]}</td><td>${escapeHTML(row.text)}</td></tr>`).join("") + "</tbody></table>";
    const heading = positionedLines(runs.filter(run => run.y > markers[0].y + 5 && run.x > 45 && run.height < 23));
    pages.push({
      name, type: "text", flags: { doomsong_importer: { calendarWeek: week } },
      text: { format: 1, content: heading.map(line => `<p>${escapeHTML(line.text)}</p>`).join("") + table }
    });
  }
  for (const page of [2, 3, 4, 5, 39, 40, 41, 42]) {
    const source = await pdf.getPage(page);
    try {
      const width = source.getViewport({ scale: 1 }).width;
      const content = pageTextHTML(await source.getTextContent(), page, width);
      if (content) pages.push({ name: `Calendar reference · PDF page ${page}`, type: "text", text: { format: 1, content } });
    } finally { source.cleanup(); }
  }
  return { weather, pages };
}
