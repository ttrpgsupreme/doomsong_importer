import { revealResult } from "./play-actions.mjs";
import { latestRecord, resultText, sessionLog } from "./painyme-session-log.mjs";
import {
    dateToDay, dayLabel, daysPerWeek, defaultOffset, moonForDay,
    seasonForWeek, secondsPerDay, timestampToDate, weekdays, weeks
} from "./painyme-time.mjs";

const system = "doomsong_importer";
const enabled = "enablePainymeCalendar";
const offset = "painymeCalendarOffset";
const noteFlag = "painymeDay";
const windowId = "doomsong-importer-painyme-calendar";

function currentDate() {
    return timestampToDate(game.time.worldTime + game.settings.get(system, offset));
}

function legacyDate() {
    const api = globalThis.SimpleCalendar?.api;
    const date = api?.currentDateTime?.();
    if (!date || !Number.isInteger(date.year) || !Number.isInteger(date.day) ||
        date.day < 0 || date.day >= daysPerWeek || !weeks[date.month] ||
        api.getCurrentMonth?.()?.name !== weeks[date.month].name) return null;
    const { hour, minute, seconds } = date;
    if (![hour, minute, seconds].every(Number.isFinite)) return null;
    return dateToDay(date) * secondsPerDay + hour * 3600 + minute * 60 + seconds;
}

async function weatherForWeek(week) {
    const pack = game.packs.get("world.doomsong-painyme-weather") ?? game.packs.get("world.doomsong-core-painyme-weather");
    if (!pack?.testUserPermission(game.user, "OBSERVER")) return;
    const entries = await pack.getIndex({ fields: [`flags.${system}.pdfTable`] });
    const entry = entries.find(row => row.flags?.[system]?.pdfTable === `painyme-weather-${week}`);
    if (entry) return pack.getDocument(entry._id);
}

async function eventTables() {
    const tables = game.tables.filter(table => table.isOwner).map(({ name, uuid }) => ({ name, uuid }));
    const pack = game.packs.get("world.doomsong-lord-have-mercy-tables");
    if (pack?.testUserPermission(game.user, "OBSERVER")) {
        const index = await pack.getIndex({ fields: [`flags.${system}.pdfTable`] });
        for (const entry of index.values()) {
            if (entry.flags?.[system]?.pdfTable?.startsWith("check-")) {
                tables.push({ name: entry.name, uuid: pack.getUuid(entry._id) });
            }
        }
    }
    return tables.sort((a, b) => a.name.localeCompare(b.name));
}

function calendarReading(page) {
    if (!page) return undefined;
    const doc = new DOMParser().parseFromString(page.text.content ?? "", "text/html");
    doc.querySelectorAll(".doomsong-calendar-links").forEach(node => node.remove());
    return doc.body.innerHTML;
}

function activeWeather(day) {
    const change = latestRecord(day, record => record.kind === "Weather" || record.kind === "Weather ended");
    if (!change || change.record.kind === "Weather ended") return null;
    return { text: change.record.text, since: dayLabel(change.day), day: change.day };
}

function calendarWindow() {
    return foundry.applications.instances.get(windowId);
}

function openCalendar() {
    if (!game.settings.get(system, enabled)) return;
    const existing = calendarWindow();
    if (existing) return existing.bringToFront();
    return new PainymeCalendar().render({ force: true });
}

function refreshCalendar() {
    if (calendarWindow()?.rendered) calendarWindow().render();
}

