import { createEffect, createMemo, createSignal, For, on, onMount, Show } from "solid-js";
import { collectionName } from "../lib/collections";
import { formatBytes, formatDate } from "../lib/format";
import { items as libraryItems, setFavorite, setItemArt, updateItemDetails } from "../lib/library";
import { createSeries, series as allSeries, setSeriesArt, updateSeries } from "../lib/series";
import { notify } from "../lib/toast";
import type { ArtSlot, MediaItem } from "../lib/types";
import { playCount, resumePosition, watchEntries, watchProgress } from "../lib/watch";
import {
       episodeLabel,
       itemArt,
       nextEpisode,
       posterArt,
       quality,
       recommendations,
       Row,
       runtime,
       seasonsOf,
       TitleCard,
       titleDescription,
       titleFavorite,
       titleItems,
       titleMeta,
       titleYear,
       wideArt,
       type PlayOptions,
       type Title,
} from "./BigScreenMovies";
import { Icon } from "./Icon";

interface DetailsProps {
       title: Title;
       titles: Title[];
       onPlay: (item: MediaItem, options?: PlayOptions) => void;
       onOpen: (title: Title) => void;
       onEdit: (title: Title) => void;
       onArt: (src: string | undefined) => void;
}

function FavoriteButton(props: { title: Title }) {
       const on = () => titleFavorite(props.title);
       return (
              <button
                     type="button"
                     class="bs-dt-round"
                     classList={{ on: on() }}
                     data-nav
                     aria-pressed={on()}
                     aria-label={on() ? "Remove from favourites" : "Add to favourites"}
                     title={on() ? "In favourites" : "Add to favourites"}
                     onClick={() => void setFavorite(titleItems(props.title).map((item) => item.id), !on())}
              >
                     <Icon name="heart" size={20} />
                     <span>{on() ? "In favourites" : "Add to favourites"}</span>
              </button>
       );
}

function EditButton(props: { onEdit: () => void }) {
       return (
              <button type="button" class="bs-dt-round icon-only" data-nav aria-label="Edit details" title="Edit details" onClick={props.onEdit}>
                     <Icon name="pencil" size={19} />
              </button>
       );
}

function Backdrop(props: { src: string | undefined; class?: string }) {
       return (
              <div class={`bs-dt-backdrop ${props.class ?? ""}`} aria-hidden="true">
                     <Show when={props.src} keyed>
                            {(src) => <img src={src} alt="" decoding="async" />}
                     </Show>
              </div>
       );
}

/* ------------------------------ Movie details ------------------------------ */

