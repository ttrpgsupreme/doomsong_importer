import { readBookRuns, positionedLines } from "./book-tables.mjs";
import { cleanText } from "./pdf-text.mjs";
import { actorActions, adventureSharedActions, openAdventureActionReader } from "./adventure-actions.mjs";

function nameText(text) {
  return cleanText(text).replace(/\b([A-Z]) +(?=[a-z])/g, "$1").replace(/Gif t/g, "Gift")
    .replace(/craf t/g, "craft").replace(/f lu/g, "flu");
}

function relicHeadings(runs, page) {
  if ([329, 337, 338].includes(page)) {
    return runs.filter(r => r.height > 18 && r.height < 22 && r.x < 240)
      .map(r => ({ ...r, name: nameText(r.text) }));
  }
  const headings = runs.filter(r => r.height >= 27 && r.x < 105).map(run => {
    if (run.height < 35) return run;
    const sameLine = runs.find(other => other.height >= 27 && other.height < 35 &&
      other.x > run.x && other.x < 105 && Math.abs(other.y - run.y) < 4);
    return sameLine ? { ...run, y: sameLine.y } : run;
  });
  return positionedLines(headings).map(line => ({
    y: line.y, name: nameText(line.text)
  }));
}

export async function readRelics(pdf) {
  const items = [];
  for (const page of [329, 330, 331, 334, 335, 336, 337, 338]) {
    const runs = await readBookRuns(pdf, page);
    const headings = relicHeadings(runs, page).sort((a, b) => b.y - a.y);
    for (const [index, heading] of headings.entries()) {
      const bottom = headings[index + 1]?.y ?? 50;
      const body = runs.filter(r => r.x >= 55 && r.x < 448 && r.y < heading.y - 9 && r.y > bottom && r.height < 11);
      const notes = cleanText(positionedLines(body).map(line => line.text).join(" "));
      if (!notes || !heading.name) continue;
      items.push({ name: heading.name, page, type: "gear", notes: [notes],
        folder: page === 329 ? "Blessing Stones" : page === 338 ? "Warding Items" : "Profane Relics",
        system: {} });
    }
  }
  return items;
}

function closestStatPair(runs, heading, right) {
  const numbers = runs.filter(r => r.x > heading.x + 40 && r.x < right && r.height >= 13.8 && r.height < 16 &&
    /^\d+$/.test(r.text) && r.y >= heading.y - 7 && r.y <= heading.y + 39);
  const pairs = numbers.flatMap(top => numbers.filter(bottom => Math.abs(top.x - bottom.x) < 8 &&
    top.y - bottom.y >= 14 && top.y - bottom.y <= 25).map(bottom => [top, bottom]));
  return pairs.sort((a, b) => Math.abs(a[1].y - heading.y - 4) - Math.abs(b[1].y - heading.y - 4))[0];
}

function actorHeader(runs, heading, pair, headings) {
  const right = pair[1].x + 5;
  const left = Math.max(52, right - (heading.x < 245 && pair[1].x > 350 ? 365 : 170));
  const lower = Math.max(48, ...headings.filter(other =>
    other.x > left && other.x < right && other.y < heading.y - 10).map(other => other.y));
  const header = runs.filter(r => r.x >= left && r.x < right && r.y < heading.y - 5 && r.y > lower + 5);
  const passive = header.filter(r => r.height > 7.6 && r.height < 8.8 && r.y < heading.y - 19 &&
    !r.text.includes("\uF0AD") && r.y > heading.y - 235);
  const sections = [];
  for (const line of positionedLines(passive)) {
    const current = sections.at(-1);
    if (current && current.y - line.y < 16) {
      current.y = line.y;
      current.text += ` ${line.text}`;
    } else sections.push({ ...line });
  }
  const abilities = sections.flatMap(({ text }) => {
    const match = text.match(/^([^.!?]{2,35})\.\s+(.+)$/);
    return match ? [{ name: nameText(match[1]), text: cleanText(match[2]) }] : [];
  });
  const traitLines = positionedLines(header.filter(r => r.y > heading.y - 28 &&
    (r.height < 6.8 || r.text.includes("\uF0AD"))));
  const traits = traitLines.flatMap(line => cleanText(line.text).split("•")).map(text => text.trim())
    .filter(Boolean).map(text => ({ text, level: 0, notes: "" }));
  return { traits, abilities };
}