class PainymeCalendar extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: windowId,
        classes: ["painyme-calendar"],
        window: { title: "Calendar of Painyme", icon: "fa-solid fa-calendar-days", resizable: true },
        position: { width: 530, height: "auto" },
        actions: {
            previousWeek() { this.browse(-daysPerWeek); },
            nextWeek() { this.browse(daysPerWeek); },
            today() { this.browse(null); },
            selectDay(_event, target) { this.selectDay(Number(target.dataset.day)); },
            nextDay() { return this.advance(secondsPerDay); },
            setDate() { return this.setDate(); },
            useLegacyDate() { return this.useLegacyDate(); },
            async openWeather(_event, target) {
                const table = await weatherForWeek(Number(target.dataset.week));
                table?.sheet.render({ force: true });
            },
            rollWeather(_event, target) {
                return this.rollToLog("Weather", () => weatherForWeek(Number(target.dataset.week)));
            },
            rollEvent(_event, target) {
                const select = target.closest(".painyme-navigation")?.querySelector("select");
                if (select?.value) return this.rollToLog("Event", () => fromUuid(select.value));
            },
            continueWeather() { return this.changeWeather(false); },
            endWeather() { return this.changeWeather(true); },
            async revealEvent() {
                if (!game.user.isGM || this.revealing || !this.privateEvent) return;
                this.revealing = true;
                try {
                    await revealResult(this.privateEvent);
                    this.privateEvent = null;
                    await this.render();
                } finally { this.revealing = false; }
            },
            createNote() { return this.createNote(); },
            openNote(_event, target) {
                const note = game.journal.get(target.dataset.noteId);
                if (note?.visible) note.sheet.render({ force: true });
            }
        }
    };

    static PARTS = {
        calendar: { template: "modules/doomsong_importer/templates/painyme-calendar.hbs", scrollable: [".painyme-detail"] }
    };

    selectedDay = null;
    changingTime = false;

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const today = currentDate();
        const index = this.selectedDay ?? today.index;
        const date = timestampToDate(index * secondsPerDay);
        const weekStart = index - date.day;
        const season = seasonForWeek(date.month);
        const time = [Math.floor(today.seconds / 3600), Math.floor(today.seconds / 60) % 60]
            .map(value => String(value).padStart(2, "0")).join(":");
        const pack = game.packs.get("world.doomsong-painyme-journals") ?? game.packs.get("world.doomsong-core-journals");
        let bookPage, weeklyPage;
        if (pack?.testUserPermission(game.user, "OBSERVER")) {
            const entries = await pack.getIndex({ fields: [`flags.${system}.calendarDays`, `flags.${system}.calendarWeeks`, `flags.${system}.calendarReference`] });
            const reference = entries.find(row => row.flags?.[system]?.calendarWeeks) ??
                entries.find(row => row.flags?.[system]?.calendarReference);
            if (reference) {
                const journal = await pack.getDocument(reference._id);
                weeklyPage = journal.pages.find(page => page.getFlag(system, "calendarWeek") === date.month);
            }
            const entry = entries.find(row => row.flags?.[system]?.calendarDays);
            if (entry) {
                const journal = await pack.getDocument(entry._id);
                bookPage = journal.pages.find(page => page.getFlag(system, "calendarDay") === date.month * daysPerWeek + date.day);
            }
        }
        return {
            ...context,
            today: dayLabel(today.index),
            time,
            selected: dayLabel(index),
            isToday: index === today.index,
            week: weeks[date.month].name,
            season,
            moon: moonForDay(index),
            days: weekdays.map(({ abbreviation }, day) => ({
                index: weekStart + day, number: day + 1, abbreviation,
                label: dayLabel(weekStart + day), selected: date.day === day, current: weekStart + day === today.index
            })),
            bookText: calendarReading(bookPage),
            weeklyText: calendarReading(weeklyPage),
            weekNumber: date.month,
            activeWeather: game.user.isGM ? activeWeather(index) : null,
            revealable: game.user.isGM && this.privateEvent?.day === index,
            hasWeather: Boolean(await weatherForWeek(date.month)),
            eventTables: game.user.isGM ? await eventTables() : [],
            notes: game.journal.filter(note => note.visible && note.getFlag(system, noteFlag) === index)
                .map(({ id, name }) => ({ id, name })),
            isGM: game.user.isGM,
            canUseLegacyDate: game.user.isGM && legacyDate() !== null
        };
    }

    browse(delta) {
        this.selectedDay = delta === null ? null : (this.selectedDay ?? currentDate().index) + delta;
        return this.render();
    }

    selectDay(index) {
        if (!Number.isSafeInteger(index)) return;
        this.selectedDay = index;
        return this.render();
    }

    async advance(seconds) {
        if (!game.user.isGM || this.changingTime || !Number.isSafeInteger(seconds)) return;
        this.changingTime = true;
        try {
            await game.time.advance(seconds);
            this.selectedDay = null;
            await this.render();
        } catch (error) {
            ui.notifications.error(error.message);
        } finally {
            this.changingTime = false;
        }
    }

    setDate() {
        if (this.selectedDay === null) return;
        return this.advance((this.selectedDay - currentDate().index) * secondsPerDay);
    }

    async useLegacyDate() {
        if (!game.user.isGM || this.changingTime) return;
        const date = legacyDate();
        if (date === null) return;
        this.changingTime = true;
        try {
            await game.settings.set(system, offset, date - game.time.worldTime);
            this.selectedDay = null;
            await this.render();
        } catch (error) {
            ui.notifications.error(error.message);
        } finally {
            this.changingTime = false;
        }
    }

    async rollToLog(kind, resolveTable) {
        if (!game.user.isGM || this.rolling) return;
        const day = this.selectedDay ?? currentDate().index;
        this.rolling = true;
        let drawn;
        try {
            const table = await resolveTable();
            if (table?.documentName !== "RollTable") return;
            drawn = await table.draw({ messageMode: kind === "Event" ? "gm" : "public" });
            if (drawn?.results?.length) {
                const text = drawn.results.map(resultText).join(" · ");
                if (kind === "Event") this.privateEvent = { day, text };
                await sessionLog(day, { kind, table, results: drawn.results, total: drawn.roll?.total,
                    context: kind === "Weather" ? { text } : {} });
                if (this.rendered) await this.render();
            }
        } catch (error) {
            ui.notifications.error(drawn ? `Rolled in chat, but could not save the session log. ${error.message}` : error.message);
        } finally {
            this.rolling = false;
        }
    }

    async changeWeather(end) {
        if (!game.user.isGM || this.rolling) return;
        const day = this.selectedDay ?? currentDate().index;
        const weather = activeWeather(day);
        if (!weather) return;
        this.rolling = true;
        try {
            await sessionLog(day, { kind: end ? "Weather ended" : "Weather continued", label: weather.text });
            await this.render();
        } catch (error) { ui.notifications.error(error.message); }
        finally { this.rolling = false; }
    }

    async createNote() {
        if (!game.user.isGM) return;
        try {
            const note = await sessionLog(this.selectedDay ?? currentDate().index);
            note?.sheet?.render({ force: true });
        } catch (error) {
            ui.notifications.error(error.message);
        }
    }
}

