import { createEffect, createMemo, createSignal, For, type JSX, on, onCleanup, Show } from "solid-js";
import type { Collection } from "../lib/collections";
import type { MediaItem, Series } from "../lib/types";
import { playCount, resumePosition, watchEntries, watchProgress } from "../lib/watch";
import { Icon } from "./Icon";

/** The billboard's muted preview starts after this long, as on Netflix. */
const PREVIEW_DELAY_MS = 2500;
/** At least this long to count as feature length. */
const FEATURE_SECONDS = 45 * 60;
/** Shorter than this is a quick watch. */
const QUICK_SECONDS = 10 * 60;
const ROW_SIZE = 20;

export interface PlayOptions {
       fromStart?: boolean;
}

/** What the movies pages list: a single movie, or a series with its episodes in watching order. */
export type Title =
       | { kind: "movie"; id: string; name: string; item: MediaItem }
       | { kind: "series"; id: string; name: string; series: Series; episodes: MediaItem[] };

/* ------------------------------ Title helpers ------------------------------ */

export function compareEpisodes(a: MediaItem, b: MediaItem): number {
       return (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0) || a.createdAt - b.createdAt;
}

/** Groups videos into titles, newest first; videos in a series become one series title. */
export function buildTitles(videos: MediaItem[], seriesList: Series[]): Title[] {
       const known = new Map(seriesList.map((entry) => [entry.id, entry]));
       const episodes = new Map<string, MediaItem[]>();
       const titles: Title[] = [];
       for (const item of videos) {
              const series = item.seriesId ? known.get(item.seriesId) : undefined;
              if (!series) {
                     titles.push({ kind: "movie", id: item.id, name: item.name, item });
                     continue;
              }
              const list = episodes.get(series.id);
              if (list) list.push(item);
              else episodes.set(series.id, [item]);
       }
       for (const [id, list] of episodes) {
              const series = known.get(id)!;
              titles.push({ kind: "series", id, name: series.title, series, episodes: [...list].sort(compareEpisodes) });
       }
       return titles.sort((a, b) => titleAddedAt(b) - titleAddedAt(a));
}

export function titleAddedAt(title: Title): number {
       return title.kind === "movie" ? title.item.createdAt : Math.max(...title.episodes.map((item) => item.createdAt));
}

export function titleItems(title: Title): MediaItem[] {
       return title.kind === "movie" ? [title.item] : title.episodes;
}

/** Wide art for billboards, backdrops and landscape cards. */
export function wideArt(title: Title): string | undefined {
       if (title.kind === "movie") return title.item.backdrop ?? title.item.poster ?? title.item.thumbnail ?? title.item.cover;
       const first = title.episodes[0];
       return title.series.backdrop ?? first?.backdrop ?? first?.poster ?? first?.thumbnail ?? title.series.cover;
}

/** Portrait art for posters. */
export function posterArt(title: Title): string | undefined {
       if (title.kind === "movie") return title.item.cover ?? title.item.thumbnail ?? title.item.poster;
       const first = title.episodes[0];
       return title.series.cover ?? first?.cover ?? first?.thumbnail ?? first?.poster;
}

export function itemArt(item: MediaItem): string | undefined {
       return item.backdrop ?? item.poster ?? item.thumbnail ?? item.cover;
}

export function titleDescription(title: Title): string | undefined {
       return title.kind === "movie" ? title.item.description : title.series.description;
}

export function titleYear(title: Title): string {
       const years = titleItems(title).map((item) => new Date(item.createdAt).getFullYear());
       const first = Math.min(...years);
       const last = Math.max(...years);
       return first === last ? String(first) : `${first}–${last}`;
}

export function seasonsOf(episodes: MediaItem[]): number[] {
       return [...new Set(episodes.map((item) => item.season ?? 1))].sort((a, b) => a - b);
}

export function episodeLabel(item: MediaItem): string {
       return `S${item.season ?? 1} · E${item.episode ?? 1}`;
}

