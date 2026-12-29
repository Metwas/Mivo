import { db } from "./db";

export type CalendarRepeat = "none" | "daily" | "weekly" | "monthly";

export interface CalendarGroup {
  id: string;
  name: string;
  color: string;
  on: boolean;
}

export interface CalendarEvent {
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

export interface CalendarPayload {
  groups: CalendarGroup[];
  events: CalendarEvent[];
}

interface CalendarGroupRow {
  id: string;
  name: string;
  color: string;
  enabled: number;
}

interface CalendarEventRow {
  id: string;
  title: string;
  date_key: string;
  end_date: string;
  all_day: number;
  start_time: string;
  end_time: string;
  group_id: string;
  repeat_rule: string;
}

const MAX_GROUPS = 200;
const MAX_EVENTS = 10_000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const REPEATS = new Set<CalendarRepeat>(["none", "daily", "weekly", "monthly"]);

const cleanText = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const cleanDate = (value: unknown) => {
  const text = cleanText(value, 10);
  return DATE_PATTERN.test(text) ? text : "";
};

const cleanTime = (value: unknown) => {
  const text = cleanText(value, 5);
  return TIME_PATTERN.test(text) ? text : "";
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object";

// Prepared once at module load and reused for every request. Bun's sqlite
// statements are safe to reuse on the single-threaded server event loop.
const selectGroups = db.query<CalendarGroupRow, [string]>(
  "SELECT id, name, color, enabled FROM calendar_groups WHERE user_id = ? ORDER BY position, id",
);
const selectEvents = db.query<CalendarEventRow, [string]>(
  `SELECT id, title, date_key, end_date, all_day, start_time, end_time, group_id, repeat_rule
   FROM calendar_events WHERE user_id = ? ORDER BY position, id`,
);
const deleteEventRows = db.query("DELETE FROM calendar_events WHERE user_id = ?");
const deleteGroupRows = db.query("DELETE FROM calendar_groups WHERE user_id = ?");
const insertGroupRow = db.query(
  `INSERT INTO calendar_groups (user_id, id, name, color, enabled, position)
   VALUES (?, ?, ?, ?, ?, ?)`,
);
const insertEventRow = db.query(
  `INSERT INTO calendar_events (
     user_id, id, title, date_key, end_date, all_day, start_time, end_time,
     group_id, repeat_rule, position
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);

const replaceCalendar = db.transaction((userId: string, payload: CalendarPayload) => {
  deleteEventRows.run(userId);
  deleteGroupRows.run(userId);

  payload.groups.forEach((group, index) => {
    insertGroupRow.run(userId, group.id, group.name, group.color, group.on ? 1 : 0, index);
  });
  payload.events.forEach((event, index) => {
    insertEventRow.run(
      userId,
      event.id,
      event.title,
      event.date,
      event.endDate,
      event.allDay ? 1 : 0,
      event.start,
      event.end,
      event.group,
      event.repeat,
      index,
    );
  });
});

// Reads are cheap, but the calendar is loaded on every client session. Cache
// the last payload per user and invalidate it whenever that user saves.
const CACHE_TTL_MS = 30_000;
const CACHE_LIMIT = 200;
const calendarCache = new Map<string, { payload: CalendarPayload; expires: number }>();

const readCache = (userId: string): CalendarPayload | null => {
  const entry = calendarCache.get(userId);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    calendarCache.delete(userId);
    return null;
  }
  return entry.payload;
};

const writeCache = (userId: string, payload: CalendarPayload) => {
  if (!calendarCache.has(userId) && calendarCache.size >= CACHE_LIMIT) {
    const oldest = calendarCache.keys().next().value;
    if (oldest) calendarCache.delete(oldest);
  }
  calendarCache.set(userId, { payload, expires: Date.now() + CACHE_TTL_MS });
};

export function getCalendar(userId: string): CalendarPayload {
  const cached = readCache(userId);
  if (cached) return cached;

  const groupRows = selectGroups.all(userId);
  const eventRows = selectEvents.all(userId);
  const payload: CalendarPayload = {
    groups: groupRows.map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      on: Boolean(row.enabled),
    })),
    events: eventRows.map((row) => ({
      id: row.id,
      title: row.title,
      date: row.date_key,
      endDate: row.end_date,
      allDay: Boolean(row.all_day),
      start: row.start_time,
      end: row.end_time,
      group: row.group_id,
      repeat: REPEATS.has(row.repeat_rule as CalendarRepeat)
        ? (row.repeat_rule as CalendarRepeat)
        : "none",
    })),
  };

  writeCache(userId, payload);
  return payload;
}

export function normalizeCalendar(body: unknown): CalendarPayload {
  if (!isRecord(body)) return { groups: [], events: [] };

  const groups: CalendarGroup[] = [];
  const groupIds = new Set<string>();
  if (Array.isArray(body.groups)) {
    for (const item of body.groups.slice(0, MAX_GROUPS)) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 80) || crypto.randomUUID();
      if (groupIds.has(id)) continue;
      const color = cleanText(item.color, 7);
      groupIds.add(id);
      groups.push({
        id,
        name: cleanText(item.name, 80) || "Untitled group",
        color: COLOR_PATTERN.test(color) ? color.toLowerCase() : "#64748b",
        on: typeof item.on === "boolean" ? item.on : true,
      });
    }
  }

  const events: CalendarEvent[] = [];
  const eventIds = new Set<string>();
  if (Array.isArray(body.events)) {
    for (const item of body.events.slice(0, MAX_EVENTS)) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 80) || crypto.randomUUID();
      if (eventIds.has(id)) continue;
      const date = cleanDate(item.date);
      if (!date) continue;

      const requestedEnd = cleanDate(item.endDate);
      const endDate = requestedEnd && requestedEnd >= date ? requestedEnd : date;
      const allDay = Boolean(item.allDay) || endDate > date;
      const start = cleanTime(item.start);
      const end = cleanTime(item.end);
      const rawGroup = cleanText(item.group, 80);
      const repeat = cleanText(item.repeat, 10) as CalendarRepeat;
      eventIds.add(id);
      events.push({
        id,
        title: cleanText(item.title, 180) || "Untitled event",
        date,
        endDate,
        allDay,
        start: allDay ? "" : start || "09:00",
        end: allDay ? "" : end || "10:00",
        group: groupIds.has(rawGroup) ? rawGroup : "",
        repeat: REPEATS.has(repeat) ? repeat : "none",
      });
    }
  }

  return { groups, events };
}

export function saveCalendar(userId: string, body: unknown): CalendarPayload {
  const payload = normalizeCalendar(body);
  replaceCalendar(userId, payload);
  writeCache(userId, payload);
  // The transaction inserted exactly this normalized payload, so avoid a
  // second round of SELECTs just to echo it back.
  return payload;
}
