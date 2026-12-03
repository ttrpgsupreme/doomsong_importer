export function pdfURL(path) {
  const source = new URL(URL.canParse(path) ? path : foundry.utils.getRoute(path), document.baseURI);
  if (source.origin !== location.origin) throw new Error("The book must be stored on this Foundry server.");
  return source;
}

export function viewerURL(path, page = 1) {
  const route = foundry.utils.getRoute("/scripts/pdfjs/web/viewer.html");
  return `${route}?file=${encodeURIComponent(pdfURL(path).pathname)}#page=${page}&zoom=page-width`;
}

export function readerPage(anchor, path) {
  const expected = new URL(viewerURL(path), document.baseURI);
  const target = URL.parse(anchor.href, document.baseURI);
  if (target?.origin !== expected.origin || target.pathname !== expected.pathname) return null;
  const file = target.searchParams.get("file");
  if (!file || URL.parse(file, target)?.href !== pdfURL(path).href) return null;
  const page = Number(new URLSearchParams(target.hash.slice(1)).get("page"));
  return Number.isInteger(page) && page >= 1 && page <= 307 ? page : null;
}

let reader;
let opening;

export async function openReader(path, page = 1) {
  if (opening) await opening;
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
    buttons: [
      { action: "popout", label: "Pop out", callback: () => {
        const viewer = dialog.element.querySelector("iframe")?.contentWindow?.PDFViewerApplication;
        const popup = window.open(viewerURL(path, viewer?.page || page), "doomsong-pdf-reader", "popup,width=1100,height=850");
        if (popup) popup.focus();
        else ui.notifications.warn("Allow popups for this Foundry server to pop out Doomsong.");
      } },
      { action: "close", label: "Close", callback: () => dialog.close() }
    ],
    form: { closeOnSubmit: false }
  });
  dialog.addEventListener("render", () => {
    const host = dialog.element.querySelector(".doomsong-reader-host");
    if (!host || host.firstChild) return;
    const frame = document.createElement("iframe");
    frame.title = "Doomsong PDF";
    frame.dataset.source = path;
    frame.addEventListener("load", async () => {
      const viewer = frame.contentWindow?.PDFViewerApplication;
      if (!viewer) return;
      await viewer.initializedPromise;
      if (viewer.pdfLinkService) viewer.pdfLinkService.externalLinkTarget = 2;
    });
    frame.src = url;
    host.append(frame);
  });
  dialog.addEventListener("close", () => { if (reader === dialog) reader = undefined; });
  reader = dialog;
  try {
    opening = dialog.render({ force: true });
    await opening;
  } catch (error) {
    if (reader === dialog) reader = undefined;
    throw error;
  } finally {
    opening = undefined;
  }
}
