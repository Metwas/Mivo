import {
       setDesktopTitlebarVisible,
       desktopWindowAction,
       isDesktopWindow,
} from "../lib/desktopWindow";

import { bigScreenOpen, toggleBigScreen } from "../lib/bigscreen";
import { user } from "../lib/auth";
import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { Icon } from "./Icon";
import { openServerDialog } from "./ServerDialog";

/** Matches the bar's width; keep in sync with TITLEBAR_CONTROLS_WIDTH in the desktop shell. */
const WIDTH_ZONE = 250;
const REVEAL_ZONE = 15;
const HIDE_ZONE = 58;

/** Mounted once at the root so it's available on every screen, including sign-in. */
export function DesktopTitlebar() {
       const [enabled, setEnabled] = createSignal(isDesktopWindow());
       const [visible, setVisible] = createSignal(false);
       const [max, setMax] = createSignal(false);
       let hideTimer: number = 0;

       const reveal = () => {
              window.clearTimeout(hideTimer);
              setVisible(true);
       };

       const conceal = () => {
              window.clearTimeout(hideTimer);
              hideTimer = window.setTimeout(() => setVisible(false), 60);
       };

       onMount(() => {
              setEnabled(isDesktopWindow());

              if (!isDesktopWindow()) {
                     return;
              }

              const onPointerMove = (event: PointerEvent) => {
                     if (event.pointerType === "touch") {
                            return;
                     }

                     const inZone = window.innerWidth - event.clientX < WIDTH_ZONE;
                     if (event.clientY <= REVEAL_ZONE && inZone) {
                            reveal();
                     } else if (visible() && (event.clientY > HIDE_ZONE || !inZone)) {
                            conceal();
                     }
              };

              const onBlur = () => setVisible(false);
              const onMouseLeave = () => setVisible(false);

              window.addEventListener("pointermove", onPointerMove, { passive: true });
              window.addEventListener("blur", onBlur);

              document.documentElement.addEventListener("mouseleave", onMouseLeave);

              onCleanup(() => {
                     window.clearTimeout(hideTimer);

                     window.removeEventListener("pointermove", onPointerMove);
                     window.removeEventListener("blur", onBlur);

                     document.documentElement.removeEventListener("mouseleave", onMouseLeave);
                     setDesktopTitlebarVisible(false);
              });
       });

       createEffect(() => {
              setDesktopTitlebarVisible(visible());
       });

       return (
              <Show when={enabled()}>
                     <div class="desktop-titlebar" classList={{ visible: visible() }} aria-hidden={!visible()}>
                            <div class="desktop-titlebar-controls">
                                   <Show when={user()}>
                                          <button
                                                 type="button"
                                                 class="desktop-titlebar-btn"
                                                 classList={{ active: bigScreenOpen() }}
                                                 tabindex={visible() ? 0 : -1}
                                                 aria-label={bigScreenOpen() ? "Exit big screen" : "Big screen"}
                                                 aria-pressed={bigScreenOpen()}
                                                 title={bigScreenOpen() ? "Exit big screen" : "Big screen"}
                                                 onClick={toggleBigScreen}
                                          >
                                                 <Icon name="tv" size={15} />
                                          </button>
                                   </Show>
                                   <button
                                          type="button"
                                          class="desktop-titlebar-btn"
                                          tabindex={visible() ? 0 : -1}
                                          aria-label="Server settings"
                                          title="Server settings"
                                          onClick={openServerDialog}
                                   >
                                          <Icon name="settings" size={14} />
                                   </button>
                                   <span class="desktop-titlebar-divider" aria-hidden="true" />
                                   <button
                                          type="button"
                                          class="desktop-titlebar-btn"
                                          tabindex={visible() ? 0 : -1}
                                          aria-label="Minimize"
                                          title="Minimize"
                                          onClick={() => desktopWindowAction("minimize")}
                                   >
                                          <Icon name="minus" size={14} />
                                   </button>
                                   <button
                                          type="button"
                                          class="desktop-titlebar-btn"
                                          tabindex={visible() ? 0 : -1}
                                          aria-label="Toggle fullscreen"
                                          title="Toggle fullscreen"
                                          onClick={() => { setMax(!max()); desktopWindowAction(max() ? 'fullscreen' : "maximize") }}
                                   >
                                          <Icon name={max() ? 'minus' : 'maximize'} size={13} />
                                   </button>
                                   <button
                                          type="button"
                                          class="desktop-titlebar-btn close"
                                          tabindex={visible() ? 0 : -1}
                                          aria-label="Close"
                                          title="Close"
                                          onClick={() => desktopWindowAction("close")}
                                   >
                                          <Icon name="close" size={14} />
                                   </button>
                            </div>
                     </div>
              </Show>
       );
}