/** A movie's page: poster, synopsis, Play and favourites, then "More like this" and file details. */
export function MovieDetails(props: DetailsProps & { title: Extract<Title, { kind: "movie" }> }) {
       const item = () => props.title.item;
       const [tab, setTab] = createSignal<"more" | "details">("more");
       const resume = () => resumePosition(item().id);
       const similar = createMemo(() => recommendations(props.title, props.titles));

       const facts = () => {
              watchEntries();
              const last = watchEntries()[item().id]?.updatedAt;
              return [
                     ["Added", formatDate(item().createdAt)],
                     ["Runtime", runtime(item().duration) || "Unknown"],
                     ["Picture", item().width && item().height ? `${item().width} × ${item().height}` : "Unknown"],
                     ["File size", formatBytes(item().bytes)],
                     ["Collection", item().collectionId ? collectionName(item().collectionId) : "None"],
                     ["Plays", String(playCount(item().id))],
                     ["Last watched", last ? formatDate(last) : "Never"],
              ] as const;
       };

       return (
              <div class="bs-details">
                     <Backdrop src={wideArt(props.title)} />

                     <section class="bs-dt-hero">
                            <button
                                   type="button"
                                   class="bs-dt-poster"
                                   data-nav
                                   aria-label={`Play ${item().name}`}
                                   onClick={() => props.onPlay(item())}
                                   onFocus={() => props.onArt(undefined)}
                            >
                                   <Show when={posterArt(props.title)} fallback={<Icon name="film" size={40} />}>
                                          {(src) => <img src={src()} alt="" decoding="async" draggable={false} />}
                                   </Show>
                                   <span class="bs-dt-poster-play" aria-hidden="true">
                                          <Icon name="play" size={30} />
                                   </span>
                                   <Show when={watchProgress(item().id) > 0}>
                                          <span class="bs-mcard-progress">
                                                 <i style={{ width: `${watchProgress(item().id) * 100}%` }} />
                                          </span>
                                   </Show>
                            </button>

                            <div class="bs-dt-info">
                                   <h1>{item().name}</h1>
                                   <p class="bs-billboard-meta">
                                          <span>{titleYear(props.title)}</span>
                                          <Show when={runtime(item().duration)}>{(label) => <span>{label()}</span>}</Show>
                                          <Show when={quality(item())}>{(label) => <em>{label()}</em>}</Show>
                                          <Show when={resume() > 0}>
                                                 <span class="bs-dt-accent">{Math.round(watchProgress(item().id) * 100)}% watched</span>
                                          </Show>
                                   </p>
                                   <Show
                                          when={titleDescription(props.title)}
                                          fallback={
                                                 <p class="bs-dt-text muted">
                                                        No description yet. Use <Icon name="pencil" size={14} /> to add one, along with your own poster and backdrop.
                                                 </p>
                                          }
                                   >
                                          {(text) => <p class="bs-dt-text">{text()}</p>}
                                   </Show>
                                   <p class="bs-dt-note">
                                          <Icon name="film" size={16} />
                                          <span>
                                                 {item().collectionId ? `In ${collectionName(item().collectionId)} · ` : ""}
                                                 Added {formatDate(item().createdAt)}
                                                 {playCount(item().id) > 0 ? ` · Played ${playCount(item().id)} time${playCount(item().id) === 1 ? "" : "s"}` : ""}
                                          </span>
                                   </p>
                                   <div class="bs-dt-actions">
                                          <button type="button" class="bs-bb-play" data-nav data-autofocus onClick={() => props.onPlay(item())}>
                                                 <Icon name="play" size={22} />
                                                 {resume() > 0 ? "Resume" : "Play"}
                                          </button>
                                          <Show when={resume() > 0}>
                                                 <button type="button" class="bs-bb-secondary" data-nav onClick={() => props.onPlay(item(), { fromStart: true })}>
                                                        <Icon name="rewind" size={20} />
                                                        Start over
                                                 </button>
                                          </Show>
                                          <FavoriteButton title={props.title} />
                                          <EditButton onEdit={() => props.onEdit(props.title)} />
                                   </div>
                            </div>
                     </section>

                     <nav class="bs-dt-tabs" aria-label="More about this movie">
                            <button type="button" data-nav classList={{ active: tab() === "more" }} onClick={() => setTab("more")} onFocus={() => setTab("more")}>
                                   More like this
                            </button>
                            <button type="button" data-nav classList={{ active: tab() === "details" }} onClick={() => setTab("details")} onFocus={() => setTab("details")}>
                                   Details
                            </button>
                     </nav>

                     <Show
                            when={tab() === "more"}
                            fallback={
                                   <dl class="bs-dt-facts">
                                          <For each={facts()}>
                                                 {([label, value]) => (
                                                        <div>
                                                               <dt>{label}</dt>
                                                               <dd>{value}</dd>
                                                        </div>
                                                 )}
                                          </For>
                                   </dl>
                            }
                     >
                            <Show when={similar().length > 0} fallback={<p class="bs-dt-empty">Add more videos to get recommendations here.</p>}>
                                   <Row title="More like this">
                                          <For each={similar()}>{(other) => <TitleCard title={other} onOpen={props.onOpen} onArt={props.onArt} />}</For>
                                   </Row>
                            </Show>
                     </Show>
              </div>
       );
}

/* ------------------------------ Series details ------------------------------ */