export async function readAdventureActors(pdf, pdfjs) {
  const actors = [];
  const readIcons = await openAdventureActionReader(pdf, pdfjs);
  let misenmeist = [];
  for (let page = 229; page <= 327; page++) {
    const runs = await readBookRuns(pdf, page);
    const icons = await readIcons(page);
    if (page === 294) misenmeist = adventureSharedActions(runs, icons, "misenmeist");
    const used = new Set();
    const titles = runs.filter(r => r.x < 460 && r.height > 19 && r.height < 21);
    const headings = [[0, 244], [244, 468]].flatMap(([left, right]) =>
      positionedLines(titles.filter(r => r.x >= left && r.x < right)).map(line => ({
        ...line, x: titles.find(r => r.x >= left && r.x < right && Math.abs(r.y - line.y) < 1 &&
          line.text.startsWith(r.text))?.x
      }))).filter(heading => heading.x !== undefined);
    const candidates = [];
    for (const heading of headings) {
      const peer = headings.some(other => other.x >= 244 && Math.abs(other.y - heading.y) < 5);
      const pair = closestStatPair(runs, heading, heading.x < 244 && peer ? 244 : 468);
      if (pair) candidates.push({ heading, pair, score: Math.abs(pair[1].y - heading.y - 3) +
        Math.abs(pair[1].x - heading.x - 120) / 14 });
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const { heading, pair } of candidates) {
      if (used.has(pair[0])) continue;
      used.add(pair[0]);
      const header = actorHeader(runs, heading, pair, headings);
      const folder = page <= 263 ? "Important Characters" : "Denizens";
      const stats = runs.filter(run => run.height >= 13.8 && run.height < 16 && /^\d+$/.test(run.text));
      const moves = actorActions(runs, icons, page, heading, pair, stats);
      if (page === 295) moves.unshift(...misenmeist);
      if (page === 281 && heading.text === "Granny Redwork") {
        moves.push(...adventureSharedActions(runs, icons, "orphanage"));
      }
      const name = nameText(heading.text);
      const inherited = header.abilities.flatMap(({ text }) => {
        const match = text.match(/\buses? (?:the )?([a-z][a-z -]{1,32}) action block\b/i);
        return match ? [match[1].trim()] : [];
      })[0]?.replace(/^friar$/i, "Friars");
      actors.push({ name, page, folder, ...header, moves,
        inherits: inherited ?? (page === 255 && name === "Dr Jonas Hinde" ? "Militia" : undefined),
        relatedPage: page === 295 ? 294 : undefined,
        stats: pair.map(r => Number(r.text)), note: "See the linked stat block for the action chart." });
    }
  }
  return actors;
}

export async function readAdventureQuest(pdf) {
  const stages = new Map();
  for (const number of [22, 23]) {
    const runs = await readBookRuns(pdf, number);
    const titles = runs.filter(run => /^i{1,3}\.[a-z]\s*~/i.test(run.text));
    for (const title of titles) {
      const match = title.text.match(/^(i{1,3})\.([a-z])\s*~\s*(.+)/i);
      if (!match) continue;
      const [, group, step, name] = match;
      const left = title.x < 200 ? 53 : 243;
      const right = title.x < 200 ? 236 : 443;
      const next = Math.max(53, ...titles.filter(other => other.x >= left && other.x < right &&
        other.y < title.y - 3).map(other => other.y));
      const lines = positionedLines(runs.filter(run => run.x >= left && run.x < right && run.y > next + 2 &&
        run.y < title.y - 3 && run.height < 10.3));
      const description = [];
      for (const line of lines) {
        if (description.length && description.at(-1).y - line.y > 18) break;
        description.push(line);
      }
      const text = cleanText(description.map(line => line.text).join(" "));
      const key = group.toUpperCase();
      if (!stages.has(key)) stages.set(key, []);
      stages.get(key).push({ step: step.toUpperCase(), name, text, number });
    }
  }
  return stages;
}
