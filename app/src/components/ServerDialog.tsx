import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "./Icon";
import { ServerEndpointSettings } from "./ServerEndpointSettings";

const [open, setOpen] = createSignal(false);

/** Opened from the sign-in screen (web) or the desktop title bar. */
export function openServerDialog(): void {
       setOpen(true);
}

function ServerPanel() {
       const close = () => setOpen(false);

       onMount(() => {
              const onKeyDown = (event: KeyboardEvent) => {
                     if (event.key === "Escape") close();
              };
              window.addEventListener("keydown", onKeyDown);
              onCleanup(() => window.removeEventListener("keydown", onKeyDown));
       });

       return (
              <div
                     class="modal-backdrop server-dialog-backdrop"
                     onClick={(event) => {
                            if (event.target === event.currentTarget) close();
                     }}
              >
                     <div class="modal-card server-dialog" role="dialog" aria-modal="true" aria-labelledby="server-dialog-title">
                            <header class="modal-head">
                                   <div>
                                          <p class="eyebrow">Connection</p>
                                          <h2 id="server-dialog-title" class="modal-title">
                                                 Media server
                                          </h2>
                                          <p class="modal-copy">Point this app at a local or hosted Mivo server.</p>
                                   </div>
                                   <button type="button" class="icon-btn" onClick={close} aria-label="Close">
                                          <Icon name="close" size={17} />
                                   </button>
                            </header>
                            <div class="modal-body">
                                   <ServerEndpointSettings />
                            </div>
                     </div>
              </div>
       );
}

export function ServerDialog() {
       return (
              <Show when={open()}>
                     <ServerPanel />
              </Show>
       );
}
