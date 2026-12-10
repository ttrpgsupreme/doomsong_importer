import { cleanText } from "./pdf-text.mjs";

export const annualJournalLayout = 2;

const openings = { 5: [3], 25: [], 41: [], 51: [], 65: [2, 4] };
const compact = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function markup(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template;
}

export function insertAnnualArt(html, art) {
  if (!art) return html;
  const template = markup(html);
  const location = template.content.querySelector(".doomsong-source-page, h3");
  if (location) location.insertAdjacentHTML("afterend", art);
  else template.content.querySelector(".doomsong-journal-copy")?.insertAdjacentHTML("afterbegin", art);
  return template.innerHTML;
}

export function retainAnnualEdits(existing, original, revised) {
  const previous = markup(existing);
  const art = previous.content.querySelector("figure > img[src]");
  const figure = art && /\/annual-vol1\/page-\d+\.webp$/.test(art.getAttribute("src")) ? art.closest("figure") : null;
  figure?.remove();
  const before = markup(original);
  const same = html => html.replace(/>\s+</g, "><").trim();
  if (same(previous.innerHTML) !== same(before.innerHTML)) return existing;
  const fresh = markup(revised);
  if (figure) fresh.content.querySelector(".doomsong-source-page")?.after(figure);
  return fresh.innerHTML;
}

async function formatOpening(root, pdf, number, ops, title) {
  if (!Object.hasOwn(openings, number) || !ops) return;
  const page = await pdf.getPage(number);
  try {
    const { fnArray, argsArray } = await page.getOperatorList();
    const lines = [...new Set(fnArray.flatMap((op, index) => op === ops.showText
      ? [cleanText(argsArray[index][0].map(glyph => glyph?.unicode ?? "").join(""))] : []))].filter(Boolean);
    const headings = [...root.children].filter(node => node.tagName === "H4");
    let titleLength = 1;
    if (compact(lines.at(-1) ?? "") !== compact(title)) titleLength = 2;
    if (compact(lines.slice(-titleLength).join(" ")) !== compact(title)) return;
    const quote = lines.slice(0, -titleLength);
    const quoteNodes = quote.map(line => headings.find(node => compact(node.textContent) === compact(line)));
    const titleNodes = lines.slice(-titleLength).map(line => headings.find(node => compact(node.textContent) === compact(line)));
    if (!quote.length || [...quoteNodes, ...titleNodes].some(node => !node)) return;

    const heading = root.ownerDocument.createElement("h4");
    heading.textContent = title;
    const block = root.ownerDocument.createElement("blockquote");
    block.className = "doomsong-annual-epigraph";
    const bounds = [0, ...openings[number], quote.length];
    for (const [index, start] of bounds.slice(0, -1).entries()) {
      const paragraph = root.ownerDocument.createElement("p");
      paragraph.textContent = quote.slice(start, bounds[index + 1]).reduce((text, line) =>
        text ? text + (text.endsWith("-") ? "" : " ") + line : line, "");
      block.append(paragraph);
    }
    quoteNodes[0].before(heading, block);
    for (const node of [...quoteNodes, ...titleNodes]) node.remove();
  } finally {
    page.cleanup();
  }
}