/** A series' page: title and synopsis on the left, seasons and episode cards down the right. */
export function SeriesDetails(props: DetailsProps & { title: Extract<Title, { kind: "series" }> }) {
       const seasons = createMemo(() => seasonsOf(props.title.episodes));
       const next = () => nextEpisode(props.title.episodes);
       const [season, setSeason] = createSignal(next()?.item.season ?? seasons()[0] ?? 1);
       const episodes = createMemo(() => props.title.episodes.filter((item) => (item.season ?? 1) === season()));
       const similar = createMemo(() => recommendations(props.title, props.titles));
       let list: HTMLDivElement | undefined;

       // A season that no longer exists after an edit falls back to the first.
       createEffect(on(seasons, (list) => {
              if (!list.includes(season())) setSeason(list[0] ?? 1);
       }));

       /** Takes an episode out of the series. The video stays in the library as a movie. */
       const removeEpisode = async (item: MediaItem) => {
              const at = episodes().findIndex((entry) => entry.id === item.id);
              try {
                     await updateItemDetails(item.id, { seriesId: null, season: null, episode: null });
                     notify(`${item.name} removed from ${props.title.name}. It's a movie again.`, "accent", 4000);
                     // The page is rebuilt with the new episode list; focus the episode that took its place.
                     requestAnimationFrame(() => {
                            const page = document.querySelector(".bs-details-page");
                            if (!page) return;
                            const cards = page.querySelectorAll<HTMLElement>(".bs-sr-episode");
                            const target = cards[Math.min(at, cards.length - 1)] ?? page.querySelector<HTMLElement>(".bs-bb-play");
                            target?.focus({ preventScroll: true });
                     });
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not remove the episode", "danger");
              }
       };

       const playLabel = () => {
              const target = next();
              if (!target) return "Play";
              return `${target.resume ? "Resume" : "Play"} ${episodeLabel(target.item)}`;
       };

       return (
              <div class="bs-details bs-series">
                     <Backdrop src={wideArt(props.title)} class="wedge" />

                     <section class="bs-sr-hero">
                            <div class="bs-sr-info">
                                   <span class="bs-billboard-kicker">
                                          <Icon name="film" size={15} />
                                          Series
                                   </span>
                                   <h1>{props.title.name}</h1>
                                   <p class="bs-billboard-meta">
                                          <span>{titleYear(props.title)}</span>
                                          <span>{titleMeta(props.title)}</span>
                                          <Show when={seasons().length > 1}>
                                                 <span>{props.title.episodes.length} episodes</span>
                                          </Show>
                                          <Show when={quality(props.title.episodes[0])}>{(label) => <em>{label()}</em>}</Show>
                                   </p>
                                   <Show
                                          when={titleDescription(props.title)}
                                          fallback={
                                                 <p class="bs-dt-text muted">
                                                        No description yet. Use <Icon name="pencil" size={14} /> to add one, along with your own poster and backdrop.
                                                 </p>
                                          }
                                   >
                                          {(text) => <p class="bs-dt-text">{text()}</p>}
                                   </Show>
                                   <div class="bs-dt-actions">
                                          <button
                                                 type="button"
                                                 class="bs-bb-play"
                                                 data-nav
                                                 data-autofocus
                                                 onClick={() => {
                                                        const target = next();
                                                        if (target) props.onPlay(target.item);
                                                 }}
                                                 onFocus={() => props.onArt(undefined)}
                                          >
                                                 <Icon name="play" size={22} />
                                                 {playLabel()}
                                          </button>
                                          <FavoriteButton title={props.title} />
                                          <EditButton onEdit={() => props.onEdit(props.title)} />
                                   </div>
                            </div>

                            <div class="bs-sr-side">
                                   <nav class="bs-sr-seasons" aria-label="Seasons">
                                          <For each={seasons()}>
                                                 {(number) => (
                                                        <button
                                                               type="button"
                                                               data-nav
                                                               classList={{ active: season() === number }}
                                                               onClick={() => setSeason(number)}
                                                               onFocus={() => {
                                                                      if (season() !== number) {
                                                                             setSeason(number);
                                                                             list?.scrollTo({ top: 0 });
                                                                      }
                                                               }}
                                                        >
                                                               Season {String(number).padStart(2, "0")}
                                                        </button>
                                                 )}
                                          </For>
                                   </nav>
                                   <div class="bs-sr-episodes" ref={list}>
                                          <For each={episodes()}>
                                                 {(item) => (
                                                        <div class="bs-sr-row">
                                                        <button
                                                               type="button"
                                                               class="bs-tile bs-sr-episode"
                                                               classList={{ next: next()?.item.id === item.id }}
                                                               data-nav
                                                               aria-label={`${episodeLabel(item)}: ${item.name}`}
                                                               onClick={() => props.onPlay(item)}
                                                               onFocus={() => props.onArt(itemArt(item))}
                                                        >
                                                               <span class="bs-sr-thumb">
                                                                      <Show when={itemArt(item)} fallback={<Icon name="film" size={24} />}>
                                                                             {(src) => <img src={src()} alt="" loading="lazy" decoding="async" draggable={false} />}
                                                                      </Show>
                                                                      <span class="bs-sr-play" aria-hidden="true">
                                                                             <Icon name="play" size={20} />
                                                                      </span>
                                                                      <Show when={watchProgress(item.id) > 0}>
                                                                             <span class="bs-mcard-progress">
                                                                                    <i style={{ width: `${watchProgress(item.id) * 100}%` }} />
                                                                             </span>
                                                                      </Show>
                                                               </span>
                                                               <span class="bs-sr-text">
                                                                      <small>{String(item.episode ?? 1).padStart(2, "0")}</small>
                                                                      <strong>{item.name}</strong>
                                                                      <Show when={item.description}>{(text) => <span class="bs-sr-desc">{text()}</span>}</Show>
                                                                      <span class="bs-sr-time">{runtime(item.duration)}</span>
                                                               </span>
                                                        </button>
                                                        <div class="bs-sr-tools">
                                                               <button
                                                                      type="button"
                                                                      class="bs-sr-tool"
                                                                      data-nav
                                                                      aria-label={`Edit ${item.name}`}
                                                                      title="Edit episode"
                                                                      onClick={() => props.onEdit({ kind: "movie", id: item.id, name: item.name, item })}
                                                               >
                                                                      <Icon name="pencil" size={13} />
                                                               </button>
                                                               <button
                                                                      type="button"
                                                                      class="bs-sr-tool danger"
                                                                      data-nav
                                                                      aria-label={`Remove ${item.name} from ${props.title.name}`}
                                                                      title="Remove from series"
                                                                      onClick={() => void removeEpisode(item)}
                                                               >
                                                                      <Icon name="close" size={14} />
                                                               </button>
                                                        </div>
                                                        </div>
                                                 )}
                                          </For>
                                   </div>
                            </div>
                     </section>

                     <Show when={similar().length > 0}>
                            <Row title="More like this">
                                   <For each={similar()}>{(other) => <TitleCard title={other} onOpen={props.onOpen} onArt={props.onArt} />}</For>
                            </Row>
                     </Show>
              </div>
       );
}

