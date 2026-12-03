import { cleanText, escapeHTML, joinRuns, textRuns } from "./pdf-text.mjs";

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

export function pageTextHTML(content, number, width) {
  const runs = textRuns(content).filter(run => {
    const pageNumber = /^\d+$/.test(run.text) && Number(run.text) === number - 2;
    const outerMargin = run.x < width * 0.07 || run.x > width * 0.91;
    return run.y > 33 && !(pageNumber && outerMargin);
  });

  // A decorative drop cap can be drawn after the rest of its heading.
  for (const run of runs.filter(run => run.height > 35 && /^[A-Z]$/.test(run.text))) {
    const heading = runs.find(part => part.height >= 24 && part.height < 35 && Math.abs(part.y - run.y) < 4 &&
      part.x > run.x && part.x - run.x < 65);
    if (!heading) continue;
    heading.text = run.text + heading.text;
    runs.splice(runs.indexOf(run), 1);
  }

  const blocks = [];
  let paragraph = [];
  let previous;
  function flush() {
    const text = cleanText(paragraph.join(" "));
    if (text) blocks.push(`<p>${escapeHTML(text)}</p>`);
    paragraph = [];
  }
  for (const line of joinRuns(runs)) {
    const text = cleanText(line.text);
    if (!text) continue;
    if (line.height >= 14 && text.length > 1 && !/^\d+$/.test(text)) {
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
  return blocks.join("");
}

export async function readJournalSection(pdf, section, pageLink, firstNumberedPage = 6) {
  const chunks = [];
  for (let number = section.start; number < section.end; number++) {
    const page = await pdf.getPage(number);
    try {
      const width = page.getViewport({ scale: 1 }).width;
      const html = pageTextHTML(await page.getTextContent(), number, width);
      if (!html) continue;
      const label = number < firstNumberedPage ? `PDF page ${number}` : `Page ${number - 2}`;
      chunks.push(`<h3>${pageLink(number, label)}</h3>${html}`);
    } finally {
      page.cleanup();
    }
  }
  return chunks.join("");
}
