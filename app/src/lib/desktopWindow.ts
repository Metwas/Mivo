export type DesktopWindowAction =
       | "minimize"
       | "maximize"
       | "fullscreen"
       | "fullscreen-on"
       | "fullscreen-off"
       | "close"
       | "update";

let actionFrame: HTMLIFrameElement | null = null;

/** True inside the CEF desktop shell, which marks the launch URL. */
export function isDesktopWindow(): boolean {
       if (typeof window === "undefined") return false;
       return new URLSearchParams(window.location.search).get("mivo-desktop") === "1";
}

/**
 * Window actions are sent as a throwaway frame navigation. The CEF shell
 * intercepts the URL before it reaches the network and applies the action to
 * the native window.
 */
function signal(action: string): void {
       if (!isDesktopWindow()) {
              return;
       }

       if (!actionFrame) {
              actionFrame = document.createElement("iframe");
              actionFrame.setAttribute("aria-hidden", "true");
              actionFrame.tabIndex = -1;
              actionFrame.style.cssText =
                     "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";

              document.body.appendChild(actionFrame);
       }

       actionFrame.src = `mivo://window/${action}?t=${Date.now()}`;
}

export function desktopWindowAction(action: DesktopWindowAction): void {
       signal(action);
}

export function setDesktopTitlebarVisible(visible: boolean): void {
       signal(visible ? "reveal-on" : "reveal-off");
}
