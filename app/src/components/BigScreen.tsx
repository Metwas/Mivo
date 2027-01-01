import {
       createEffect,
       createMemo,
       createSignal,
       For,
       type JSX,
       Match,
       on,
       onCleanup,
       onMount,
       Show,
       Switch,
} from "solid-js";
import { logout, user } from "../lib/auth";
import { bigScreenState, exitBigScreen, launchInBigScreen, setLaunchInBigScreen } from "../lib/bigscreen";
import { collections, isCollectionLocked, type Collection } from "../lib/collections";
import { formatDuration, plural } from "../lib/format";
import { addMusicFiles, musicTracks } from "../lib/music";
import { requestUserGesture } from "../lib/fileDialog";
import { addFiles, conversionLabel, conversionOf } from "../lib/library";
import { pickFiles, type FilePickKind } from "../lib/platform";
import { notify } from "../lib/toast";
import { currentTrack, playing, playQueue, toggleVisualizer, togglePlay } from "../lib/player";
import { playRadioStation, radioStations } from "../lib/radio";
import type { MediaItem, MediaKind, RadioStation, Track } from "../lib/types";
import { clearProgress } from "../lib/watch";
import { loadSeries, series as seriesList } from "../lib/series";
import { buildTitles, episodeLabel, MoviesHome, posterArt, type PlayOptions, type Title } from "./BigScreenMovies";
import { MovieDetails, SeriesDetails, TitleEditor } from "./BigScreenTitle";
import { Icon, type IconName } from "./Icon";
import { VolumeControl } from "./VolumeControl";
import { BigScreenViewer } from "./BigScreenViewer";
import { MoviePlayer } from "./MoviePlayer";

type Section =
       | "home"
       | "photos"
       | "videos"
       | "favorites"
       | "music"
       | "radio"
       | "collections"
       | "movies"
       | "games";

interface MenuEntry {
       section: Section;
       label: string;
       icon: IconName;
}

const MENU: MenuEntry[] = [
       { section: "home", label: "Home", icon: "home" },
       { section: "photos", label: "Photos", icon: "photo" },
       { section: "videos", label: "Videos", icon: "video" },
       { section: "movies", label: "Movies", icon: "film" },
       { section: "games", label: "Games", icon: "gamepad" },
       { section: "music", label: "Music", icon: "music" },
       { section: "radio", label: "Radio", icon: "radio" },
       { section: "collections", label: "Collections", icon: "folder" },
       { section: "favorites", label: "Favorites", icon: "heart" },
];

const TITLES: Record<Section, string> = {
       home: "Home",
       photos: "Photos",
       videos: "Videos",
       favorites: "Favorites",
       music: "Music",
       radio: "Radio",
       collections: "Collections",
       movies: "Movies",
       games: "Games",
};

type HomeTab = "photos" | "movies" | "games" | "music";

/** The rounded tabs under "Recently added"; each one changes the whole home page. */
const HOME_TABS: { tab: HomeTab; label: string; icon: IconName }[] = [
       { tab: "photos", label: "Photos", icon: "photo" },
       { tab: "movies", label: "Movies", icon: "film" },
       { tab: "games", label: "Games", icon: "gamepad" },
       { tab: "music", label: "Music", icon: "music" },
];

/** Tiles shown per shelf on the home page. */
const SHELF_SIZE = 14;
/** Tiles added to a grid each time its end scrolls into view. */
const GRID_STEP = 48;

/** Elements that take part in arrow key and gamepad navigation. */
const NAV = "[data-nav]";
/** Layers opened above big screen that handle their own keys. */
const FOREIGN_LAYERS =
       ".bs-player, .bs-viewer, .lightbox, .visualizer, .playlist-player, .modal-backdrop, .media-editor, .fd-backdrop, .server-dialog-backdrop, .settings-page";
/** Layers made of ordinary buttons and fields, where the D-pad moves focus the way Tab does. */
const FORM_LAYERS = ".settings-page, .modal-backdrop";
const FOCUSABLE =
       'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Direction = "left" | "right" | "up" | "down";

interface BigScreenProps {
       /** Library items the user can open, locked collections excluded. */
       items: MediaItem[];
       /** True while the app shows a viewer, dialog or player above big screen. */
       paused: boolean;
       onUnlock: (collection: Collection) => void;
       onOpenSettings: () => void;
}

function mediaArt(item: MediaItem): string | undefined {
       return item.thumbnail ?? item.poster ?? (item.kind === "photo" ? item.src : undefined);
}

