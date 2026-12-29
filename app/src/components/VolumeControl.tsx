import { muted, setVolume, toggleMute, volume } from "../lib/player";
import { Icon } from "./Icon";

/** How much one arrow press or wheel notch changes the volume. */
const STEP = 0.05;

/** A mute button and a slim volume bar for music. Click, drag, scroll or use the arrow keys. */
export function VolumeControl(props: { class?: string; /** Joins big screen arrow and gamepad navigation. */ nav?: boolean }) {
       let bar: HTMLDivElement | undefined;
       const level = () => (muted() ? 0 : volume());
       const percent = () => Math.round(level() * 100);
       const nav = () => (props.nav ? "" : undefined);

       const fromPointer = (event: PointerEvent) => {
              if (!bar) return;
              const rect = bar.getBoundingClientRect();
              setVolume((event.clientX - rect.left) / rect.width);
       };

       return (
              <div class={`volume-quick ${props.class ?? ""}`}>
                     <button
                            type="button"
                            class="volume-quick-mute"
                            data-nav={nav()}
                            aria-label={muted() ? "Unmute" : "Mute"}
                            title={muted() ? "Unmute" : "Mute"}
                            onClick={toggleMute}
                     >
                            <Icon name={level() === 0 ? "volumeOff" : "volume"} size={16} />
                     </button>
                     <div
                            ref={bar}
                            class="volume-quick-bar"
                            role="slider"
                            tabindex={0}
                            data-nav={nav()}
                            aria-label="Volume"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={percent()}
                            aria-valuetext={`${percent()}%`}
                            title={`Volume ${percent()}%`}
                            onPointerDown={(event) => {
                                   event.currentTarget.setPointerCapture(event.pointerId);
                                   fromPointer(event);
                            }}
                            onPointerMove={(event) => {
                                   if (event.currentTarget.hasPointerCapture(event.pointerId)) fromPointer(event);
                            }}
                            onWheel={(event) => {
                                   event.preventDefault();
                                   setVolume(level() - Math.sign(event.deltaY) * STEP);
                            }}
                            onKeyDown={(event) => {
                                   const keys: Record<string, number> = {
                                          ArrowLeft: level() - STEP,
                                          ArrowRight: level() + STEP,
                                          Home: 0,
                                          End: 1,
                                   };
                                   // Up and down stay free for big screen navigation.
                                   if (!props.nav) {
                                          keys.ArrowDown = level() - STEP;
                                          keys.ArrowUp = level() + STEP;
                                   }
                                   const next = keys[event.key];
                                   if (next === undefined) return;
                                   event.preventDefault();
                                   event.stopPropagation();
                                   setVolume(next);
                            }}
                     >
                            <span class="volume-quick-fill" style={{ width: `${percent()}%` }} />
                     </div>
              </div>
       );
}
