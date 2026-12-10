export function textRuns(content) {
  const seen = new Set();
  return content.items.flatMap(item => {
    if (!item.str?.trim()) return [];
    const [, , , height, x, y] = item.transform;
    const key = `${Math.round(x * 2)}:${Math.round(y * 2)}:${item.str.trim()}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ text: item.str.trim(), x, y, height, width: item.width, font: item.fontName }];
  });
}

export function joinRuns(runs, wordGap = 1.3) {
  let previous;
  const lines = [];
  for (const run of runs) {
    if (!previous || Math.abs(previous.y - run.y) > 1.5 || run.x < previous.x - 1) {
      lines.push({ text: run.text, x: run.x, y: run.y, height: run.height });
    } else {
      const line = lines.at(-1);
      const space = run.x - previous.x - previous.width > wordGap ? " " : "";
      line.text += space + run.text;
      line.height = Math.max(line.height, run.height);
    }
    previous = run;
  }
  return lines;
}

export function cleanText(value) {
  return value.replace(/\uF0AD/g, " • ").replace(/[\uE000-\uF8FF]/g, "")
    .replace(/\s+/g, " ").replace(/\s+([.,;:!?)])/g, "$1")
    .replace(/\(\s+/g, "(").trim();
}

export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}
