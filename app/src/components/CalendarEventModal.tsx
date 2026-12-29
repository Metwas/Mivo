import { For, Show } from "solid-js";
import { createStore } from "solid-js/store";
import * as C from "../lib/calendar";
import { key } from "../lib/calendarDates";
import { Icon } from "./Icon";
import { SelectMenu } from "./SelectMenu";

const REPEAT_OPTIONS: { value: C.CalendarRepeat; label: string }[] = [
  { value: "none", label: "Never" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

function EventForm(props: { init: Partial<C.CalEvent> }) {
  const isNew = !props.init.id;
  const [draft, setDraft] = createStore<C.CalEvent>({
    id: "",
    title: "",
    date: key(C.cursor()),
    allDay: false,
    start: "09:00",
    end: "10:00",
    group: C.groups[0]?.id ?? "",
    repeat: "none",
    endDate: "",
    ...props.init,
  });
  if (!draft.endDate) setDraft("endDate", draft.date);

  const multi = () => draft.endDate > draft.date;
  const close = () => C.setEditing(null);

  const save = (event: Event) => {
    event.preventDefault();
    if (!draft.title.trim()) return;
    C.saveEvent({
      ...draft,
      title: draft.title.trim(),
      allDay: draft.allDay || multi(),
    });
    close();
  };

  return (
    <div class="cal-scrim" onPointerDown={(event) => event.target === event.currentTarget && close()}>
      <form class="cal-modal" onSubmit={save} role="dialog" aria-modal="true" aria-label={isNew ? "New event" : "Edit event"}>
        <div class="cal-modal-head">
          <div>
            <p class="cal-eyebrow">{isNew ? "New event" : "Edit event"}</p>
            <h2>{isNew ? "Add to calendar" : "Update event"}</h2>
          </div>
          <button type="button" class="icon-btn" onClick={close} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <input
          class="cal-title-input"
          placeholder="Event title"
          value={draft.title}
          autofocus
          onInput={(event) => setDraft("title", event.currentTarget.value)}
        />

        <Show
          when={C.groups.length > 0}
          fallback={<p class="cal-note">Add a group from the calendar menu to color-code events.</p>}
        >
          <div class="cal-group-picker">
            <For each={C.groups}>
              {(group) => (
                <label style={{ "--c": group.color }}>
                  <input
                    type="radio"
                    name="cal-group"
                    checked={draft.group === group.id}
                    onChange={() => setDraft("group", group.id)}
                  />
                  <span>
                    <i />
                    {group.name}
                  </span>
                </label>
              )}
            </For>
          </div>
        </Show>

        <div class="cal-fields">
          <label>
            From
            <input
              type="date"
              value={draft.date}
              onInput={(event) => {
                setDraft("date", event.currentTarget.value);
                if (draft.endDate < draft.date) setDraft("endDate", draft.date);
              }}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={draft.endDate}
              min={draft.date}
              onInput={(event) => setDraft("endDate", event.currentTarget.value || draft.date)}
            />
          </label>
        </div>

        <div class="cal-fields single">
          <div class="cal-field">
            <span>Repeats</span>
            <SelectMenu
              value={draft.repeat}
              options={REPEAT_OPTIONS}
              onChange={(value) => setDraft("repeat", value as C.CalendarRepeat)}
              ariaLabel="Repeats"
              class="cal-select"
              triggerClass="cal-select-trigger"
              menuClass="cal-select-options"
            />
          </div>
        </div>

        <label class="cal-check">
          <input
            type="checkbox"
            checked={draft.allDay || multi()}
            disabled={multi()}
            onChange={(event) => setDraft("allDay", event.currentTarget.checked)}
          />
          All day
        </label>

        <Show when={!draft.allDay && !multi()}>
          <div class="cal-fields">
            <label>
              Starts
              <input
                type="time"
                value={draft.start}
                onInput={(event) => setDraft("start", event.currentTarget.value)}
              />
            </label>
            <label>
              Ends
              <input
                type="time"
                value={draft.end}
                onInput={(event) => setDraft("end", event.currentTarget.value)}
              />
            </label>
          </div>
        </Show>

        <div class="cal-modal-actions">
          <Show when={!isNew}>
            <button
              type="button"
              class="btn btn-danger"
              onClick={() => {
                C.deleteEvent(draft.id);
                close();
              }}
            >
              Delete
            </button>
          </Show>
          <span class="grow" />
          <button type="button" class="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" class="btn btn-accent">
            Save event
          </button>
        </div>
      </form>
    </div>
  );
}

export function CalendarEventModal() {
  return (
    <Show when={C.editing()} keyed>
      {(init) => <EventForm init={init} />}
    </Show>
  );
}