async function formatStats(root, pdf, number, label) {
  if (number < 53 || number > 62) return;
  const page = await pdf.getPage(number);
  let values;
  try {
    const { items } = await page.getTextContent();
    values = items.filter(item => item.transform?.[4] > 397 && item.transform[4] < 419 &&
      item.height >= 14 && /^\+?\d{1,2}$/.test(item.str.trim()))
      .sort((a, b) => b.transform[5] - a.transform[5]).map(item => item.str.trim());
  } finally {
    page.cleanup();
  }
  if (values.length !== 2) return;
  const headings = [...root.querySelectorAll(":scope > h4")];
  const heading = headings.findLast(el => compact(el.textContent.replace(/\s+\+?\d+$/, "")) === compact(label));
  if (!heading || heading.children.length) return;
  const candidates = [heading.previousElementSibling, heading, heading.nextElementSibling,
    heading.nextElementSibling?.nextElementSibling].filter(Boolean);
  const labels = candidates.flatMap(node => {
    const text = node.textContent.trim();
    if (node === heading) return text.match(/\s+(\+?\d{1,2})$/)?.slice(1) ?? [];
    return node.tagName === "P" && !node.children.length && /^(?:\+?\d{1,2}\s*){1,2}$/.test(text)
      ? text.split(/\s+/) : [];
  });
  if (labels.length !== 2 || [...labels].sort().join() !== [...values].sort().join()) return;
  for (const node of candidates) {
    if (node === heading) heading.textContent = heading.textContent.replace(/\s+\+?\d{1,2}$/, "");
    else if (node.tagName === "P" && !node.children.length && /^(?:\+?\d{1,2}\s*){1,2}$/.test(node.textContent.trim())) {
      node.remove();
    }
  }
  const stats = root.ownerDocument.createElement("dl");
  stats.className = "doomsong-annual-stats";
  for (const [index, caption] of ["Toughness", "Footing"].entries()) {
    const entry = root.ownerDocument.createElement("div");
    const term = root.ownerDocument.createElement("dt");
    const value = root.ownerDocument.createElement("dd");
    term.textContent = caption;
    value.textContent = values[index];
    entry.append(term, value);
    stats.append(entry);
  }
  heading.after(stats);
}

export async function formatAnnualJournal(html, { pdf, number, ops, label, reflowText = true }) {
  const template = markup(html);
  const root = template.content.querySelector(".doomsong-journal-copy");
  if (!root) return html;
  root.classList.add("doomsong-annual-journal");
  const source = root.querySelector(":scope > .doomsong-source-page");
  if (source?.tagName === "H3") {
    const byline = root.ownerDocument.createElement("p");
    byline.className = source.className;
    byline.append(...source.childNodes);
    source.replaceWith(byline);
  }
  await formatOpening(root, pdf, number, ops, label);
  await formatStats(root, pdf, number, label);

  if (reflowText) {
    const heading = root.querySelector(":scope > h4");
    const prose = [...root.children].find(node => node.tagName === "P" && !node.classList.contains("doomsong-source-page"));
    if (heading && prose && compact(heading.textContent) === compact(label) &&
      (prose.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING)) prose.before(heading);
  }

  for (const figure of root.querySelectorAll(":scope > figure")) {
    const image = figure.querySelector("img[src]");
    if (!image || !/\/annual-vol1\/page-\d+\.webp$/.test(image.getAttribute("src"))) continue;
    figure.classList.add("doomsong-journal-art");
    if (!image.alt.endsWith(" map")) continue;
    figure.classList.add("doomsong-annual-map");
    if (!figure.querySelector("figcaption")) {
      const caption = root.ownerDocument.createElement("figcaption");
      caption.textContent = image.alt;
      figure.append(caption);
    }
  }
  for (const table of root.querySelectorAll(":scope > table")) {
    const header = table.querySelector("thead th");
    if (header?.textContent.trim() === "Roll") table.classList.add("doomsong-roll-table");
    const potentialLink = table.previousElementSibling;
    if (potentialLink?.tagName === "P" && potentialLink.textContent.trim().startsWith("@UUID[")) {
      potentialLink.classList.add("doomsong-annual-table-link");
    }
  }
  for (const paragraph of root.querySelectorAll(":scope > p")) {
    if (reflowText && !paragraph.textContent.trim() && !paragraph.children.length) {
      paragraph.remove();
      continue;
    }
    for (const node of reflowText ? paragraph.childNodes : []) {
      if (node.nodeType === 3) node.data = node.data.replace(/(?<=[\p{Ll}’])\.(?=\p{Lu}\p{Ll})/gu, ". ");
    }
  }
  return template.innerHTML;
}
