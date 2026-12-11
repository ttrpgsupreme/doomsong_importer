import { positionedLines } from "./book-tables.mjs";
import { cleanText, textRuns } from "./pdf-text.mjs";

function signature(image) {
  if (!image?.data || image.kind !== 3 || image.width < 20 || image.width > 100 ||
      Math.abs(image.width - image.height) > 2) return "";
  const { data, width, height } = image;
  return Array.from({ length: 196 }, (_, index) => {
    const x = Math.floor((index % 14) * width / 14);
    const y = Math.floor(Math.floor(index / 14) * height / 14);
    const pixel = (y * width + x) * 4;
    return data[pixel + 3] < 128 ? "." : data[pixel] < 128 ? "#" : "+";
  }).join("");
}

async function smallImages(page, { OPS, Util }) {
  const { fnArray, argsArray } = await page.getOperatorList();
  const result = [];
  const stack = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  for (const [index, operator] of fnArray.entries()) {
    const args = argsArray[index];
    if (operator === OPS.save || operator === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (operator === OPS.paintFormXObjectBegin && args?.[0]) matrix = Util.transform(matrix, args[0]);
    } else if (operator === OPS.restore || operator === OPS.paintFormXObjectEnd) {
      matrix = stack.pop() ?? matrix;
    } else if (operator === OPS.transform) {
      matrix = Util.transform(matrix, args);
    } else if (operator === OPS.paintImageXObject) {
      const width = Math.hypot(matrix[0], matrix[1]);
      const height = Math.hypot(matrix[2], matrix[3]);
      if (width < 9 || width > 17 || Math.abs(width - height) > 2) continue;
      const id = args[0];
      const cache = id.startsWith("g_") ? page.commonObjs : page.objs;
      const image = cache.has(id) ? cache.get(id) : await new Promise(resolve => cache.get(id, resolve));
      const pixels = signature(image);
      if (pixels) result.push({ x: matrix[4], y: matrix[5], width, height, pixels });
    }
  }
  return result;
}

export async function openAdventureActionReader(pdf, pdfjs, samplePage = 233) {
  if (!pdfjs) return async () => [];
  const sample = await pdf.getPage(samplePage);
  let references;
  let labelFont;
  try {
    references = (await smallImages(sample, pdfjs)).sort((a, b) => b.y - a.y);
    labelFont = textRuns(await sample.getTextContent()).find(run =>
      run.x > 83 && run.x < 86 && run.y > 225 && run.y < 228)?.font;
    if (references.length !== 6 || new Set(references.map(icon => icon.pixels)).size !== 6) {
      throw new Error("Could not verify the six Act symbols in the adventure PDF.");
    }
  } finally {
    sample.cleanup();
  }
  return async number => {
    const page = await pdf.getPage(number);
    try {
      return (await smallImages(page, pdfjs)).flatMap(icon => {
        const matches = references.map((reference, index) => ({
          act: index + 1,
          difference: [...reference.pixels].filter((pixel, position) => pixel !== icon.pixels[position]).length
        })).sort((a, b) => a.difference - b.difference);
        return matches[0].difference <= 5 && matches[1].difference - matches[0].difference >= 3
          ? [{ ...icon, act: matches[0].act, center: icon.y + icon.height / 2, labelFont }] : [];
      });
    } finally {
      page.cleanup();
    }
  };
}