/** The episode to play next: one in progress, else the one after the last watched, else the first. */
export function nextEpisode(episodes: MediaItem[]): { item: MediaItem; resume: boolean } | undefined {
       if (episodes.length === 0) return undefined;
       const watched = watchEntries();
       let latest: MediaItem | undefined;
       for (const item of episodes) {
              const entry = watched[item.id];
              if (!entry) continue;
              if (!latest || entry.updatedAt > (watched[latest.id]?.updatedAt ?? 0)) latest = item;
       }
       if (!latest) return { item: episodes[0], resume: false };
       if (resumePosition(latest.id) > 0) return { item: latest, resume: true };
       const index = episodes.indexOf(latest);
       return { item: episodes[(index + 1) % episodes.length], resume: false };
}

/** What Play starts for a title, and whether it picks up where it was left. */
export function playTarget(title: Title): { item: MediaItem; resume: boolean } | undefined {
       if (title.kind === "series") return nextEpisode(title.episodes);
       return { item: title.item, resume: resumePosition(title.item.id) > 0 };
}

export function titleMeta(title: Title): string {
       if (title.kind === "movie") return runtime(title.item.duration);
       const seasons = seasonsOf(title.episodes).length;
       return seasons > 1 ? `${seasons} seasons` : `${title.episodes.length} episode${title.episodes.length === 1 ? "" : "s"}`;
}

export function titleFavorite(title: Title): boolean {
       return titleItems(title).every((item) => item.favorite);
}

/** "More like this": titles sharing a collection, words or length, then the newest. */
export function recommendations(title: Title, titles: Title[], limit = 12): Title[] {
       const words = (text: string | undefined) =>
              new Set((text ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3));
       const own = titleItems(title);
       const collections = new Set(own.map((item) => item.collectionId).filter(Boolean));
       const ownWords = words(`${title.name} ${titleDescription(title) ?? ""}`);
       const ownLength = title.kind === "movie" ? (title.item.duration ?? 0) : 0;

       return titles
              .filter((other) => other.id !== title.id)
              .map((other) => {
                     const items = titleItems(other);
                     let score = 0;
                     if (items.some((item) => item.collectionId && collections.has(item.collectionId))) score += 3;
                     if (other.kind === title.kind) score += 1;
                     if (titleFavorite(other)) score += 1;
                     let shared = 0;
                     for (const word of words(`${other.name} ${titleDescription(other) ?? ""}`)) if (ownWords.has(word)) shared += 1;
                     score += Math.min(4, shared * 2);
                     if (ownLength && other.kind === "movie") {
                            const length = other.item.duration ?? 0;
                            if (length && Math.abs(Math.log(length / ownLength)) < 0.4) score += 1;
                     }
                     return { other, score };
              })
              .sort((a, b) => b.score - a.score || titleAddedAt(b.other) - titleAddedAt(a.other))
              .slice(0, limit)
              .map((entry) => entry.other);
}

