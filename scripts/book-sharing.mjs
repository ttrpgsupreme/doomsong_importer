import { escapeHTML } from "./pdf-text.mjs";

const SETTING = "shownBookPage";

export function registerBookSharing(moduleId, openBook) {
  game.settings.register(moduleId, SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: (request, _options, userId) => {
      if (!game.ready || game.user.isGM || !game.users.get(userId)?.isGM || !Array.isArray(request?.recipients) ||
          !request.recipients.includes(game.user.id) || request.book !== "core" || !Number.isSafeInteger(request.page)) return;
      openBook(request.book, request.page).catch(error => ui.notifications.error(error.message));
    }
  });
}

async function chooseRecipients(title) {
  if (!game.user.isGM) return;
  const players = game.users.filter(user => user.active && !user.isGM);
  if (!players.length) {
    ui.notifications.warn("No players are connected.");
    return;
  }

  const content = document.createElement("div");
  content.innerHTML = `<label for="doomsong-page-recipient">Recipients</label>
    <select id="doomsong-page-recipient" name="recipient">
      <option value="" selected disabled>Choose a player or everyone</option>
      <option value="all">All connected players</option>
      ${players.map(player => `<option value="${escapeHTML(player.id)}">${escapeHTML(player.name)}</option>`).join("")}
    </select>`;
  try {
    const recipient = await foundry.applications.api.DialogV2.prompt({
      window: { title },
      content,
      ok: {
        label: "Show",
        callback: (_event, _button, dialog) => dialog.element.querySelector('[name="recipient"]').value
      }
    });
    if (!recipient) return;
    const recipients = game.users.filter(user => user.active && !user.isGM &&
      (recipient === "all" || user.id === recipient)).map(user => user.id);
    if (!recipients.length) {
      ui.notifications.warn("The selected players are no longer connected.");
      return;
    }
    return recipients;
  } catch (error) {
    ui.notifications.error(error.message);
  }
}

export async function showBookPage(moduleId, book, page) {
  if (book !== "core") return;
  const recipients = await chooseRecipients("Open entire core book for players");
  if (!recipients?.length) return;
  await game.settings.set(moduleId, SETTING, { book, page, recipients, nonce: foundry.utils.randomID() });
}

export async function showPageImage(pdf, number, title) {
  if (!pdf) return ui.notifications.warn("Wait for the PDF to finish opening.");
  const users = await chooseRecipients("Show only this page");
  if (!users?.length) return;
  const page = await pdf.getPage(number);
  const canvas = document.createElement("canvas");
  try {
    const base = page.getViewport({ scale: 1 });
    for (const size of [1800, 1400, 1000]) {
      const viewport = page.getViewport({ scale: size / Math.max(base.width, base.height) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const src = canvas.toDataURL("image/webp", 0.82);
      if (src.length > 750000) continue;
      const image = new foundry.applications.apps.ImagePopout({ src, window: { title: `${title} · PDF page ${number}` } });
      image.shareImage({ users });
      return;
    }
    throw new Error("This page image is too large to share.");
  } finally { canvas.width = canvas.height = 0; }
}
