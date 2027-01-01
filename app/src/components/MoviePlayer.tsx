import { createEffect, createMemo, createSignal, on, onCleanup, onMount, Show } from "solid-js";
import { createEnhancer, enhanceEnabled, setEnhanceEnabled, type EnhanceSize } from "../lib/enhance";
import { formatDuration } from "../lib/format";
import type { MediaItem } from "../lib/types";
import { markPlayed, resumePosition, saveProgress } from "../lib/watch";
import { conversionLabel } from "../lib/library";
import { Icon } from "./Icon";

/** Seconds skipped by the arrow keys, the D-pad and the skip buttons. */
const SKIP = 10;
/** Controls hide after this long without input while playing. */
const IDLE_MS = 3000;
/** How often the position is saved while playing. */
const SAVE_MS = 5000;
/** The next episode card shows this many seconds before the end. */
const UP_NEXT_AT = 15;
/** Episodes shorter than this only show the card once they end. */
const UP_NEXT_MIN_LENGTH = 60;
/** Seconds the card counts down before the next episode starts. */
const COUNTDOWN = 10;

interface MoviePlayerProps {
       item: MediaItem;
       /** For a series episode: the series name and episode, shown under the title. */
       subtitle?: string;
       /** The episode after this one, if any. */
       next?: { item: MediaItem; label: string };
       onNext?: () => void;
       onClose: () => void;
}

