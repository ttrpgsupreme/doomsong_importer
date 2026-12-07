export const LOCAL_ADVENTURE = "local-adventure";
const adventureKey = () => `${game.world.id}:${game.user.id}`;

async function privatePDF(mode, key, operation) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open("doomsong-importer-private", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pdfs");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("pdfs", mode);
      const request = operation(transaction.objectStore("pdfs"), key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

let cached;

export async function hasPrivateAdventure() {
  if (!game.user.isGM) return false;
  const key = adventureKey();
  return cached?.key === key || (await privatePDF("readonly", key, (store, id) => store.getKey(id))) === key;
}

export async function savePrivateAdventure(file) {
  if (!game.user.isGM) throw new Error("Only the GM can load the adventure PDF.");
  const key = adventureKey();
  await privatePDF("readwrite", key, (store, id) => store.put(file, id));
  if (cached?.url) URL.revokeObjectURL(cached.url);
  cached = { key, file };
}

export async function privateAdventureURL() {
  if (!game.user.isGM) throw new Error("The adventure PDF is available to the GM.");
  const key = adventureKey();
  if (cached?.key !== key) {
    const file = await privatePDF("readonly", key, (store, id) => store.get(id));
    if (!file) throw new Error("Choose the adventure PDF in this browser before importing or opening the reader.");
    if (cached?.url) URL.revokeObjectURL(cached.url);
    cached = { key, file };
  }
  return cached.url ??= URL.createObjectURL(cached.file);
}
