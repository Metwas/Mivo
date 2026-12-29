import { For, Match, Show, Switch, createEffect, createMemo, onCleanup, onMount } from "solid-js";
import * as C from "../lib/calendar";
import { addDays, addMonths, fmt, key, startOfWeek } from "../lib/calendarDates";
import { createMediaQuery } from "../lib/mediaQuery";
import { CalendarAgenda, CalendarMonthView, CalendarTimeGrid } from "./CalendarViews";
import { CalendarEventModal } from "./CalendarEventModal";
import { CalendarGroupModal } from "./CalendarGroupModal";
import { CalendarGroupsMenu } from "./CalendarGroupsMenu";
import { CalendarSettingsModal } from "./CalendarSettingsModal";
import { Icon } from "./Icon";

const VIEWS: { id: C.CalendarViewMode; label: string }[] = [
  { id: "month", label: "Month" },
  { id: "week", label: "Week" },
  { id: "day", label: "Day" },
  { id: "agenda", label: "Agenda" },
];

interface CalendarViewProps {
  query: string;
}

export function CalendarView(props: CalendarViewProps) {
  const isPhone = createMediaQuery("(max-width: 640px)");

  const days = createMemo(() => {
    if (C.view() === "day") return [C.cursor()];
    const start = startOfWeek(C.cursor(), C.weekStart());
    return Array.from({ length: 7 }, (_, index) => addDays(start, index));
  });

  const title = createMemo(() => {
    const cursor = C.cursor();
    if (isPhone()) {
      return C.view() === "month" || C.view() === "agenda"
        ? fmt(cursor, { month: "short", year: "numeric" })
        : fmt(cursor, { weekday: "short", day: "numeric", month: "short" });
    }
    switch (C.view()) {
      case "day":
        return fmt(cursor, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        });
      case "week": {
        const [first, last] = [days()[0], days()[6]];
        return first.getMonth() === last.getMonth()
          ? `${first.getDate()} – ${fmt(last, {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}`
          : `${fmt(first, { day: "numeric", month: "short" })} – ${fmt(last, {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}`;
      }
      default:
        return fmt(cursor, { month: "long", year: "numeric" });
    }
  });

  const step = (amount: number) => {
    const mode = C.view();
    const cursor = C.cursor();
    C.setCursor(
      mode === "month"
        ? addMonths(cursor, amount)
        : addDays(cursor, mode === "day" ? amount : 7 * amount),
    );
  };

  createEffect(() => {
    if (props.query.trim() && C.view() !== "agenda") C.setView("agenda");
  });

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        C.setEditing(null);
        C.setEditingGroup(null);
        C.setSettingsOpen(false);
        return;
      }

      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (
        C.editing() ||
        C.editingGroup() ||
        C.settingsOpen() ||
        typing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }

      const viewShortcuts: Record<string, C.CalendarViewMode> = {
        m: "month",
        w: "week",
        d: "day",
        a: "agenda",
      };
      const pressed = event.key.toLowerCase();
      if (pressed === "t") {
        C.setCursor(new Date());
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      } else if (pressed === "n") {
        event.preventDefault();
        C.setEditing({ date: key(C.cursor()) });
      } else if (viewShortcuts[pressed]) {
        C.setView(viewShortcuts[pressed]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      window.removeEventListener("keydown", onKeyDown);
      C.setEditing(null);
      C.setEditingGroup(null);
      C.setSettingsOpen(false);
    });
  });

  return (
    <div class="calendar-view">
      <div class="cal-toolbar">
        <div class="cal-toolbar-left">
          <button type="button" class="btn" onClick={() => C.setCursor(new Date())}>
            Today
          </button>
          <button type="button" class="icon-btn" aria-label="Previous" onClick={() => step(-1)}>
            <Icon name="chevronLeft" size={16} />
          </button>
          <button type="button" class="icon-btn" aria-label="Next" onClick={() => step(1)}>
            <Icon name="chevronRight" size={16} />
          </button>
          <h1 class="cal-title">{title()}</h1>
        </div>

        <div class="cal-toolbar-right">
          <CalendarGroupsMenu />
          <button
            type="button"
            class="icon-btn"
            aria-label="Calendar settings"
            title="Calendar settings"
            onClick={() => C.setSettingsOpen(true)}
          >
            <Icon name="settings" size={16} />
          </button>
          <div class="view-toggle cal-view-toggle" role="group" aria-label="Calendar view">
            <For each={VIEWS}>
              {(option) => (
                <button
                  type="button"
                  class="view-option"
                  classList={{ active: C.view() === option.id }}
                  aria-pressed={C.view() === option.id}
                  onClick={() => C.setView(option.id)}
                >
                  {option.label}
                </button>
              )}
            </For>
          </div>
        </div>
      </div>

      <div class="cal-stage">
        <Show
          when={C.calendarReady()}
          fallback={
            <div class="cal-loading">
              <span class="spinner" aria-hidden="true" />
              <span>Loading calendar…</span>
            </div>
          }
        >
          <Switch>
            <Match when={C.view() === "month"}>
              <CalendarMonthView />
            </Match>
            <Match when={C.view() === "agenda"}>
              <CalendarAgenda query={props.query} />
            </Match>
            <Match when={true}>
              <CalendarTimeGrid days={days()} />
            </Match>
          </Switch>
        </Show>
      </div>

      <CalendarEventModal />
      <CalendarGroupModal />
      <CalendarSettingsModal />
    </div>
  );
}