/** Full-screen video player for big screen: large controls, remote and gamepad keys, resumes where you left off. */
export function MoviePlayer(props: MoviePlayerProps) {
       let video: HTMLVideoElement | undefined;
       let canvas: HTMLCanvasElement | undefined;
       let enhancer: ReturnType<typeof createEnhancer> = null;
       let track: HTMLDivElement | undefined;
       let idleTimer = 0;
       let lastSave = 0;

       const [playing, setPlaying] = createSignal(false);
       const [time, setTime] = createSignal(0);
       const [duration, setDuration] = createSignal(props.item.duration ?? 0);
       const [buffered, setBuffered] = createSignal(0);
       const [waiting, setWaiting] = createSignal(true);
       const [muted, setMuted] = createSignal(false);
       const [chrome, setChrome] = createSignal(true);
       const [ended, setEnded] = createSignal(false);
       const [enhanceSize, setEnhanceSize] = createSignal<EnhanceSize | null>(null);
       /** False when the GPU path isn't available, so the switch is hidden. */
       const [canEnhance, setCanEnhance] = createSignal(true);
       const enhancing = () => enhanceEnabled() && canEnhance() && enhanceSize() !== null;

       /* ------------------------------ Up next ------------------------------ */

       const [dismissed, setDismissed] = createSignal(false);
       const [countdown, setCountdown] = createSignal(COUNTDOWN);
       let upNextButton: HTMLButtonElement | undefined;
       /** True near the end of an episode that has a next one, until "Watch credits" is pressed. */
       // A memo, so the countdown below restarts only when the card appears or goes, not on every time update.
       const upNext = createMemo(() => {
              if (!props.next || dismissed()) return false;
              if (ended()) return true;
              const length = duration();
              return length >= UP_NEXT_MIN_LENGTH && length - time() <= UP_NEXT_AT;
       });

       const playNext = () => {
              if (!props.next || !props.onNext) return;
              save();
              props.onNext();
       };

       // Count down while the card is up and the video plays (or has ended); pausing holds it.
       createEffect(() => {
              if (!upNext()) {
                     setCountdown(COUNTDOWN);
                     return;
              }
              if (!playing() && !ended()) return;
              let last = performance.now();
              const timer = window.setInterval(() => {
                     const now = performance.now();
                     const elapsed = (now - last) / 1000;
                     last = now;
                     const left = Math.max(0, countdown() - elapsed);
                     if (left <= 0) {
                            window.clearInterval(timer);
                            playNext();
                     } else {
                            setCountdown(left);
                     }
              }, 100);
              onCleanup(() => window.clearInterval(timer));
       });

       // The card takes focus so A or Enter starts the next episode.
       createEffect(
              on(upNext, (shown) => {
                     if (!shown) return;
                     setChrome(true);
                     requestAnimationFrame(() => upNextButton?.focus({ preventScroll: true }));
              }),
       );

       // Seeking back out of the last seconds brings the card back next time.
       createEffect(() => {
              if (dismissed() && duration() - time() > UP_NEXT_AT + 1 && !ended()) setDismissed(false);
       });

       const toggleEnhance = () => {
              setEnhanceEnabled(!enhanceEnabled());
              wake();
       };

       // Run the GPU pass only while the switch is on.
       createEffect(() => {
              if (!enhancer) return;
              if (enhanceEnabled()) enhancer.start();
              else enhancer.stop();
       });

       const save = () => {
              if (video && video.currentTime > 0) saveProgress(props.item.id, video.currentTime, video.duration);
       };

       const wake = () => {
              setChrome(true);
              window.clearTimeout(idleTimer);
              idleTimer = window.setTimeout(() => {
                     if (playing() && !upNext()) setChrome(false);
              }, IDLE_MS);
       };

       const toggle = () => {
              if (!video) return;
              if (video.paused) void video.play().catch(() => undefined);
              else video.pause();
              wake();
       };

       const seekTo = (seconds: number) => {
              if (!video || !Number.isFinite(video.duration)) return;
              video.currentTime = Math.max(0, Math.min(video.duration - 0.1, seconds));
              setTime(video.currentTime);
              setEnded(false);
              wake();
       };

       const close = () => {
              save();
              props.onClose();
       };

       const seekFromPointer = (event: PointerEvent) => {
              if (!track) return;
              const rect = track.getBoundingClientRect();
              seekTo(((event.clientX - rect.left) / rect.width) * duration());
       };

       onMount(() => {
              markPlayed(props.item.id);

              if (canvas && video) {
                     enhancer = createEnhancer(canvas, video, (size) => {
                            setEnhanceSize(size);
                            if (!size && enhancer?.failed) setCanEnhance(false);
                     });
                     if (!enhancer) setCanEnhance(false);
                     else if (enhanceEnabled()) enhancer.start();
              }

              // Capture runs before big screen's own navigation, which pauses while the player is open.
              const onKeyDown = (event: KeyboardEvent) => {
                     if (event.ctrlKey || event.metaKey || event.altKey) return;
                     const onButton = (document.activeElement as HTMLElement | null)?.closest(".bs-player button");
                     switch (event.key) {
                            case "Escape":
                            case "Backspace":
                            case "BrowserBack":
                                   close();
                                   break;
                            case " ":
                            case "Enter":
                            case "MediaPlayPause":
                                   // Enter on a focused control presses that control instead.
                                   if (event.key === "Enter" && onButton && chrome()) return;
                                   toggle();
                                   break;
                            case "ArrowLeft":
                            case "MediaTrackPrevious":
                                   seekTo(time() - SKIP);
                                   break;
                            case "ArrowRight":
                            case "MediaTrackNext":
                                   seekTo(time() + SKIP);
                                   break;
                            case "ArrowUp":
                            case "ArrowDown":
                                   wake();
                                   break;
                            case "e":
                            case "E":
                                   if (canEnhance()) toggleEnhance();
                                   break;
                            case "n":
                            case "N":
                                   if (!props.next) return;
                                   playNext();
                                   break;
                            case "m":
                            case "M":
                                   if (video) video.muted = !video.muted;
                                   wake();
                                   break;
                            default:
                                   return;
                     }
                     event.preventDefault();
                     event.stopImmediatePropagation();
              };

              window.addEventListener("keydown", onKeyDown, true);
              wake();

              onCleanup(() => {
                     save();
                     enhancer?.stop();
                     window.clearTimeout(idleTimer);
                     window.removeEventListener("keydown", onKeyDown, true);
              });
       });

       const percent = (value: number) => (duration() > 0 ? `${Math.min(100, (value / duration()) * 100)}%` : "0%");

       return (
              <div
                     class="bs-player"
                     classList={{ idle: !chrome(), enhanced: enhancing() }}
                     role="dialog"
                     aria-label={props.item.name}
                     onPointerMove={wake}
              >
                     <video
                            ref={video}
                            src={props.item.src}
                            poster={props.item.poster ?? props.item.thumbnail}
                            autoplay
                            playsinline
                            onClick={toggle}
                            onLoadedMetadata={(event) => {
                                   const element = event.currentTarget;
                                   setDuration(element.duration);
                                   const resume = resumePosition(props.item.id);
                                   if (resume > 0 && resume < element.duration) element.currentTime = resume;
                                   // Start explicitly: the autoplay attribute alone doesn't always fire. If the browser
                                   // still refuses, the controls stay up with the play button.
                                   void element.play().catch(() => setChrome(true));
                            }}
                            onSeeked={() => enhancer?.redraw()}
                            onTimeUpdate={(event) => {
                                   const element = event.currentTarget;
                                   setTime(element.currentTime);
                                   if (element.buffered.length > 0) setBuffered(element.buffered.end(element.buffered.length - 1));
                                   if (Date.now() - lastSave > SAVE_MS) {
                                          lastSave = Date.now();
                                          save();
                                   }
                            }}
                            onPlay={() => {
                                   setPlaying(true);
                                   setEnded(false);
                                   wake();
                            }}
                            onPause={() => {
                                   setPlaying(false);
                                   setChrome(true);
                                   save();
                            }}
                            onWaiting={() => setWaiting(true)}
                            onPlaying={() => setWaiting(false)}
                            onCanPlay={() => setWaiting(false)}
                            onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
                            onEnded={() => {
                                   setEnded(true);
                                   setChrome(true);
                                   save();
                            }}
                     />

                     <canvas ref={canvas} class="bs-player-canvas" aria-hidden="true" onClick={toggle} />

                     <div class="bs-player-shade" aria-hidden="true" />

                     <header class="bs-player-top">
                            <button type="button" class="bs-player-btn" aria-label="Back" onClick={close}>
                                   <Icon name="chevronLeft" size={26} />
                            </button>
                            <div class="bs-player-title">
                                   <strong>{props.item.name}</strong>
                                   <Show when={props.subtitle}>{(text) => <span>{text()}</span>}</Show>
                                   <Show when={enhancing() && enhanceSize()}>
                                          {(size) => (
                                                 <span class="bs-player-enhanced">
                                                        <Icon name="sparkles" size={13} />
                                                        Enhanced {size().source.height}p → {size().output.height}p
                                                 </span>
                                          )}
                                   </Show>
                                   <Show when={props.item.processing}>
                                          <span>{conversionLabel(props.item.id)}: playback may not work until it's done</span>
                                   </Show>
                                   <Show when={props.item.conversionFailed}>
                                          <span>Couldn't convert this video, so it may not play here</span>
                                   </Show>
                            </div>
                     </header>

                     <Show when={waiting() && !ended()}>
                            <span class="bs-player-spinner" aria-hidden="true" />
                     </Show>

                     <Show when={upNext() && props.next}>
                            {(next) => (
                                   <aside class="bs-upnext" aria-label="Next episode">
                                          <div class="bs-upnext-art">
                                                 <Show when={next().item.thumbnail ?? next().item.poster}>
                                                        {(src) => <img src={src()} alt="" />}
                                                 </Show>
                                          </div>
                                          <div class="bs-upnext-text">
                                                 <small>Next episode · {next().label}</small>
                                                 <strong>{next().item.name}</strong>
                                          </div>
                                          <div class="bs-upnext-actions">
                                                 <button
                                                        ref={upNextButton}
                                                        type="button"
                                                        class="bs-upnext-play"
                                                        style={{ "--upnext-progress": `${((COUNTDOWN - countdown()) / COUNTDOWN) * 100}%` }}
                                                        onClick={playNext}
                                                 >
                                                        <Icon name="play" size={18} />
                                                        <span>Play in {Math.ceil(countdown())}</span>
                                                 </button>
                                                 <button
                                                        type="button"
                                                        class="bs-upnext-dismiss"
                                                        onClick={() => {
                                                               setDismissed(true);
                                                               wake();
                                                        }}
                                                 >
                                                        Watch credits
                                                 </button>
                                          </div>
                                   </aside>
                            )}
                     </Show>

                     <Show when={ended() && !upNext()}>
                            <button type="button" class="bs-player-replay" onClick={() => seekTo(0)}>
                                   <Icon name="rewind" size={30} />
                                   Watch again
                            </button>
                     </Show>

                     <footer class="bs-player-bottom">
                            <div
                                   ref={track}
                                   class="bs-player-track"
                                   onPointerDown={(event) => {
                                          event.currentTarget.setPointerCapture(event.pointerId);
                                          seekFromPointer(event);
                                   }}
                                   onPointerMove={(event) => {
                                          if (event.buttons & 1) seekFromPointer(event);
                                   }}
                            >
                                   <span class="bs-player-buffered" style={{ width: percent(buffered()) }} />
                                   <span class="bs-player-played" style={{ width: percent(time()) }} />
                                   <span class="bs-player-thumb" style={{ left: percent(time()) }} />
                            </div>

                            <div class="bs-player-controls">
                                   <button type="button" class="bs-player-btn primary" aria-label={playing() ? "Pause" : "Play"} onClick={toggle}>
                                          <Icon name={playing() ? "pause" : "play"} size={30} />
                                   </button>
                                   <button type="button" class="bs-player-btn" aria-label={`Back ${SKIP} seconds`} onClick={() => seekTo(time() - SKIP)}>
                                          <Icon name="rewind" size={24} />
                                   </button>
                                   <button type="button" class="bs-player-btn" aria-label={`Forward ${SKIP} seconds`} onClick={() => seekTo(time() + SKIP)}>
                                          <Icon name="forward" size={24} />
                                   </button>
                                   <button
                                          type="button"
                                          class="bs-player-btn"
                                          aria-label={muted() ? "Unmute" : "Mute"}
                                          onClick={() => {
                                                 if (video) video.muted = !video.muted;
                                                 wake();
                                          }}
                                   >
                                          <Icon name={muted() ? "volumeOff" : "volume"} size={24} />
                                   </button>
                                   <Show when={canEnhance()}>
                                          <button
                                                 type="button"
                                                 class="bs-player-btn bs-player-enhance"
                                                 classList={{ on: enhanceEnabled() }}
                                                 aria-pressed={enhanceEnabled()}
                                                 aria-label="Enhance picture"
                                                 title="Enhance picture (E)"
                                                 onClick={toggleEnhance}
                                          >
                                                 <Icon name="sparkles" size={22} />
                                          </button>
                                   </Show>
                                   <Show when={props.next}>
                                          <button type="button" class="bs-player-btn" aria-label="Next episode" title="Next episode (N)" onClick={playNext}>
                                                 <Icon name="skipForward" size={24} />
                                          </button>
                                   </Show>
                                   <span class="bs-player-time">
                                          {formatDuration(time())} <span>/ {formatDuration(duration())}</span>
                                   </span>
                                   <span class="bs-player-hint">
                                          <kbd>←</kbd>
                                          <kbd>→</kbd> {SKIP}s <kbd>E</kbd> enhance
                                   </span>
                            </div>
                     </footer>
              </div>
       );
}
