import { createEffect, createRoot, createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { apiJson } from "./api";
import { user } from "./auth";
import { addDays, key, parse } from "./calendarDates";
import { notify } from "./toast";

export type CalendarRepeat = "none" | "daily" | "weekly" | "monthly";
export type CalendarViewMode = "month" | "week" | "day" | "agenda";

export interface CalGroup {
       id: string;
       name: string;
       color: string;
       on: boolean;
}

export interface CalEvent {
       id: string;
       title: string;
       date: string;
       endDate: string;
       allDay: boolean;
       start: string;
       end: string;
       group: string;
       repeat: CalendarRepeat;
}

interface CalendarPayload {
       groups: CalGroup[];
       events: CalEvent[];
}

export const [events, setEvents] = createStore<CalEvent[]>([]);
export const [groups, setGroups] = createStore<CalGroup[]>([]);
export const [view, setView] = createSignal<CalendarViewMode>("month");
export const [weekStart, setWeekStart] = createSignal<0 | 1>(1);
export const [dayStart, setDayStart] = createSignal<number>(7);
export const [cursor, setCursor] = createSignal(new Date());
export const [editing, setEditing] = createSignal<Partial<CalEvent> | null>(null);
export const [editingGroup, setEditingGroup] = createSignal<Partial<CalGroup> | null>(null);
export const [settingsOpen, setSettingsOpen] = createSignal(false);
export const [calendarReady, setCalendarReady] = createSignal(false);
export const [calendarSaving, setCalendarSaving] = createSignal(false);
export const [calendarError, setCalendarError] = createSignal<string | null>(null);

let currentUserId: string | null = null;
let suppressSave = true;
let loadGeneration = 0;
let saveTimer = 0;
let saveInFlight = false;
let saveQueued = false;

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const preferenceKey = (name: string) =>
       currentUserId ? `mivo:calendar.${currentUserId}.${name}` : null;

function readPreference<T>(name: string, fallback: T): T {
       const key = preferenceKey(name);
       if (!key) return fallback;
       try {
              const value = localStorage.getItem(key);
              return value ? (JSON.parse(value) as T) : fallback;
       } catch {
              return fallback;
       }
}

function persistPreference(name: string, value: unknown): void {
       const key = preferenceKey(name);
       if (!key) return;
       try {
              localStorage.setItem(key, JSON.stringify(value));
       } catch {
              // Preferences are optional; the in-memory value still applies.
       }
}

const loadCalendar = async (userId: string) => {
       const generation = ++loadGeneration;
       setCalendarReady(false);
       setCalendarError(null);

       try {
              const data = await apiJson<CalendarPayload>("/api/calendar");
              if (generation !== loadGeneration || currentUserId !== userId) return;
              setEvents(reconcile(asArray<CalEvent>(data.events)));
              setGroups(reconcile(asArray<CalGroup>(data.groups)));
              setCalendarReady(true);
       } catch (error) {
              if (generation !== loadGeneration || currentUserId !== userId) return;
              const message = error instanceof Error ? error.message : "Could not load your calendar";
              setCalendarError(message);
              setCalendarReady(true);
              notify(message, "danger");
       } finally {
              if (generation === loadGeneration) {
                     queueMicrotask(() => {
                            if (generation === loadGeneration) suppressSave = false;
                     });
              }
       }
};

const persistCalendar = async () => {
       const userId = currentUserId;
       if (!userId || !calendarReady() || suppressSave) return;
       if (saveInFlight) {
              saveQueued = true;
              return;
       }

       saveInFlight = true;
       setCalendarSaving(true);
       const payload = JSON.parse(JSON.stringify({ groups, events })) as CalendarPayload;

       try {
              await apiJson<CalendarPayload>("/api/calendar", {
                     method: "PUT",
                     body: JSON.stringify(payload),
              });
              if (userId === currentUserId) setCalendarError(null);
       } catch (error) {
              if (userId === currentUserId) {
                     const message = error instanceof Error ? error.message : "Could not save your calendar";
                     setCalendarError(message);
                     notify(message, "danger");
              }
       } finally {
              saveInFlight = false;
              if (userId === currentUserId) setCalendarSaving(false);
              if (saveQueued) {
                     saveQueued = false;
                     void persistCalendar();
              }
       }
};

const scheduleSave = () => {
       if (!currentUserId || !calendarReady() || suppressSave) return;
       window.clearTimeout(saveTimer);
       saveTimer = window.setTimeout(() => void persistCalendar(), 180);
};

createRoot(() => {
       createEffect(() => {
              const userId = user()?.id ?? null;
              if (userId === currentUserId) return;

              currentUserId = userId;
              loadGeneration += 1;
              window.clearTimeout(saveTimer);
              saveQueued = false;
              suppressSave = true;
              setCalendarReady(false);
              setCalendarError(null);
              setEditing(null);
              setEditingGroup(null);
              setSettingsOpen(false);
              setCursor(new Date());
              setEvents(reconcile([]));
              setGroups(reconcile([]));

              if (!userId) {
                     setView("month");
                     setWeekStart(1);
                     setDayStart(7);
                     queueMicrotask(() => {
                            suppressSave = false;
                     });
                     return;
              }

              setView(readPreference<CalendarViewMode>("view", "month"));
              setWeekStart(readPreference<0 | 1>("weekStart", 1));
              setDayStart(readPreference<number>("dayStart", 7));
              void loadCalendar(userId);
       });

       createEffect(() => {
              const value = view();
              if (currentUserId) persistPreference("view", value);
       });
       createEffect(() => {
              const value = weekStart();
              if (currentUserId) persistPreference("weekStart", value);
       });
       createEffect(() => {
              const value = dayStart();
              if (currentUserId) persistPreference("dayStart", value);
       });

       createEffect(() => {
              // Read the stores deeply so edits, moves, visibility changes, and deletes
              // all schedule a save.
              JSON.stringify(events);
              JSON.stringify(groups);
              if (!currentUserId || suppressSave || !calendarReady()) return;
              scheduleSave();
       });
});

export const saveEvent = (event: CalEvent) => {
       if (event.id && events.some((item) => item.id === event.id)) {
              setEvents((item) => item.id === event.id, event);
       } else {
              setEvents(events.length, { ...event, id: crypto.randomUUID() });
       }
};

export const deleteEvent = (id: string) => setEvents((list) => list.filter((item) => item.id !== id));

export const groupOf = (id: string) => groups.find((group) => group.id === id);

export const saveGroup = (group: CalGroup) => {
       if (group.id && groups.some((item) => item.id === group.id)) {
              setGroups((item) => item.id === group.id, group);
       } else {
              setGroups(groups.length, { ...group, id: crypto.randomUUID() });
       }
};

/** Removes a group; its events move to `moveTo` or become ungrouped. */
export const removeGroup = (id: string, moveTo: string) => {
       setEvents((event) => event.group === id, "group", moveTo);
       setGroups((list) => list.filter((group) => group.id !== id));
};

const dayDiff = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 864e5);

const occurs = (event: CalEvent, date: Date, dateKey: string) => {
       const last = event.endDate || event.date;
       if (event.repeat === "none") return dateKey >= event.date && dateKey <= last;

       const base = parse(event.date);
       const span = dayDiff(parse(last), base);
       // An occurrence that started up to `span` days ago may still cover `date`.
       for (let offset = 0; offset <= span; offset += 1) {
              const start = addDays(date, -offset);
              if (key(start) < event.date) continue;
              if (event.repeat === "daily") return true;
              if (event.repeat === "weekly" && dayDiff(start, base) % 7 === 0) return true;
              if (event.repeat === "monthly" && start.getDate() === base.getDate()) return true;
       }
       return false;
};

export const eventsOn = (date: Date) => {
       const dateKey = key(date);
       const visible = new Set(groups.filter((group) => group.on).map((group) => group.id));
       return events
              .filter((event) => !event.group || visible.has(event.group))
              .filter((event) => occurs(event, date, dateKey))
              .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
};

export const resetData = () => {
       setEvents(reconcile([]));
       setGroups(reconcile([]));
};
