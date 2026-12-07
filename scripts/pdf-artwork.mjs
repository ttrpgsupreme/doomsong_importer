async function renderArtwork(pdf, rectangle, reference) {
  const [number, left, top, right, bottom] = rectangle;
  const { width: referenceWidth, height: referenceHeight, size, square = true } = reference;
  const page = await pdf.getPage(number);
  const unscaled = page.getViewport({ scale: 1 });
  const scale = size * (square ? 0.875 : 1) / Math.max(
    (right - left) * unscaled.width / referenceWidth,
    (bottom - top) * unscaled.height / referenceHeight
  );
  const viewport = page.getViewport({ scale });
  const crop = document.createElement("canvas");
  const icon = square ? document.createElement("canvas") : crop;
  try {
    crop.width = Math.ceil((right - left) * viewport.width / referenceWidth);
    crop.height = Math.ceil((bottom - top) * viewport.height / referenceHeight);
    await page.render({
      canvas: crop,
      canvasContext: crop.getContext("2d"),
      viewport,
      transform: [1, 0, 0, 1, -left * viewport.width / referenceWidth, -top * viewport.height / referenceHeight]
    }).promise;
    if (square) {
      icon.width = icon.height = size;
      const context = icon.getContext("2d");
      context.fillStyle = "white";
      context.fillRect(0, 0, size, size);
      context.drawImage(crop, (size - crop.width) / 2, (size - crop.height) / 2);
    }
    return await new Promise((resolve, reject) => icon.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("Could not encode the PDF artwork.")), "image/png"
    ));
  } finally {
    crop.width = crop.height = icon.width = icon.height = 0;
    page.cleanup();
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
