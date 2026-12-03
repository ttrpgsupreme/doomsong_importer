export function pdfURL(path) {
  const source = new URL(URL.canParse(path) ? path : foundry.utils.getRoute(path), document.baseURI);
  if (source.origin !== location.origin) throw new Error("The book must be stored on this Foundry server.");
  return source;
}

export function viewerURL(path, page = 1) {
  const route = foundry.utils.getRoute("/scripts/pdfjs/web/viewer.html");
  return `${route}?file=${encodeURIComponent(pdfURL(path).pathname)}#page=${page}&zoom=page-width`;
}

let reader;

export async function openReader(path, page) {
  const url = viewerURL(path, page);
  if (reader?.rendered) {
    const frame = reader.element.querySelector("iframe");
    const viewer = frame?.contentWindow?.PDFViewerApplication;
    if (viewer?.pdfDocument && frame.dataset.source === path) viewer.pdfLinkService.goToPage(page);
    else if (frame) {
      frame.dataset.source = path;
      frame.src = url;
    }
    reader.bringToFront();
    return;
  }

  const dialog = new foundry.applications.api.DialogV2({
    window: { title: "Doomsong", resizable: true },
    classes: ["doomsong-reader"],
    position: { width: 1000, height: 800 },
    content: '<div class="doomsong-reader-host"></div>',
    buttons: [{ action: "close", label: "Close", callback: () => dialog.close() }]
  });
  dialog.addEventListener("render", () => {
    const host = dialog.element.querySelector(".doomsong-reader-host");
    if (!host || host.firstChild) return;
    const frame = document.createElement("iframe");
    frame.title = "Doomsong PDF";
    frame.dataset.source = path;
    frame.src = url;
    host.append(frame);
  });
  dialog.addEventListener("close", () => { if (reader === dialog) reader = undefined; });
  reader = dialog;
  try {
    await dialog.render({ force: true });
  } catch (error) {
    if (reader === dialog) reader = undefined;
    throw error;
  }
}