function reducedMotion(): boolean {
       return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Picks the nearest element in a direction, preferring ones in line with the current one. */
function nearest(from: DOMRect, candidates: HTMLElement[], direction: Direction): HTMLElement | null {
       const cx = from.left + from.width / 2;
       const cy = from.top + from.height / 2;
       let best: HTMLElement | null = null;
       let bestScore = Infinity;

       for (const element of candidates) {
              const rect = element.getBoundingClientRect();
              if (rect.width === 0 && rect.height === 0) continue;
              // Left and right stay within the row, so the end of a shelf doesn't jump elsewhere.
              const horizontal = direction === "left" || direction === "right";
              if (horizontal && (rect.bottom <= from.top + 1 || rect.top >= from.bottom - 1)) continue;

              let gap: number;
              let offset: number;

              switch (direction) {
                     case "right":
                            gap = rect.left - from.right;
                            offset = Math.abs(rect.top + rect.height / 2 - cy);
                            if (rect.left + rect.width / 2 <= cx + 1) continue;
                            break;
                     case "left":
                            gap = from.left - rect.right;
                            offset = Math.abs(rect.top + rect.height / 2 - cy);
                            if (rect.left + rect.width / 2 >= cx - 1) continue;
                            break;
                     case "down":
                            gap = rect.top - from.bottom;
                            offset = Math.abs(rect.left + rect.width / 2 - cx);
                            if (rect.top + rect.height / 2 <= cy + 1) continue;
                            break;
                     case "up":
                            gap = from.top - rect.bottom;
                            offset = Math.abs(rect.left + rect.width / 2 - cx);
                            if (rect.top + rect.height / 2 >= cy - 1) continue;
                            break;
              }

              const score = Math.max(0, gap) + offset * 2;
              if (score < bestScore) {
                     bestScore = score;
                     best = element;
              }
       }

       return best;
}

function Clock() {
       const format = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
       const [now, setNow] = createSignal(format.format(new Date()));

       onMount(() => {
              const timer = window.setInterval(() => setNow(format.format(new Date())), 5000);
              onCleanup(() => window.clearInterval(timer));
       });

       return <span class="bs-clock">{now()}</span>;
}

function Avatar(props: { large?: boolean }) {
       return (
              <span class="bs-avatar" classList={{ large: props.large }} aria-hidden="true">
                     <Show
                            when={user()?.avatar}
                            fallback={(user()?.name || user()?.email || "?").trim().slice(0, 1).toUpperCase()}
                     >
                            {(avatar) => <img src={avatar()} alt="" />}
                     </Show>
              </span>
       );
}

interface TileProps {
       class?: string;
       label: string;
       /** Library item id, used to find the tile again after the viewer closes. */
       mediaId?: string;
       onSelect: () => void;
       onFocusArt?: () => void;
       children: JSX.Element;
}

function Tile(props: TileProps) {
       return (
              <button
                     type="button"
                     class={`bs-tile ${props.class ?? ""}`}
                     data-nav
                     data-media={props.mediaId}
                     aria-label={props.label}
                     onClick={props.onSelect}
                     onFocus={() => props.onFocusArt?.()}
              >
                     {props.children}
              </button>
       );
}

function MediaTile(props: {
       item: MediaItem;
       hero?: boolean;
       onSelect: () => void;
       onArt: (src: string | undefined) => void;
}) {
       const art = () => mediaArt(props.item);

       return (
              <Tile
                     class={props.hero ? "bs-media bs-hero" : "bs-media"}
                     mediaId={props.item.id}
                     label={props.item.name}
                     onSelect={props.onSelect}
                     onFocusArt={() => props.onArt(art())}
              >
                     <Show
                            when={art()}
                            fallback={
                                   <span class="bs-tile-blank">
                                          <Icon name={props.item.kind === "video" ? "video" : "photo"} size={28} />
                                   </span>
                            }
                     >
                            {(src) => <img src={src()} alt="" loading="lazy" decoding="async" draggable={false} />}
                     </Show>
                     <span class="bs-tile-shade" />
                     <Show when={props.item.kind === "video"}>
                            <Show
                                   when={props.item.processing}
                                   fallback={
                                          <span class="bs-badge" classList={{ "bs-badge-failed": !!props.item.conversionFailed }}>
                                                 <Icon name="play" size={11} />
                                                 {props.item.conversionFailed ? "Can't convert" : formatDuration(props.item.duration)}
                                          </span>
                                   }
                            >
                                   <span class="bs-badge bs-badge-converting">
                                          <Icon name="refresh" size={11} />
                                          {conversionLabel(props.item.id)}
                                   </span>
                                   <span class="tile-convert" classList={{ waiting: conversionOf(props.item.id)?.progress == null }} aria-hidden="true">
                                          <i style={{ width: `${(conversionOf(props.item.id)?.progress ?? 0) * 100}%` }} />
                                   </span>
                            </Show>
                     </Show>
                     <Show when={props.item.favorite}>
                            <span class="bs-fav">
                                   <Icon name="heart" size={13} fill />
                            </span>
                     </Show>
                     <span class="bs-tile-label">{props.item.name}</span>
              </Tile>
       );
}

function TrackTile(props: { track: Track; onSelect: () => void; onArt: (src: string | undefined) => void }) {
       const active = () => currentTrack()?.id === props.track.id;

       return (
              <Tile
                     class="bs-square"
                     label={`${props.track.title}, ${props.track.artist}`}
                     onSelect={props.onSelect}
                     onFocusArt={() => props.onArt(undefined)}
              >
                     <span
                            class="bs-art"
                            classList={{ playing: active() && playing() }}
                            style={{ "--tile-color": props.track.color }}
                     >
                            <Icon name={props.track.live ? "radio" : "music"} size={34} />
                            <Show when={active()}>
                                   <span class="bs-eq" aria-hidden="true">
                                          <i />
                                          <i />
                                          <i />
                                   </span>
                            </Show>
                     </span>
                     <span class="bs-caption">
                            <strong>{props.track.title}</strong>
                            <span>{props.track.artist || props.track.album}</span>
                     </span>
              </Tile>
       );
}

function StationTile(props: {
       station: RadioStation;
       onSelect: () => void;
       onArt: (src: string | undefined) => void;
}) {
       const active = () => currentTrack()?.stationId === props.station.id;

       return (
              <Tile
                     class="bs-square"
                     label={props.station.name}
                     onSelect={props.onSelect}
                     onFocusArt={() => props.onArt(undefined)}
              >
                     <span
                            class="bs-art"
                            classList={{ playing: active() && playing() }}
                            style={{ "--tile-color": props.station.color }}
                     >
                            <Icon name="radio" size={34} />
                            <Show when={active()}>
                                   <span class="bs-eq" aria-hidden="true">
                                          <i />
                                          <i />
                                          <i />
                                   </span>
                            </Show>
                     </span>
                     <span class="bs-caption">
                            <strong>{props.station.name}</strong>
                            <span>{props.station.genre || props.station.location}</span>
                     </span>
              </Tile>
       );
}

function CollectionTile(props: {
       collection: Collection;
       cover: string | undefined;
       count: number;
       onSelect: () => void;
       onArt: (src: string | undefined) => void;
}) {
       const locked = () => isCollectionLocked(props.collection);

       return (
              <Tile
                     class="bs-media bs-collection"
                     label={props.collection.name}
                     onSelect={props.onSelect}
                     onFocusArt={() => props.onArt(locked() ? undefined : props.cover)}
              >
                     <Show
                            when={!locked() && props.cover}
                            fallback={
                                   <span class="bs-tile-blank" style={{ "--tile-color": props.collection.color }}>
                                          <Icon name={locked() ? "lock" : "folder"} size={30} />
                                   </span>
                            }
                     >
                            {(src) => <img src={src()} alt="" loading="lazy" decoding="async" draggable={false} />}
                     </Show>
                     <span class="bs-tile-shade" />
                     <span class="bs-tile-label">
                            {props.collection.name}
                            <small>{locked() ? "Locked" : plural(props.count, "item")}</small>
                     </span>
              </Tile>
       );
}

/** Stands in for the "Recently added" row while a tab has nothing to show. */
function GhostShelf(props: { tab: HomeTab }) {
       const text = () =>
              props.tab === "movies"
                     ? "Your newest movies will show up here"
                     : props.tab === "games"
                            ? "Your recently played games will show up here"
                            : props.tab === "music"
                                   ? "Your newest tracks will show up here"
                                   : "Your newest photos and videos will show up here";

       return (
              <section class="bs-shelf bs-recent">
                     <h2>Recently added</h2>
                     <div class="bs-shelf-row">
                            <div class="bs-ghost">
                                   <Icon
                                          name={props.tab === "movies" ? "film" : props.tab === "games" ? "gamepad" : props.tab === "music" ? "music" : "photo"}
                                          size={26}
                                   />
                                   <span>{text()}</span>
                            </div>
                     </div>
              </section>
       );
}

function Shelf(props: { title: string; class?: string; onMore?: () => void; children: JSX.Element }) {
       return (
              <section class={`bs-shelf ${props.class ?? ""}`}>
                     <h2>{props.title}</h2>
                     <div class="bs-shelf-row">
                            {props.children}
                            <Show when={props.onMore}>
                                   <button type="button" class="bs-tile bs-more" data-nav onClick={props.onMore}>
                                          <Icon name="chevronRight" size={26} />
                                          <span>See all</span>
                                   </button>
                            </Show>
                     </div>
              </section>
       );
}

/** Tiles per category on the home page; a multiple of 2, 3, 4 and 6 so full rows stay even. */
const HOME_GRID_SIZE = 12;

/** A titled block of a responsive grid, with "See all" beside the heading. */
function Category(props: { title: string; count?: number; onMore?: () => void; children: JSX.Element }) {
       return (
              <section class="bs-category">
                     <header class="bs-cat-head">
                            <h2>
                                   {props.title}
                                   <Show when={props.count !== undefined}>
                                          <small>{props.count}</small>
                                   </Show>
                            </h2>
                            <Show when={props.onMore}>
                                   <button type="button" class="bs-link" data-nav onClick={props.onMore}>
                                          See all
                                          <Icon name="chevronRight" size={15} />
                                   </button>
                            </Show>
                     </header>
                     {props.children}
              </section>
       );
}

type SearchGroup = { title: string } & (
       | { kind: "media"; items: MediaItem[] }
       | { kind: "track"; items: Track[] }
       | { kind: "station"; items: RadioStation[] }
       | { kind: "collection"; items: Collection[] }
);

/** Renders a growing grid: more tiles are added as its end comes into view. */
function Grid<T>(props: { list: T[]; class?: string; children: (item: T, index: () => number) => JSX.Element }) {
       const [limit, setLimit] = createSignal(GRID_STEP);
       let sentinel: HTMLDivElement | undefined;

       onMount(() => {
              const observer = new IntersectionObserver(
                     (entries) => {
                            // Not capped at the list's current length, so items added later still show.
                            if (entries[0]?.isIntersecting && limit() < props.list.length) {
                                   setLimit((value) => value + GRID_STEP);
                            }
                     },
                     { rootMargin: "600px" },
              );
              if (sentinel) observer.observe(sentinel);
              onCleanup(() => observer.disconnect());
       });

       const shown = createMemo(() => props.list.slice(0, limit()));

       return (
              <>
                     <div class={`bs-grid ${props.class ?? ""}`}>
                            <For each={shown()}>{props.children}</For>
                     </div>
                     <div ref={sentinel} class="bs-sentinel" />
              </>
       );
}

function Empty(props: { icon: IconName; title: string; text: string }) {
       return (
              <div class="bs-empty">
                     <span class="bs-empty-icon">
                            <Icon name={props.icon} size={38} />
                     </span>
                     <h2>{props.title}</h2>
                     <p>{props.text}</p>
              </div>
       );
}

export function BigScreen(props: BigScreenProps) {
       const [section, setSection] = createSignal<Section>("home");
       const [homeTab, setHomeTab] = createSignal<HomeTab>("photos");
       /** The "Recently added" tile shown wide: the selected one, like Steam. Stays when focus leaves the row. */
       const [recentWide, setRecentWide] = createSignal(0);
       const [collectionId, setCollectionId] = createSignal<string | null>(null);
       const [menuOpen, setMenuOpen] = createSignal(false);
       const [backdrop, setBackdrop] = createSignal<string | undefined>(undefined);
       const [awaitingUnlock, setAwaitingUnlock] = createSignal<string | null>(null);
       const [profileOpen, setProfileOpen] = createSignal(false);
       const [confirmSignOut, setConfirmSignOut] = createSignal(false);
       let profilePanel: HTMLDivElement | undefined;
       let profileButton: HTMLButtonElement | undefined;
       const [searchOpen, setSearchOpen] = createSignal(false);
       const [query, setQuery] = createSignal("");
       let searchInput: HTMLInputElement | undefined;
       let searchButton: HTMLButtonElement | undefined;

       let root: HTMLDivElement | undefined;
       let scroller: HTMLDivElement | undefined;
       let menu: HTMLElement | undefined;
       let focusBeforeMenu: HTMLElement | null = null;

       const newestFirst = createMemo(() => [...props.items].sort((a, b) => b.createdAt - a.createdAt));
       const photos = createMemo(() => newestFirst().filter((item) => item.kind === "photo"));
       const videos = createMemo(() => newestFirst().filter((item) => item.kind === "video"));
       const favorites = createMemo(() => newestFirst().filter((item) => item.favorite));
       const tracks = createMemo(() => [...musicTracks()].sort((a, b) => b.createdAt - a.createdAt));

       const collectionStats = createMemo(() => {
              const stats = new Map<string, { count: number; cover?: string }>();
              for (const item of newestFirst()) {
                     if (!item.collectionId) continue;
                     const entry = stats.get(item.collectionId) ?? { count: 0 };
                     entry.count += 1;
                     entry.cover ??= mediaArt(item);
                     stats.set(item.collectionId, entry);
              }
              return stats;
       });

       const collectionItems = createMemo(() => {
              const id = collectionId();
              return id ? newestFirst().filter((item) => item.collectionId === id) : [];
       });

       const activeCollection = createMemo(() => collections().find((entry) => entry.id === collectionId()));

       const pageTitle = () =>
              section() === "collections" && activeCollection() ? activeCollection()!.name : TITLES[section()];

       /* ---------------------------- Navigation ---------------------------- */

       const navigable = (): HTMLElement[] => {
              if (!root) return [];
              // An open panel keeps navigation inside it.
              if (profileOpen() && profilePanel) return Array.from(profilePanel.querySelectorAll<HTMLElement>(NAV));
              const editor = editing() ? root.querySelector<HTMLElement>(".bs-ed") : null;
              if (editor) return Array.from(editor.querySelectorAll<HTMLElement>(NAV)).filter((element) => !(element as HTMLButtonElement).disabled);
              const scope = menuOpen() && menu ? menu : root;
              // The page under an open details page is kept, hidden, so leaving returns to the same spot.
              const list = Array.from(scope.querySelectorAll<HTMLElement>(NAV)).filter((element) => !element.closest(".bs-page.away"));
              return menuOpen() ? list : list.filter((element) => !menu?.contains(element));
       };

       const focusElement = (element: HTMLElement | null | undefined) => {
              if (!element) return;
              element.focus({ preventScroll: true });
              // The movies billboard is shown whole, from the top of the page, as on Netflix.
              if (element.closest(".bs-billboard, .bs-dt-hero, .bs-sr-info")) {
                     scroller?.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
                     return;
              }
              element.scrollIntoView({
                     block: element.closest(".bs-bottombar") ? "nearest" : "center",
                     inline: "nearest",
                     behavior: reducedMotion() ? "auto" : "smooth",
              });
       };

       const focusFirst = () => {
              const scope = (details() && scroller?.querySelector<HTMLElement>(".bs-details-page")) || scroller?.querySelector<HTMLElement>(".bs-page:not(.away)") || scroller;
              const first =
                     scope?.querySelector<HTMLElement>(`[data-autofocus]${NAV}`) ??
                     scope?.querySelector<HTMLElement>(`.bs-tile${NAV}`) ??
                     scope?.querySelector<HTMLElement>(NAV) ??
                     navigable()[0];
              focusElement(first);
       };

       const move = (direction: Direction) => {
              const list = navigable();
              const current = document.activeElement as HTMLElement | null;
              if (!current || !list.includes(current)) {
                     focusFirst();
                     return;
              }
              const from = current.getBoundingClientRect();
              let target = nearest(from, list, direction);
              // The home tabs sit between "Recently added" and the grids: moving up or down across them
              // always stops on the selected tab, as on Steam, even from a tile far to one side.
              const activeTab = root?.querySelector<HTMLElement>(".bs-tab.active");
              if (activeTab && !current.classList.contains("bs-tab") && (direction === "up" || direction === "down")) {
                     const tabs = activeTab.parentElement!.getBoundingClientRect();
                     const to = target?.getBoundingClientRect();
                     const crossesDown = direction === "down" && from.bottom <= tabs.top && (!to || to.top >= tabs.top);
                     const crossesUp = direction === "up" && from.top >= tabs.bottom && (!to || to.bottom <= tabs.bottom);
                     if (crossesDown || crossesUp) target = activeTab;
              }
              // Up from the tabs returns to the "Recently added" tile you left, which is still the wide one.
              if (current.classList.contains("bs-tab") && direction === "up" && target?.closest(".bs-recent")) {
                     target = root?.querySelector<HTMLElement>(".bs-recent .bs-hero") ?? target;
              }
              focusElement(target);
       };

       const go = (next: Section) => {
              setMenuOpen(false);
              setProfileOpen(false);
              setDetails(null);
              setSearchOpen(false);
              setQuery("");
              setCollectionId(null);
              setBackdrop(undefined);
              if (next === section()) {
                     scroller?.scrollTo({ top: 0 });
                     requestAnimationFrame(focusFirst);
                     return;
              }
              setSection(next);
       };

       // Focus the first tile of each page once it has rendered.
       createEffect(
              on([section, collectionId], () => {
                     scroller?.scrollTo({ top: 0 });
                     requestAnimationFrame(focusFirst);
              }),
       );

       const openProfile = () => {
              setMenuOpen(false);
              setConfirmSignOut(false);
              setProfileOpen(true);
              requestAnimationFrame(() => profilePanel?.querySelector<HTMLElement>(NAV)?.focus({ preventScroll: true }));
       };

       const closeProfile = () => {
              if (!profileOpen()) return;
              setProfileOpen(false);
              setConfirmSignOut(false);
              requestAnimationFrame(() => profileButton?.focus({ preventScroll: true }));
       };

       const askSignOut = () => {
              setConfirmSignOut(true);
              // Lands on Cancel, so a stray second press doesn't sign out.
              requestAnimationFrame(() => profilePanel?.querySelector<HTMLElement>(".bs-profile-cancel")?.focus({ preventScroll: true }));
       };

       // Signing out stays full screen: the sign-in screen takes over big screen style, and
       // signing back in returns here.
       const signOut = () => {
              setProfileOpen(false);
              void logout();
       };

       const openMenu = () => {
              if (menuOpen()) return;
              setProfileOpen(false);
              focusBeforeMenu = document.activeElement as HTMLElement | null;
              setMenuOpen(true);
              requestAnimationFrame(() => {
                     focusElement(menu?.querySelector<HTMLElement>(".bs-menu-item.active") ?? menu?.querySelector(NAV));
              });
       };

       const closeMenu = () => {
              if (!menuOpen()) return;
              setMenuOpen(false);
              const target = focusBeforeMenu && root?.contains(focusBeforeMenu) ? focusBeforeMenu : null;
              requestAnimationFrame(() => (target ? focusElement(target) : focusFirst()));
       };

       const back = () => {
              if (profileOpen()) {
                     if (confirmSignOut()) {
                            setConfirmSignOut(false);
                            requestAnimationFrame(() => profilePanel?.querySelector<HTMLElement>(".bs-profile-signout")?.focus({ preventScroll: true }));
                     } else {
                            closeProfile();
                     }
              } else if (editing()) closeEditor(false);
              else if (menuOpen()) closeMenu();
              else if (searchOpen()) closeSearch();
              else if (details()) closeDetails();
              else if (collectionId()) setCollectionId(null);
              else if (section() !== "home") setSection("home");
       };

       /* ------------------------------ Search ------------------------------ */

       /** What the search covers: the selected home tab, or the page being shown. */
       const searchScope = () => (section() === "home" ? homeTab() : section());

       const searchLabel = () => {
              const scope = searchScope();
              if (scope === "collections" && activeCollection()) return activeCollection()!.name;
              return TITLES[scope as Section] ?? "Mivo";
       };

       const searchGroups = createMemo<SearchGroup[]>(() => {
              const terms = query().toLowerCase().split(/\s+/).filter(Boolean);
              const has = (text: string) => {
                     const lower = text.toLowerCase();
                     return terms.every((term) => lower.includes(term));
              };
              const media = (title: string, list: MediaItem[]): SearchGroup => ({
                     title,
                     kind: "media",
                     items: list.filter((item) => has(item.name)),
              });
              const trackGroup = (): SearchGroup => ({
                     title: "Music",
                     kind: "track",
                     items: tracks().filter((track) => has(`${track.title} ${track.artist} ${track.album}`)),
              });
              const stationGroup = (): SearchGroup => ({
                     title: "Radio",
                     kind: "station",
                     items: radioStations().filter((station) => has(`${station.name} ${station.genre} ${station.location}`)),
              });
              const collectionGroup = (): SearchGroup => ({
                     title: "Collections",
                     kind: "collection",
                     items: collections().filter((collection) => has(collection.name)),
              });
              const home = section() === "home";

              switch (searchScope()) {
                     case "photos":
                            return home
                                   ? [media("Photos", photos()), media("Videos", videos()), collectionGroup()]
                                   : [media("Photos", photos())];
                     case "videos":
                            return [media("Videos", videos())];
                     case "favorites":
                            return [media("Favorites", favorites())];
                     case "collections":
                            return activeCollection()
                                   ? [media(activeCollection()!.name, collectionItems())]
                                   : [collectionGroup()];
                     case "music":
                            return home ? [trackGroup(), stationGroup()] : [trackGroup()];
                     case "radio":
                            return [stationGroup()];
                     default:
                            return [];
              }
       });

       const searchEmpty = () => searchGroups().every((group) => group.items.length === 0);

       const openSearch = () => {
              setMenuOpen(false);
              setProfileOpen(false);
              setQuery("");
              setSearchOpen(true);
              scroller?.scrollTo({ top: 0 });
              requestAnimationFrame(() => searchInput?.focus());
       };

       const closeSearch = () => {
              if (!searchOpen()) return;
              setSearchOpen(false);
              setQuery("");
              scroller?.scrollTo({ top: 0 });
              requestAnimationFrame(() => searchButton?.focus({ preventScroll: true }));
       };

       const onSearchKey = (event: KeyboardEvent) => {
              if (event.key === "Escape") {
                     event.preventDefault();
                     event.stopPropagation();
                     closeSearch();
              } else if (event.key === "ArrowDown" || event.key === "Enter") {
                     event.preventDefault();
                     const first = scroller?.querySelector<HTMLElement>(`.bs-tile${NAV}`);
                     if (first) focusElement(first);
              }
       };

       const openCollection = (collection: Collection) => {
              if (isCollectionLocked(collection)) {
                     props.onUnlock(collection);
                     setAwaitingUnlock(collection.id);
                     return;
              }
              setSection("collections");
              setCollectionId(collection.id);
       };

       // Opens a collection once the unlock dialog has unlocked it.
       createEffect(() => {
              const id = awaitingUnlock();
              if (!id) return;
              const collection = collections().find((entry) => entry.id === id);
              if (collection && !isCollectionLocked(collection)) {
                     setAwaitingUnlock(null);
                     openCollection(collection);
              } else if (!props.paused) {
                     setAwaitingUnlock(null);
              }
       });

       const blocked = () => props.paused || Boolean(document.querySelector(FOREIGN_LAYERS));

       /** True when a focused slider, such as the volume bar, can still move that way, so the key adjusts it instead of moving focus. */
       const sliderTakes = (element: Element | null, direction: Direction) => {
              const slider = element?.closest?.("[role=slider]");
              if (!slider || (direction !== "left" && direction !== "right")) return false;
              const value = Number(slider.getAttribute("aria-valuenow"));
              const min = Number(slider.getAttribute("aria-valuemin") ?? 0);
              const max = Number(slider.getAttribute("aria-valuemax") ?? 100);
              return direction === "left" ? value > min : value < max;
       };

       /**
        * Moves focus to the previous or next control in Settings or a dialog above big screen, since a
        * D-pad can't press Tab. Fields that use the arrows themselves, such as sliders, keep them.
        * Returns false when the arrow should be passed on instead.
        */
       const stepFocus = (direction: Direction) => {
              const focused = document.activeElement as HTMLElement | null;
              const layers = [...document.querySelectorAll<HTMLElement>(FORM_LAYERS)];
              const layer = (focused?.closest<HTMLElement>(FORM_LAYERS) ?? layers[layers.length - 1]) || null;
              if (!layer) return false;
              const sideways = direction === "left" || direction === "right";
              if (focused && layer.contains(focused)) {
                     if (focused instanceof HTMLSelectElement) return false;
                     if (focused.matches("[role=slider], input[type=range]") && sideways) return false;
                     if ((focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) && sideways) return false;
              }
              const controls = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
                     (element) => element.getClientRects().length > 0 && !element.closest("[inert]"),
              );
              if (controls.length === 0) return true;
              const index = focused ? controls.indexOf(focused) : -1;
              const back = direction === "up" || direction === "left";
              const next =
                     index < 0 ? controls[0] : controls[Math.min(controls.length - 1, Math.max(0, index + (back ? -1 : 1)))];
              next.focus();
              next.scrollIntoView({ block: "nearest" });
              return true;
       };

       /**
        * A dialog or Settings can open while focus is still on big screen behind it, for example the
        * update prompt at launch. Moves focus into it, onto its main button where it has one, and
        * returns true so that press only does that.
        */
       const claimFocus = () => {
              const layers = [...document.querySelectorAll<HTMLElement>(FORM_LAYERS)];
              const layer = layers[layers.length - 1];
              if (!layer || layer.contains(document.activeElement)) return false;
              const target =
                     layer.querySelector<HTMLElement>(".btn-accent, [aria-current]") ??
                     [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].find((element) => element.getClientRects().length > 0);
              target?.focus();
              return Boolean(target);
       };

       /** Sends a key to whatever is above big screen, such as the photo viewer. */
       const forwardKey = (key: string) => {
              const target = (document.activeElement as HTMLElement | null) ?? document.body;
              target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
       };

       onMount(() => {
              const onKeyDown = (event: KeyboardEvent) => {
                     if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
                     if (bigScreenState() !== "on" || blocked()) return;
                     const target = event.target as HTMLElement | null;
                     if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
                     if (sliderTakes(target, event.key === "ArrowLeft" ? "left" : event.key === "ArrowRight" ? "right" : "up")) return;

                     switch (event.key) {
                            case "ArrowLeft":
                                   move("left");
                                   break;
                            case "ArrowRight":
                                   move("right");
                                   break;
                            case "ArrowUp":
                                   move("up");
                                   break;
                            case "ArrowDown":
                                   move("down");
                                   break;
                            case "Escape":
                            case "Backspace":
                            case "BrowserBack":
                                   back();
                                   break;
                            case "m":
                            case "M":
                            case "ContextMenu":
                                   if (menuOpen()) closeMenu();
                                   else openMenu();
                                   break;
                            case "Home":
                                   go("home");
                                   break;
                            case "u":
                            case "U":
                                   void upload();
                                   break;
                            case "Enter":
                            case " ": {
                                   const active = document.activeElement as HTMLElement | null;
                                   if (active && root?.contains(active) && active.matches(NAV)) return;
                                   focusFirst();
                                   break;
                            }
                            default:
                                   return;
                     }
                     event.preventDefault();
              };

              // Hovering a tile focuses it, so the mouse and the remote share one highlight.
              let lastX = -1;
              let lastY = -1;
              const onPointerMove = (event: PointerEvent) => {
                     if (event.clientX === lastX && event.clientY === lastY) return;
                     lastX = event.clientX;
                     lastY = event.clientY;
                     const tile = (event.target as HTMLElement | null)?.closest<HTMLElement>(NAV);
                     if (tile && tile !== document.activeElement && navigable().includes(tile)) {
                            tile.focus({ preventScroll: true });
                     }
              };

              // Capture runs before the app's other key handlers, while layers above are still open.
              // Clicking away from the search bar closes it; clicking a result opens that result instead.
              // A "Recently added" tile grows when selected; bring all of it into view once it has.
              const onTransitionEnd = (event: TransitionEvent) => {
                     const tile = event.target as HTMLElement;
                     if (event.propertyName !== "width" || tile !== document.activeElement || !tile.closest(".bs-recent")) return;
                     tile.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
              };

              const onPointerDown = (event: PointerEvent) => {
                     if (!searchOpen()) return;
                     const target = event.target as HTMLElement | null;
                     if (target?.closest(`.bs-search, .bs-search-page ${NAV}`)) return;
                     // Clicks in the photo viewer, player or editor above the results aren't clicking away.
                     if (target?.closest(`${FOREIGN_LAYERS}, .bs-ed-scrim`)) return;
                     closeSearch();
              };

              window.addEventListener("keydown", onKeyDown, true);
              root?.addEventListener("pointermove", onPointerMove, { passive: true });
              root?.addEventListener("pointerdown", onPointerDown);
              root?.addEventListener("transitionend", onTransitionEnd);

              /* --------------------------- Gamepads --------------------------- */

              const REPEAT_DELAY = 380;
              const REPEAT_RATE = 110;
              const held = new Map<string, number>();
              let frame = 0;

              const press = (name: string) => {
                     const foreign = blocked();
                     if (foreign && name !== "b" && claimFocus()) return;
                     switch (name) {
                            case "a": {
                                   if (foreign) {
                                          // A synthetic Enter doesn't press a focused button, so click it directly.
                                          const focused = document.activeElement as HTMLElement | null;
                                          if (focused instanceof HTMLButtonElement && focused.closest(FOREIGN_LAYERS)) focused.click();
                                          else forwardKey("Enter");
                                          return;
                                   }
                                   const active = document.activeElement as HTMLElement | null;
                                   if (active && root?.contains(active) && active.matches(NAV)) active.click();
                                   else focusFirst();
                                   return;
                            }
                            case "b":
                                   if (foreign) forwardKey("Escape");
                                   else back();
                                   return;
                            case "start":
                                   // In a slideshow, Start switches looping.
                                   if (viewer()?.slideshow) forwardKey("l");
                                   if (foreign) return;
                                   if (menuOpen()) closeMenu();
                                   else openMenu();
                                   return;
                            case "x":
                                   if (movie()) forwardKey("e");
                                   else if (viewer()) forwardKey("i");
                                   else if (!foreign) void upload(true);
                                   return;
                            case "zoom-in":
                            case "zoom-out":
                                   if (viewer()) forwardKey(name === "zoom-in" ? "+" : "-");
                                   return;
                            case "y":
                                   if (movie()) forwardKey(" ");
                                   else if (viewer()) forwardKey("f");
                                   else if (!foreign && currentTrack()) togglePlay();
                                   return;
                            default: {
                                   const direction = name as Direction;
                                   if (foreign && stepFocus(direction)) {
                                          return;
                                   } else if (foreign) {
                                          const keys: Record<Direction, string> = {
                                                 left: "ArrowLeft",
                                                 right: "ArrowRight",
                                                 up: "ArrowUp",
                                                 down: "ArrowDown",
                                          };
                                          forwardKey(keys[direction]);
                                   } else if (sliderTakes(document.activeElement, direction)) {
                                          forwardKey(direction === "left" ? "ArrowLeft" : "ArrowRight");
                                   } else {
                                          move(direction);
                                   }
                            }
                     }
              };

              const poll = (time: number) => {
                     frame = requestAnimationFrame(poll);
                     if (bigScreenState() !== "on" || !document.hasFocus()) return;

                     const down = new Set<string>();
                     for (const pad of navigator.getGamepads()) {
                            if (!pad) continue;
                            const button = (index: number) => Boolean(pad.buttons[index]?.pressed);
                            const x = pad.axes[0] ?? 0;
                            const y = pad.axes[1] ?? 0;
                            if (button(0)) down.add("a");
                            if (button(1)) down.add("b");
                            if (button(2)) down.add("x");
                            if (button(3)) down.add("y");
                            // Shoulders and triggers zoom the photo viewer.
                            if (button(4) || button(6)) down.add("zoom-out");
                            if (button(5) || button(7)) down.add("zoom-in");
                            if (button(9)) down.add("start");
                            if (button(12) || y < -0.55) down.add("up");
                            if (button(13) || y > 0.55) down.add("down");
                            if (button(14) || x < -0.55) down.add("left");
                            if (button(15) || x > 0.55) down.add("right");
                     }

                     for (const name of held.keys()) {
                            if (!down.has(name)) held.delete(name);
                     }

                     for (const name of down) {
                            const repeats = name === "up" || name === "down" || name === "left" || name === "right" || name.startsWith("zoom");
                            const due = held.get(name);
                            if (due === undefined) {
                                   held.set(name, time + REPEAT_DELAY);
                                   press(name);
                            } else if (repeats && time >= due) {
                                   held.set(name, time + REPEAT_RATE);
                                   press(name);
                            }
                     }
              };

              const startPolling = () => {
                     if (!frame) frame = requestAnimationFrame(poll);
              };
              if (navigator.getGamepads?.().some(Boolean)) startPolling();
              window.addEventListener("gamepadconnected", startPolling);

              onCleanup(() => {
                     cancelAnimationFrame(frame);
                     window.removeEventListener("gamepadconnected", startPolling);
                     window.removeEventListener("keydown", onKeyDown, true);
                     root?.removeEventListener("pointermove", onPointerMove);
                     root?.removeEventListener("pointerdown", onPointerDown);
                     root?.removeEventListener("transitionend", onTransitionEnd);
              });
       });

       // Return focus to the grid when a viewer or dialog above big screen closes.
       createEffect(
              on(
                     () => props.paused,
                     (paused, wasPaused) => {
                            if (wasPaused && !paused && !root?.contains(document.activeElement)) {
                                   requestAnimationFrame(focusFirst);
                            }
                     },
                     { defer: true },
              ),
       );

       /* ------------------------------ Actions ----------------------------- */

       // Photos and videos open in the full-screen viewer; focus returns to the tile of the last one shown.
       const [viewer, setViewer] = createSignal<{ queue: string[]; startId: string; slideshow?: string } | null>(null);
       const itemsById = createMemo(() => new Map(props.items.map((item) => [item.id, item])));
       let viewerReturn: HTMLElement | null = null;
       const openMedia = (item: MediaItem, queue: MediaItem[]) => {
              viewerReturn = document.activeElement as HTMLElement | null;
              setViewer({ queue: queue.map((entry) => entry.id), startId: item.id });
       };
       const closeViewer = (lastId: string) => {
              setViewer(null);
              const scope =
                     (searchOpen() && scroller?.querySelector<HTMLElement>(".bs-search-page")) ||
                     scroller?.querySelector<HTMLElement>(".bs-page:not(.away)") ||
                     scroller;
              const tile = scope?.querySelector<HTMLElement>(`[data-media="${CSS.escape(lastId)}"]`);
              if (tile) focusElement(tile);
              else if (viewerReturn?.isConnected) focusElement(viewerReturn);
              else focusFirst();
       };
       const playTracks = (list: Track[], index: number) => playQueue(list, index);

       const mediaTile = (queue: () => MediaItem[], hero?: (index: number) => boolean) =>
              (item: MediaItem, index: () => number) => (
                     <MediaTile
                            item={item}
                            hero={hero?.(index())}
                            onSelect={() => openMedia(item, queue())}
                            onArt={setBackdrop}
                     />
              );

       /* ------------------------------ Movie and series details ------------------------------ */

       onMount(() => void loadSeries().catch(() => undefined));
       const titles = createMemo(() => buildTitles(videos(), seriesList()));

       const [details, setDetails] = createSignal<string | null>(null);

       /* ------------------------------ Upload ------------------------------ */

       /** What the current page can take: photos on Photos, videos on Videos and Movies, tracks on Music. */
       const uploadTarget = createMemo((): { pick: FilePickKind; kinds?: MediaKind[]; label: string } | null => {
              const page = section() === "home" ? homeTab() : section();
              if (details() || page === "movies" || page === "videos") return { pick: "video", kinds: ["video"], label: "Upload videos" };
              if (page === "photos" && section() === "photos") return { pick: "photo", kinds: ["photo"], label: "Upload photos" };
              if (page === "music") return { pick: "music", label: "Upload music" };
              if (page === "radio" || page === "games") return null;
              return { pick: "media", kinds: ["photo", "video"], label: "Upload" };
       });
       const [uploading, setUploading] = createSignal(false);

       /** Opens the file picker for this page. From a gamepad, the desktop app first supplies the user gesture a picker needs. */
       const upload = async (fromGamepad = false) => {
              const target = uploadTarget();
              if (!target || uploading()) return;
              const returnTo = document.activeElement as HTMLElement | null;
              if (fromGamepad && !(await requestUserGesture())) {
                     notify("Press U on the keyboard or click Upload to choose files.", "default", 4000);
                     return;
              }
              setUploading(true);
              try {
                     const files = await pickFiles(target.pick);
                     if (files.length === 0) return;
                     // Inside an open collection, new photos and videos go into it.
                     const into = section() === "collections" ? (collectionId() ?? undefined) : undefined;
                     const added = target.pick === "music" ? await addMusicFiles(files) : await addFiles(files, into, target.kinds);
                     if (added === 0) notify(`None of those files can be added to ${target.pick === "media" ? "the library" : `${target.pick}s`}.`, "danger");
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not open the file picker", "danger");
              } finally {
                     setUploading(false);
                     if (returnTo?.isConnected && root?.contains(returnTo)) returnTo.focus({ preventScroll: true });
              }
       };

       const [editing, setEditing] = createSignal<Title | null>(null);
       let detailsReturn: { element: HTMLElement | null; titleId?: string; scroll: number } | null = null;

       /** The open title, followed through edits: a movie moved into a series opens that series. */
       const currentTitle = createMemo(() => {
              const id = details();
              if (!id) return undefined;
              const list = titles();
              return (
                     list.find((title) => title.id === id) ??
                     list.find((title) => title.kind === "series" && title.episodes.some((item) => item.id === id)) ??
                     list.find((title) => title.kind === "movie" && title.item.seriesId === id)
              );
       });

       const openTitle = (title: Title) => {
              if (!details()) {
                     const element = document.activeElement as HTMLElement | null;
                     detailsReturn = { element, titleId: element?.dataset.title ?? title.id, scroll: scroller?.scrollTop ?? 0 };
              }
              setSearchOpen(false);
              setDetails(title.id);
              setBackdrop(undefined);
              scroller?.scrollTo({ top: 0 });
              requestAnimationFrame(focusFirst);
       };

       const closeDetails = () => {
              setDetails(null);
              const back = detailsReturn;
              detailsReturn = null;
              requestAnimationFrame(() => {
                     if (back) scroller?.scrollTo({ top: back.scroll });
                     // Edits can rebuild the rows, replacing the card; find the same title's card again.
                     const card = back?.element?.isConnected
                            ? back.element
                            : back?.titleId
                              ? scroller?.querySelector<HTMLElement>(`.bs-page:not(.away) [data-title="${CSS.escape(back.titleId)}"]`)
                              : null;
                     if (card) card.focus({ preventScroll: true });
                     else focusFirst();
              });
       };

       // Removing a series' last episode leaves nothing to show; go back to where it was opened from.
       createEffect(() => {
              if (details() && !currentTitle() && !editing() && titles().length > 0) closeDetails();
       });

       let editorReturn: HTMLElement | null = null;
       const openEditor = (title: Title) => {
              editorReturn = document.activeElement as HTMLElement | null;
              setEditing(title);
       };
       const closeEditor = (_saved: boolean) => {
              setEditing(null);
              requestAnimationFrame(() => {
                     if (editorReturn?.isConnected) editorReturn.focus({ preventScroll: true });
                     else focusFirst();
              });
       };

       /** Posters for the home tab's "Recently added": one per movie or series. */
       const titlePosters = createMemo(() =>
              titles().map((title) => {
                     const lead = title.kind === "movie" ? title.item : title.episodes[0];
                     const art = posterArt(title);
                     return {
                            ...lead,
                            id: title.id,
                            name: title.name,
                            thumbnail: art,
                            poster: art,
                            duration: title.kind === "movie" ? lead.duration : undefined,
                     };
              }),
       );

       // The movie player opens over big screen; focus comes back to the tile it was started from.
       const [movie, setMovie] = createSignal<MediaItem | null>(null);
       let movieReturn: HTMLElement | null = null;
       const playMovie = (item: MediaItem, options?: PlayOptions) => {
              if (options?.fromStart) clearProgress(item.id);
              movieReturn = document.activeElement as HTMLElement | null;
              movieReturn?.blur();
              setMovie(item);
       };
       /** The series an episode belongs to, with the episode after it. */
       const episodeContext = (item: MediaItem) => {
              const title = titles().find(
                     (entry): entry is Extract<Title, { kind: "series" }> => entry.kind === "series" && entry.episodes.some((episode) => episode.id === item.id),
              );
              if (!title) return null;
              const at = title.episodes.findIndex((episode) => episode.id === item.id);
              const next = title.episodes[at + 1];
              return {
                     subtitle: `${title.name} · ${episodeLabel(item)}`,
                     next: next ? { item: next, label: episodeLabel(next) } : undefined,
              };
       };
       const closeMovie = () => {
              setMovie(null);
              if (movieReturn?.isConnected) focusElement(movieReturn);
              else focusFirst();
       };

       const recentTileIn = (select: (item: MediaItem) => void) => (item: MediaItem, index: () => number) => (
              <MediaTile
                     item={item}
                     hero={index() === recentWide()}
                     onSelect={() => select(item)}
                     onArt={(src) => {
                            setRecentWide(index());
                            setBackdrop(src);
                     }}
              />
       );

       const recentTile = recentTileIn((item) => openMedia(item, newestFirst()));
       const recentMovieTile = recentTileIn((poster) => {
              const title = titles().find((entry) => entry.id === poster.id);
              if (title) openTitle(title);
       });

       const trackTileIn = (list: () => Track[]) => (track: Track, index: () => number) => (
              <TrackTile track={track} onSelect={() => playTracks(list(), index())} onArt={setBackdrop} />
       );
       const trackTile = trackTileIn(tracks);

       const stationTile = (station: RadioStation) => (
              <StationTile station={station} onSelect={() => void playRadioStation(station)} onArt={setBackdrop} />
       );

       const collectionTile = (collection: Collection) => (
              <CollectionTile
                     collection={collection}
                     cover={collectionStats().get(collection.id)?.cover}
                     count={collectionStats().get(collection.id)?.count ?? 0}
                     onSelect={() => openCollection(collection)}
                     onArt={setBackdrop}
              />
       );

       const mediaHeader = (title: string, list: () => MediaItem[], noun: string) => (
              <header class="bs-page-head">
                     <div>
                            <h1>{title}</h1>
                            <p>{plural(list().length, noun)}</p>
                     </div>
                     <Show when={list().length > 0}>
                            <button
                                   type="button"
                                   class="bs-action"
                                   data-nav
                                   onClick={() => {
                                          const items = list();
                                          viewerReturn = document.activeElement as HTMLElement | null;
                                          setViewer({ queue: items.map((entry) => entry.id), startId: items[0].id, slideshow: title });
                                   }}
                            >
                                   <Icon name="play" size={16} />
                                   Play all
                            </button>
                     </Show>
              </header>
       );

       const mediaPage = (title: string, list: () => MediaItem[], noun: string, icon: IconName) => (
              <>
                     {mediaHeader(title, list, noun)}
                     <Show
                            when={list().length > 0}
                            fallback={<Empty icon={icon} title={`No ${noun}s yet`} text="Import some from the library and they'll show up here." />}
                     >
                            <Grid list={list()} class="bs-grid-media">
                                   {mediaTile(list)}
                            </Grid>
                     </Show>
              </>
       );

       const nowPlaying = () => currentTrack();

       return (
              <div
                     ref={root}
                     class="bigscreen"
                     classList={{ leaving: bigScreenState() === "leaving", "menu-open": menuOpen() }}
                     role="application"
                     aria-label="Big screen"
              >
                     <div class="bs-backdrop" aria-hidden="true">
                            <For each={[backdrop()]}>
                                   {(src) => (
                                          <Show when={src}>
                                                 <img src={src} alt="" decoding="async" />
                                          </Show>
                                   )}
                            </For>
                     </div>

                     <header class="bs-topbar" classList={{ searching: searchOpen() }}>
                            <span />
                            {/* Covered by the search bar while searching, so it leaves navigation too. */}
                            <div class="bs-status" inert={searchOpen()}>
                                   <button
                                          ref={searchButton}
                                          type="button"
                                          class="bs-search-btn"
                                          data-nav
                                          aria-label="Search"
                                          title="Search"
                                          onClick={openSearch}
                                   >
                                          <Icon name="search" size={20} />
                                   </button>
                                   <Clock />
                                   <button
                                          ref={profileButton}
                                          type="button"
                                          class="bs-avatar-btn"
                                          classList={{ open: profileOpen() }}
                                          data-nav
                                          aria-label="Profile"
                                          aria-expanded={profileOpen()}
                                          title="Profile"
                                          onClick={() => (profileOpen() ? closeProfile() : openProfile())}
                                   >
                                          <Avatar />
                                   </button>
                            </div>
                            <Show when={searchOpen()}>
                                   <label class="bs-search">
                                          <Icon name="search" size={22} />
                                          <input
                                                 ref={searchInput}
                                                 type="search"
                                                 data-nav
                                                 value={query()}
                                                 placeholder={`Search ${searchLabel()}`}
                                                 aria-label={`Search ${searchLabel()}`}
                                                 spellcheck={false}
                                                 autocomplete="off"
                                                 onInput={(event) => setQuery(event.currentTarget.value)}
                                                 onKeyDown={onSearchKey}
                                          />
                                          <button
                                                 type="button"
                                                 class="bs-search-close"
                                                 data-nav
                                                 aria-label="Close search"
                                                 onClick={closeSearch}
                                          >
                                                 <Icon name="close" size={20} />
                                          </button>
                                   </label>
                            </Show>
                     </header>

                     <div class="bs-scroll" ref={scroller}>
                            <Show when={searchOpen()}>
                                   <div class="bs-page bs-search-page">
                                          <For each={searchGroups()}>
                                                 {(group) => (
                                                        <Show when={group.items.length > 0}>
                                                               <Category title={group.title} count={group.items.length}>
                                                                      <Switch>
                                                                             <Match when={group.kind === "media" && (group.items as MediaItem[])}>
                                                                                    {(list) => (
                                                                                           <Grid list={list()} class="bs-grid-media">
                                                                                                  {mediaTile(list)}
                                                                                           </Grid>
                                                                                    )}
                                                                             </Match>
                                                                             <Match when={group.kind === "track" && (group.items as Track[])}>
                                                                                    {(list) => (
                                                                                           <Grid list={list()} class="bs-grid-square">
                                                                                                  {trackTileIn(list)}
                                                                                           </Grid>
                                                                                    )}
                                                                             </Match>
                                                                             <Match when={group.kind === "station" && (group.items as RadioStation[])}>
                                                                                    {(list) => (
                                                                                           <Grid list={list()} class="bs-grid-square">
                                                                                                  {stationTile}
                                                                                           </Grid>
                                                                                    )}
                                                                             </Match>
                                                                             <Match when={group.kind === "collection" && (group.items as Collection[])}>
                                                                                    {(list) => (
                                                                                           <Grid list={list()} class="bs-grid-media">
                                                                                                  {collectionTile}
                                                                                           </Grid>
                                                                                    )}
                                                                             </Match>
                                                                      </Switch>
                                                               </Category>
                                                        </Show>
                                                 )}
                                          </For>
                                          <Show when={searchEmpty()}>
                                                 <Empty
                                                        icon="search"
                                                        title={searchGroups().length === 0 ? `Nothing to search in ${searchLabel()} yet` : `No matches for “${query().trim()}”`}
                                                        text={searchGroups().length === 0 ? "Pick another tab or page to search." : "Try a different word or part of a name."}
                                                 />
                                          </Show>
                                   </div>
                            </Show>
                            <Show when={!searchOpen() && currentTitle()} keyed>
                                   {(title) => (
                                          <div class="bs-page bs-details-page">
                                                 <Show
                                                        when={title.kind === "series" && title}
                                                        fallback={
                                                               <MovieDetails
                                                                      title={title as Extract<Title, { kind: "movie" }>}
                                                                      titles={titles()}
                                                                      onPlay={playMovie}
                                                                      onOpen={openTitle}
                                                                      onEdit={openEditor}
                                                                      onArt={setBackdrop}
                                                               />
                                                        }
                                                 >
                                                        {(series) => (
                                                               <SeriesDetails
                                                                      title={series()}
                                                                      titles={titles()}
                                                                      onPlay={playMovie}
                                                                      onOpen={openTitle}
                                                                      onEdit={openEditor}
                                                                      onArt={setBackdrop}
                                                               />
                                                        )}
                                                 </Show>
                                          </div>
                                   )}
                            </Show>
                            <Show when={!searchOpen() && `${section()}:${collectionId() ?? ""}`} keyed>
                                   {(_) => (
                                          <div class="bs-page" classList={{ away: Boolean(details()) }} inert={Boolean(details())}>
                                                 <Switch>
                                                        <Match when={section() === "home"}>
                                                               <div class="bs-home-recent">
                                                                      <Show when={homeTab()} keyed>
                                                                             {(tab) => (
                                                                                    <div class="bs-swap">
                                                                                           <Show
                                                                                                  when={tab === "photos" && newestFirst().length > 0}
                                                                                                  fallback={
                                                                                                         <Switch fallback={<GhostShelf tab={tab} />}>
                                                                                                                <Match when={tab === "music" && tracks().length > 0}>
                                                                                                                       <Shelf title="Recently added">
                                                                                                                              <For each={tracks().slice(0, SHELF_SIZE)}>{trackTile}</For>
                                                                                                                       </Shelf>
                                                                                                                </Match>
                                                                                                                <Match when={tab === "movies" && videos().length > 0}>
                                                                                                                       <Shelf title="Recently added" class="bs-recent">
                                                                                                                              <For each={titlePosters().slice(0, SHELF_SIZE)}>{recentMovieTile}</For>
                                                                                                                       </Shelf>
                                                                                                                </Match>
                                                                                                         </Switch>
                                                                                                  }
                                                                                           >
                                                                                                  <Shelf title="Recently added" class="bs-recent">
                                                                                                         <For each={newestFirst().slice(0, SHELF_SIZE)}>
                                                                                                                {recentTile}
                                                                                                         </For>
                                                                                                  </Shelf>
                                                                                           </Show>
                                                                             </div>
                                                                      )}
                                                               </Show>
                                                               </div>

                                                               <div class="bs-tabs" role="tablist" aria-label="Home">
                                                                      <For each={HOME_TABS}>
                                                                             {(entry) => (
                                                                                    <button
                                                                                           type="button"
                                                                                           role="tab"
                                                                                           class="bs-tab"
                                                                                           classList={{ active: homeTab() === entry.tab }}
                                                                                           aria-selected={homeTab() === entry.tab}
                                                                                           data-nav
                                                                                           onClick={() => {
                                                                                                  setRecentWide(0);
                                                                                                  setHomeTab(entry.tab);
                                                                                           }}
                                                                                    >
                                                                                           <Icon name={entry.icon} size={16} />
                                                                                           {entry.label}
                                                                                    </button>
                                                                             )}
                                                                      </For>
                                                               </div>

                                                               <div class="bs-home-body">
                                                                      <Show when={homeTab()} keyed>
                                                                             {(tab) => (
                                                                                    <div class="bs-swap bs-tab-body">
                                                                                           <Switch>
                                                                                                  <Match when={tab === "photos"}>
                                                                                                         <Show
                                                                                                                when={newestFirst().length > 0}
                                                                                                                fallback={
                                                                                                                       <Empty
                                                                                                                              icon="photo"
                                                                                                                              title="No photos or videos yet"
                                                                                                                              text="Leave big screen to import some from the library."
                                                                                                                       />
                                                                                                                }
                                                                                                         >
                                                                                                                <Show when={photos().length > 0}>
                                                                                                                       <Category title="Photos" count={photos().length} onMore={() => go("photos")}>
                                                                                                                              <div class="bs-grid bs-grid-media">
                                                                                                                                     <For each={photos().slice(0, HOME_GRID_SIZE)}>{mediaTile(photos)}</For>
                                                                                                                              </div>
                                                                                                                       </Category>
                                                                                                                </Show>
                                                                                                                <Show when={videos().length > 0}>
                                                                                                                       <Category title="Videos" count={videos().length} onMore={() => go("videos")}>
                                                                                                                              <div class="bs-grid bs-grid-media">
                                                                                                                                     <For each={videos().slice(0, HOME_GRID_SIZE)}>{mediaTile(videos)}</For>
                                                                                                                              </div>
                                                                                                                       </Category>
                                                                                                                </Show>
                                                                                                                <Show when={favorites().length > 0}>
                                                                                                                       <Category title="Favorites" count={favorites().length} onMore={() => go("favorites")}>
                                                                                                                              <div class="bs-grid bs-grid-media">
                                                                                                                                     <For each={favorites().slice(0, HOME_GRID_SIZE)}>{mediaTile(favorites)}</For>
                                                                                                                              </div>
                                                                                                                       </Category>
                                                                                                                </Show>
                                                                                                                <Show when={collections().length > 0}>
                                                                                                                       <Category title="Collections" count={collections().length} onMore={() => go("collections")}>
                                                                                                                              <div class="bs-grid bs-grid-media">
                                                                                                                                     <For each={collections().slice(0, HOME_GRID_SIZE)}>{collectionTile}</For>
                                                                                                                              </div>
                                                                                                                       </Category>
                                                                                                                </Show>
                                                                                                         </Show>
                                                                                                  </Match>
                                                                                                  <Match when={tab === "movies"}>
                                                                                                         <Show when={videos().length > 0} fallback={<Empty icon="film" title="No movies yet" text="Videos you add to your library show up here, ready to watch." />}>
                                                                      <MoviesHome
                                                                             titles={titles()}
                                                                             collections={collections()}
                                                                             billboard={false}
                                                                             paused={Boolean(movie()) || props.paused || menuOpen()}
                                                                             onPlay={playMovie}
                                                                             onOpen={openTitle}
                                                                             onArt={setBackdrop}
                                                                      />
                                                               </Show>
                                                                                                  </Match>
                                                                                                  <Match when={tab === "music"}>
                                                                                                  <Show when={tracks().length > 0}>
                                                                                                         <Category title="Music" count={tracks().length} onMore={() => go("music")}>
                                                                                                                <div class="bs-grid bs-grid-square">
                                                                                                                       <For each={tracks().slice(0, HOME_GRID_SIZE)}>{trackTile}</For>
                                                                                                                </div>
                                                                                                         </Category>
                                                                                                  </Show>
                                                                                                  <Show when={radioStations().length > 0}>
                                                                                                         <Category title="Radio" count={radioStations().length} onMore={() => go("radio")}>
                                                                                                                <div class="bs-grid bs-grid-square">
                                                                                                                       <For each={radioStations().slice(0, HOME_GRID_SIZE)}>{stationTile}</For>
                                                                                                                </div>
                                                                                                         </Category>
                                                                                                  </Show>
                                                                                           </Match>
                                                                                           <Match when={tab === "games"}>
                                                                                                         <Empty icon="gamepad" title="Games are coming soon" text="Launch your games right from the couch." />
                                                                                                  </Match>
                                                                                           </Switch>
                                                                                    </div>
                                                                             )}
                                                                      </Show>
                                                               </div>
                                                        </Match>

                                                        <Match when={section() === "photos"}>
                                                               {mediaPage("Photos", photos, "photo", "photo")}
                                                        </Match>
                                                        <Match when={section() === "videos"}>
                                                               {mediaPage("Videos", videos, "video", "video")}
                                                        </Match>
                                                        <Match when={section() === "favorites"}>
                                                               {mediaPage("Favorites", favorites, "favorite", "heart")}
                                                        </Match>

                                                        <Match when={section() === "collections" && activeCollection()}>
                                                               {mediaPage(pageTitle(), collectionItems, "item", "folder")}
                                                        </Match>
                                                        <Match when={section() === "collections"}>
                                                               <header class="bs-page-head">
                                                                      <div>
                                                                             <h1>Collections</h1>
                                                                             <p>{plural(collections().length, "collection")}</p>
                                                                      </div>
                                                               </header>
                                                               <Show
                                                                      when={collections().length > 0}
                                                                      fallback={<Empty icon="folder" title="No collections yet" text="Create one from the library to group your media." />}
                                                               >
                                                                      <Grid list={collections()} class="bs-grid-media">
                                                                             {collectionTile}
                                                                      </Grid>
                                                               </Show>
                                                        </Match>

                                                        <Match when={section() === "music"}>
                                                               <header class="bs-page-head">
                                                                      <div>
                                                                             <h1>Music</h1>
                                                                             <p>{plural(tracks().length, "track")}</p>
                                                                      </div>
                                                                      <Show when={tracks().length > 0}>
                                                                             <button type="button" class="bs-action" data-nav onClick={() => playTracks(tracks(), 0)}>
                                                                                    <Icon name="play" size={16} />
                                                                                    Play all
                                                                             </button>
                                                                      </Show>
                                                               </header>
                                                               <Show
                                                                      when={tracks().length > 0}
                                                                      fallback={<Empty icon="music" title="No music yet" text="Import tracks from the library and play them here." />}
                                                               >
                                                                      <Grid list={tracks()} class="bs-grid-square">
                                                                             {trackTile}
                                                                      </Grid>
                                                               </Show>
                                                        </Match>

                                                        <Match when={section() === "radio"}>
                                                               <header class="bs-page-head">
                                                                      <div>
                                                                             <h1>Radio</h1>
                                                                             <p>{plural(radioStations().length, "station")}</p>
                                                                      </div>
                                                               </header>
                                                               <Show
                                                                      when={radioStations().length > 0}
                                                                      fallback={<Empty icon="radio" title="No stations" text="Radio stations couldn't be loaded." />}
                                                               >
                                                                      <Grid list={radioStations()} class="bs-grid-square">
                                                                             {stationTile}
                                                                      </Grid>
                                                               </Show>
                                                        </Match>

                                                        <Match when={section() === "movies"}>
                                                               <Show when={videos().length > 0} fallback={<Empty icon="film" title="No movies yet" text="Videos you add to your library show up here, ready to watch." />}>
                                                                      <MoviesHome
                                                                             titles={titles()}
                                                                             collections={collections()}
                                                                             billboard={true}
                                                                             paused={Boolean(movie()) || props.paused || menuOpen()}
                                                                             onPlay={playMovie}
                                                                             onOpen={openTitle}
                                                                             onArt={setBackdrop}
                                                                      />
                                                               </Show>
                                                        </Match>
                                                        <Match when={section() === "games"}>
                                                               <Empty icon="gamepad" title="Games are coming soon" text="Launch your games right from the couch." />
                                                        </Match>
                                                 </Switch>
                                          </div>
                                   )}
                            </Show>
                     </div>

                     <footer class="bs-bottombar">
                            <button type="button" class="bs-menu-btn" data-nav onClick={() => (menuOpen() ? closeMenu() : openMenu())}>
                                   <span class="bs-glyph">
                                          <Icon name="menu" size={14} />
                                   </span>
                                   Menu
                            </button>

                            <Show when={nowPlaying()}>
                                   {(track) => (
                                          <div class="bs-now">
                                                 <button
                                                        type="button"
                                                        class="bs-now-toggle"
                                                        data-nav
                                                        aria-label={playing() ? "Pause" : "Play"}
                                                        onClick={togglePlay}
                                                 >
                                                        <Icon name={playing() ? "pause" : "play"} size={16} />
                                                 </button>
                                                 <button type="button" class="bs-now-info" data-nav onClick={toggleVisualizer} title="Open visualizer">
                                                        <strong>{track().title}</strong>
                                                        <span>{track().artist || track().album}</span>
                                                 </button>
                                                 <VolumeControl class="bs-volume" nav />
                                          </div>
                                   )}
                            </Show>

                            <div class="bs-hints">
                                   <Show when={uploadTarget()}>
                                          {(target) => (
                                                 <button type="button" class="bs-hint" tabindex={-1} disabled={uploading()} title="Upload (U)" onClick={() => void upload()}>
                                                        <span class="bs-glyph">X</span>
                                                        {uploading() ? "Uploading…" : target().label}
                                                 </button>
                                          )}
                                   </Show>
                                   <button type="button" class="bs-hint" tabindex={-1} onClick={() => (document.activeElement as HTMLElement | null)?.click()}>
                                          <span class="bs-glyph">A</span>
                                          Select
                                   </button>
                                   <button type="button" class="bs-hint" tabindex={-1} onClick={back}>
                                          <span class="bs-glyph">B</span>
                                          Back
                                   </button>
                            </div>
                     </footer>

                     <Show when={profileOpen()}>
                            <div class="bs-profile-scrim" onClick={closeProfile} aria-hidden="true" />
                            <div class="bs-profile" ref={profilePanel} role="dialog" aria-label="Profile">
                                   <div class="bs-profile-head">
                                          <Avatar large />
                                          <div class="bs-profile-name">
                                                 <strong>{user()?.name || "Your profile"}</strong>
                                                 <span>{user()?.email}</span>
                                          </div>
                                   </div>

                                   <Show
                                          when={confirmSignOut()}
                                          fallback={
                                                 <div class="bs-profile-actions">
                                                        <button type="button" class="bs-profile-item" data-nav onClick={exitBigScreen}>
                                                               <Icon name="tv" size={18} />
                                                               Exit big screen
                                                        </button>
                                                        <button
                                                               type="button"
                                                               class="bs-profile-item bs-profile-toggle"
                                                               data-nav
                                                               role="switch"
                                                               aria-checked={launchInBigScreen()}
                                                               onClick={() => setLaunchInBigScreen(!launchInBigScreen())}
                                                        >
                                                               <Icon name="gamepad" size={18} />
                                                               Start in big screen
                                                               <span class="bs-switch" classList={{ on: launchInBigScreen() }} aria-hidden="true" />
                                                        </button>
                                                        <button type="button" class="bs-profile-item bs-profile-signout" data-nav onClick={askSignOut}>
                                                               <Icon name="logOut" size={18} />
                                                               Sign out
                                                        </button>
                                                 </div>
                                          }
                                   >
                                          <div class="bs-profile-confirm">
                                                 <p>Sign out of Mivo? You'll need your password to sign back in.</p>
                                                 <div>
                                                        <button type="button" class="bs-profile-item bs-profile-cancel" data-nav onClick={back}>
                                                               Cancel
                                                        </button>
                                                        <button type="button" class="bs-profile-item danger" data-nav onClick={signOut}>
                                                               Sign out
                                                        </button>
                                                 </div>
                                          </div>
                                   </Show>
                            </div>
                     </Show>

                     <div class="bs-scrim" onClick={closeMenu} aria-hidden="true" />

                     <Show when={editing()} keyed>
                            {(title) => <TitleEditor title={title} onClose={closeEditor} />}
                     </Show>

                     <Show when={movie()} keyed>
                            {(item) => {
                                   const context = episodeContext(item);
                                   return (
                                          <MoviePlayer
                                                 item={item}
                                                 subtitle={context?.subtitle}
                                                 next={context?.next}
                                                 onNext={() => {
                                                        // Start the next episode from the top unless it was already part watched.
                                                        if (context?.next) setMovie(context.next.item);
                                                 }}
                                                 onClose={closeMovie}
                                          />
                                   );
                            }}
                     </Show>

                     <Show when={viewer()} keyed>
                            {(open) => (
                                   <BigScreenViewer
                                          queue={open.queue}
                                          startId={open.startId}
                                          slideshow={open.slideshow}
                                          lookup={(id) => itemsById().get(id)}
                                          onClose={closeViewer}
                                   />
                            )}
                     </Show>

                     <nav class="bs-menu" ref={menu} aria-label="Big screen menu" aria-hidden={!menuOpen()} inert={!menuOpen()}>
                            <div class="bs-menu-list">
                                   <For each={MENU}>
                                          {(entry) => (
                                                 <button
                                                        type="button"
                                                        class="bs-menu-item"
                                                        classList={{ active: section() === entry.section }}
                                                        data-nav
                                                        onClick={() => go(entry.section)}
                                                 >
                                                        <Icon name={entry.icon} size={20} />
                                                        <span>{entry.label}</span>
                                                        <Show when={entry.section === "games"}>
                                                               <small>Soon</small>
                                                        </Show>
                                                 </button>
                                          )}
                                   </For>
                            </div>
                            <div class="bs-menu-foot">
                                   <button
                                          type="button"
                                          class="bs-menu-item"
                                          data-nav
                                          onClick={() => {
                                                 // Not closeMenu(): it would move focus back to big screen, away from Settings.
                                                 setMenuOpen(false);
                                                 props.onOpenSettings();
                                          }}
                                   >
                                          <Icon name="settings" size={20} />
                                          <span>Settings</span>
                                   </button>
                                   <button type="button" class="bs-menu-item" data-nav onClick={exitBigScreen}>
                                          <Icon name="logOut" size={20} />
                                          <span>Exit big screen</span>
                                   </button>
                            </div>
                     </nav>
              </div>
       );
}
