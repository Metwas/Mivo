import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import * as C from "../lib/calendar";
import { addDays, fmt, key, mins, monthGrid, sameDay } from "../lib/calendarDates";
import {
  HOUR_HEIGHT,
  dragDays,
  dragGrid,
  hhmm,
  inDays,
  timeRange,
} from "../lib/calendarDrag";
import { createMediaQuery } from "../lib/mediaQuery";

const colorOf = (id: string) => C.groupOf(id)?.color ?? "var(--muted)";

function Chip(props: { event: C.CalEvent }) {
  return (
    <button
      type="button"
      class="cal-chip"
      classList={{ ad: props.event.allDay }}
      onPointerDown={(event) => event.stopPropagation()}
      style={{ "--c": colorOf(props.event.group) }}
      onClick={(event) => {
        event.stopPropagation();
        C.setEditing({ ...props.event });
      }}
    >
      <Show when={!props.event.allDay}>
        <span class="t">{props.event.start}</span>
      </Show>
      {props.event.title}
    </button>
  );
}

export function CalendarMonthView() {
  const days = createMemo(() => monthGrid(C.cursor(), C.weekStart()));
  const isPhone = createMediaQuery("(max-width: 640px)");
  const goDay = (date: Date) => {
    C.setCursor(date);
    C.setView("day");
  };

  return (
    <div class="cal-month">
      <div class="cal-weekdays">
        <For each={days().slice(0, 7)}>{(date) => <span>{fmt(date, { weekday: "short" })}</span>}</For>
      </div>
      <div
        class="cal-cells"
        style={{ "grid-template-rows": `repeat(${days().length / 7}, minmax(0, 1fr))` }}
      >
        <For each={days()}>
          {(date) => {
            const dayEvents = () => C.eventsOn(date);
            return (
              <div
                class="cal-cell"
                data-cal-date={key(date)}
                classList={{
                  dim: date.getMonth() !== C.cursor().getMonth(),
                  today: sameDay(date, new Date()),
                  sel: inDays(key(date)),
                }}
                onPointerDown={(event) => {
                  if (!isPhone()) dragDays(event, key(date));
                }}
                onClick={() => {
                  if (isPhone()) goDay(date);
                }}
              >
                <button
                  type="button"
                  class="cal-daynum"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    goDay(date);
                  }}
                >
                  {date.getDate()}
                </button>
                <Show
                  when={!isPhone()}
                  fallback={
                    <Show when={dayEvents().length > 0}>
                      <div class="cal-dots" aria-hidden="true">
                        <For each={dayEvents().slice(0, 4)}>
                          {(event) => <i style={{ "--c": colorOf(event.group) }} />}
                        </For>
                        <Show when={dayEvents().length > 4}>
                          <span>+{dayEvents().length - 4}</span>
                        </Show>
                      </div>
                    </Show>
                  }
                >
                  <For each={dayEvents().slice(0, 3)}>{(event) => <Chip event={event} />}</For>
                  <Show when={dayEvents().length > 3}>
                    <button
                      type="button"
                      class="cal-more"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        goDay(date);
                      }}
                    >
                      +{dayEvents().length - 3} more
                    </button>
                  </Show>
                </Show>
              </div>
            );
          }}
        </For>
      </div>
    </div>
  );
}

const hours = Array.from({ length: 24 }, (_, index) => index);
const p2 = (n: number) => String(n).padStart(2, "0");

function layout(events: C.CalEvent[]) {
  const items = events
    .map((event) => ({
      event,
      start: mins(event.start),
      end: Math.max(mins(event.end), mins(event.start) + 30),
      column: 0,
      columns: 1,
    }))
    .sort((a, b) => a.start - b.start);

  let group: typeof items = [];
  let groupEnd = 0;

  const flush = () => {
    const count = Math.max(...group.map((item) => item.column)) + 1;
    group.forEach((item) => (item.columns = count));
    group = [];
    groupEnd = 0;
  };

  for (const item of items) {
    if (group.length && item.start >= groupEnd) flush();
    const used = new Set(group.filter((entry) => entry.end > item.start).map((entry) => entry.column));
    let column = 0;
    while (used.has(column)) column += 1;
    item.column = column;
    group.push(item);
    groupEnd = Math.max(groupEnd, item.end);
  }
  if (group.length) flush();
  return items;
}

