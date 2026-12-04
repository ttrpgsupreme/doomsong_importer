export async function withPDF(options, read) {
  const route = foundry.utils.getRoute("scripts/pdfjs");
  const pdfjs = await import(`${route}/build/pdf.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${route}/build/pdf.worker.mjs`;
  const task = pdfjs.getDocument({
    ...options,
    isEvalSupported: false,
    cMapUrl: `${route}/web/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${route}/web/standard_fonts/`,
    wasmUrl: `${route}/web/wasm/`,
    iccUrl: `${route}/web/iccs/`
  });
  try {
    return await read(await task.promise, pdfjs);
  } finally {
    await task.destroy();
  }
}
