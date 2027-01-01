/**
 * Copyright (c) Metwas
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; version 2 of the License.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA.
 */

/**_-_-_-_-_-_-_-_-_-_-_-_-_- Imports  _-_-_-_-_-_-_-_-_-_-_-_-_-*/

import {
       createEffect,
       createMemo,
       createSignal,
       For,
       Match,
       onCleanup,
       onMount,
       Show,
       Switch,
} from "solid-js";

import {
       addCollection,
       canDeleteCollection,
       collectionById,
       collections,
       initCollections,
       isCollectionLocked,
       lockCollection,
       removeCollection,
       unlockCollection,
       updateCollection,
       type Collection,
} from "./lib/collections";

import {
       addFiles,
       adding,
       initLibrary,
       items,
       moveItemsToCollection,
       ready,
       refreshLibrary,
       removeItems,
       setFavorite,
       toggleFavorite,
} from "./lib/library";

import {
       addMusicFiles,
       addingMusic,
       initMusic,
       isAudioFile,
       musicTracks,
} from "./lib/music";

import {
       type FilePickKind,
       acceptForPickKind,
       pickFiles,
} from "./lib/platform";

import {
       initRadio,
       radioError,
       radioReady,
       radioStations,
       refreshRadio,
} from "./lib/radio";

import type {
       LibraryFilter,
       MediaItem,
       MediaKind,
       MusicSort,
       SortMode,
       Track,
       ViewMode,
} from "./lib/types";

import { CollectionEditor, type CollectionEditorValue } from "./components/CollectionEditor";
import { ContentToolbar, type SortOption } from "./components/ContentToolbar";
import { CalendarNewEventButton } from "./components/CalendarNewEventButton";
import { currentTrack, pauseMusic, visualizerOpen } from "./lib/player";
import { LibrarySkeleton, MediaGrid } from "./components/MediaGrid";
import { Pagination, PAGE_SIZES } from "./components/Pagination";
import { formatBytes, plural, relativeDay } from "./lib/format";
import { MusicVisualizer } from "./components/MusicVisualizer";
import { CollectionsView } from "./components/CollectionsView";
import { authReady, restoreSession, user } from "./lib/auth";
import { PlaylistPlayer } from "./components/PlaylistPlayer";
import { SettingsPanel } from "./components/SettingsPanel";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { UnlockDialog } from "./components/UnlockDialog";
import { CalendarView } from "./components/CalendarView";
import { ProfilePanel } from "./components/ProfilePanel";
import { MusicPlayer } from "./components/MusicPlayer";
import { AuthScreen } from "./components/AuthScreen";
import { MoveDialog } from "./components/MoveDialog";
import { MusicView } from "./components/MusicView";
import { RadioView } from "./components/RadioView";
import { Lightbox } from "./components/Lightbox";
import { Sidebar } from "./components/Sidebar";
import { BigScreen } from "./components/BigScreen";
import { applyLaunchMode, bigScreenOpen } from "./lib/bigscreen";
import { LogoMark } from "./components/Logo";
import { Toasts } from "./components/Toasts";
import { Topbar } from "./components/Topbar";
import { Icon } from "./components/Icon";
import { notify } from "./lib/toast";

/**_-_-_-_-_-_-_-_-_-_-_-_-_-          _-_-_-_-_-_-_-_-_-_-_-_-_-*/

const PAGE_SIZE_VALUES = PAGE_SIZES.map(String);

function readPreference<T extends string>(key: string, fallback: T, allowed: T[]): T {
       try {
              const value = localStorage.getItem(`mivo:${key}`) as T | null;

              if (value && allowed.includes(value)) {
                     return value;
              }
       } catch {
              // Use the fallback when storage is unavailable.
       }
       return fallback;
}

function persistPreference(key: string, value: string): void {
       try {
              localStorage.setItem(`mivo:${key}`, value);
       } catch {
              // Preference is still applied for this session.
       }
}

type AppView = "library" | "collections" | "music" | "calendar" | "radio";

const MEDIA_SORT_OPTIONS: SortOption[] = [
       { value: "newest", label: "Newest first" },
       { value: "oldest", label: "Oldest first" },
       { value: "name", label: "Name A–Z" },
       { value: "largest", label: "Largest first" },
];

const MUSIC_SORT_OPTIONS: SortOption[] = [
       { value: "newest", label: "Newest first" },
       { value: "oldest", label: "Oldest first" },
       { value: "title", label: "Title A–Z" },
       { value: "artist", label: "Artist A–Z" },
       { value: "album", label: "Album A–Z" },
       { value: "longest", label: "Longest first" },
];

