import { createSignal } from "solid-js";
import { desktopWindowAction, isDesktopWindow } from "./desktopWindow";

/** Matches the exit animation in styles.css (.bigscreen.leaving). */
const LEAVE_MS = 180;

export type BigScreenState = "off" | "on" | "leaving";

const [state, setState] = createSignal<BigScreenState>("off");
let leaveTimer = 0;

export { state as bigScreenState };

export const bigScreenOpen = () => state() !== "off";

function setFullscreen(on: boolean): void {
       if (isDesktopWindow()) {
              desktopWindowAction(on ? "fullscreen-on" : "fullscreen-off");
              return;
       }

       if (on && !document.fullscreenElement) {
              void document.documentElement.requestFullscreen?.().catch(() => undefined);
       } else if (!on && document.fullscreenElement) {
              void document.exitFullscreen().catch(() => undefined);
       }
}

export function enterBigScreen(): void {
       window.clearTimeout(leaveTimer);
       if (state() === "on") return;
       setState("on");
       setFullscreen(true);
}

export function exitBigScreen(): void {
       if (state() !== "on") return;
       setState("leaving");
       setFullscreen(false);
       leaveTimer = window.setTimeout(() => setState("off"), LEAVE_MS);
}

/* ------------------------------ Launch mode ------------------------------ */

const LAUNCH_KEY = "mivo:launch-bigscreen";
const [launchInBigScreen, setLaunchSignal] = createSignal(localStorage.getItem(LAUNCH_KEY) === "1");

export { launchInBigScreen };

/** Whether Mivo opens straight into big screen, like Steam's Big Picture start mode. */
export function setLaunchInBigScreen(value: boolean): void {
       setLaunchSignal(value);
       try {
              localStorage.setItem(LAUNCH_KEY, value ? "1" : "0");
       } catch {
              // Applies for this session only.
       }
}

/**
 * Called once at startup: opens big screen when the setting is on or the app was launched for it
 * (`mivo-desktop --bigscreen`, or `?bigscreen=1` in the browser). Before sign-in, the sign-in
 * screen is shown big screen style.
 */
export function applyLaunchMode(): void {
       const requested = new URLSearchParams(location.search).get("bigscreen");
       if (requested === "0") return;
       if (requested === "1" || launchInBigScreen()) enterBigScreen();
}

export function toggleBigScreen(): void {
       if (state() === "on") exitBigScreen();
       else enterBigScreen();
}
