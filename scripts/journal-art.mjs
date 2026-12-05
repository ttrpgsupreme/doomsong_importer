import { escapeHTML } from "./pdf-text.mjs";
import { ADVENTURE_MAPS, SUPPLEMENTAL_MAPS } from "./adventure-map-layout.mjs";
import { BESTIARY_CROPS } from "./bestiary-art.mjs";

const COMPOSITE_ADVENTURE_ART = {
  // Measured on the same 213 × 300 reference used for adventure maps.
  233: [12, 5, 202, 109],
  269: [2, 73, 111, 212],
  281: [12, 218, 116, 298]
};

function knownCrops(book, number) {
  if (book === "adventure") {
    const crop = ADVENTURE_MAPS[number] ?? SUPPLEMENTAL_MAPS[number]?.[2] ?? COMPOSITE_ADVENTURE_ART[number];
    return crop ? [crop] : [];
  }
  // Painyme’s weekly sign ornaments are vector art in the upper left margin.
  if (book === "calendar" && number >= 6 && number <= 36 && number % 2 === 0) return [[2, 12, 29, 85]];
  if (book !== "core") return [];
  return Object.values(BESTIARY_CROPS).filter(crop => crop[0] === number &&
    (crop[3] - crop[1]) * (crop[4] - crop[2]) >= 2200).map(crop => crop.slice(1));
}

export async function majorJournalImages(page, { OPS, Util }) {
  const { fnArray, argsArray } = await page.getOperatorList();
  const [left, bottom, right, top] = page.view;
  const pageWidth = right - left;
  const pageHeight = top - bottom;
  const result = [];
  const stack = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  for (const [index, operation] of fnArray.entries()) {
    const args = argsArray[index];
    if (operation === OPS.save || operation === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (operation === OPS.paintFormXObjectBegin && args?.[0]) matrix = Util.transform(matrix, args[0]);
    } else if (operation === OPS.restore || operation === OPS.paintFormXObjectEnd) {
      matrix = stack.pop() ?? matrix;
    } else if (operation === OPS.transform) {
      matrix = Util.transform(matrix, args);
    } else if (operation === OPS.paintImageXObject || operation === OPS.paintInlineImageXObject) {
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
      for (const point of corners) Util.applyTransform(point, matrix);
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(...xs) - x;
      const h = Math.max(...ys) - y;
      const width = w / pageWidth;
      const height = h / pageHeight;
      if (width < 0.24 || height < 0.105 || height > 0.84 || width * height < 0.039 ||
          width * height > 0.65 || x < left - 1 || y < bottom - 1 || x + w > right + 1 || y + h > top + 1) continue;
      const id = operation === OPS.paintImageXObject ? args[0] : null;
      const cache = id?.startsWith("g_") ? page.commonObjs : page.objs;
      if (!result.some(item => id && item.id === id)) {
        result.push({ id, cache, inline: id ? null : args[0], x, y, top: y + h, width, height });
      }
    }
  }
  // InDesign sometimes paints overlapping components of one illustration.
  const largeFirst = result.sort((a, b) => b.width * b.height - a.width * a.height);
  return largeFirst.filter((image, index) => !largeFirst.slice(0, index).some(other => {
    const area = Math.max(0, Math.min(image.x + image.width * pageWidth, other.x + other.width * pageWidth) -
      Math.max(image.x, other.x)) * Math.max(0, Math.min(image.top, other.top) - Math.max(image.y, other.y));
    return area > image.width * image.height * pageWidth * pageHeight * 0.65;
  })).sort((a, b) => b.top - a.top || a.x - b.x);
}

async function loadImage({ cache, id, inline }) {
  if (!id) return inline;
  return cache.has(id) ? cache.get(id) : new Promise(resolve => cache.get(id, resolve));
}

