import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { collectionName } from "../lib/collections";
import { extensionOf, formatBytes, formatDate, formatDuration } from "../lib/format";
import { toggleFavorite } from "../lib/library";
import type { MediaItem } from "../lib/types";
import { Icon } from "./Icon";

/** The interface hides after this long without input. */
const IDLE_MS = 3200;
/** Thumbnails shown on each side of the current one in the filmstrip. */
const STRIP_SIDE = 6;
/** Closest zoom, as a multiple of the photo fitted to the screen. */
const MAX_ZOOM = 6;
/** Each zoom key, trigger or shoulder press multiplies or divides by this. */
const ZOOM_STEP = 1.5;
/** Each arrow or D-pad press while zoomed moves this share of the screen. */
const PAN_STEP = 0.2;

function clamp(value: number, min: number, max: number): number {
       return Math.min(max, Math.max(min, value));
}

interface View {
       scale: number;
       /** Offset of the photo's centre from the screen's centre, in screen pixels. */
       x: number;
       y: number;
}

const FITTED: View = { scale: 1, x: 0, y: 0 };
/** How long each photo shows in a slideshow. */
const SLIDE_MS = 5000;
/** Shared with the desktop slideshow, so the loop choice carries over. */
const LOOP_KEY = "mivo:playlistLoop";

function readLoop(): boolean {
       try {
              return localStorage.getItem(LOOP_KEY) === "true";
       } catch {
              return false;
       }
}

interface BigScreenViewerProps {
       /** Ids of the items the viewer steps through, in order. */
       queue: string[];
       /** The id shown first. */
       startId: string;
       /** Looks items up by id, so favourites and edits show as they change. */
       lookup: (id: string) => MediaItem | undefined;
       /** Plays the queue as a slideshow with this title: photos advance on a timer, videos when they end. */
       slideshow?: string;
       /** Called with the id that was showing when the viewer closed. */
       onClose: (lastId: string) => void;
}

function art(item: MediaItem): string | undefined {
       return item.thumbnail ?? item.poster ?? (item.kind === "photo" ? item.src : undefined);
}

/** File format of an item. Library file URLs carry the stored file name's ending in their `v` parameter. */
function formatOf(item: MediaItem): string {
       const [path, query = ""] = item.src.split("?");
       const stored = new URLSearchParams(query).get("v") ?? "";
       return extensionOf(stored) || extensionOf(path.split("/").pop() ?? "") || (item.kind === "video" ? "MP4" : "JPG");
}

function pad(value: number, width: number): string {
       return String(value).padStart(width, "0");
}

function Fact(props: { label: string; value: string | undefined }) {
       return (
              <Show when={props.value}>
                     <div class="bs-viewer-fact">
                            <dt>{props.label}</dt>
                            <dd>{props.value}</dd>
                     </div>
              </Show>
       );
}