export function setupPainymeCalendar() {
    game.settings.register(system, enabled, {
        name: "Enable the Painyme calendar",
        hint: "Adds a calendar button to the Token tools on the left. Players can browse dates. GMs control the campaign clock.",
        scope: "world", config: true, type: Boolean, default: false, requiresReload: true
    });
    game.settings.register(system, offset, {
        scope: "world", config: false, type: Number, default: defaultOffset, onChange: refreshCalendar
    });
    Hooks.on("getSceneControlButtons", controls => {
        const tools = controls.tokens?.tools;
        if (!tools || !game.settings.get(system, enabled)) return;
        tools.painymeCalendar = {
            name: "painymeCalendar", title: "Calendar of Painyme",
            icon: "fa-solid fa-calendar-days", order: Math.max(0, ...Object.values(tools).map(tool => tool.order ?? 0)) + 1,
            button: true, onChange: openCalendar
        };
    });
    Hooks.on("updateWorldTime", refreshCalendar);
    Hooks.on("createRollTable", refreshCalendar);
    for (const action of ["create", "update", "delete"]) {
        Hooks.on(`${action}JournalEntry`, note => {
            if (note.getFlag(system, noteFlag) !== undefined) refreshCalendar();
        });
    }
}

Hooks.once("init", setupPainymeCalendar);
