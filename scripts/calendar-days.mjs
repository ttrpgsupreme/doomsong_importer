import { readBookRuns, positionedLines } from "./book-tables.mjs";
import { escapeHTML } from "./pdf-text.mjs";
import { dayLabel } from "./painyme-time.mjs";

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
