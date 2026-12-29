import { createSignal } from "solid-js";

/** Where each video was left off and how often it was played, for "Continue watching" and the Top 10. */
export interface WatchEntry {
       /** Seconds into the video. */
       position: number;
       /** Length in seconds, as reported by the player. */
       duration: number;
       /** Unix timestamp in milliseconds of the last save. */
       updatedAt: number;
       plays: number;
}

const KEY = "mivo:watch";
/** Shorter than this into a video and it starts from the beginning. */
const MIN_RESUME_SECONDS = 30;
/** Past this share of a video it counts as watched. */
const FINISHED_RATIO = 0.95;

function read(): Record<string, WatchEntry> {
       try {
              const value = JSON.parse(localStorage.getItem(KEY) ?? "{}");
              return value && typeof value === "object" ? value : {};
       } catch {
              return {};
       }
}

const [entries, setEntries] = createSignal<Record<string, WatchEntry>>(read());

function write(next: Record<string, WatchEntry>): void {
       setEntries(next);
       try {
              localStorage.setItem(KEY, JSON.stringify(next));
       } catch {
              // Progress still applies for this session.
       }
}

export { entries as watchEntries };

export function markPlayed(id: string): void {
       const current = entries()[id];
       write({
              ...entries(),
              [id]: {
                     position: current?.position ?? 0,
                     duration: current?.duration ?? 0,
                     updatedAt: Date.now(),
                     plays: (current?.plays ?? 0) + 1,
              },
       });
}

export function saveProgress(id: string, position: number, duration: number): void {
       if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return;
       const current = entries()[id];
       const finished = position >= duration * FINISHED_RATIO;
       write({
              ...entries(),
              [id]: {
                     position: finished ? 0 : position,
                     duration,
                     updatedAt: Date.now(),
                     plays: current?.plays ?? 1,
              },
       });
}

/** Where to pick a video up again, or 0 to start from the beginning. */
export function resumePosition(id: string): number {
       const entry = entries()[id];
       if (!entry || entry.position < MIN_RESUME_SECONDS) return 0;
       if (entry.duration > 0 && entry.position >= entry.duration * FINISHED_RATIO) return 0;
       return entry.position;
}

/** Share of the video watched, 0 when there's nothing to resume. */
export function watchProgress(id: string): number {
       const entry = entries()[id];
       if (!entry || !resumePosition(id) || entry.duration <= 0) return 0;
       return Math.min(1, entry.position / entry.duration);
}

export function playCount(id: string): number {
       return entries()[id]?.plays ?? 0;
}

/** Forgets where a video was left off, so it plays from the start. */
export function clearProgress(id: string): void {
       const current = entries()[id];
       if (!current) return;
       write({ ...entries(), [id]: { ...current, position: 0, updatedAt: Date.now() } });
}
