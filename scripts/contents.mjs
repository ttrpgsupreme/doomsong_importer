const chapters = [
  "Getting Started", "Running a Game", "Guilds & Characters", "Rules", "Heresy",
  "Painyme", "Allies & Adversaries", "Flora", "Miscellaneous"
];

export async function readContents(pdf) {
  const outline = await pdf.getOutline();
  const core = outline?.flatMap(entry => entry.items ?? [])
    .find(entry => entry.title.trim() === "Doomsong Corebook.pdf");
  if (!core || pdf.numPages !== 307 ||
      !chapters.every((title, index) => core.items[index]?.title.trim() === title)) {
    throw new Error("Choose the 307-page Doomsong core rulebook PDF.");
  }

  async function readBookmark(entry) {
    const destination = typeof entry.dest === "string" ? await pdf.getDestination(entry.dest) : entry.dest;
    const target = destination?.[0];
    const page = Number.isInteger(target) ? target + 1 : target ? (await pdf.getPageIndex(target)) + 1 : null;
    if (!page || page > pdf.numPages) throw new Error(`Cannot locate the bookmark for ${entry.title.trim()}.`);
    const sections = [];
    for (const child of entry.items ?? []) {
      if (child.title.trim() && child.title.trim() !== "-") sections.push(await readBookmark(child));
    }
    return { title: entry.title.trim(), page, sections };
  }

  const result = [{ title: "Front Matter", page: 1, sections: [{ title: "Contents", page: 6, sections: [] }] }];
  for (const entry of core.items.slice(0, chapters.length)) result.push(await readBookmark(entry));
  const index = result.at(-1).sections.find(section => section.title === "Index");
  const continuation = outline.find(entry => entry.title.trim() === "Doomsong Missing Index Page.pdf");
  if (index && continuation) {
    index.sections.push({ ...await readBookmark(continuation), title: "Index (continued)" });
  }
  return result;
}