/** Full-screen photo and video viewer for big screen, driven by arrows, a remote or a gamepad. */
export function BigScreenViewer(props: BigScreenViewerProps) {
       const queue = createMemo(() => props.queue.filter((id) => props.lookup(id)));
       const [index, setIndex] = createSignal(Math.max(0, props.queue.indexOf(props.startId)));
       /** -1 when the last step went back, 1 when it went forward, for the slide direction. */
       const [direction, setDirection] = createSignal(0);
       const [chrome, setChrome] = createSignal(true);
       const [info, setInfo] = createSignal(false);
       const [loaded, setLoaded] = createSignal(false);
       const [playing, setPlaying] = createSignal(false);
       const [progress, setProgress] = createSignal(0);
       const [view, setView] = createSignal<View>(FITTED);
       const [running, setRunning] = createSignal(Boolean(props.slideshow));
       const [loop, setLoop] = createSignal(readLoop());
       const [slide, setSlide] = createSignal(0);
       let slideElapsed = 0;
       const [dragging, setDragging] = createSignal(false);
       let video: HTMLVideoElement | undefined;
       let stage: HTMLDivElement | undefined;
       let image: HTMLImageElement | undefined;
       let idleTimer = 0;

       // A memo, so library updates such as a favourite don't count as a new item.
       const id = createMemo(() => queue()[Math.min(index(), queue().length - 1)]);
       const item = () => props.lookup(id() ?? "");
       const total = () => queue().length;
       const width = () => Math.max(2, String(total()).length);

       // Keep the same item showing when the queue changes under it, such as after a delete.
       createEffect(
              on(queue, (list, previous) => {
                     if (!previous) return;
                     const last = previous[index()];
                     const at = last ? list.indexOf(last) : -1;
                     if (at >= 0) setIndex(at);
                     else if (list.length === 0) props.onClose(last ?? props.startId);
                     else setIndex(Math.min(index(), list.length - 1));
              }),
       );

       const wake = () => {
              setChrome(true);
              window.clearTimeout(idleTimer);
              idleTimer = window.setTimeout(() => {
                     // Leave the interface up while details are open or a video is paused.
                     if (info()) return;
                     if (item()?.kind === "video" && !playing()) return;
                     setChrome(false);
              }, IDLE_MS);
       };

       const step = (delta: number) => {
              const count = total();
              if (count < 2) return;
              setDirection(delta < 0 ? -1 : 1);
              setIndex((current) => (current + delta + count) % count);
              wake();
       };

       const jump = (to: number) => {
              if (to === index()) return;
              setDirection(to < index() ? -1 : 1);
              setIndex(to);
              wake();
       };

       const close = () => props.onClose(id() ?? props.startId);

       const favorite = () => {
              const current = item();
              if (current) toggleFavorite(current.id);
              wake();
       };

       const togglePlayback = () => {
              if (!video) return;
              if (video.paused) void video.play().catch(() => undefined);
              else video.pause();
              wake();
       };

       /* ------------------------------ Slideshow ------------------------------ */

       /** Moves to the next item on its own; past the last one it loops or ends the slideshow. */
       const advance = () => {
              if (index() < total() - 1 || loop()) {
                     setDirection(0);
                     setIndex((current) => (current + 1) % total());
              } else {
                     close();
              }
       };

       const toggleRunning = () => {
              const next = !running();
              setRunning(next);
              if (item()?.kind === "video" && video) {
                     if (next) void video.play().catch(() => undefined);
                     else video.pause();
              }
              wake();
       };

       const toggleLoop = () => {
              const next = !loop();
              setLoop(next);
              try {
                     localStorage.setItem(LOOP_KEY, String(next));
              } catch {
                     // Still applies for this session.
              }
              wake();
       };

       /** The bar along the bottom: the photo's time on screen, or how far the video has played. */
       const slideProgress = () => (item()?.kind === "video" ? progress() : slide());

       /* ------------------------------ Zoom ------------------------------ */

       const zoomed = () => view().scale > 1.01;
       const canZoom = () => item()?.kind === "photo";

       /** The photo's size on screen at 1×, fitted inside the stage. */
       const fitted = () => {
              const box = stage?.getBoundingClientRect();
              if (!box || box.width === 0) return null;
              const width = image?.naturalWidth || item()?.width || box.width;
              const height = image?.naturalHeight || item()?.height || box.height;
              const fit = Math.min(box.width / width, box.height / height);
              return { box, width: width * fit, height: height * fit };
       };

       /** Keeps the zoomed photo covering the screen: no panning past its edges. */
       const limit = (scale: number, x: number, y: number): View => {
              const size = fitted();
              if (!size || scale <= 1.01) return FITTED;
              const maxX = Math.max(0, (size.width * scale - size.box.width) / 2);
              const maxY = Math.max(0, (size.height * scale - size.box.height) / 2);
              return { scale, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
       };

       /** Zooms to a scale, keeping the point (px, py) from the stage centre in place. */
       const zoomTo = (scale: number, px = 0, py = 0) => {
              if (!canZoom()) return;
              const current = view();
              const next = clamp(scale, 1, MAX_ZOOM);
              const ratio = next / current.scale;
              setView(limit(next, px - (px - current.x) * ratio, py - (py - current.y) * ratio));
              wake();
       };

       const zoomBy = (factor: number) => zoomTo(view().scale * factor);
       const resetZoom = () => setView(FITTED);

       const pan = (dx: number, dy: number) => {
              const box = stage?.getBoundingClientRect();
              if (!box) return;
              const current = view();
              setView(limit(current.scale, current.x + dx * box.width * PAN_STEP, current.y + dy * box.height * PAN_STEP));
       };

       /** A pointer's position relative to the stage centre. */
       const fromCentre = (event: MouseEvent): [number, number] => {
              const box = stage!.getBoundingClientRect();
              return [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
       };

       let drag: { id: number; startX: number; startY: number; x: number; y: number } | null = null;

       // The stage narrows when details open; keep the zoomed photo within its edges.
       createEffect(
              on(info, () => {
                     window.setTimeout(() => {
                            const current = view();
                            setView(limit(current.scale, current.x, current.y));
                     }, 450);
              }, { defer: true }),
       );

       // Reset per item, and load its neighbours so stepping through feels instant.
       createEffect(
              on(id, () => {
                     resetZoom();
                     slideElapsed = 0;
                     setSlide(0);
                     setLoaded(false);
                     setProgress(0);
                     const list = queue();
                     for (const offset of [1, -1, 2]) {
                            const next = props.lookup(list[(index() + offset + list.length) % list.length]);
                            if (next?.kind === "photo") new Image().src = next.src;
                     }
              }),
       );

       // Each photo's timer runs once it has loaded, and holds while paused, zoomed or showing details.
       createEffect(() => {
              if (!props.slideshow || item()?.kind !== "photo") return;
              if (!loaded() || !running() || zoomed() || info()) return;
              let last = performance.now();
              const timer = window.setInterval(() => {
                     const now = performance.now();
                     slideElapsed += now - last;
                     last = now;
                     const value = Math.min(1, slideElapsed / SLIDE_MS);
                     setSlide(value);
                     if (value >= 1) {
                            window.clearInterval(timer);
                            advance();
                     }
              }, 50);
              onCleanup(() => window.clearInterval(timer));
       });

       // A thumbnail that is already cached fires load before the handler can see it.
       const watchImage = (element: HTMLImageElement) => {
              if (element.complete && element.naturalWidth > 0) setLoaded(true);
       };

       onMount(() => {
              (document.activeElement as HTMLElement | null)?.blur();
              wake();

              const onKeyDown = (event: KeyboardEvent) => {
                     if (event.ctrlKey || event.metaKey || event.altKey) return;
                     const current = item();
                     switch (event.key) {
                            // While zoomed, the arrows move around the photo instead.
                            case "ArrowLeft":
                                   if (zoomed()) pan(1, 0);
                                   else step(-1);
                                   break;
                            case "ArrowRight":
                                   if (zoomed()) pan(-1, 0);
                                   else step(1);
                                   break;
                            case "ArrowUp":
                                   if (zoomed()) {
                                          pan(0, 1);
                                          break;
                                   }
                                   setInfo(true);
                                   wake();
                                   break;
                            case "ArrowDown":
                                   if (zoomed()) pan(0, -1);
                                   else if (info()) setInfo(false);
                                   else setChrome(false);
                                   break;
                            case "+":
                            case "=":
                                   zoomBy(ZOOM_STEP);
                                   break;
                            case "-":
                            case "_":
                                   zoomBy(1 / ZOOM_STEP);
                                   break;
                            case "0":
                                   resetZoom();
                                   wake();
                                   break;
                            case "Escape":
                            case "Backspace":
                            case "BrowserBack":
                                   if (info()) {
                                          setInfo(false);
                                          wake();
                                   } else if (zoomed()) {
                                          resetZoom();
                                          wake();
                                   } else {
                                          close();
                                   }
                                   break;
                            case "l":
                            case "L":
                                   if (!props.slideshow) return;
                                   toggleLoop();
                                   break;
                            case "Enter":
                            case " ":
                                   if (props.slideshow) toggleRunning();
                                   else if (current?.kind === "video") togglePlayback();
                                   else if (chrome()) setChrome(false);
                                   else wake();
                                   break;
                            case "i":
                            case "I":
                                   setInfo((open) => !open);
                                   wake();
                                   break;
                            case "f":
                            case "F":
                                   favorite();
                                   break;
                            case "Home":
                                   jump(0);
                                   break;
                            case "End":
                                   jump(total() - 1);
                                   break;
                            default:
                                   return;
                     }
                     event.preventDefault();
                     event.stopPropagation();
              };

              window.addEventListener("keydown", onKeyDown);
              onCleanup(() => {
                     window.removeEventListener("keydown", onKeyDown);
                     window.clearTimeout(idleTimer);
              });
       });

       // The filmstrip shows a window of thumbnails around the current item.
       const strip = createMemo(() => {
              const list = queue();
              const at = index();
              const start = Math.max(0, Math.min(at - STRIP_SIDE, list.length - STRIP_SIDE * 2 - 1));
              const end = Math.min(list.length, start + STRIP_SIDE * 2 + 1);
              const entries: { id: string; at: number }[] = [];
              for (let i = start; i < end; i++) entries.push({ id: list[i], at: i });
              return entries;
       });

       const date = (current: MediaItem) =>
              new Date(current.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

       return (
              <div
                     class="bs-viewer"
                     classList={{ idle: !chrome(), "info-open": info() }}
                     role="dialog"
                     aria-modal="true"
                     aria-label="Viewer"
                     onPointerMove={wake}
                     onPointerDown={wake}
              >
                     <Show when={item()}>
                            {(current) => (
                                   <>
                                          {/* A soft, blurred copy fills the edges around photos that don't match the screen. */}
                                          <div class="bs-viewer-ambient" aria-hidden="true">
                                                 <For each={[art(current())]}>
                                                        {(src) => (
                                                               <Show when={src}>
                                                                      <img src={src} alt="" decoding="async" />
                                                               </Show>
                                                        )}
                                                 </For>
                                          </div>

                                          <div
                                                 ref={stage}
                                                 class="bs-viewer-stage"
                                                 classList={{ zoomed: zoomed(), dragging: dragging() }}
                                                 onWheel={(event) => {
                                                        if (!canZoom()) return;
                                                        event.preventDefault();
                                                        const [px, py] = fromCentre(event);
                                                        zoomTo(view().scale * Math.exp(-event.deltaY * 0.0018), px, py);
                                                 }}
                                                 onDblClick={(event) => {
                                                        if (!canZoom()) return;
                                                        if (zoomed()) {
                                                               resetZoom();
                                                               wake();
                                                        } else {
                                                               const [px, py] = fromCentre(event);
                                                               zoomTo(2.5, px, py);
                                                        }
                                                 }}
                                                 onPointerDown={(event) => {
                                                        if (!zoomed() || event.button !== 0) return;
                                                        event.currentTarget.setPointerCapture(event.pointerId);
                                                        drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: view().x, y: view().y };
                                                        setDragging(true);
                                                 }}
                                                 onPointerMove={(event) => {
                                                        if (!drag || drag.id !== event.pointerId) return;
                                                        setView(limit(view().scale, drag.x + event.clientX - drag.startX, drag.y + event.clientY - drag.startY));
                                                 }}
                                                 onPointerUp={() => {
                                                        drag = null;
                                                        setDragging(false);
                                                 }}
                                                 onPointerCancel={() => {
                                                        drag = null;
                                                        setDragging(false);
                                                 }}
                                                 onClick={(event) => {
                                                        if (event.target !== event.currentTarget) return;
                                                        if (chrome()) setChrome(false);
                                                        else wake();
                                                 }}
                                          >
                                                 <For each={[id()]}>
                                                        {() => (
                                                               <div
                                                                      class="bs-viewer-frame"
                                                                      classList={{
                                                                             "from-left": direction() < 0,
                                                                             "from-right": direction() > 0,
                                                                      }}
                                                               >
                                                                      <Show
                                                                             when={current().kind === "photo"}
                                                                             fallback={
                                                                                    <video
                                                                                           ref={video}
                                                                                           class="bs-viewer-media"
                                                                                           src={current().src}
                                                                                           poster={current().thumbnail ?? current().poster}
                                                                                           autoplay
                                                                                           playsinline
                                                                                           onPlay={() => {
                                                                                                  setPlaying(true);
                                                                                                  wake();
                                                                                           }}
                                                                                           onPause={() => {
                                                                                                  setPlaying(false);
                                                                                                  wake();
                                                                                           }}
                                                                                           onEnded={() => {
                                                                                                  if (props.slideshow && running()) advance();
                                                                                           }}
                                                                                           onTimeUpdate={(event) => {
                                                                                                  const element = event.currentTarget;
                                                                                                  if (element.duration > 0) setProgress(element.currentTime / element.duration);
                                                                                           }}
                                                                                           onClick={togglePlayback}
                                                                                    />
                                                                             }
                                                                      >
                                                                             <div
                                                                                    class="bs-viewer-zoom"
                                                                                    style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().scale})` }}
                                                                             >
                                                                             <Show when={current().thumbnail}>
                                                                                    {(thumb) => (
                                                                                           <img
                                                                                                  class="bs-viewer-media bs-viewer-preview"
                                                                                                  classList={{ hidden: loaded() }}
                                                                                                  src={thumb()}
                                                                                                  alt=""
                                                                                                  aria-hidden="true"
                                                                                                  draggable={false}
                                                                                           />
                                                                                    )}
                                                                             </Show>
                                                                             <img
                                                                                    ref={(element) => {
                                                                                           image = element;
                                                                                           watchImage(element);
                                                                                    }}
                                                                                    class="bs-viewer-media bs-viewer-image"
                                                                                    classList={{ loaded: loaded() }}
                                                                                    src={current().src}
                                                                                    alt={current().name}
                                                                                    draggable={false}
                                                                                    onLoad={() => setLoaded(true)}
                                                                             />
                                                                             </div>
                                                                      </Show>
                                                               </div>
                                                        )}
                                                 </For>
                                          </div>

                                          <div class="bs-viewer-shade" aria-hidden="true" />

                                          <header class="bs-viewer-top">
                                                 <div class="bs-viewer-title">
                                                        <Show when={props.slideshow}>
                                                               {(title) => (
                                                                      <small class="bs-viewer-kicker">
                                                                             <Icon name="play" size={11} fill />
                                                                             Slideshow · {title()}
                                                                      </small>
                                                               )}
                                                        </Show>
                                                        <strong>{current().name}</strong>
                                                        <span>
                                                               {date(current())}
                                                               <i>·</i>
                                                               {collectionName(current().collectionId)}
                                                        </span>
                                                 </div>
                                                 <div class="bs-viewer-tools">
                                                        <Show when={current().favorite}>
                                                               <span class="bs-viewer-fav" title="Favourite">
                                                                      <Icon name="heart" size={18} fill />
                                                               </span>
                                                        </Show>
                                                        <Show when={props.slideshow && !running()}>
                                                               <span class="bs-viewer-paused">
                                                                      <Icon name="pause" size={14} />
                                                                      Paused
                                                               </span>
                                                        </Show>
                                                        <Show when={zoomed()}>
                                                               <button type="button" class="bs-viewer-zoom-level" onClick={resetZoom} title="Back to fit (0)">
                                                                      <Icon name="search" size={15} />
                                                                      {Math.round(view().scale * 100)}%
                                                               </button>
                                                        </Show>
                                                        <span class="bs-viewer-count">
                                                               {pad(index() + 1, width())}
                                                               <i>/</i>
                                                               {pad(total(), width())}
                                                        </span>
                                                        <button type="button" class="bs-viewer-btn" onClick={close} aria-label="Close viewer">
                                                               <Icon name="close" size={22} />
                                                        </button>
                                                 </div>
                                          </header>

                                          <Show when={total() > 1}>
                                                 <button type="button" class="bs-viewer-nav prev" onClick={() => step(-1)} aria-label="Previous">
                                                        <Icon name="chevronLeft" size={30} />
                                                 </button>
                                                 <button type="button" class="bs-viewer-nav next" onClick={() => step(1)} aria-label="Next">
                                                        <Icon name="chevronRight" size={30} />
                                                 </button>
                                          </Show>

                                          <Show when={props.slideshow}>
                                                 <div class="bs-viewer-slidebar" aria-hidden="true">
                                                        <span style={{ transform: `scaleX(${slideProgress()})` }} />
                                                 </div>
                                          </Show>

                                          <footer class="bs-viewer-bottom">
                                                 <Show when={current().kind === "video" && !props.slideshow}>
                                                        <div class="bs-viewer-progress" aria-hidden="true">
                                                               <span style={{ transform: `scaleX(${progress()})` }} />
                                                        </div>
                                                 </Show>

                                                 <Show when={total() > 1}>
                                                        <div class="bs-viewer-strip">
                                                               <For each={strip()}>
                                                                      {(entry) => {
                                                                             const thumb = () => props.lookup(entry.id);
                                                                             return (
                                                                                    <button
                                                                                           type="button"
                                                                                           class="bs-viewer-thumb"
                                                                                           classList={{ active: entry.at === index() }}
                                                                                           onClick={() => jump(entry.at)}
                                                                                           aria-label={thumb()?.name ?? "Item"}
                                                                                    >
                                                                                           <Show when={thumb() && art(thumb()!)}>
                                                                                                  {(src) => <img src={src()} alt="" loading="lazy" decoding="async" draggable={false} />}
                                                                                           </Show>
                                                                                           <Show when={thumb()?.kind === "video"}>
                                                                                                  <span class="bs-viewer-thumb-play">
                                                                                                         <Icon name="play" size={12} fill />
                                                                                                  </span>
                                                                                           </Show>
                                                                                    </button>
                                                                             );
                                                                      }}
                                                               </For>
                                                        </div>
                                                 </Show>

                                                 <div class="bs-viewer-hints">
                                                        <Show
                                                               when={zoomed()}
                                                               fallback={
                                                                      <Show when={total() > 1}>
                                                                             <span>
                                                                                    <span class="bs-glyph">◀▶</span>
                                                                                    Browse
                                                                             </span>
                                                                      </Show>
                                                               }
                                                        >
                                                               <span>
                                                                      <span class="bs-glyph">✥</span>
                                                                      Move
                                                               </span>
                                                        </Show>
                                                        <Show when={current().kind === "photo"}>
                                                               <span class="bs-viewer-hint-pair">
                                                                      <button type="button" class="bs-viewer-hint" onClick={() => zoomBy(1 / ZOOM_STEP)} aria-label="Zoom out">
                                                                             <span class="bs-glyph">LT</span>
                                                                      </button>
                                                                      <button type="button" class="bs-viewer-hint" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Zoom in">
                                                                             <span class="bs-glyph">RT</span>
                                                                             Zoom
                                                                      </button>
                                                               </span>
                                                        </Show>
                                                        <Show
                                                               when={props.slideshow}
                                                               fallback={
                                                                      <button type="button" class="bs-viewer-hint" onClick={() => (current().kind === "video" ? togglePlayback() : setChrome(false))}>
                                                                             <span class="bs-glyph">A</span>
                                                                             {current().kind === "video" ? (playing() ? "Pause" : "Play") : "Hide"}
                                                                      </button>
                                                               }
                                                        >
                                                               <button type="button" class="bs-viewer-hint" onClick={toggleRunning}>
                                                                      <span class="bs-glyph">A</span>
                                                                      {running() ? "Pause" : "Play"}
                                                               </button>
                                                               <button type="button" class="bs-viewer-hint" classList={{ on: loop() }} onClick={toggleLoop}>
                                                                      <span class="bs-glyph">
                                                                             <Icon name="menu" size={11} />
                                                                      </span>
                                                                      {loop() ? "Looping" : "Play once"}
                                                               </button>
                                                        </Show>
                                                        <button type="button" class="bs-viewer-hint" onClick={favorite}>
                                                               <span class="bs-glyph">Y</span>
                                                               {current().favorite ? "Unfavourite" : "Favourite"}
                                                        </button>
                                                        <button
                                                               type="button"
                                                               class="bs-viewer-hint"
                                                               onClick={() => {
                                                                      setInfo((open) => !open);
                                                                      wake();
                                                               }}
                                                        >
                                                               <span class="bs-glyph">X</span>
                                                               Details
                                                        </button>
                                                        <button type="button" class="bs-viewer-hint" onClick={() => (zoomed() ? resetZoom() : close())}>
                                                               <span class="bs-glyph">B</span>
                                                               {zoomed() ? "Fit to screen" : "Back"}
                                                        </button>
                                                 </div>
                                          </footer>

                                          <aside class="bs-viewer-info" aria-label="Details" aria-hidden={!info()} inert={!info()}>
                                                 <p class="bs-viewer-kicker">{current().kind === "video" ? "Video" : "Photo"}</p>
                                                 <h2>{current().name}</h2>
                                                 <dl>
                                                        <Fact label="Taken" value={formatDate(current().createdAt)} />
                                                        <Fact label="Collection" value={collectionName(current().collectionId)} />
                                                        <Fact label="Size" value={current().width && current().height ? `${current().width} × ${current().height}` : undefined} />
                                                        <Fact label="File" value={`${formatOf(current())} · ${formatBytes(current().bytes)}`} />
                                                        <Show when={current().kind === "video"}>
                                                               <Fact label="Length" value={current().duration ? formatDuration(current().duration) : undefined} />
                                                        </Show>
                                                        <Show when={current().exif}>
                                                               {(exif) => (
                                                                      <>
                                                                             <Fact label="Camera" value={exif().camera} />
                                                                             <Fact label="Lens" value={exif().lens} />
                                                                             <Fact
                                                                                    label="Exposure"
                                                                                    value={[exif().focal, exif().aperture, exif().shutter && `${exif().shutter}s`, exif().iso && `ISO ${exif().iso}`]
                                                                                           .filter(Boolean)
                                                                                           .join("  ·  ")}
                                                                             />
                                                                      </>
                                                               )}
                                                        </Show>
                                                 </dl>
                                                 <Show when={current().description}>
                                                        <p class="bs-viewer-desc">{current().description}</p>
                                                 </Show>
                                                 <p class="bs-viewer-info-hint">
                                                        <span class="bs-glyph">B</span>
                                                        Close details
                                                 </p>
                                          </aside>
                                   </>
                            )}
                     </Show>
              </div>
       );
}