function actionRows(runs, icons, left, right, top, bottom, variant) {
  const lines = positionedLines(runs.filter(run => run.x >= left && run.x < right &&
    run.y < top && run.y > bottom && run.height >= 4.5 && run.height < 7.65));
  const groups = [];
  for (const line of lines) {
    const lead = runs.find(run => (run.emphasis || run.font === icons[0].labelFont) && run.x >= left && run.x < left + 11 &&
      Math.abs(line.y - run.y) < 1.7 && line.text.startsWith(run.text));
    if (lead && /^[^.]{2,65}\./.test(line.text)) groups.push({ y: line.y, bottom: line.y, text: line.text });
    else if (groups.length && groups.at(-1).bottom - line.y < 12) {
      groups.at(-1).bottom = line.y;
      groups.at(-1).text += ` ${line.text}`;
    }
  }
  const actions = groups.flatMap(group => {
    const midpoint = (group.y + group.bottom) / 2 + 3;
    const candidates = icons.map(icon => ({ icon, difference: Math.abs(icon.center - midpoint) }))
      .sort((a, b) => a.difference - b.difference);
    const [nearest, next] = candidates;
    const spacing = next ? Math.abs(next.icon.center - nearest.icon.center) : 0;
    const tolerance = variant ? 33.4 : Math.max(23, Math.min(42, spacing / 2));
    const assigned = nearest.difference < tolerance ? nearest.icon : null;
    if (!assigned) return [];
    const split = group.text.indexOf(".");
    if (split < 2 || split > 65) return [];
    const name = cleanText(group.text.slice(0, split)).replace(/^(.{2,})\1$/, "$1");
    const text = cleanText(group.text.slice(split + 1));
    return name && text ? [{ act: assigned.act, name: variant ? `${variant} · ${name}` : name, text }] : [];
  });
  const unique = new Map();
  for (const action of actions) {
    const key = `${action.act}:${action.name}`;
    if (!unique.has(key) || unique.get(key).text.length < action.text.length) unique.set(key, action);
  }
  return [...unique.values()];
}

export function actorActions(runs, icons, page, heading, pair, stats) {
  if (!icons.length) return [];
  if (page === 230 && heading.text === "Father Plague") {
    return [
      ...actionRows(runs, icons, 65, 234, 450, 63, "Totem uncleansed"),
      ...actionRows(runs, icons, 235, 411, 450, 63, "Totem cleansed")
    ];
  }
  const [topStat] = pair;
  const leftBoundary = topStat.x - (topStat.x < 240 ? 199 : heading.x > 245 ? 191 : 385);
  const other = stats.filter(stat => Math.abs(stat.x - topStat.x) < 22 && stat.y < heading.y - 12)
    .sort((a, b) => b.y - a.y)[0];
  const lower = other?.y ?? 49;
  const above = icons.filter(icon => icon.x > leftBoundary && icon.x < topStat.x - 85 &&
    icon.center < heading.y - 22 && icon.center > lower);
  const rails = new Map();
  for (const icon of above) {
    const rail = Math.round(icon.x / 4) * 4;
    if (!rails.has(rail)) rails.set(rail, []);
    rails.get(rail).push(icon);
  }
  const charts = [...rails.values()].flatMap(rail => {
    const sequences = [];
    for (const icon of rail.sort((a, b) => b.y - a.y)) {
      if (!sequences.length || icon.act < sequences.at(-1).at(-1).act) sequences.push([]);
      sequences.at(-1).push(icon);
    }
    return sequences;
  });
  const column = charts.sort((a, b) => b.length - a.length || b[0].center - a[0].center)[0];
  if (!column?.length) return [];
  const left = Math.min(...column.map(icon => icon.x + icon.width));
  const top = Math.max(...column.map(icon => icon.center)) + (column.length === 6 ? 55 : 31);
  const last = Math.min(...column.map(icon => icon.center));
  const next = Math.max(lower, ...above.filter(icon => icon.center < last && Math.abs(icon.x - column[0].x) < 3)
    .map(icon => icon.center + 26));
  const bottom = Math.max(next, last - 30);
  return actionRows(runs, column, left, topStat.x - 5, top, bottom);
}

export function adventureSharedActions(runs, icons, kind) {
  if (kind === "friar") {
    const column = icons.filter(icon => icon.x > 55 && icon.x < 89);
    return column.length ? actionRows(runs, column, 84, 232, 446, 49) : [];
  }
  const lair = kind === "orphanage";
  const own = icons.filter(icon => icon.x > 260 && icon.x < 274);
  if (own.length !== 6) return [];
  return actionRows(runs, own, lair ? 285 : 282, lair ? 407 : 405, lair ? 451 : 329,
    lair ? 85 : 60, lair ? "Orphanage" : undefined);
}
