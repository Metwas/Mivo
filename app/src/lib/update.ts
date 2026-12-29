import { createSignal } from "solid-js";
import { desktopWindowAction, isDesktopWindow } from "./desktopWindow";

export interface UpdateStatus {
       supported: boolean;
       current: string;
       phase: "idle" | "available" | "downloading" | "ready" | "error";
       latest: string | null;
       size: number;
       received: number;
       error: string | null;
       dismissed: boolean;
}

const POLL_MS = 300;

const [updateStatus, setUpdateStatus] = createSignal<UpdateStatus | null>(null);
const [restarting, setRestarting] = createSignal(false);
let pollTimer = 0;

export { restarting, updateStatus };

/**
 * Always talks to the server that served this page. The API base can point at a remote Mivo
 * server, which has nothing to do with the app installed on this computer.
 */
async function call(action = "", method = "POST"): Promise<UpdateStatus> {
       const response = await fetch(`/api/desktop/update${action}`, {
              method,
              headers: { "X-Mivo-Update": "1" },
       });
       const data = await response.json();
       if (!response.ok) throw new Error(data.error ?? "Update request failed");
       const status = data as UpdateStatus;
       setUpdateStatus(status);

       window.clearTimeout(pollTimer);
       if (status.phase === "downloading") {
              pollTimer = window.setTimeout(() => void poll(), POLL_MS);
       }
       return status;
}

async function poll(): Promise<void> {
       try {
              await call("", "GET");
       } catch {
              pollTimer = window.setTimeout(() => void poll(), POLL_MS * 4);
       }
}

/** Quiet check on launch; being offline is not worth interrupting anyone for. */
export async function checkForUpdateOnLaunch(): Promise<void> {
       if (!isDesktopWindow()) return;
       try {
              await call("/check");
       } catch {
              await call("", "GET").catch(() => {});
       }
}

export const checkForUpdate = () => call("/check");
export const downloadUpdate = () => call("/download");
export const cancelUpdate = () => call("/cancel");
export const dismissUpdate = () => call("/dismiss");

export function restartToUpdate(): void {
       setRestarting(true);
       desktopWindowAction("update");
}
