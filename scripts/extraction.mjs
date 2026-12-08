export function readStrictly(_label, read) {
  return read();
}

export function createExtractionPolicy(skip, messages) {
  if (!skip) return readStrictly;
  return async (label, read) => {
    try {
      return await read();
    } catch (error) {
      console.warn("doomsong_importer", `Skipped ${label}`, error);
      messages.push(`Skipped ${label}. ${error?.message ?? String(error)}`);
      return null;
    }
  };
}
