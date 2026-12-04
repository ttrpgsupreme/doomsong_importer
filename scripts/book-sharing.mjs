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

export async function showBookPage(moduleId, book, page) {
  if (!game.user.isGM || book !== "core") return;
  const players = game.users.filter(user => user.active && !user.isGM);
  if (!players.length) {
    ui.notifications.warn("No players are connected.");
    return;
  }

  const content = document.createElement("div");
  content.innerHTML = `<label for="doomsong-page-recipient">Show this PDF page to</label>
    <select id="doomsong-page-recipient" name="recipient">
      <option value="" selected disabled>Choose a player or everyone</option>
      <option value="all">All connected players</option>
      ${players.map(player => `<option value="${escapeHTML(player.id)}">${escapeHTML(player.name)}</option>`).join("")}
    </select>`;
  try {
    const recipient = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Show Players" },
      content,
      ok: {
        label: "Show PDF Page",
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
    // World-setting writes are GM-authorized by Foundry. The nonce lets a GM
    // send the same book, page, and recipients again as a distinct update.
    await game.settings.set(moduleId, SETTING, { book, page, recipients, nonce: foundry.utils.randomID() });
    ui.notifications.info(`Sent the PDF page to ${recipients.length} ${recipients.length === 1 ? "player" : "players"}.`);
  } catch (error) {
    ui.notifications.error(error.message);
  }
}
