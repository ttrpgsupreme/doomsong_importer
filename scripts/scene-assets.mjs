export function gridlessScene(asset, name) {
  return {
    name,
    thumb: asset.thumb,
    width: asset.width,
    height: asset.height,
    padding: 0,
    shiftX: 0,
    shiftY: 0,
    active: false,
    navigation: false,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    grid: { type: CONST.GRID_TYPES.GRIDLESS, size: 100, distance: 1, units: "" },
    tokenVision: false,
    fog: { mode: CONST.FOG_EXPLORATION_MODES.DISABLED },
    levels: [{ name, elevation: { bottom: 0, top: 1000000 }, background: { src: asset.src, color: "#ffffff" } }]
  };
}

export function encodeWebP(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === "image/webp") resolve(blob);
    else reject(new Error("Could not encode the scene map as WebP."));
  }, "image/webp", 0.94));
}

export async function encodeScene(width, height, render) {
  const canvas = document.createElement("canvas");
  const thumbnail = document.createElement("canvas");
  try {
    canvas.width = width;
    canvas.height = height;
    await render(canvas);
    const thumbnailScale = 480 / Math.max(width, height);
    thumbnail.width = Math.round(width * thumbnailScale);
    thumbnail.height = Math.round(height * thumbnailScale);
    thumbnail.getContext("2d").drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
    const [image, thumb] = await Promise.all([encodeWebP(canvas), encodeWebP(thumbnail)]);
    return { image, thumb, width, height };
  } finally {
    canvas.width = canvas.height = thumbnail.width = thumbnail.height = 0;
  }
}

export async function renderSceneImages(page, viewport, geometry = {}) {
  const { width = Math.round(viewport.width), height = Math.round(viewport.height), x = 0, y = 0 } = geometry;
  try {
    return await encodeScene(width, height, canvas => page.render({
      canvas, canvasContext: canvas.getContext("2d"), viewport, transform: [1, 0, 0, 1, -x, -y]
    }).promise);
  } finally {
    page.cleanup();
  }
}

export async function renderSceneSpread(pdf, start, width, height) {
  return encodeScene(width, height, async canvas => {
    const sheet = document.createElement("canvas");
    try {
      sheet.width = Math.floor(width / 2);
      sheet.height = height;
      for (const offset of [0, 1]) {
        const page = await pdf.getPage(start + offset);
        try {
          const viewport = page.getViewport({ scale: 1 });
          await page.render({ canvas: sheet, canvasContext: sheet.getContext("2d"), viewport,
            transform: [sheet.width / viewport.width, 0, 0, height / viewport.height, 0, 0] }).promise;
          canvas.getContext("2d").drawImage(sheet, offset * sheet.width, 0, offset ? width - sheet.width : sheet.width, height);
        } finally {
          page.cleanup();
        }
      }
    } finally {
      sheet.width = sheet.height = 0;
    }
  });
}

export async function openWebPStore(directory) {
  const picker = foundry.applications.apps.FilePicker;
  try {
    await picker.createDirectory("data", directory);
  } catch {
    // Foundry reports an error when the directory is already present.
  }
  const { files } = await picker.browse("data", directory);
  const saved = new Map(files.map(path => [decodeURIComponent(path.split("/").pop()), path]));

  async function save(name, blob) {
    if (saved.has(name)) return saved.get(name);
    const file = new File([blob], name, { type: "image/webp" });
    const response = await picker.upload("data", directory, file, {}, { notify: false });
    if (!response?.path) throw new Error(`Foundry could not save ${name}.`);
    saved.set(name, response.path);
    return response.path;
  }
  return async (stem, render) => {
    const name = `${stem}.webp`;
    if (saved.has(name)) return saved.get(name);
    const blob = await render();
    return blob ? save(name, blob) : undefined;
  };
}

export async function openSceneAssetStore(directory) {
  const save = await openWebPStore(directory);
  return async (stem, render) => {
    let rendered;
    const assets = () => rendered ??= render();
    return { src: await save(stem, async () => (await assets())?.image),
      thumb: await save(`${stem}-thumb`, async () => (await assets())?.thumb) };
  };
}
