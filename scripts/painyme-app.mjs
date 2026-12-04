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
        const pack = game.packs.get("world.doomsong-core-journals");
        let bookPage;
        if (pack?.testUserPermission(game.user, "OBSERVER")) {
            const entries = await pack.getIndex({ fields: [`flags.${system}.calendarDays`] });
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
            bookText: bookPage?.text.content,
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

    async createNote() {
        if (!game.user.isGM) return;
        const day = this.selectedDay ?? currentDate().index;
        try {
            const note = await foundry.documents.JournalEntry.create({
                name: dayLabel(day),
                ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
                pages: [{ name: "Notes", type: "text" }],
                flags: { [system]: { [noteFlag]: day } }
            });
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
    for (const action of ["create", "update", "delete"]) {
        Hooks.on(`${action}JournalEntry`, note => {
            if (note.getFlag(system, noteFlag) !== undefined) refreshCalendar();
        });
    }
}

Hooks.once("init", setupPainymeCalendar);