export function CalendarTimeGrid(props: { days: Date[] }) {
  let scroller: HTMLDivElement | undefined;
  const isPhone = createMediaQuery("(max-width: 640px)");
  const showWeekStrip = () => isPhone() && props.days.length > 1;
  const gridDays = () => (showWeekStrip() ? [C.cursor()] : props.days);
  const nowMinutes = () => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  };
  const [now, setNow] = createSignal(nowMinutes());

  onMount(() => {
    if (scroller) scroller.scrollTop = Math.max(0, C.dayStart() * HOUR_HEIGHT - 8);
    const timer = window.setInterval(() => setNow(nowMinutes()), 60_000);
    onCleanup(() => window.clearInterval(timer));
  });

  const columns = () => ({
    "grid-template-columns": `${isPhone() ? 42 : 52}px repeat(${gridDays().length}, minmax(0, 1fr))`,
  });

  return (
    <div class="cal-tg">
      <Show when={showWeekStrip()}>
        <div class="cal-mobile-week" role="group" aria-label="Days in this week">
          <For each={props.days}>
            {(date) => (
              <button
                type="button"
                class="cal-mobile-day"
                classList={{
                  active: sameDay(date, C.cursor()),
                  today: sameDay(date, new Date()),
                }}
                aria-pressed={sameDay(date, C.cursor())}
                onClick={() => C.setCursor(date)}
              >
                <small>{fmt(date, { weekday: "narrow" })}</small>
                <b>{date.getDate()}</b>
                <i classList={{ on: C.eventsOn(date).length > 0 }} />
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show when={!showWeekStrip()}>
        <div class="cal-tg-head" style={columns()}>
          <span />
          <For each={gridDays()}>
            {(date) => (
              <button
                type="button"
                class="cal-dayhead"
                classList={{ today: sameDay(date, new Date()) }}
                onClick={() => {
                  C.setCursor(date);
                  C.setView("day");
                }}
              >
                <small>{fmt(date, { weekday: "short" })}</small>
                <b>{date.getDate()}</b>
              </button>
            )}
          </For>
        </div>
      </Show>

      <div class="cal-tg-allday" style={columns()}>
        <span class="cal-tg-label">all day</span>
        <For each={gridDays()}>
          {(date) => (
            <div class="cal-allday-cell">
              <For each={C.eventsOn(date).filter((event) => event.allDay)}>
                {(event) => <Chip event={event} />}
              </For>
            </div>
          )}
        </For>
      </div>

      <div class="cal-tg-scroll" ref={scroller}>
        <div class="cal-tg-body" style={columns()}>
          <div class="cal-gutter">
            <For each={hours}>
              {(hour) => <span style={{ height: `${HOUR_HEIGHT}px` }}>{hour ? `${p2(hour)}:00` : ""}</span>}
            </For>
          </div>
          <For each={gridDays()}>
            {(date) => (
              <div
                class="cal-col"
                data-cal-date={key(date)}
                classList={{ sel: inDays(key(date)) }}
                style={{ height: `${24 * HOUR_HEIGHT}px` }}
                onPointerDown={(event) => dragGrid(event, key(date), gridDays().length > 1)}
              >
                <For each={layout(C.eventsOn(date).filter((event) => !event.allDay))}>
                  {(item) => (
                    <button
                      type="button"
                      class="cal-event-block"
                      style={{
                        top: `${(item.start / 60) * HOUR_HEIGHT}px`,
                        height: `${Math.max(((item.end - item.start) / 60) * HOUR_HEIGHT, 22)}px`,
                        left: `calc(${(item.column / item.columns) * 100}% + 2px)`,
                        width: `calc(${100 / item.columns}% - 4px)`,
                        "--c": colorOf(item.event.group),
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        C.setEditing({ ...item.event });
                      }}
                    >
                      <b>{item.event.title}</b>
                      <small>
                        {item.event.start}–{item.event.end}
                      </small>
                    </button>
                  )}
                </For>
                <Show when={timeRange()?.date === key(date)}>
                  <div
                    class="cal-time-selection"
                    style={{
                      top: `${(timeRange()!.lo / 60) * HOUR_HEIGHT}px`,
                      height: `${((timeRange()!.hi - timeRange()!.lo) / 60) * HOUR_HEIGHT}px`,
                    }}
                  >
                    {hhmm(timeRange()!.lo)}–{hhmm(timeRange()!.hi)}
                  </div>
                </Show>
                <Show when={sameDay(date, new Date())}>
                  <div class="cal-now" style={{ top: `${(now() / 60) * HOUR_HEIGHT}px` }} />
                </Show>
              </div>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

export function CalendarAgenda(props: { query: string }) {
  const normalisedQuery = () => props.query.trim().toLowerCase();

  const matchesQuery = (event: C.CalEvent, dateText: string) => {
    const query = normalisedQuery();
    if (!query) return true;
    const group = C.groupOf(event.group)?.name ?? "ungrouped";
    return (
      event.title.toLowerCase().includes(query) ||
      group.toLowerCase().includes(query) ||
      dateText.includes(query)
    );
  };

  const days = createMemo(() =>
    Array.from({ length: 30 }, (_, index) => addDays(C.cursor(), index))
      .map((date) => {
        const dateText = fmt(date, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }).toLowerCase();
        return { date, events: C.eventsOn(date).filter((event) => matchesQuery(event, dateText)) };
      })
      .filter((entry) => entry.events.length),
  );

  const emptyText = () =>
    normalisedQuery()
      ? `No events match “${props.query.trim()}” in the next 30 days.`
      : "Nothing planned in the next 30 days. Choose New event to add something.";

  const repeatLabel = (repeat: C.CalendarRepeat) =>
    repeat === "daily"
      ? "Daily"
      : repeat === "weekly"
        ? "Weekly"
        : repeat === "monthly"
          ? "Monthly"
          : "";

  return (
    <div class="cal-agenda">
      <Show
        when={days().length}
        fallback={<p class="cal-empty">{emptyText()}</p>}
      >
        <For each={days()}>
          {(entry) => (
            <section class="cal-agenda-day">
              <header class="cal-agenda-date">
                <span class="cal-agenda-date-badge">{entry.date.getDate()}</span>
                <span class="cal-agenda-date-copy">
                  <b>{fmt(entry.date, { weekday: "long" })}</b>
                  <small>{fmt(entry.date, { month: "long", year: "numeric" })}</small>
                </span>
              </header>

              <div class="cal-agenda-events">
                <For each={entry.events}>
                  {(event) => {
                    const group = C.groupOf(event.group);
                    return (
                      <button
                        type="button"
                        class="cal-agenda-row"
                        style={{ "--c": colorOf(event.group) }}
                        onClick={() => C.setEditing({ ...event })}
                      >
                        <span class="cal-agenda-time">
                          <b classList={{ "all-day": event.allDay }}>
                            {event.allDay ? "All day" : event.start}
                          </b>
                          <Show when={!event.allDay}>
                            <small>{event.end}</small>
                          </Show>
                        </span>
                        <span class="cal-agenda-accent" aria-hidden="true" />
                        <span class="cal-agenda-copy">
                          <span class="cal-agenda-title">{event.title}</span>
                          <span class="cal-agenda-meta">
                            <span
                              class="cal-agenda-group"
                              style={{ "--c": group?.color ?? "var(--muted)" }}
                            >
                              <i />
                              {group?.name ?? "Ungrouped"}
                            </span>
                            <Show when={event.repeat !== "none"}>
                              <span class="cal-agenda-repeat">{repeatLabel(event.repeat)}</span>
                            </Show>
                          </span>
                        </span>
                      </button>
                    );
                  }}
                </For>
              </div>
            </section>
          )}
        </For>
      </Show>
    </div>
  );
}
