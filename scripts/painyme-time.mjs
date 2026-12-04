export const weeks = ["Chance", "Justice", "Perception", "Oblivion", "Joy", "Frenzy", "Fecundity", "Feast", "Toil", "Rot", "Honour", "Panic", "Hope", "Voracity", "Languor", "The Grimme"].map(name => ({ name }));
export const weekdays = [["Dies Pontifex", "Px"], ["Dies Primus", "Pr"], ["Dies Secundus", "Sec"], ["Dies Tertius", "Ter"], ["Dies Quartius", "Qua"]].map(([name, abbreviation]) => ({ name, abbreviation }));
const seasons = ["Fortune, Spring", "Sleep, Spring", "Ecstasy, Summer", "Life, Summer", "Pestilence, Autumn", "Conquest, Autumn", "Famine, Winter", "Death, Winter"];
export const secondsPerDay = 86400;
export const daysPerWeek = weekdays.length;
const daysPerYear = weeks.length * daysPerWeek;
const epochYear = 541;
const modulo = (value, divisor) => ((value % divisor) + divisor) % divisor;
export function dateToDay({ year, month, day }) {
    return (year - epochYear) * daysPerYear + month * daysPerWeek + day;
}

export function dayToDate(index) {
    const yearDay = modulo(index, daysPerYear);
    return {
        year: epochYear + Math.floor(index / daysPerYear),
        month: Math.floor(yearDay / daysPerWeek),
        day: yearDay % daysPerWeek
    };
}

export function timestampToDate(timestamp) {
    const index = Math.floor(timestamp / secondsPerDay);
    return { ...dayToDate(index), index, seconds: modulo(Math.floor(timestamp), secondsPerDay) };
}

export const defaultOffset = secondsPerDay + 43200;

export function dayLabel(index) {
    const { year, month, day } = dayToDate(index);
    return `${weekdays[day].name}, ${day + 1} ${weeks[month].name} · Assartum ${year}`;
}

// The six named full moons use the dates of the printed calendar events.
const fullMoons = [
    [79, 3, "Mother’s Moon"], [10, 5, "Burning Moon"], [26, 3, "Ossein Moon"],
    [40, 3, "Blighted Moon"], [53, 3, "Dueller’s Moon"], [66, 3, "Famished Moon"]
];

// Two new-moon events are dated explicitly. Between other named moons,
// estimate the turnaround at the midpoint of the intervening nights.
const newMoons = [[46, 1], [72, 4]];

export function moonForDay(index) {
    for (const [start, duration, name] of fullMoons) {
        if (modulo(index - start, daysPerYear) < duration) return { phase: "Full moon", name };
    }
    let sinceFull = Infinity;
    let untilFull = Infinity;
    for (const [start, duration] of fullMoons) {
        sinceFull = Math.min(sinceFull, modulo(index - start - duration + 1, daysPerYear));
        untilFull = Math.min(untilFull, modulo(start - index, daysPerYear));
    }
    for (const [start, duration] of newMoons) {
        const sinceStart = modulo(index - start, daysPerYear);
        if (sinceStart < duration) return { phase: "New moon" };
        if (modulo(start - index, daysPerYear) < untilFull) return { phase: "Waning moon (estimated)" };
        if (sinceStart < sinceFull) return { phase: "Waxing moon (estimated)" };
    }
    if (sinceFull === untilFull || sinceFull === untilFull + 1) return { phase: "New moon (estimated)" };
    return { phase: sinceFull < untilFull ? "Waning moon (estimated)" : "Waxing moon (estimated)" };
}

export function seasonForWeek(month) {
    return seasons[Math.floor(month / 2)];
}
