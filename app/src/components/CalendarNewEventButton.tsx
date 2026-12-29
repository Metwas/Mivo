import * as C from "../lib/calendar";
import { key } from "../lib/calendarDates";
import { Icon } from "./Icon";

export function CalendarNewEventButton() {
  return (
    <button
      type="button"
      class="btn btn-accent calendar-new-event"
      aria-label="New event"
      onClick={() => C.setEditing({ date: key(C.cursor()) })}
    >
      <Icon name="plus" size={14} />
      <span class="btn-label">New event</span>
    </button>
  );
}