/* ------------------------------ Editor ------------------------------ */

const NEW_SERIES = "__new__";

/** Chosen art waiting to be saved: a new image, a reset to the video's own frame, or unchanged. */
type ArtChange = { file: File; url: string } | "reset" | null;

/** Shows which image a slot will have once saved: a new pick, the video's own frame after a reset, or the current art. */
function useArt(props: { current: () => string | undefined; custom: boolean; fallback: string | undefined; change: () => ArtChange }) {
       const shown = () => {
              const change = props.change();
              if (change === "reset") return props.fallback;
              if (change) return change.url;
              return props.current();
       };
       const custom = () => {
              const change = props.change();
              return change === "reset" ? false : change ? true : props.custom;
       };
       return { shown, custom };
}

/** "Choose" and "Reset" buttons for one art slot, with the hidden file input behind them. */
function ArtButtons(props: {
       label: string;
       hint: string;
       custom: boolean;
       savedCustom: boolean;
       onChange: (change: ArtChange) => void;
}) {
       let input: HTMLInputElement | undefined;
       return (
              <div class="bs-ed-artrow">
                     <div class="bs-ed-artrow-text">
                            <strong>{props.label}</strong>
                            <small>{props.hint}</small>
                     </div>
                     <button type="button" class="bs-ed-btn" data-nav onClick={() => input?.click()}>
                            <Icon name="imagePlus" size={16} />
                            Choose
                     </button>
                     <Show when={props.custom}>
                            <button
                                   type="button"
                                   class="bs-ed-btn ghost"
                                   data-nav
                                   onClick={() => props.onChange(props.savedCustom ? "reset" : null)}
                            >
                                   Reset
                            </button>
                     </Show>
                     <input
                            ref={input}
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(event) => {
                                   const file = event.currentTarget.files?.[0];
                                   event.currentTarget.value = "";
                                   if (file) props.onChange({ file, url: URL.createObjectURL(file) });
                            }}
                     />
              </div>
       );
}

