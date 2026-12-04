const COPY = "doomsong-journal-copy";
const TITLE_WORD = "[\\p{Lu}][\\p{L}\\p{N}’'–-]*";
const LEADING_LABEL = new RegExp(
  `^${TITLE_WORD}(?: (?:${TITLE_WORD}|of|the|and|a|an|to|for|in|on|by|with|or)){0,5}[.:](?=\\s+\\S)`,
  "u"
);
const MECHANIC_LABEL = /^(?:Level|Rank|Stage|Act) \d{1,2}[.:](?=\s+\S)/i;
const NPC_LABELS = /(?:^|(?<=[.!?])\s+)(?:Wants|Hates|Likes|Dislikes):(?=\s+\S)/gi;

function rollCell(node) {
  if (node?.tagName !== "P" || node.children.length || node.attributes.length) return null;
  const match = node.textContent.trim().match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2] ?? match[1]);
  return start >= 1 && end >= start && end <= 20 ? { start, end } : null;
}

function nextContentSibling(node) {
  let next = node.nextSibling;
  while (next?.nodeType === 3 && !next.textContent.trim()) next = next.nextSibling;
  return next;
}

function formatRollTables(root) {
  const nodes = [...root.children];
  for (let index = 0; index < nodes.length; index++) {
    if (rollCell(nodes[index])?.start !== 1) continue;
    const rows = [];
    let nextRoll = 1;
    for (let cursor = index; cursor + 1 < nodes.length; cursor += 2) {
      const marker = nodes[cursor];
      const description = nodes[cursor + 1];
      const range = rollCell(marker);
      if (range?.start !== nextRoll || description.tagName !== "P" || rollCell(description) ||
          !/\p{L}/u.test(description.textContent) || nextContentSibling(marker) !== description ||
          (rows.length && nextContentSibling(rows.at(-1).description) !== marker)) break;
      rows.push({ marker, description });
      nextRoll = range.end + 1;
    }
    if (rows.length < 3) continue;

    const table = root.ownerDocument.createElement("table");
    table.className = "doomsong-roll-table";
    const body = table.createTBody();
    nodes[index].before(table);
    for (const { marker, description } of rows) {
      const row = body.insertRow();
      const roll = root.ownerDocument.createElement("th");
      roll.scope = "row";
      roll.append(marker);
      row.append(roll);
      row.insertCell().append(description);
      emphasizeParagraph(description, true);
    }
    index += rows.length * 2 - 1;
  }
}

function wrapTextMatches(node, matches) {
  if (!matches.length) return;
  const document = node.ownerDocument;
  const content = document.createDocumentFragment();
  const text = node.data;
  let start = 0;
  for (const { index, value } of matches) {
    content.append(text.slice(start, index));
    const strong = document.createElement("strong");
    strong.textContent = value;
    content.append(strong);
    start = index + value.length;
  }
  content.append(text.slice(start));
  node.replaceWith(content);
}

function leadText(paragraph) {
  return paragraph.firstChild?.nodeType === 3 ? paragraph.firstChild : null;
}

function emphasizeParagraph(paragraph, allowLabel = false) {
  const start = leadText(paragraph);
  for (const node of [...paragraph.childNodes]) {
    if (node.nodeType !== 3) continue;
    const matches = [];
    if (node === start) {
      const prefix = node.data.match(MECHANIC_LABEL) ?? (allowLabel ? node.data.match(LEADING_LABEL) : null);
      if (prefix) matches.push({ index: 0, value: prefix[0] });
    }
    for (const match of node.data.matchAll(NPC_LABELS)) {
      const value = match[0].trim();
      const index = match.index + match[0].indexOf(value);
      const previous = matches.at(-1);
      if (!previous || index >= previous.index + previous.value.length) matches.push({ index, value });
    }
    wrapTextMatches(node, matches);
  }
}

export function formatJournalHTML(content, { grid } = {}) {
  if (!content?.trim()) return content;
  const template = document.createElement("template");
  template.innerHTML = content;
  const { firstElementChild } = template.content;
  const wrapped = firstElementChild?.classList.contains(COPY) && template.content.children.length === 1 &&
    [...template.content.childNodes].every(node => node === firstElementChild || node.nodeType === 3 && !node.textContent.trim());
  const root = wrapped ? firstElementChild : document.createElement("div");
  if (!wrapped) {
    root.className = COPY;
    root.append(template.content);
    template.content.append(root);
  }

  formatRollTables(root);
  const paragraphs = [];
  function emphasizeBlock() {
    const allowLabels = paragraphs.length >= 3;
    for (const paragraph of paragraphs) emphasizeParagraph(paragraph, allowLabels);
    paragraphs.length = 0;
  }
  for (const node of root.children) {
    const paragraph = node.tagName === "P";
    if (paragraph && grid && node.textContent.trim().toUpperCase() === grid.toUpperCase()) {
      node.classList.add("doomsong-grid-reference");
    }
    const source = node.tagName === "H3" ? node.querySelector("a[href]") : null;
    if (source && /^(?:PDF )?Page \d+$/i.test(source.textContent.trim())) {
      node.classList.add("doomsong-source-page");
    }
    if (paragraph && LEADING_LABEL.test(leadText(node)?.data ?? "")) paragraphs.push(node);
    else {
      emphasizeBlock();
      if (paragraph) emphasizeParagraph(node);
    }
  }
  emphasizeBlock();
  return template.innerHTML;
}

export async function formatJournalPacks(packs, moduleId, progress) {
  let pages = 0;
  let journals = 0;
  const locked = [];
  for (const pack of packs) {
    if (pack.locked) {
      locked.push(pack.title);
      continue;
    }
    const index = await pack.getIndex();
    for (const entry of index.values()) {
      progress(`Formatting ${pack.title} · ${entry.name}`);
      const journal = await pack.getDocument(entry._id);
      const updates = [];
      for (const page of journal?.pages ?? []) {
        if (page.type !== "text" || page.text.format !== CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML) continue;
        if (page.getFlag(moduleId, "bookReferences")) continue;
        const grid = page.getFlag(moduleId, "plaguescapeLocation")?.grid;
        const content = formatJournalHTML(page.text.content, { grid });
        if (content !== page.text.content) updates.push({ _id: page.id, "text.content": content });
      }
      if (!updates.length) continue;
      await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
      pages += updates.length;
      journals++;
    }
  }
  return { pages, journals, locked };
}