function pixelsForImage(image, ImageKind) {
  const { width, height, kind, data } = image;
  if (kind === ImageKind.RGBA_32BPP) return new Uint8ClampedArray(data);
  const rgba = new Uint8ClampedArray(width * height * 4);
  if (kind === ImageKind.RGB_24BPP) {
    for (let pixel = 0; pixel < width * height; pixel++) {
      const target = pixel * 4;
      const source = pixel * 3;
      rgba[target] = data[source];
      rgba[target + 1] = data[source + 1];
      rgba[target + 2] = data[source + 2];
      rgba[target + 3] = 255;
    }
    return rgba;
  }
  if (kind !== ImageKind.GRAYSCALE_1BPP) return null;
  const stride = Math.ceil(width / 8);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = data[y * stride + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0;
      const pixel = (y * width + x) * 4;
      rgba[pixel] = rgba[pixel + 1] = rgba[pixel + 2] = value;
      rgba[pixel + 3] = 255;
    }
  }
  return rgba;
}

function encodeIllustration(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === "image/webp") resolve(blob);
    else reject(new Error("Could not encode a journal illustration."));
  }, "image/webp", 0.92));
}

async function renderIllustration(source, ImageKind) {
  const { width, height, bitmap } = source;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1400 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  let original;
  try {
    const context = canvas.getContext("2d");
    if (bitmap) context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    else {
      const rgba = pixelsForImage(source, ImageKind);
      if (!rgba) return null;
      original = document.createElement("canvas");
      original.width = width;
      original.height = height;
      original.getContext("2d").putImageData(new ImageData(rgba, width, height), 0, 0);
      context.drawImage(original, 0, 0, canvas.width, canvas.height);
    }
    return await encodeIllustration(canvas);
  } finally {
    canvas.width = canvas.height = 0;
    if (original) original.width = original.height = 0;
  }
}

async function renderCrop(page, [left, top, right, bottom]) {
  const reference = page.getViewport({ scale: 300 / page.getViewport({ scale: 1 }).height });
  const factor = 1250 / Math.max(right - left, bottom - top);
  const viewport = page.getViewport({ scale: reference.scale * factor });
  const canvas = document.createElement("canvas");
  try {
    canvas.width = Math.round((right - left) * factor);
    canvas.height = Math.round((bottom - top) * factor);
    await page.render({
      canvas, canvasContext: canvas.getContext("2d"), viewport,
      transform: [1, 0, 0, 1, -left * factor, -top * factor]
    }).promise;
    return await encodeIllustration(canvas);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function saveJournalIllustrations(pdf, number, pdfjs, save, book) {
  const page = await pdf.getPage(number);
  const paths = [];
  try {
    const candidates = await majorJournalImages(page, pdfjs);
    for (const [index, candidate] of candidates.entries()) {
      const image = await loadImage(candidate);
      if (!image || Math.max(image.width, image.height) < 160 || Math.min(image.width, image.height) < 70 ||
          (!image.bitmap && !image.data)) continue;
      const path = await save(`illustration-${number}-${index + 1}`, () => renderIllustration(image, pdfjs.ImageKind));
      if (path) paths.push(path);
    }
    if (!paths.length) {
      for (const [index, crop] of knownCrops(book, number).entries()) {
        const path = await save(`crop-${number}-${index + 1}`, () => renderCrop(page, crop));
        if (path) paths.push(path);
      }
    }
  } finally {
    page.cleanup();
  }
  return paths;
}

export function insertJournalIllustrations(html, illustrations, sourceHeading = escapeHTML) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const present = new Set([...doc.querySelectorAll("img[src]")].map(img => img.getAttribute("src")));
  const headings = new Map([...doc.querySelectorAll("h3")].map(heading => [heading.textContent.trim(), heading]));
  let added = 0;
  for (const [label, paths] of illustrations) {
    const missing = paths.filter(path => !present.has(path));
    if (!missing.length) continue;
    const markup = missing.map(path => `<figure class="doomsong-journal-art"><img src="${escapeHTML(path)}" alt="Book illustration · ${escapeHTML(label)}" loading="lazy" decoding="async"><figcaption>Illustration · ${escapeHTML(label)}</figcaption></figure>`).join("");
    const heading = headings.get(label);
    if (heading) heading.insertAdjacentHTML("afterend", markup);
    else doc.body.insertAdjacentHTML("beforeend", `<h3>${sourceHeading(label)}</h3>${markup}`);
    for (const path of missing) present.add(path);
    added += missing.length;
  }
  return { content: added ? doc.body.innerHTML : html, added };
}