/** A number with − and + buttons, easier than a text box with a remote or gamepad. */
function Stepper(props: { label: string; value: number; min: number; onChange: (value: number) => void }) {
       const set = (value: number) => props.onChange(Math.max(props.min, Math.min(9999, value)));
       return (
              <div class="bs-ed-field">
                     <span class="bs-ed-label">{props.label}</span>
                     <div class="bs-ed-stepper">
                            <button type="button" data-nav aria-label={`Lower ${props.label.toLowerCase()}`} disabled={props.value <= props.min} onClick={() => set(props.value - 1)}>
                                   <Icon name="minus" size={18} />
                            </button>
                            <input
                                   type="number"
                                   min={props.min}
                                   max="9999"
                                   aria-label={props.label}
                                   value={props.value}
                                   onChange={(event) => set(Math.round(Number(event.currentTarget.value) || props.min))}
                            />
                            <button type="button" data-nav aria-label={`Raise ${props.label.toLowerCase()}`} onClick={() => set(props.value + 1)}>
                                   <Icon name="plus" size={18} />
                            </button>
                     </div>
              </div>
       );
}

interface EditorProps {
       title: Title;
       onClose: (saved: boolean) => void;
}

/** Edits a movie's or series' title, description and art, and which series a movie belongs to. */
export function TitleEditor(props: EditorProps) {
       const isSeries = props.title.kind === "series";
       const item = props.title.kind === "movie" ? props.title.item : undefined;
       const series = props.title.kind === "series" ? props.title.series : undefined;
       let panel: HTMLDivElement | undefined;

       const [name, setName] = createSignal(props.title.name);
       const [description, setDescription] = createSignal(titleDescription(props.title) ?? "");
       const [cover, setCover] = createSignal<ArtChange>(null);
       const [backdrop, setBackdrop] = createSignal<ArtChange>(null);
       const [seriesChoice, setSeriesChoice] = createSignal(item?.seriesId ?? "");
       const [newSeriesTitle, setNewSeriesTitle] = createSignal("");
       const [season, setSeason] = createSignal(item?.season ?? 1);
       const [episode, setEpisode] = createSignal(item?.episode ?? 1);
       /** Once the episode is set by hand, changing the season no longer renumbers it. */
       let episodeTouched = false;
       const [saving, setSaving] = createSignal(false);

       const first = props.title.kind === "series" ? props.title.episodes[0] : item;
       const ownFrame = first?.poster ?? first?.thumbnail;

       const coverArt = useArt({
              current: () => posterArt(props.title),
              custom: Boolean(series ? series.cover : item?.cover),
              fallback: ownFrame,
              change: cover,
       });
       const backdropArt = useArt({
              current: () => wideArt(props.title),
              custom: Boolean(series ? series.backdrop : item?.backdrop),
              fallback: ownFrame,
              change: backdrop,
       });

       /** The other episodes already in a series. */
       const episodesIn = (seriesId: string) =>
              libraryItems().filter((entry) => entry.seriesId === seriesId && entry.id !== item?.id);

       /** The next free episode: the latest season, or the given one, after its highest episode. */
       const nextSlot = (seriesId: string, inSeason?: number) => {
              const others = episodesIn(seriesId);
              const latest = others.reduce((max, entry) => Math.max(max, entry.season ?? 1), 1);
              const at = inSeason ?? latest;
              const highest = others
                     .filter((entry) => (entry.season ?? 1) === at)
                     .reduce((max, entry) => Math.max(max, entry.episode ?? 0), 0);
              return { season: at, episode: highest + 1 };
       };

       const chooseSeries = (id: string) => {
              setSeriesChoice(id);
              episodeTouched = false;
              if (id && id === item?.seriesId) {
                     // Back to the series it's already in: keep its own numbers.
                     setSeason(item.season ?? 1);
                     setEpisode(item.episode ?? 1);
              } else if (id && id !== NEW_SERIES) {
                     const slot = nextSlot(id);
                     setSeason(slot.season);
                     setEpisode(slot.episode);
              } else {
                     setSeason(1);
                     setEpisode(1);
              }
       };

       const changeSeason = (value: number) => {
              setSeason(value);
              const id = seriesChoice();
              if (episodeTouched || !id || id === NEW_SERIES) return;
              setEpisode(id === item?.seriesId && value === item.season ? (item.episode ?? 1) : nextSlot(id, value).episode);
       };

       /** Another episode already using the chosen season and episode, if any. */
       const clash = createMemo(() => {
              const id = seriesChoice();
              if (!id || id === NEW_SERIES) return undefined;
              return episodesIn(id).find((entry) => (entry.season ?? 1) === season() && (entry.episode ?? 1) === episode());
       });

       onMount(() => requestAnimationFrame(() => panel?.querySelector<HTMLElement>("input:not([type=number]), textarea")?.focus()));

       const save = async () => {
              if (saving()) return;
              if (!name().trim()) {
                     notify("A title is required", "danger");
                     return;
              }
              setSaving(true);
              try {
                     const art = async (slot: ArtSlot, change: ArtChange) => {
                            if (!change) return;
                            const file = change === "reset" ? null : change.file;
                            if (series) await setSeriesArt(series.id, slot, file);
                            else if (item) await setItemArt(item.id, slot, file);
                     };

                     if (series) {
                            await updateSeries(series.id, { title: name().trim(), description: description() });
                     } else if (item) {
                            let seriesId: string | null = seriesChoice() || null;
                            if (seriesId === NEW_SERIES) {
                                   const title = newSeriesTitle().trim();
                                   if (!title) {
                                          notify("Name the new series", "danger");
                                          setSaving(false);
                                          return;
                                   }
                                   seriesId = (await createSeries(title)).id;
                            }
                            await updateItemDetails(item.id, {
                                   name: name().trim(),
                                   description: description(),
                                   seriesId,
                                   season: seriesId ? Math.max(0, season()) : null,
                                   episode: seriesId ? Math.max(1, episode()) : null,
                            });
                     }
                     await art("cover", cover());
                     await art("backdrop", backdrop());
                     notify("Details saved", "accent");
                     props.onClose(true);
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not save the details", "danger");
                     setSaving(false);
              }
       };

       const choices = createMemo(() => [
              { id: "", label: "Movie", icon: "film" as const },
              ...allSeries().map((entry) => ({ id: entry.id, label: entry.title, icon: "tv" as const })),
              { id: NEW_SERIES, label: "New series", icon: "plus" as const },
       ]);

       return (
              <div class="bs-ed-scrim" onPointerDown={(event) => event.target === event.currentTarget && props.onClose(false)}>
                     <div
                            ref={panel}
                            class="bs-ed"
                            role="dialog"
                            aria-modal="true"
                            aria-label={isSeries ? "Edit series" : "Edit movie"}
                            onKeyDown={(event) => {
                                   if (event.key === "Escape") {
                                          event.preventDefault();
                                          event.stopPropagation();
                                          props.onClose(false);
                                   }
                            }}
                     >
                            <div class="bs-ed-hero">
                                   <div class="bs-ed-hero-art">
                                          <Show when={backdropArt.shown()} fallback={<Icon name="imagePlus" size={34} />}>
                                                 {(src) => <img src={src()} alt="" />}
                                          </Show>
                                   </div>
                                   <div class="bs-ed-poster">
                                          <Show when={coverArt.shown()} fallback={<Icon name="imagePlus" size={28} />}>
                                                 {(src) => <img src={src()} alt="" />}
                                          </Show>
                                   </div>
                                   <div class="bs-ed-heading">
                                          <span class="bs-ed-kicker">{isSeries ? "Edit series" : seriesChoice() ? "Edit episode" : "Edit movie"}</span>
                                          <h2>{name().trim() || "Untitled"}</h2>
                                   </div>
                                   <button type="button" class="bs-ed-close" data-nav aria-label="Close" onClick={() => props.onClose(false)}>
                                          <Icon name="close" size={20} />
                                   </button>
                            </div>

                            <div class="bs-ed-body">
                                   <div class="bs-ed-fields">
                                          <label class="bs-ed-field">
                                                 <span class="bs-ed-label">Title</span>
                                                 <input data-nav value={name()} maxLength={160} onInput={(event) => setName(event.currentTarget.value)} />
                                          </label>
                                          <label class="bs-ed-field">
                                                 <span class="bs-ed-label">Description</span>
                                                 <textarea
                                                        data-nav
                                                        rows={4}
                                                        maxLength={4000}
                                                        placeholder={isSeries ? "What's the series about?" : "What's it about?"}
                                                        value={description()}
                                                        onInput={(event) => setDescription(event.currentTarget.value)}
                                                 />
                                          </label>

                                          <Show when={!isSeries}>
                                                 <div class="bs-ed-field">
                                                        <span class="bs-ed-label">Part of</span>
                                                        <div class="bs-ed-choices" role="radiogroup" aria-label="Series">
                                                               <For each={choices()}>
                                                                      {(choice) => (
                                                                             <button
                                                                                    type="button"
                                                                                    class="bs-ed-choice"
                                                                                    classList={{ on: seriesChoice() === choice.id }}
                                                                                    role="radio"
                                                                                    aria-checked={seriesChoice() === choice.id}
                                                                                    data-nav
                                                                                    onClick={() => chooseSeries(choice.id)}
                                                                             >
                                                                                    <Icon name={seriesChoice() === choice.id && choice.id !== NEW_SERIES ? "check" : choice.icon} size={15} />
                                                                                    {choice.label}
                                                                             </button>
                                                                      )}
                                                               </For>
                                                        </div>
                                                 </div>
                                                 <Show when={seriesChoice() === NEW_SERIES}>
                                                        <label class="bs-ed-field">
                                                               <span class="bs-ed-label">New series title</span>
                                                               <input data-nav value={newSeriesTitle()} maxLength={160} placeholder="Series name" onInput={(event) => setNewSeriesTitle(event.currentTarget.value)} />
                                                        </label>
                                                 </Show>
                                                 <Show when={seriesChoice()}>
                                                        <div class="bs-ed-numbers">
                                                               <Stepper label="Season" value={season()} min={0} onChange={changeSeason} />
                                                               <Stepper
                                                                      label="Episode"
                                                                      value={episode()}
                                                                      min={1}
                                                                      onChange={(value) => {
                                                                             episodeTouched = true;
                                                                             setEpisode(value);
                                                                      }}
                                                               />
                                                        </div>
                                                        <p class="bs-ed-note" classList={{ warn: Boolean(clash()) }}>
                                                               <Show
                                                                      when={clash()}
                                                                      fallback={`Will be added as S${season()} · E${episode()}`}
                                                               >
                                                                      {(other) => `S${season()} · E${episode()} is already "${other().name}". Both will be kept.`}
                                                               </Show>
                                                        </p>
                                                 </Show>
                                          </Show>
                                   </div>

                                   <div class="bs-ed-arts">
                                          <span class="bs-ed-label">Artwork</span>
                                          <ArtButtons
                                                 label="Poster"
                                                 hint="Portrait, about 2:3"
                                                 custom={coverArt.custom()}
                                                 savedCustom={Boolean(series ? series.cover : item?.cover)}
                                                 onChange={setCover}
                                          />
                                          <ArtButtons
                                                 label="Backdrop"
                                                 hint="Wide, about 16:9"
                                                 custom={backdropArt.custom()}
                                                 savedCustom={Boolean(series ? series.backdrop : item?.backdrop)}
                                                 onChange={setBackdrop}
                                          />
                                   </div>
                            </div>

                            <footer class="bs-ed-foot">
                                   <button type="button" class="bs-ed-btn ghost" data-nav onClick={() => props.onClose(false)}>
                                          Cancel
                                   </button>
                                   <button type="button" class="bs-ed-btn primary" data-nav disabled={saving()} onClick={() => void save()}>
                                          <Icon name="check" size={16} />
                                          {saving() ? "Saving…" : "Save"}
                                   </button>
                            </footer>
                     </div>
              </div>
       );
}