function LibraryApp() {
       const [view, setView] = createSignal<AppView>("library");
       const [filter, setFilter] = createSignal<LibraryFilter>({ type: "all" });
       const [query, setQuery] = createSignal("");
       const [sort, setSort] = createSignal<SortMode>(
              readPreference("sort", "newest", ["newest", "oldest", "name", "largest"]),
       );
       const [mediaView, setMediaView] = createSignal<ViewMode>(
              readPreference("view", "grid", ["grid", "list"]),
       );
       const [musicSort, setMusicSort] = createSignal<MusicSort>(
              readPreference("musicSort", "newest", [
                     "newest",
                     "oldest",
                     "title",
                     "artist",
                     "album",
                     "longest",
              ]),
       );
       const [musicView, setMusicView] = createSignal<ViewMode>(
              readPreference("musicView", "list", ["grid", "list"]),
       );
       const [radioView, setRadioView] = createSignal<ViewMode>(
              readPreference("radioView", "grid", ["grid", "list"]),
       );
       const [pageSize, setPageSize] = createSignal(
              Number(readPreference("pageSize", "24", PAGE_SIZE_VALUES)),
       );
       const [page, setPage] = createSignal(1);
       const [sidebarCollapsed, setSidebarCollapsed] = createSignal(
              readPreference("sidebar", "expanded", ["expanded", "collapsed"]) === "collapsed",
       );
       const [sidebarOpen, setSidebarOpen] = createSignal(false);
       const [selected, setSelected] = createSignal<Set<string>>(new Set<string>());
       const [viewerId, setViewerId] = createSignal<string | null>(null);
       const [viewerQueue, setViewerQueue] = createSignal<string[]>([]);
       const [pendingDelete, setPendingDelete] = createSignal<string[] | null>(null);
       const [pendingCollectionDelete, setPendingCollectionDelete] = createSignal<Collection | null>(null);
       const [editor, setEditor] = createSignal<{ collection?: Collection } | null>(null);
       const [unlockTarget, setUnlockTarget] = createSignal<Collection | null>(null);
       const [settingsOpen, setSettingsOpen] = createSignal(false);
       const [profileOpen, setProfileOpen] = createSignal(false);
       const [moveOpen, setMoveOpen] = createSignal(false);
       const [playlist, setPlaylist] = createSignal<{ items: MediaItem[]; title: string } | null>(null);
       const [dragging, setDragging] = createSignal(false);

       let contentScroll: HTMLDivElement | undefined;
       let dragDepth = 0;
       let firstReset = true;

       const lockedIds = createMemo(() => {
              const list = collections();
              const locked = new Set<string>();

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const collection = list[i];

                     if (isCollectionLocked(collection)) {
                            locked.add(collection.id);
                     }
              }
              return locked;
       });

       const accessibleItems = createMemo(() => {
              const locked = lockedIds();
              const list = items();
              const visible: MediaItem[] = [];

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const item = list[i];

                     if (!item.collectionId || !locked.has(item.collectionId)) {
                            visible.push(item);
                     }
              }

              return visible;
       });

       const accessibleById = createMemo(() => {
              const list = accessibleItems();
              const map = new Map<string, MediaItem>();

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const item = list[i];
                     map.set(item.id, item);
              }

              return map;
       });

       const counts = createMemo(() => {
              const list = accessibleItems();
              let photos = 0;
              let videos = 0;
              let favorites = 0

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const item = list[i];

                     if (item.kind === "photo") photos += 1;
                     else if (item.kind === "video") videos += 1;
                     if (item.favorite) favorites += 1;
              }
              return {
                     all: list.length,
                     photos,
                     videos,
                     favorites,
              };
       });

       const stats = createMemo(() => {
              const current = filter();
              const summary = counts();

              switch (current.type) {
                     case "favorites":
                            return [{ label: "Favorites", value: summary.favorites }];
                     case "all":
                            return [
                                   { label: "Photos", value: summary.photos },
                                   { label: "Videos", value: summary.videos },
                                   { label: "Favorites", value: summary.favorites },
                            ];
                     default:
                            return [];
              }
       });

       const filtered = createMemo(() => {
              const current = filter();
              const source = accessibleItems();
              const search = query().trim().toLowerCase();
              const collectionId = current.type === "collection" ? current.collectionId : undefined;
              const mode = sort();
              const list: MediaItem[] = [];

              let l: number = source.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const item = source[i];

                     if (current.type === "photos" && item.kind !== "photo") {
                            continue;
                     }

                     if (current.type === "videos" && item.kind !== "video") {
                            continue;
                     }

                     if (current.type === "favorites" && !item.favorite) {
                            continue;
                     }

                     if (collectionId && item.collectionId !== collectionId) {
                            continue;
                     }

                     if (search) {
                            const haystack = `${item.name} ${collectionById(item.collectionId)?.name ?? ""} ${item.kind} ${item.exif?.camera ?? ""
                                   } ${item.exif?.lens ?? ""}`.toLowerCase();

                            if (!haystack.includes(search)) {
                                   continue;
                            }
                     }

                     list.push(item);
              }

              if (mode === "oldest") {
                     list.sort((a, b) => a.createdAt - b.createdAt);
              } else if (mode === "name") {
                     list.sort((a, b) => a.name.localeCompare(b.name));
              } else if (mode === "largest") {
                     list.sort((a, b) => b.bytes - a.bytes);
              } else {
                     list.sort((a, b) => b.createdAt - a.createdAt);
              }

              return list;
       });

       const activeCollection = createMemo(() => {
              if (view() !== "library") {
                     return void 0;
              }

              const current = filter();

              if (current.type !== "collection") {
                     return void 0
              };

              const collection = collectionById(current.collectionId);
              return collection && !isCollectionLocked(collection) ? collection : void 0;
       });

       const musicFiltered = createMemo(() => {
              const search = query().trim().toLowerCase();
              const mode = musicSort();
              const source = musicTracks();
              const list: Track[] = [];

              let l: number = source.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const track = source[i];

                     if (search) {
                            const haystack = `${track.title} ${track.artist} ${track.album}`.toLowerCase();

                            if (!haystack.includes(search)) {
                                   continue;
                            }
                     }

                     list.push(track);
              }

              if (mode === "oldest") {
                     list.sort((a, b) => a.createdAt - b.createdAt || a.title.localeCompare(b.title));
              } else if (mode === "title") {
                     list.sort((a, b) => a.title.localeCompare(b.title));
              } else if (mode === "artist") {
                     list.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
              } else if (mode === "album") {
                     list.sort((a, b) => a.album.localeCompare(b.album) || a.title.localeCompare(b.title));
              } else if (mode === "longest") {
                     list.sort((a, b) => b.duration - a.duration);
              } else {
                     list.sort((a, b) => b.createdAt - a.createdAt || a.title.localeCompare(b.title));
              }

              return list;
       });

       const summary = createMemo(() => {
              const list = filtered();
              let bytes = 0;
              let latest = 0;

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     const item = list[i];
                     bytes += item.bytes;

                     if (item.createdAt > latest) {
                            latest = item.createdAt;
                     }
              }
              return { bytes, latest };
       });

       const pageCount = createMemo(() => Math.max(1, Math.ceil(filtered().length / pageSize())));
       const currentPage = createMemo(() => Math.min(page(), pageCount()));
       const pagedItems = createMemo(() => {
              const start = (currentPage() - 1) * pageSize();
              return filtered().slice(start, start + pageSize());
       });

       const title = createMemo(() => {
              const current = filter();

              switch (current.type) {
                     case "photos":
                            return "Photographs";
                     case "videos":
                            return "Videos";
                     case "favorites":
                            return "Favorites";
                     case "collection":
                            return collectionById(current.collectionId)?.name ?? "Collection";
                     default:
                            return "All media";
              }
       });

       const viewerQueueIndex = createMemo(() => {
              const queue = viewerQueue();
              const map = new Map<string, number>();

              let l: number = queue.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     map.set(queue[i], i);
              }

              return map;
       });

       const viewerItem = createMemo(() => {
              const id = viewerId();
              return id ? accessibleById().get(id) : undefined;
       });

       const viewerIndex = createMemo(() => {
              const id = viewerId();
              return id ? (viewerQueueIndex().get(id) ?? -1) : -1;
       });

       const filterCollectionId = () => {
              const current = filter();
              return current.type === "collection" ? current.collectionId : undefined;
       };

       const hasOverlay = () =>
              Boolean(
                     viewerId() ||
                     pendingDelete() ||
                     pendingCollectionDelete() ||
                     editor() ||
                     unlockTarget() ||
                     settingsOpen() ||
                     profileOpen() ||
                     moveOpen() ||
                     playlist() ||
                     visualizerOpen(),
              );

       const scrollToTop = () => contentScroll?.scrollTo({ top: 0, behavior: "auto" });

       createEffect(() => {
              filter();
              query();
              sort();
              pageSize();
              setPage(1);
              setSelected(new Set<string>());

              if (!firstReset) {
                     scrollToTop();
              }

              firstReset = false;
       });

       createEffect(() => {
              if (page() > pageCount()) {
                     setPage(pageCount());
              }
       });

       createEffect(() => {
              const current = filter();

              if (current.type !== "collection") {
                     return;
              }

              const collection = collectionById(current.collectionId);

              if (!collection || isCollectionLocked(collection)) {
                     setView("collections");
                     setFilter({ type: "all" });
              }
       });

       const openViewer = (id: string) => {
              const list = filtered();
              const queue = new Array<string>(list.length);

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     queue[i] = list[i].id;
              }

              setViewerQueue(queue);
              setViewerId(id);
       };

       const stepViewer = (delta: number) => {
              const queue = viewerQueue();

              if (queue.length === 0) {
                     return;
              }

              const next = (viewerIndex() + delta + queue.length) % queue.length;
              setViewerId(queue[next]);
       };

       const closeViewer = () => setViewerId(null);

       const toggleSelection = (id: string) => {
              setSelected((current) => {
                     const next = new Set(current);

                     if (next.has(id)) {
                            next.delete(id);
                     }
                     else {
                            next.add(id);
                     }

                     return next;
              });
       };

       const clearSelection = () => setSelected(new Set<string>());

       const chooseFilter = (next: LibraryFilter) => {
              setFilter(next);
              setView("library");
              setQuery("");
       };

       const chooseCollections = () => {
              setView("collections");
              setQuery("");
              clearSelection();
              scrollToTop();
       };

       const chooseMusic = () => {
              setView("music");
              setQuery("");
              clearSelection();
              scrollToTop();
       };

       const chooseCalendar = () => {
              setView("calendar");
              setQuery("");
              clearSelection();
              scrollToTop();
       };

       const chooseRadio = () => {
              setView("radio");
              setQuery("");
              clearSelection();
              scrollToTop();
       };

       const chooseQuery = (value: string) => setQuery(value);

       const chooseView = (next: ViewMode) => {
              setMediaView(next);
              persistPreference("view", next);
       };

       const chooseSort = (next: SortMode) => {
              setSort(next);
              persistPreference("sort", next);
       };

       const mediaSortLabel = () => {
              switch (filter().type) {
                     case "photos":
                            return "photos";
                     case "videos":
                            return "videos";
                     case "favorites":
                            return "favorites";
                     case "collection":
                            return "collection";
                     default:
                            return "media";
              }
       };

       const chooseMusicSort = (next: MusicSort) => {
              setMusicSort(next);
              persistPreference("musicSort", next);
       };

       const chooseMusicView = (next: ViewMode) => {
              setMusicView(next);
              persistPreference("musicView", next);
       };

       const chooseRadioView = (next: ViewMode) => {
              setRadioView(next);
              persistPreference("radioView", next);
       };

       const choosePageSize = (size: number) => {
              if (!PAGE_SIZE_VALUES.includes(String(size))) {
                     return;
              }

              setPageSize(size);
              persistPreference("pageSize", String(size));
       };

       const goToPage = (next: number) => {
              const target = Math.max(1, Math.min(next, pageCount()));

              if (target === page()) {
                     return;
              }

              setPage(target);
              scrollToTop();
       };

       const toggleSidebar = () => {
              const next = !sidebarCollapsed();
              setSidebarCollapsed(next);
              persistPreference("sidebar", next ? "collapsed" : "expanded");
       };

       const selectAll = () => {
              const list = filtered();
              const ids = new Set<string>();

              let l: number = list.length;
              let i: number = 0;

              for (; i < l; ++i) {
                     ids.add(list[i].id);
              }

              setSelected(ids);
       };

       const allFilteredSelected = createMemo(() => {
              const list = filtered();
              return list.length > 0 && list.every((item) => selected().has(item.id));
       });

       const startPlaylist = (list: MediaItem[], label: string) => {
              if (list.length === 0) {
                     notify("There is nothing to play", "danger");
                     return;
              }

              pauseMusic();
              setPlaylist({ items: list, title: label });
       };

       const playSelection = () => {
              const chosen = filtered().filter((item) => selected().has(item.id));
              startPlaylist(chosen, activeCollection()?.name ?? "Selection");
       };

       const playAll = () => {
              startPlaylist(filtered(), activeCollection()?.name ?? title());
       };

       const requestDelete = (ids: string[]) => {
              if (ids.length > 0) setPendingDelete(ids);
       };

       const confirmDelete = () => {
              const ids = pendingDelete();
              if (!ids) return;
              setPendingDelete(null);
              clearSelection();
              if (viewerId() && ids.includes(viewerId() as string)) closeViewer();
              void removeItems(ids);
       };

       const favoriteSelection = () => {
              const ids = [...selected()];
              if (ids.length === 0) return;
              void setFavorite(ids, true);
       };

       const moveSelection = (collectionId: string) => {
              const ids = [...selected()];
              setMoveOpen(false);
              if (ids.length === 0) return;
              void moveItemsToCollection(ids, collectionId);
              clearSelection();
       };

       const openCollection = (collection: Collection) => {
              if (isCollectionLocked(collection)) {
                     setUnlockTarget(collection);
                     return;
              }
              setFilter({ type: "collection", collectionId: collection.id });
              setView("library");
              setQuery("");
       };

       const unlockWithPasscode = async (passcode: string): Promise<void> => {
              const target = unlockTarget();
              if (!target) return;
              await unlockCollection(target.id, passcode);
              await refreshLibrary();
              setUnlockTarget(null);
              setFilter({ type: "collection", collectionId: target.id });
              setView("library");
              setQuery("");
              notify(`Unlocked “${target.name}”`, "accent");
       };

       const lockCollectionNow = async (collection: Collection): Promise<void> => {
              try {
                     await lockCollection(collection.id);
                     await refreshLibrary();
                     notify(`“${collection.name}” locked`);
                     clearSelection();
                     if (viewerId()) {
                            const current = items().find((item) => item.id === viewerId());
                            if (current?.collectionId === collection.id) closeViewer();
                     }
                     const current = filter();
                     if (current.type === "collection" && current.collectionId === collection.id) {
                            setFilter({ type: "all" });
                            setView("collections");
                     }
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not lock collection", "danger");
              }
       };

       const openCollectionEditor = (collection?: Collection) => {
              setEditor(collection ? { collection } : {});
       };

       const saveCollection = async (value: CollectionEditorValue) => {
              const existing = editor()?.collection;

              if (existing) {
                     await updateCollection(existing.id, {
                            name: value.name,
                            color: value.color,
                            secure: value.secure,
                            passcode: value.passcode,
                     });
                     notify("Collection updated", "accent");
              } else {
                     const created = await addCollection({
                            name: value.name,
                            color: value.color,
                            secure: value.secure,
                            passcode: value.passcode,
                     });
                     notify(`“${created.name}” created`, "accent");
              }

              setEditor(null);
              void refreshLibrary().catch(() => undefined);
       };

       const requestDeleteCollection = (collection: Collection) => {
              if (!canDeleteCollection(collection)) return;
              if (isCollectionLocked(collection)) {
                     setUnlockTarget(collection);
                     return;
              }
              setPendingCollectionDelete(collection);
       };

       const confirmCollectionDelete = async () => {
              const target = pendingCollectionDelete();
              if (!target) return;
              setPendingCollectionDelete(null);
              clearSelection();

              const ids = items().filter((item) => item.collectionId === target.id).map((item) => item.id);
              if (viewerId() && ids.includes(viewerId() as string)) closeViewer();
              setView("collections");

              const current = filter();
              if (current.type === "collection" && current.collectionId === target.id) {
                     setFilter({ type: "all" });
              }

              try {
                     await removeCollection(target.id);
                     await refreshLibrary();
                     notify(`“${target.name}” deleted`);
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not delete collection", "danger");
              }
       };

       const openSettings = () => setSettingsOpen(true);

       const mediaPickKind = (): FilePickKind => {
              if (view() !== "library") return "media";
              const type = filter().type;
              if (type === "photos") return "photo";
              if (type === "videos") return "video";
              return "media";
       };

       const mediaAllowedKinds = (): MediaKind[] => {
              if (view() !== "library") return ["photo", "video"];
              const type = filter().type;
              if (type === "photos") return ["photo"];
              if (type === "videos") return ["video"];
              return ["photo", "video"];
       };

       const importMedia = async (picked?: File[]) => {
              if (adding()) {
                     notify("An import is already in progress", "default");
                     return;
              }
              try {
                     const files = picked ?? (await pickFiles(mediaPickKind()));

                     if (files.length === 0) {
                            return;
                     }

                     const added = await addFiles(files, activeCollection()?.id, mediaAllowedKinds());

                     if (added > 0) {
                            setQuery("");
                            setPage(1);

                            if (view() === "collections" || filter().type === "favorites") {
                                   chooseFilter({ type: "all" });
                            }

                            scrollToTop();
                     }
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not open the media picker", "danger");
              }
       };

       const importMusic = async (picked?: File[]) => {
              if (addingMusic()) {
                     notify("A music import is already in progress", "default");
                     return;
              }
              try {
                     const files = picked ?? (await pickFiles("music"));
                     if (files.length > 0) {
                            const added = await addMusicFiles(files);
                            if (added > 0) {
                                   setQuery("");
                                   scrollToTop();
                            }
                     }
              } catch (error) {
                     notify(error instanceof Error ? error.message : "Could not open the music picker", "danger");
              }
       };

       onMount(() => {
              void Promise.all([initCollections(), initLibrary(), initMusic(), initRadio()]).catch(
                     (error) => {
                            notify(error instanceof Error ? error.message : "Could not load your library", "danger");
                     },
              );

              const onKeyDown = (event: KeyboardEvent) => {
                     const target = event.target as HTMLElement | null;
                     const typing =
                            target instanceof HTMLInputElement ||
                            target instanceof HTMLTextAreaElement ||
                            target instanceof HTMLSelectElement ||
                            target?.isContentEditable;

                     if (
                            (event.key === "/" && !typing) ||
                            ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")
                     ) {
                            if (hasOverlay() || bigScreenOpen()) return;
                            event.preventDefault();
                            document.getElementById("library-search")?.focus();
                            return;
                     }

                     if (event.key === "Escape") {
                            if (sidebarOpen()) setSidebarOpen(false);
                            if (target instanceof HTMLInputElement && target.id === "library-search" && query()) {
                                   setQuery("");
                            }
                     }
              };

              const isFileDrag = (event: DragEvent) =>
                     Array.from(event.dataTransfer?.types ?? []).includes("Files");

              const onDragEnter = (event: DragEvent) => {
                     if (view() === "calendar" || !isFileDrag(event)) return;
                     event.preventDefault();
                     dragDepth += 1;
                     setDragging(true);
              };

              const onDragOver = (event: DragEvent) => {
                     if (view() === "calendar" || !isFileDrag(event)) return;
                     event.preventDefault();
              };

              const onDragLeave = (event: DragEvent) => {
                     if (view() === "calendar" || !isFileDrag(event)) return;
                     dragDepth = Math.max(0, dragDepth - 1);
                     if (dragDepth === 0) setDragging(false);
              };

              const onDrop = (event: DragEvent) => {
                     if (view() === "calendar" || !isFileDrag(event)) return;
                     event.preventDefault();
                     dragDepth = 0;
                     setDragging(false);
                     const dropped = Array.from(event.dataTransfer?.files ?? []);
                     if (dropped.length === 0) return;

                     const audio = dropped.filter(isAudioFile);
                     const media = dropped.filter((file) => !isAudioFile(file));
                     if (audio.length > 0) void addMusicFiles(audio);
                     if (media.length > 0) {
                            void addFiles(media, activeCollection()?.id, mediaAllowedKinds());
                     }
              };

              window.addEventListener("keydown", onKeyDown);
              window.addEventListener("dragenter", onDragEnter);
              window.addEventListener("dragover", onDragOver);
              window.addEventListener("dragleave", onDragLeave);
              window.addEventListener("drop", onDrop);

              onCleanup(() => {
                     window.removeEventListener("keydown", onKeyDown);
                     window.removeEventListener("dragenter", onDragEnter);
                     window.removeEventListener("dragover", onDragOver);
                     window.removeEventListener("dragleave", onDragLeave);
                     window.removeEventListener("drop", onDrop);
              });
       });

       return (
              <div class="app-shell" classList={{ "has-music": Boolean(currentTrack()) }}>
                     <Sidebar
                            filter={filter()}
                            collectionsActive={
                                   view() === "collections" || (view() === "library" && filter().type === "collection")
                            }
                            counts={counts()}
                            collectionCount={collections().length}
                            trackCount={musicTracks().length}
                            musicActive={view() === "music"}
                            calendarActive={view() === "calendar"}
                            radioCount={radioStations().length}
                            radioActive={view() === "radio"}
                            collapsed={sidebarCollapsed()}
                            open={sidebarOpen()}
                            onFilter={chooseFilter}
                            onCollections={chooseCollections}
                            onMusic={chooseMusic}
                            onCalendar={chooseCalendar}
                            onRadio={chooseRadio}
                            onOpenProfile={() => setProfileOpen(true)}
                            onOpenSettings={openSettings}
                            onClose={() => setSidebarOpen(false)}
                     />

                     <Show when={sidebarOpen()}>
                            <div class="drawer-backdrop" onClick={() => setSidebarOpen(false)} />
                     </Show>

                     <main class="main">
                            <Topbar
                                   query={query()}
                                   onQuery={chooseQuery}
                                   onFiles={(files) => {
                                          if (view() === "music") void importMusic(files);
                                          else void importMedia(files);
                                   }}
                                   onMenu={() => setSidebarOpen(true)}
                                   adding={adding() || addingMusic()}
                                   sidebarCollapsed={sidebarCollapsed()}
                                   onToggleSidebar={toggleSidebar}
                                   showUpload={view() !== "radio" && view() !== "calendar"}
                                   actions={view() === "calendar" ? <CalendarNewEventButton /> : undefined}
                                   accept={acceptForPickKind(view() === "music" ? "music" : mediaPickKind())}
                                   importLabel={view() === "music" ? "Import music" : "Import"}
                                   searchPlaceholder={
                                          view() === "collections"
                                                 ? "Search collections"
                                                 : view() === "music"
                                                        ? "Search music"
                                                        : view() === "radio"
                                                               ? "Search radio stations"
                                                               : "Search photos, videos, collections"
                                   }
                            />

                            <div
                                   class="content-scroll"
                                   classList={{ "calendar-scroll": view() === "calendar" }}
                                   ref={(element) => (contentScroll = element)}
                            >
                                   <div
                                          class="content"
                                          classList={{ "calendar-content": view() === "calendar" }}
                                   >
                                          <Switch
                                                 fallback={
                                                        <>
                                                               <ContentToolbar
                                                                      sortLabel={mediaSortLabel()}
                                                                      sortValue={sort()}
                                                                      sortOptions={MEDIA_SORT_OPTIONS}
                                                                      onSort={(value) => chooseSort(value as SortMode)}
                                                                      view={mediaView()}
                                                                      onView={chooseView}
                                                                      heading={
                                                                             <div class="content-heading">
                                                                                    <Show when={filter().type === "collection"}>
                                                                                           <button type="button" class="back-link" onClick={chooseCollections}>
                                                                                                  <Icon name="chevronLeft" size={13} />
                                                                                                  All collections
                                                                                           </button>
                                                                                    </Show>
                                                                                    <h1>
                                                                                           {title()}
                                                                                           <Show when={activeCollection()?.secure}>
                                                                                                  <span class="title-lock" title="Secure collection">
                                                                                                         <Icon name="lock" size={15} />
                                                                                                  </span>
                                                                                           </Show>
                                                                                    </h1>
                                                                                    <p class="content-meta">
                                                                                           <span>{plural(filtered().length, "item")}</span>
                                                                                           <span class="meta-dot">·</span>
                                                                                           <span>{formatBytes(summary().bytes)}</span>
                                                                                           <Show when={summary().latest > 0}>
                                                                                                  <span class="meta-dot">·</span>
                                                                                                  <span>Updated {relativeDay(summary().latest).toLowerCase()}</span>
                                                                                           </Show>
                                                                                    </p>
                                                                             </div>
                                                                      }
                                                                      trailing={
                                                                             <Show
                                                                                    when={filter().type === "collection"}
                                                                                    fallback={
                                                                                           <Show when={stats().length > 0}>
                                                                                                  <div class="content-stats" aria-label="Library summary">
                                                                                                         <For each={stats()}>
                                                                                                                {(stat) => (
                                                                                                                       <div class="stat">
                                                                                                                              <span class="stat-label">{stat.label}</span>
                                                                                                                              <span class="stat-value">{stat.value}</span>
                                                                                                                       </div>
                                                                                                                )}
                                                                                                         </For>
                                                                                                  </div>
                                                                                           </Show>
                                                                                    }
                                                                             >
                                                                                    <div class="content-actions">
                                                                                           <button
                                                                                                  type="button"
                                                                                                  class="btn"
                                                                                                  onClick={selectAll}
                                                                                                  disabled={filtered().length === 0}
                                                                                                  title="Select every item in this collection"
                                                                                           >
                                                                                                  <Icon name="check" size={14} />
                                                                                                  Select all
                                                                                           </button>
                                                                                           <button
                                                                                                  type="button"
                                                                                                  class="btn btn-accent"
                                                                                                  onClick={playAll}
                                                                                                  disabled={filtered().length === 0}
                                                                                                  title="Play this collection fullscreen"
                                                                                           >
                                                                                                  <Icon name="play" size={12} />
                                                                                                  Play all
                                                                                           </button>
                                                                                           <Show when={activeCollection()?.secure}>
                                                                                                  <button
                                                                                                         type="button"
                                                                                                         class="icon-btn content-icon-btn"
                                                                                                         onClick={() => {
                                                                                                                const collection = activeCollection();
                                                                                                                if (collection) lockCollectionNow(collection);
                                                                                                         }}
                                                                                                         aria-label="Lock collection"
                                                                                                         title="Lock collection"
                                                                                                  >
                                                                                                         <Icon name="lock" size={16} />
                                                                                                  </button>
                                                                                           </Show>
                                                                                    </div>
                                                                             </Show>
                                                                      }
                                                               />

                                                               <Show when={query().trim()}>
                                                                      <div class="search-summary">
                                                                             <Icon name="search" size={13} />
                                                                             <span>
                                                                                    {plural(filtered().length, "result")} for <strong>“{query().trim()}”</strong>
                                                                             </span>
                                                                             <button type="button" class="text-btn" onClick={() => chooseQuery("")}>
                                                                                    Clear
                                                                             </button>
                                                                      </div>
                                                               </Show>

                                                               <Show when={ready()} fallback={<LibrarySkeleton />}>
                                                                      <Show
                                                                             when={filtered().length > 0}
                                                                             fallback={
                                                                                    <div class="empty-state">
                                                                                           <div class="empty-mark">
                                                                                                  <Show
                                                                                                         when={query().trim() || filter().type === "favorites" || filter().type === "collection"}
                                                                                                         fallback={<LogoMark size={42} />}
                                                                                                  >
                                                                                                         <Icon
                                                                                                                name={
                                                                                                                       filter().type === "collection"
                                                                                                                              ? "folder"
                                                                                                                              : filter().type === "favorites"
                                                                                                                                     ? "heart"
                                                                                                                                     : "search"
                                                                                                                }
                                                                                                                size={26}
                                                                                                         />
                                                                                                  </Show>
                                                                                           </div>
                                                                                           <h2>
                                                                                                  {query().trim()
                                                                                                         ? "No matches found"
                                                                                                         : filter().type === "favorites"
                                                                                                                ? "No favorites yet"
                                                                                                                : filter().type === "collection"
                                                                                                                       ? "This collection is empty"
                                                                                                                       : items().length === 0
                                                                                                                              ? "Your library is empty"
                                                                                                                              : "Nothing here yet"}
                                                                                           </h2>
                                                                                           <p>
                                                                                                  {query().trim()
                                                                                                         ? `We couldn't find anything for “${query().trim()}” in this view.`
                                                                                                         : filter().type === "favorites"
                                                                                                                ? "Tap the heart on any photo or video to keep it close."
                                                                                                                : filter().type === "collection"
                                                                                                                       ? "Import photos or videos to add them to this collection."
                                                                                                                       : items().length === 0
                                                                                                                              ? "Import photos and videos to start building your library."
                                                                                                                              : "There is nothing in this view right now."}
                                                                                           </p>
                                                                                           <div class="empty-actions">

                                                                                           </div>
                                                                                    </div>
                                                                             }
                                                                      >
                                                                             <MediaGrid
                                                                                    items={pagedItems()}
                                                                                    view={mediaView()}
                                                                                    selected={selected()}
                                                                                    onOpen={openViewer}
                                                                                    onSelect={toggleSelection}
                                                                                    onFavorite={toggleFavorite}
                                                                             />
                                                                             <Pagination
                                                                                    page={currentPage()}
                                                                                    pageCount={pageCount()}
                                                                                    pageSize={pageSize()}
                                                                                    total={filtered().length}
                                                                                    onPage={goToPage}
                                                                                    onPageSize={choosePageSize}
                                                                             />
                                                                      </Show>
                                                               </Show>
                                                        </>
                                                 }
                                          >
                                                 <Match when={view() === "calendar"}>
                                                        <CalendarView query={query()} />
                                                 </Match>
                                                 <Match when={view() === "collections"}>
                                                        <CollectionsView
                                                               collections={collections()}
                                                               items={items()}
                                                               query={query()}
                                                               onOpen={openCollection}
                                                               onCreate={() => openCollectionEditor()}
                                                               onEdit={(collection) => openCollectionEditor(collection)}
                                                               onDelete={requestDeleteCollection}
                                                               onLockToggle={lockCollectionNow}
                                                        />
                                                 </Match>
                                                 <Match when={view() === "music"}>
                                                        <MusicView
                                                               tracks={musicFiltered()}
                                                               totalTracks={musicTracks().length}
                                                               query={query()}
                                                               adding={addingMusic()}
                                                               onImport={() => void importMusic()}
                                                               sort={musicSort()}
                                                               sortOptions={MUSIC_SORT_OPTIONS}
                                                               onSort={(value) => chooseMusicSort(value as MusicSort)}
                                                               view={musicView()}
                                                               onView={chooseMusicView}
                                                               onPageChange={scrollToTop}
                                                        />
                                                 </Match>
                                                 <Match when={view() === "radio"}>
                                                        <RadioView
                                                               stations={radioStations()}
                                                               ready={radioReady()}
                                                               error={radioError()}
                                                               query={query()}
                                                               view={radioView()}
                                                               onView={chooseRadioView}
                                                               onRefresh={() => void refreshRadio()}
                                                               onPageChange={scrollToTop}
                                                        />
                                                 </Match>
                                          </Switch>
                                   </div>
                            </div>

                            <Show when={currentTrack()}>
                                   <MusicPlayer />
                            </Show>
                     </main>

                     <Show when={visualizerOpen() && currentTrack()}>
                            <MusicVisualizer />
                     </Show>

                     <Show when={bigScreenOpen()}>
                            <BigScreen
                                   items={accessibleItems()}
                                   paused={hasOverlay()}
                                   onUnlock={(collection) => setUnlockTarget(collection)}
                                   onOpenSettings={openSettings}
                            />
                     </Show>

                     <Show when={selected().size > 0 && !bigScreenOpen()}>
                            <div class="selection-bar" role="toolbar" aria-label="Selection actions">
                                   <span class="selection-count">
                                          {allFilteredSelected()
                                                 ? `All ${filtered().length} selected`
                                                 : `${selected().size} selected`}
                                   </span>
                                   <button
                                          type="button"
                                          class="selection-btn selection-all"
                                          onClick={allFilteredSelected() ? clearSelection : selectAll}
                                          aria-label={allFilteredSelected() ? "Deselect all" : "Select all"}
                                   >
                                          <Icon name={allFilteredSelected() ? "close" : "check"} size={13} />
                                          <span class="selection-label">
                                                 {allFilteredSelected() ? "Deselect all" : "Select all"}
                                          </span>
                                   </button>
                                   <span class="selection-rule" />
                                   <button
                                          type="button"
                                          class="selection-btn selection-play"
                                          onClick={playSelection}
                                          aria-label="Play selection"
                                   >
                                          <Icon name="play" size={12} />
                                          <span class="selection-label">Play</span>
                                   </button>
                                   <button
                                          type="button"
                                          class="selection-btn"
                                          onClick={favoriteSelection}
                                          aria-label="Favorite selection"
                                   >
                                          <Icon name="heart" size={14} />
                                          <span class="selection-label">Favorite</span>
                                   </button>
                                   <button
                                          type="button"
                                          class="selection-btn"
                                          onClick={() => setMoveOpen(true)}
                                          aria-label="Move selection to a collection"
                                   >
                                          <Icon name="folder" size={14} />
                                          <span class="selection-label">Move</span>
                                   </button>
                                   <button
                                          type="button"
                                          class="selection-btn selection-danger"
                                          onClick={() => requestDelete([...selected()])}
                                          aria-label="Remove selection"
                                   >
                                          <Icon name="trash" size={14} />
                                          <span class="selection-label">Remove</span>
                                   </button>
                                   <button type="button" class="selection-clear" onClick={clearSelection} aria-label="Clear selection">
                                          <Icon name="close" size={14} />
                                   </button>
                            </div>
                     </Show>

                     <Show when={viewerItem()}>
                            {(item) => (
                                   <Lightbox
                                          item={item()}
                                          index={viewerIndex()}
                                          total={viewerQueue().length}
                                          onClose={closeViewer}
                                          onPrev={() => stepViewer(-1)}
                                          onNext={() => stepViewer(1)}
                                          onFavorite={toggleFavorite}
                                          onDelete={(id) => {
                                                 closeViewer();
                                                 requestDelete([id]);
                                          }}
                                   />
                            )}
                     </Show>

                     <Show when={pendingDelete()}>
                            {(ids) => {
                                   const single = ids().length === 1 ? items().find((item) => item.id === ids()[0]) : undefined;
                                   return (
                                          <ConfirmDialog
                                                 title={ids().length === 1 ? "Remove this item?" : `Remove ${ids().length} items?`}
                                                 text={
                                                        single
                                                               ? `${single.name} will be removed from your local library. This can't be undone.`
                                                               : "They will be removed from your local library. This can't be undone."
                                                 }
                                                 onCancel={() => setPendingDelete(null)}
                                                 onConfirm={confirmDelete}
                                          />
                                   );
                            }}
                     </Show>

                     <Show when={pendingCollectionDelete()}>
                            {(collection) => {
                                   const count = items().filter((item) => item.collectionId === collection().id).length;
                                   return (
                                          <ConfirmDialog
                                                 title={`Delete “${collection().name}”?`}
                                                 text={
                                                        count > 0
                                                               ? `The collection and its ${plural(count, "item")} will be removed from your library. This can't be undone.`
                                                               : "This empty collection will be removed from your library."
                                                 }
                                                 confirmLabel="Delete collection"
                                                 onCancel={() => setPendingCollectionDelete(null)}
                                                 onConfirm={() => void confirmCollectionDelete()}
                                          />
                                   );
                            }}
                     </Show>

                     <Show when={editor()}>
                            {(state) => (
                                   <CollectionEditor
                                          collection={state().collection}
                                          collections={collections()}
                                          onClose={() => setEditor(null)}
                                          onSave={saveCollection}
                                   />
                            )}
                     </Show>

                     <Show when={unlockTarget()}>
                            {(collection) => (
                                   <UnlockDialog
                                          collection={collection()}
                                          onClose={() => setUnlockTarget(null)}
                                          onUnlock={unlockWithPasscode}
                                   />
                            )}
                     </Show>

                     <Show when={settingsOpen()}>
                            <SettingsPanel onClose={() => setSettingsOpen(false)} />
                     </Show>

                     <Show when={profileOpen()}>
                            <ProfilePanel onClose={() => setProfileOpen(false)} />
                     </Show>

                     <Show when={moveOpen()}>
                            <MoveDialog
                                   count={selected().size}
                                   collections={collections()}
                                   currentCollectionId={filterCollectionId()}
                                   onClose={() => setMoveOpen(false)}
                                   onMove={moveSelection}
                            />
                     </Show>

                     <Show when={playlist()}>
                            {(state) => (
                                   <PlaylistPlayer
                                          items={state().items}
                                          title={state().title}
                                          onClose={() => setPlaylist(null)}
                                   />
                            )}
                     </Show>

                     <Show when={dragging()}>
                            <div class="drop-overlay">
                                   <div class="drop-card">
                                          <div class="drop-icon">
                                                 <Icon name="imagePlus" size={26} />
                                          </div>
                                          <p class="drop-title">Drop to import</p>
                                          <p class="drop-text">
                                                 Photos, videos, and audio are added to your private library.
                                          </p>
                                   </div>
                            </div>
                     </Show>

                     <Toasts />
              </div>
       );
}

function SplashScreen() {
       return (
              <div class="auth-splash">
                     <LogoMark size={50} />
                     <p>Opening your library</p>
                     <span class="spinner" aria-hidden="true" />
              </div>
       );
}

export default function App() {
       onMount(() => {
              applyLaunchMode();
              void restoreSession();
       });

       return (
              <>
                     <Show when={authReady()} fallback={<SplashScreen />}>
                            <Show when={user()} fallback={<AuthScreen />}>
                                   <LibraryApp />
                            </Show>
                     </Show>
              </>
       );
}