/** "1h 32m", "24m" or "45s". */
export function runtime(seconds?: number): string {
       if (!seconds || !Number.isFinite(seconds)) return "";
       const minutes = Math.round(seconds / 60);
       if (minutes < 1) return `${Math.round(seconds)}s`;
       const hours = Math.floor(minutes / 60);
       return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function quality(item: MediaItem | undefined): string | null {
       if (!item) return null;
       const lines = Math.min(item.width, item.height);
       if (lines >= 2160) return "4K";
       if (lines >= 720) return "HD";
       return null;
}

function reducedMotion(): boolean {
       return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ------------------------------ Cards ------------------------------ */

interface CardProps {
       name: string;
       art: string | undefined;
       meta: string;
       badge?: string | null;
       /** 0–1, shown as a bar along the bottom. */
       progress?: number;
       kicker?: string;
       /** The title this card opens, so focus can find it again after the list is rebuilt. */
       titleId?: string;
       onSelect: () => void;
       onArt: (src: string | undefined) => void;
}

/** A landscape card: art, with the title and details on the selected one. */
export function MovieCard(props: CardProps) {
       return (
              <button
                     type="button"
                     class="bs-tile bs-mcard"
                     data-nav
                     aria-label={props.name}
                     data-title={props.titleId}
                     onClick={props.onSelect}
                     onFocus={() => props.onArt(props.art)}
              >
                     <Show when={props.art} fallback={<span class="bs-tile-blank"><Icon name="film" size={28} /></span>}>
                            {(src) => <img src={src()} alt="" loading="lazy" decoding="async" draggable={false} />}
                     </Show>
                     <Show when={props.kicker}>{(text) => <span class="bs-mcard-kicker">{text()}</span>}</Show>
                     <span class="bs-mcard-info">
                            <strong>{props.name}</strong>
                            <span>
                                   <Icon name="play" size={10} />
                                   {props.meta}
                                   <Show when={props.badge}>{(label) => <em>{label()}</em>}</Show>
                            </span>
                     </span>
                     <Show when={(props.progress ?? 0) > 0}>
                            <span class="bs-mcard-progress">
                                   <i style={{ width: `${(props.progress ?? 0) * 100}%` }} />
                            </span>
                     </Show>
              </button>
       );
}

export function TitleCard(props: { title: Title; onOpen: (title: Title) => void; onArt: (src: string | undefined) => void }) {
       return (
              <MovieCard
                     name={props.title.name}
                     art={wideArt(props.title)}
                     meta={titleMeta(props.title)}
                     badge={props.title.kind === "movie" ? quality(props.title.item) : null}
                     kicker={props.title.kind === "series" ? "Series" : undefined}
                     titleId={props.title.id}
                     progress={props.title.kind === "movie" ? watchProgress(props.title.item.id) : 0}
                     onSelect={() => props.onOpen(props.title)}
                     onArt={props.onArt}
              />
       );
}

function RankCard(props: { title: Title; rank: number; onOpen: () => void; onArt: (src: string | undefined) => void }) {
       return (
              <button
                     type="button"
                     class="bs-tile bs-rank"
                     data-nav
                     aria-label={`Number ${props.rank}: ${props.title.name}`}
                     onClick={props.onOpen}
                     onFocus={() => props.onArt(wideArt(props.title))}
              >
                     <span class="bs-rank-number" aria-hidden="true">
                            {props.rank}
                     </span>
                     <span class="bs-rank-poster">
                            <Show when={posterArt(props.title)} fallback={<Icon name="film" size={26} />}>
                                   {(src) => <img src={src()} alt="" loading="lazy" decoding="async" draggable={false} />}
                            </Show>
                     </span>
              </button>
       );
}

export function Row(props: { title: string; children: JSX.Element; class?: string }) {
       return (
              <section class={`bs-mrow ${props.class ?? ""}`}>
                     <h2>{props.title}</h2>
                     <div class="bs-shelf-row">{props.children}</div>
              </section>
       );
}

/* ------------------------------ Movies home ------------------------------ */

interface MoviesProps {
       titles: Title[];
       collections: Collection[];
       /** The full Movies page has the billboard and its own "Recently added"; the home tab has the row above instead. */
       billboard: boolean;
       /** True while something covers the page, such as the player. Stops the preview. */
       paused: boolean;
       onPlay: (item: MediaItem, options?: PlayOptions) => void;
       onOpen: (title: Title) => void;
       onArt: (src: string | undefined) => void;
}

/** Netflix-style movies page: a billboard for the newest title with a muted preview, then rows. */
export function MoviesHome(props: MoviesProps) {
       const featured = () => (props.billboard ? props.titles[0] : undefined);
       const [preview, setPreview] = createSignal(false);
       const [previewLive, setPreviewLive] = createSignal(false);
       const [previewMuted, setPreviewMuted] = createSignal(true);
       let previewVideo: HTMLVideoElement | undefined;
       let previewTimer = 0;

       // Start the preview a moment after the billboard appears; stop it while anything covers the page.
       createEffect(
              on(
                     () => [featured()?.id, props.paused] as const,
                     ([id, paused]) => {
                            window.clearTimeout(previewTimer);
                            if (!id || reducedMotion()) return;
                            if (paused) {
                                   previewVideo?.pause();
                                   return;
                            }
                            if (preview()) {
                                   void previewVideo?.play().catch(() => undefined);
                                   return;
                            }
                            previewTimer = window.setTimeout(() => setPreview(true), PREVIEW_DELAY_MS);
                     },
              ),
       );
       onCleanup(() => window.clearTimeout(previewTimer));

       const titleOf = (item: MediaItem) =>
              props.titles.find((title) => (title.kind === "movie" ? title.item.id === item.id : title.id === item.seriesId));

       const continueWatching = createMemo(() => {
              const watched = watchEntries();
              return props.titles
                     .flatMap(titleItems)
                     .filter((item) => resumePosition(item.id) > 0)
                     .sort((a, b) => (watched[b.id]?.updatedAt ?? 0) - (watched[a.id]?.updatedAt ?? 0))
                     .slice(0, ROW_SIZE);
       });

       const topTen = createMemo(() => {
              watchEntries();
              const plays = (title: Title) => titleItems(title).reduce((sum, item) => sum + playCount(item.id), 0);
              return props.titles
                     .filter((title) => plays(title) > 0)
                     .sort((a, b) => plays(b) - plays(a))
                     .slice(0, 10);
       });

       const movies = createMemo(() => props.titles.filter((title): title is Extract<Title, { kind: "movie" }> => title.kind === "movie"));
       const shows = createMemo(() => props.titles.filter((title) => title.kind === "series"));
       const feature = createMemo(() => movies().filter((title) => (title.item.duration ?? 0) >= FEATURE_SECONDS));
       const quick = createMemo(() => movies().filter((title) => title.item.duration && title.item.duration < QUICK_SECONDS));
       const favorites = createMemo(() => props.titles.filter(titleFavorite));
       const byName = createMemo(() => [...props.titles].sort((a, b) => a.name.localeCompare(b.name)));
       const byCollection = createMemo(() =>
              props.collections
                     .map((collection) => ({
                            collection,
                            titles: movies().filter((title) => title.item.collectionId === collection.id),
                     }))
                     .filter((entry) => entry.titles.length > 0),
       );

       const card = (title: Title) => <TitleCard title={title} onOpen={props.onOpen} onArt={props.onArt} />;

       return (
              <div class="bs-movies" classList={{ "has-billboard": props.billboard }}>
                     <Show when={featured()} keyed>
                            {(title) => {
                                   const target = () => playTarget(title);
                                   const resume = () => (target()?.resume ? resumePosition(target()!.item.id) : 0);
                                   const left = () => Math.max(0, (target()?.item.duration ?? 0) - resume());
                                   const firstItem = titleItems(title)[0];

                                   return (
                                          <section class="bs-billboard">
                                                 <div class="bs-billboard-art" aria-hidden="true">
                                                        <Show when={wideArt(title)}>{(src) => <img src={src()} alt="" decoding="async" />}</Show>
                                                        <Show when={preview() && target()}>
                                                               {(playing) => (
                                                                      <video
                                                                             ref={previewVideo}
                                                                             classList={{ live: previewLive() }}
                                                                             src={playing().item.src}
                                                                             muted={previewMuted()}
                                                                             autoplay
                                                                             loop
                                                                             playsinline
                                                                             preload="auto"
                                                                             onPlaying={() => setPreviewLive(true)}
                                                                      />
                                                               )}
                                                        </Show>
                                                 </div>
                                                 <div class="bs-billboard-shade" aria-hidden="true" />

                                                 <div class="bs-billboard-info">
                                                        <span class="bs-billboard-kicker">
                                                               <Icon name="film" size={15} />
                                                               {title.kind === "series" ? "Series" : "Newest in your library"}
                                                        </span>
                                                        <h1>{title.name}</h1>
                                                        <p class="bs-billboard-meta">
                                                               <span>{titleYear(title)}</span>
                                                               <Show when={titleMeta(title)}>{(label) => <span>{label()}</span>}</Show>
                                                               <Show when={quality(firstItem)}>{(label) => <em>{label()}</em>}</Show>
                                                        </p>
                                                        <Show when={titleDescription(title)}>
                                                               {(text) => <p class="bs-billboard-text">{text()}</p>}
                                                        </Show>
                                                        <Show when={resume() > 0}>
                                                               <div class="bs-billboard-resume">
                                                                      <span class="bs-mcard-progress">
                                                                             <i style={{ width: `${watchProgress(target()!.item.id) * 100}%` }} />
                                                                      </span>
                                                                      <span>
                                                                             {title.kind === "series" ? `${episodeLabel(target()!.item)} · ` : ""}
                                                                             {runtime(left())} left
                                                                      </span>
                                                               </div>
                                                        </Show>
                                                        <div class="bs-billboard-actions">
                                                               <button
                                                                      type="button"
                                                                      class="bs-bb-play"
                                                                      data-nav
                                                                      data-autofocus
                                                                      onClick={() => {
                                                                             const next = target();
                                                                             if (next) props.onPlay(next.item);
                                                                      }}
                                                                      onFocus={() => props.onArt(undefined)}
                                                               >
                                                                      <Icon name="play" size={22} />
                                                                      {resume() > 0 ? "Resume" : title.kind === "series" && target() ? `Play ${episodeLabel(target()!.item)}` : "Play"}
                                                               </button>
                                                               <button type="button" class="bs-bb-secondary" data-nav onClick={() => props.onOpen(title)}>
                                                                      <Icon name="info" size={20} />
                                                                      More info
                                                               </button>
                                                        </div>
                                                 </div>

                                                 <Show when={previewLive()}>
                                                        <button
                                                               type="button"
                                                               class="bs-bb-mute"
                                                               data-nav
                                                               aria-label={previewMuted() ? "Unmute preview" : "Mute preview"}
                                                               onClick={() => setPreviewMuted((value) => !value)}
                                                        >
                                                               <Icon name={previewMuted() ? "volumeOff" : "volume"} size={20} />
                                                        </button>
                                                 </Show>
                                          </section>
                                   );
                            }}
                     </Show>

                     <div class="bs-mrows">
                            <Show when={continueWatching().length > 0}>
                                   <Row title="Continue watching">
                                          <For each={continueWatching()}>
                                                 {(item) => (
                                                        <MovieCard
                                                               name={item.seriesId ? `${titleOf(item)?.name ?? item.name}` : item.name}
                                                               art={itemArt(item)}
                                                               meta={item.seriesId ? `${episodeLabel(item)} · ${item.name}` : runtime(item.duration)}
                                                               progress={watchProgress(item.id)}
                                                               onSelect={() => {
                                                                      const title = titleOf(item);
                                                                      if (title) props.onOpen(title);
                                                               }}
                                                               onArt={props.onArt}
                                                        />
                                                 )}
                                          </For>
                                   </Row>
                            </Show>
                            <Show when={topTen().length >= 3}>
                                   <Row title="Top 10 in your library" class="bs-mrow-rank">
                                          <For each={topTen()}>
                                                 {(title, index) => (
                                                        <RankCard title={title} rank={index() + 1} onOpen={() => props.onOpen(title)} onArt={props.onArt} />
                                                 )}
                                          </For>
                                   </Row>
                            </Show>
                            <Show
                                   when={props.billboard}
                                   fallback={
                                          <Row title="All movies and series">
                                                 <For each={byName()}>{card}</For>
                                          </Row>
                                   }
                            >
                                   <Row title="Recently added">
                                          <For each={props.titles.slice(0, ROW_SIZE)}>{card}</For>
                                   </Row>
                            </Show>
                            <Show when={shows().length > 0}>
                                   <Row title="Series">
                                          <For each={shows().slice(0, ROW_SIZE)}>{card}</For>
                                   </Row>
                            </Show>
                            <Show when={feature().length > 0}>
                                   <Row title="Feature length">
                                          <For each={feature().slice(0, ROW_SIZE)}>{card}</For>
                                   </Row>
                            </Show>
                            <For each={byCollection()}>
                                   {(entry) => (
                                          <Row title={entry.collection.name}>
                                                 <For each={entry.titles.slice(0, ROW_SIZE)}>{card}</For>
                                          </Row>
                                   )}
                            </For>
                            <Show when={favorites().length > 0}>
                                   <Row title="Your favorites">
                                          <For each={favorites().slice(0, ROW_SIZE)}>{card}</For>
                                   </Row>
                            </Show>
                            <Show when={quick().length > 0}>
                                   <Row title="Quick watches">
                                          <For each={quick().slice(0, ROW_SIZE)}>{card}</For>
                                   </Row>
                            </Show>
                     </div>
              </div>
       );
}
