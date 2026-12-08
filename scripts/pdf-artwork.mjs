async function artworkOperators(page, ops, imageSize) {
  if (!ops) return undefined;
  const isTarget = ([, width, height]) => width === imageSize?.[0] && height === imageSize[1];
  const hasTarget = imageSize && await page.getOperatorList().then(({ fnArray, argsArray }) =>
    fnArray.some((op, index) => op === ops.paintImageXObject && isTarget(argsArray[index])));
  const text = [ops.showText, ops.showSpacedText, ops.nextLineShowText, ops.nextLineSetSpacingShowText];
  return (index, { fnArray, argsArray }) => {
    const op = fnArray[index];
    if (text.includes(op)) return false;
    return !hasTarget || op !== ops.paintImageXObject || isTarget(argsArray[index]);
  };
}

export async function renderPDFCrop(pdf, rectangle, { width, height, ops, transparent = false }, size) {
  const [number, left, top, right, bottom, imageSize, flip] = rectangle;
  const page = await pdf.getPage(number);
  const unscaled = page.getViewport({ scale: 1 });
  const scale = size / Math.max(
    (right - left) * unscaled.width / width,
    (bottom - top) * unscaled.height / height
  );
  const viewport = page.getViewport({ scale });
  const crop = document.createElement("canvas");
  try {
    crop.width = Math.ceil((right - left) * viewport.width / width);
    crop.height = Math.ceil((bottom - top) * viewport.height / height);
    const context = crop.getContext("2d");
    await page.render({
      canvas: crop,
      canvasContext: context,
      viewport,
      background: transparent ? "rgba(0,0,0,0)" : undefined,
      operationsFilter: await artworkOperators(page, ops, imageSize),
      transform: [1, 0, 0, 1, -left * viewport.width / width, -top * viewport.height / height]
    }).promise;
    if (flip) {
      context.save();
      context.globalCompositeOperation = "copy";
      context.translate(crop.width, 0);
      context.scale(-1, 1);
      context.drawImage(crop, 0, 0);
      context.restore();
    }
    return crop;
  } catch (error) {
    crop.width = crop.height = 0;
    throw error;
  } finally {
    page.cleanup();
  }
}

// Remove light PDF paper connected to the crop's edges, leaving enclosed details intact.
export function clearOutsidePaper(canvas) {
  const { width, height } = canvas;
  const context = canvas.getContext("2d");
  const pixels = context.getImageData(0, 0, width, height);
  const { data } = pixels;
  const queue = new Uint32Array(width * height);
  let end = 0;
  function visit(index) {
    const offset = index * 4;
    if (!data[offset + 3] || Math.min(data[offset], data[offset + 1], data[offset + 2]) < 224) return;
    data[offset + 3] = 0;
    queue[end++] = index;
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let start = 0; start < end; start++) {
    const i = queue[start];
    if (i % width) visit(i - 1);
    if (i % width < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i + width < queue.length) visit(i + width);
  }
  context.putImageData(pixels, 0, 0);
}

async function renderArtwork(pdf, rectangle, reference) {
  const { size, square = true, decorate } = reference;
  const crop = await renderPDFCrop(pdf, rectangle, reference, size * (square ? 0.875 : 1));
  const icon = square ? document.createElement("canvas") : crop;
  try {
    if (square) {
      icon.width = icon.height = size;
      const context = icon.getContext("2d");
      if (decorate) decorate(context, crop, size);
      else {
        context.fillStyle = "white";
        context.fillRect(0, 0, size, size);
        context.drawImage(crop, (size - crop.width) / 2, (size - crop.height) / 2);
      }
    }
    return await new Promise((resolve, reject) => icon.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("Could not encode the PDF artwork.")), "image/png"
    ));
  } finally {
    crop.width = crop.height = icon.width = icon.height = 0;
  }
}

export function createPDFArtworkStore(pdf, directory, rectangles, reference) {
  const picker = foundry.applications.apps.FilePicker;
  let inventory;
  return async key => {
    if (!key || !Object.hasOwn(rectangles, key)) return undefined;
    if (!inventory) {
      try { await picker.createDirectory("data", directory); }
      catch { /* Foundry reports an error when the directory already exists. */ }
      const result = await picker.browse("data", directory);
      inventory = new Map(result.files.map(path => [decodeURIComponent(path.split("/").pop()), path]));
    }
    const name = `${key.toLowerCase()}.png`;
    if (inventory.has(name)) return inventory.get(name);
    const blob = await renderArtwork(pdf, rectangles[key], reference);
    const file = new File([blob], name, { type: "image/png" });
    const response = await picker.upload("data", directory, file, {}, { notify: false });
    if (!response?.path) throw new Error(`Foundry could not save the ${key} artwork.`);
    inventory.set(name, response.path);
    return response.path;
  };
}
