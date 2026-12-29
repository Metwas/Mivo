import { createSignal } from "solid-js";
import { isDesktopWindow } from "./desktopWindow";

/**
 * Bridge for the desktop shell's themed file dialog.
 *
 * When a page `<input type="file">` opens a dialog, the CEF shell calls `window.__mivoFileDialog.open`
 * instead of showing the system dialog. The picker browses the disk through `mivo://fs/...` frame
 * navigations (answered via `resolve`) and finally hands the chosen paths back to the shell, which
 * feeds them to Chromium — so the input still receives real `File` objects.
 */

export type FileDialogMode = "open" | "open-multiple" | "folder" | "save";

export interface FileDialogFilter {
       label: string;
       extensions: string[];
}

export interface FileDialogRequest {
       token: string;
       mode: FileDialogMode;
       title: string;
       directory: string | null;
       name: string | null;
       filters: FileDialogFilter[];
}

export interface FsEntry {
       name: string;
       dir: boolean;
       size: number;
       modified: number;
       hidden: boolean;
}

export interface FsListing {
       path: string;
       parent: string | null;
       crumbs: { name: string; path: string }[];
       entries: FsEntry[];
       truncated: boolean;
}

export interface FsPlace {
       kind: "home" | "desktop" | "documents" | "downloads" | "pictures" | "music" | "videos" | "drive" | "volume";
       name: string;
       path: string;
}

export interface FsPlaces {
       folders: FsPlace[];
       volumes: FsPlace[];
}

type ShellResult = { ok?: boolean; error?: string } & Record<string, unknown>;

const PREFERENCE_KEY = "mivo.fileDialog";
const REQUEST_TIMEOUT = 20_000;

const [request, setRequest] = createSignal<FileDialogRequest | null>(null);
const [themedDialog, setThemedDialogSignal] = createSignal(readPreference());

export { request as fileDialogRequest, themedDialog };

let nextId = 1;
const waiting = new Map<number, (result: ShellResult) => void>();

function readPreference(): boolean {
       try {
              return localStorage.getItem(PREFERENCE_KEY) !== "system";
       } catch {
              return true;
       }
}

/**
 * Each message gets its own short-lived frame: reusing one frame would let a quick second
 * navigation cancel the first before the shell sees it.
 */
function send(op: string, params: Record<string, string | string[]> = {}): void {
       const query = new URLSearchParams();
       for (const [key, value] of Object.entries(params)) {
              for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
       }
       // URLSearchParams encodes spaces as "+", which the shell would read literally.
       const encoded = query.toString().replace(/\+/g, "%20");

       const frame = document.createElement("iframe");
       frame.setAttribute("aria-hidden", "true");
       frame.tabIndex = -1;
       frame.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";
       document.body.appendChild(frame);
       frame.src = `mivo://fs/${op}?${encoded}`;
       window.setTimeout(() => frame.remove(), 2_000);
}

function call<T extends ShellResult>(op: string, params: Record<string, string | string[]> = {}): Promise<T> {
       const current = request();
       if (!current) return Promise.reject(new Error("No file dialog is open."));

       const id = nextId++;
       return new Promise<T>((resolve, reject) => {
              const timer = window.setTimeout(() => {
                     waiting.delete(id);
                     reject(new Error("The desktop app didn't respond."));
              }, REQUEST_TIMEOUT);
              waiting.set(id, (result) => {
                     window.clearTimeout(timer);
                     waiting.delete(id);
                     resolve(result as T);
              });
              send(op, { ...params, token: current.token, id: String(id) });
       });
}

export async function listDirectory(path: string): Promise<FsListing> {
       const result = await call<ShellResult & FsListing>("list", { path });
       if (!result.ok) throw new Error(result.error || "This folder can't be opened.");
       return result;
}

export function listPlaces(): Promise<FsPlaces> {
       return call<ShellResult & FsPlaces>("places");
}

/** Resolves once the shell accepted the selection; rejects with a message to show otherwise. */
export async function chooseEntries(directory: string, names: string[]): Promise<void> {
       const result = await call("choose", { dir: directory, name: names });
       if (!result.ok) throw new Error(result.error || "That selection can't be used.");
       setRequest(null);
}

export function cancelFileDialog(): void {
       const current = request();
       if (!current) return;
       send("cancel", { token: current.token });
       setRequest(null);
}

export function setThemedDialog(enabled: boolean): void {
       setThemedDialogSignal(enabled);
       try {
              localStorage.setItem(PREFERENCE_KEY, enabled ? "themed" : "system");
       } catch {
              // Applies for this session.
       }
       if (isDesktopWindow()) send("register", { enabled: enabled ? "1" : "0" });
}

/** The key the desktop shell sends to hand the page a user gesture. */
const GESTURE_KEY = "F24";

/**
 * Gets permission to open a file picker when the request came from a gamepad, which browsers don't
 * count as user input. The desktop shell answers with a real key press; resolves true once it
 * arrives, or false outside the desktop app or if it doesn't come.
 */
export function requestUserGesture(): Promise<boolean> {
       const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
       if (activation?.isActive) return Promise.resolve(true);
       if (!isDesktopWindow()) return Promise.resolve(false);

       return new Promise((resolve) => {
              const done = (ok: boolean) => {
                     window.clearTimeout(timer);
                     window.removeEventListener("keydown", onKey, true);
                     resolve(ok);
              };
              const onKey = (event: KeyboardEvent) => {
                     if (event.key !== GESTURE_KEY) return;
                     event.preventDefault();
                     event.stopImmediatePropagation();
                     done(event.isTrusted);
              };
              const timer = window.setTimeout(() => done(false), 1500);
              window.addEventListener("keydown", onKey, true);
              send("gesture");
       });
}

declare global {
       interface Window {
              __mivoFileDialog?: {
                     open: (request: FileDialogRequest) => void;
                     resolve: (id: number, result: ShellResult) => void;
              };
       }
}

/** Called once at startup; the shell keeps using the system dialog until the page registers. */
export function installFileDialogBridge(): void {
       if (!isDesktopWindow()) return;

       window.__mivoFileDialog = {
              open: (next) => {
                     waiting.clear();
                     setRequest(next);
              },
              resolve: (id, result) => waiting.get(id)?.(result),
       };
       send("register", { enabled: themedDialog() ? "1" : "0" });
}
