import { showPageImage } from "./book-sharing.mjs";

export function pdfURL(path) {
  const source = new URL(URL.canParse(path) ? path : foundry.utils.getRoute(path), document.baseURI);
  if (source.origin !== location.origin) throw new Error("The book must be stored on this Foundry server.");
  return source;
}

export function viewerURL(path, page = 1) {
  const route = foundry.utils.getRoute("/scripts/pdfjs/web/viewer.html");
  const source = pdfURL(path);
  return `${route}?file=${encodeURIComponent(source.protocol === "blob:" ? source.href : source.pathname)}#page=${page}&zoom=page-width`;
}

export function readerPage(anchor, path, pageCount = Infinity) {
  const expected = new URL(viewerURL(path), document.baseURI);
  const target = URL.parse(anchor.href, document.baseURI);
  if (target?.origin !== expected.origin || target.pathname !== expected.pathname) return null;
  const file = target.searchParams.get("file");
  if (!file || URL.parse(file, target)?.href !== pdfURL(path).href) return null;
  const page = Number(new URLSearchParams(target.hash.slice(1)).get("page"));
  return Number.isSafeInteger(page) && page >= 1 && page <= pageCount ? page : null;
}

let reader;
let opening;
let readerPath;
const requestedPage = new WeakMap();

function navigate(frame, viewer) {
  const page = requestedPage.get(frame);
  if (!page || !viewer?.pdfLinkService?.pagesCount) return;
  viewer.pdfLinkService.goToPage(page);
  requestedPage.delete(frame);
}

export async function openReader(path, page = 1, { title = "Doomsong", showPlayers } = {}) {
  if (opening) await opening;
  const url = viewerURL(path, page);
  if (reader?.rendered && readerPath !== path) await reader.close();
  if (reader?.rendered) {
    const frame = reader.element.querySelector("iframe");
    if (reader.minimized) await reader.maximize();
    if (frame) {
      requestedPage.set(frame, page);
      navigate(frame, frame.contentWindow?.PDFViewerApplication);
    }
    reader.bringToFront();
    return;
  }

  function currentPage() {
    const frame = dialog.element.querySelector("iframe");
    const viewer = frame?.contentWindow?.PDFViewerApplication;
    return requestedPage.get(frame) || (viewer?.pdfLinkService?.pagesCount ? viewer.page : page);
  }

  const dialog = new foundry.applications.api.DialogV2({
    window: { title, resizable: true, minimizable: true },
    classes: ["doomsong-reader"],
    position: { width: 1000, height: 800 },
    content: '<div class="doomsong-reader-host"></div>',
    buttons: [
      ...(game.user.isGM ? [{ action: "show-page", label: "Show this page only", callback: () => {
        const viewer = dialog.element.querySelector("iframe")?.contentWindow?.PDFViewerApplication;
        return showPageImage(viewer?.pdfDocument, currentPage(), title).catch(error => ui.notifications.error(error.message));
      } }] : []),
      ...(showPlayers ? [{ action: "show-players", label: "Open book for players", callback: () => showPlayers(currentPage()) }] : []),
      { action: "popout", label: "Pop out", callback: () => {
        const popup = window.open(viewerURL(path, currentPage()), "doomsong-pdf-reader", "popup,width=1100,height=850");
        if (popup) popup.focus();
        else ui.notifications.warn("Allow popups for this Foundry server to pop out Doomsong.");
      } },
      { action: "minimize", label: "Minimize", callback: () => dialog.minimize() }
    ],
    form: { closeOnSubmit: false }
  });
  dialog.addEventListener("render", () => {
    const host = dialog.element.querySelector(".doomsong-reader-host");
    if (!host || host.firstChild) return;
    const frame = document.createElement("iframe");
    frame.title = title;
    const configure = event => {
      if (event.detail?.source !== frame.contentWindow) return;
      const options = frame.contentWindow.PDFViewerApplicationOptions;
      options?.set("disableStream", true);
      options?.set("disableAutoFetch", true);
      host.ownerDocument.removeEventListener("webviewerloaded", configure);
    };
    host.ownerDocument.addEventListener("webviewerloaded", configure);
    frame.addEventListener("load", async () => {
      host.ownerDocument.removeEventListener("webviewerloaded", configure);
      const viewer = frame.contentWindow?.PDFViewerApplication;
      if (!viewer) return;
      await viewer.initializedPromise;
      if (viewer.pdfLinkService) viewer.pdfLinkService.externalLinkTarget = 2;
      viewer.eventBus?.on("documentinit", () => navigate(frame, viewer));
      navigate(frame, viewer);
    });
    dialog.addEventListener("close", () => host.ownerDocument.removeEventListener("webviewerloaded", configure), { once: true });
    frame.src = url;
    host.append(frame);
  });
  dialog.addEventListener("close", () => { if (reader === dialog) reader = undefined; });
  reader = dialog;
  readerPath = path;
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
