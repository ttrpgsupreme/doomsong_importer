export const localPDFPath = book => `local-${book}`;
const privateKey = book => `${game.world.id}:${game.user.id}${book === "adventure" ? "" : `:${book}`}`;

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

const cached = new Map();

export async function hasPrivateBook(book) {
  if (!game.user.isGM) return false;
  const key = privateKey(book);
  return cached.has(key) || (await privatePDF("readonly", key, (store, id) => store.getKey(id))) === key;
}

export async function savePrivateBook(book, file) {
  if (!game.user.isGM) throw new Error("Only a GM can load this PDF.");
  const key = privateKey(book);
  await privatePDF("readwrite", key, (store, id) => store.put(file, id));
  const previous = cached.get(key);
  if (previous?.url) URL.revokeObjectURL(previous.url);
  cached.set(key, { file });
}

export async function privateBookURL(book) {
  if (!game.user.isGM) throw new Error("This PDF is available to the GM.");
  const key = privateKey(book);
  if (!cached.has(key)) {
    const file = await privatePDF("readonly", key, (store, id) => store.get(id));
    if (!file) throw new Error("Choose this PDF in the importer on this browser before opening its reader.");
    cached.set(key, { file });
  }
  const source = cached.get(key);
  return source.url ??= URL.createObjectURL(source.file);
}
