import { cleanText, joinRuns, textRuns } from "./pdf-text.mjs";
import { campaignRegions } from "./campaign-adventure-layout.mjs";

const chapters = [
  "Getting Started", "Running a Game", "Guilds & Characters", "Rules", "Heresy",
  "Painyme", "Allies & Adversaries", "Flora", "Miscellaneous"
];

function chapterBookmarks(outline, titles) {
  const start = outline.findIndex((entry, index) => entry.title.trim() === titles[0] &&
    titles.every((title, offset) => outline[index + offset]?.title.trim() === title));
  if (start !== -1) return outline.slice(start, start + titles.length);
  for (const entry of outline) {
    const chapters = chapterBookmarks(entry.items ?? [], titles);
    if (chapters) return chapters;
  }
}

async function readBookmark(pdf, entry, { optional = false } = {}) {
  let page;
  try {
    const destination = typeof entry.dest === "string" ? await pdf.getDestination(entry.dest) : entry.dest;
    const target = destination?.[0];
    page = Number.isInteger(target) ? target + 1 : target ? (await pdf.getPageIndex(target)) + 1 : null;
  } catch (error) {
    if (optional) return null;
    throw error;
  }
  if (!Number.isSafeInteger(page) || page < 1 || page > pdf.numPages) {
    if (optional) return null;
    throw new Error(`Cannot locate the bookmark for ${entry.title.trim()}.`);
  }
  const sections = [];
  for (const child of entry.items ?? []) {
    if (child.title.trim() && child.title.trim() !== "-") sections.push(await readBookmark(pdf, child));
  }
  return { title: entry.title.trim(), page, sections };
}

export async function readContents(pdf) {
  const outline = await pdf.getOutline() ?? [];
  const core = chapterBookmarks(outline, chapters);
  if (!core) throw new Error("Could not find the Doomsong core rulebook chapter bookmarks. Enable Skip PDF bookmark checks to try this file.");

  const result = [{ title: "Front Matter", page: 1, sections: [{ title: "Contents", page: 6, sections: [] }] }];
  for (const entry of core) result.push(await readBookmark(pdf, entry));
  const index = result.at(-1).sections.find(section => section.title === "Index");
  const continuation = outline.find(entry => entry.title.trim() === "Doomsong Missing Index Page.pdf");
  if (index && continuation) {
    const page = await readBookmark(pdf, continuation, { optional: true });
    if (page) index.sections.push({ ...page, title: "Index (continued)" });
  }
  return result;
}

function locationHeading(runs, min, max) {
  const line = runs.filter(run => run.y > 600 && run.y < 632 && run.height >= min && run.height < max)
    .sort((a, b) => a.x - b.x);
  return cleanText(joinRuns(line).map(run => run.text).join(" "))
    .replace(/\b([A-Z]) +(?=[a-z])/g, "$1").replace(/Of fice/g, "Office").replace(/Clif fs/g, "Cliffs");
}

async function adventureLocations(pdf, start, end) {
  const locations = [];
  for (let number = start; number < end; number++) {
    const page = await pdf.getPage(number);
    try {
      const runs = textRuns(await page.getTextContent());
      const grid = runs.find(run => run.x < 35 && run.y > 510 && run.y < 535 && /^[a-h][1-6]$/i.test(run.text));
      if (!grid) continue;
      const name = locationHeading(runs, 26, Infinity);
      if (!name) throw new Error(`Could not read the Plaguescape location on PDF page ${number}.`);
      const detail = locationHeading(runs, 14, 26);
      const title = detail ? `${name} — ${detail}` : name;
      locations.push({ title, page: number, grid: grid.text.toUpperCase(), sections: [] });
    } finally {
      page.cleanup();
    }
  }
  return locations;
}

export async function readUnbookmarkedAdventureLocations(pdf) {
  const regions = [];
  for (const [title, start, end] of campaignRegions) {
    if (title === "The Bultchways" || title === "The Leech Market") continue;
    regions.push({ title, page: start, sections: await adventureLocations(pdf, start, Math.min(end, pdf.numPages + 1)) });
  }
  return regions;
}

export async function readAdventureContents(pdf) {
  const outline = await pdf.getOutline() ?? [];
  const chapterNames = ["Introduction", "The Plaguescape", "Important Characters", "Denizens", "Profane Relics"];
  const book = chapterBookmarks(outline, chapterNames);
  if (!book) throw new Error("Could not find the Lord Have Mercy Upon Us chapter bookmarks. Enable Skip PDF bookmark checks to try this file.");

  const contents = [{ title: "Front Matter", page: 1, sections: [{ title: "Contents", page: 10, sections: [] }] }];
  for (const bookmark of book) {
    const chapter = await readBookmark(pdf, bookmark);
    if (chapter.title !== "The Plaguescape") {
      contents.push(chapter);
      continue;
    }
    const regions = chapter.sections;
    contents.push({ ...chapter, sections: [] });
    for (const [index, region] of regions.entries()) {
      const end = regions[index + 1]?.page;
      if (end && region.title !== "The Bultchways") {
        region.sections.push(...await adventureLocations(pdf, region.page, end));
      }
      contents.push(region);
    }
  }

  const index = outline.find(entry => entry.title.startsWith("LHMUU Index"));
  const indexChapter = index && await readBookmark(pdf, index, { optional: true });
  if (indexChapter) {
    const continued = outline.find(entry => entry.title.startsWith("LHMUU Missing Index"));
    const page = continued && await readBookmark(pdf, continued, { optional: true });
    if (page) indexChapter.sections.push({ ...page, title: "Index (continued)" });
    contents.push({ ...indexChapter, title: "Index" });
  }
  const endpapers = outline.find(entry => entry.title.trim() === "Lord Have Mercy Upon Us ENDPAGES.pdf");
  const endChapter = endpapers && await readBookmark(pdf, endpapers, { optional: true });
  if (endChapter) contents.push({ ...endChapter, title: "Endpapers" });
  return contents;
}
