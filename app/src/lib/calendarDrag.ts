import { createSignal } from "solid-js";
import * as C from "./calendar";

export const HOUR_HEIGHT = 56;

export const [daySelection, setDaySelection] = createSignal<{ a: string; b: string } | null>(null);
export const [timeSelection, setTimeSelection] = createSignal<{
       date: string;
       a: number;
       b: number;
} | null>(null);

const p2 = (n: number) => String(n).padStart(2, "0");

export const hhmm = (minutes: number) => `${p2(Math.floor(minutes / 60))}:${p2(minutes % 60)}`;

const snap = (minutes: number) => Math.max(0, Math.min(1440, Math.round(minutes / 15) * 15));

const order = (a: string, b: string) => (a <= b ? [a, b] : [b, a]);

export const inDays = (dateKey: string) => {
       const selection = daySelection();
       if (!selection) return false;
       const [lo, hi] = order(selection.a, selection.b);
       return dateKey >= lo && dateKey <= hi;
};

/** Normalised time selection; a bare click becomes a 1-hour block. */
export const timeRange = () => {
       const selection = timeSelection();
       if (!selection) return null;
       let lo = Math.min(selection.a, selection.b);
       let hi = Math.max(selection.a, selection.b);
       if (hi - lo < 15) {
              lo = Math.min(Math.floor(selection.a / 60) * 60, 1380);
              hi = lo + 60;
       }
       return { date: selection.date, lo, hi: Math.min(hi, 1439) };
};

const dateAt = (x: number, y: number) =>
       document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cal-date]")?.dataset.calDate;

function track(move: (event: PointerEvent) => void, end: () => void) {
       const stop = (commit: boolean) => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
              window.removeEventListener("pointercancel", cancel);
              if (commit) end();
              setDaySelection(null);
              setTimeSelection(null);
       };
       const up = () => stop(true);
       const cancel = () => stop(false);
       window.addEventListener("pointermove", move);
       window.addEventListener("pointerup", up);
       window.addEventListener("pointercancel", cancel);
}

const openDays = () => {
       const selection = daySelection();
       if (!selection) return false;
       const [lo, hi] = order(selection.a, selection.b);
       C.setEditing(lo === hi ? { date: lo } : { date: lo, endDate: hi, allDay: true });
       return true;
};

/** Month view: press on a day, drag across days. */
export function dragDays(event: PointerEvent, dateKey: string) {
       if (event.button !== 0) return;
       setDaySelection({ a: dateKey, b: dateKey });
       track(
              (moveEvent) => {
                     const date = dateAt(moveEvent.clientX, moveEvent.clientY);
                     if (date) setDaySelection({ a: dateKey, b: date });
              },
              openDays,
       );
}

/** Day/week view: drag vertically for hours; in week view, drag sideways for days. */
export function dragGrid(event: PointerEvent, dateKey: string, multi: boolean) {
       if (event.button !== 0) return;
       const column = event.currentTarget as HTMLElement;
       const at = (y: number) => snap(((y - column.getBoundingClientRect().top) / HOUR_HEIGHT) * 60);
       const start = at(event.clientY);
       setTimeSelection({ date: dateKey, a: start, b: start });
       track(
              (moveEvent) => {
                     const date = dateAt(moveEvent.clientX, moveEvent.clientY);
                     if (multi && date && date !== dateKey) {
                            setTimeSelection(null);
                            setDaySelection({ a: dateKey, b: date });
                     } else {
                            setDaySelection(null);
                            setTimeSelection({ date: dateKey, a: start, b: at(moveEvent.clientY) });
                     }
              },
              () => {
                     if (openDays()) return;
                     const range = timeRange();
                     if (range) {
                            C.setEditing({
                                   date: range.date,
                                   allDay: false,
                                   start: hhmm(range.lo),
                                   end: hhmm(range.hi),
                            });
                     }
              },
       );
}
