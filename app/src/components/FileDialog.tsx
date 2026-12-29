import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import {
       cancelFileDialog,
       chooseEntries,
       fileDialogRequest,
       listDirectory,
       listPlaces,
       type FileDialogRequest,
       type FsEntry,
       type FsListing,
       type FsPlace,
       type FsPlaces,
} from "../lib/fileDialog";
import { formatBytes, plural } from "../lib/format";
import { Icon, type IconName } from "./Icon";
import { SelectMenu } from "./SelectMenu";

type SortKey = "name" | "size" | "modified";

const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg", "heic", "heif", "tif", "tiff", "ico"]);
const VIDEO = new Set(["mp4", "mkv", "webm", "mov", "avi", "m4v", "wmv", "flv", "mpg", "mpeg", "3gp"]);
const AUDIO = new Set(["mp3", "flac", "wav", "ogg", "opus", "m4a", "aac", "wma", "aiff", "alac"]);

const PLACE_ICONS: Record<FsPlace["kind"], IconName> = {
       home: "home",
       desktop: "grid",
       documents: "file",
       downloads: "download",
       pictures: "photo",
       music: "music",
       videos: "video",
       drive: "drive",
       volume: "drive",
};

const MODE_COPY = {
       open: { title: "Open file", action: "Open" },
       "open-multiple": { title: "Open files", action: "Open" },
       folder: { title: "Choose a folder", action: "Choose folder" },
       save: { title: "Save file", action: "Save" },
} as const;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const dayFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

function extensionOf(name: string): string {
       const index = name.lastIndexOf(".");
       return index > 0 ? name.slice(index + 1).toLowerCase() : "";
}

function entryIcon(entry: FsEntry): IconName {
       if (entry.dir) return "folder";
       const extension = extensionOf(entry.name);
       if (IMAGE.has(extension)) return "photo";
       if (VIDEO.has(extension)) return "video";
       if (AUDIO.has(extension)) return "music";
       return "file";
}

function formatModified(ms: number): string {
       if (!ms) return "—";
       const date = new Date(ms);
       const today = new Date();
       return date.toDateString() === today.toDateString() ? timeFormat.format(date) : dayFormat.format(date);
}

function FilePicker(props: { request: FileDialogRequest }) {
       const mode = () => props.request.mode;
       const copy = () => MODE_COPY[mode()];
       const multiple = () => mode() === "open-multiple";

       const [places, setPlaces] = createSignal<FsPlaces | null>(null);
       const [listing, setListing] = createSignal<FsListing | null>(null);
       const [loading, setLoading] = createSignal(true);
       const [error, setError] = createSignal("");
       const [history, setHistory] = createSignal<string[]>([]);
       const [selected, setSelected] = createSignal<Set<string>>(new Set());
       const [anchor, setAnchor] = createSignal(-1);
       const [focusIndex, setFocusIndex] = createSignal(-1);
       const [query, setQuery] = createSignal("");
       const [showHidden, setShowHidden] = createSignal(false);
       const [sort, setSort] = createSignal<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
       const [filter, setFilter] = createSignal(props.request.filters.length ? "supported" : "all");
       const [saveName, setSaveName] = createSignal(props.request.name ?? "");
       const [confirmReplace, setConfirmReplace] = createSignal(false);
       const [submitError, setSubmitError] = createSignal("");
       const [busy, setBusy] = createSignal(false);
       const [editingPath, setEditingPath] = createSignal<string | null>(null);
       const [homePath, setHomePath] = createSignal<string | null>(null);

       let list: HTMLDivElement | undefined;
       let crumbBar: HTMLDivElement | undefined;
       let nameInput: HTMLInputElement | undefined;
       let searchInput: HTMLInputElement | undefined;
       let pathInput: HTMLInputElement | undefined;
       let loadSeq = 0;
       let typeahead = "";
       let typeaheadTimer = 0;
       const returnFocus = document.activeElement as HTMLElement | null;

       const filterOptions = createMemo(() => {
              const filters = props.request.filters;
              const options: { value: string; label: string }[] = [];
              if (filters.length) {
                     options.push({ value: "supported", label: "Supported files" });
                     if (filters.length > 1) {
                            filters.forEach((item, index) => options.push({ value: String(index), label: item.label }));
                     }
              }
              options.push({ value: "all", label: "All files" });
              return options;
       });

       const allowedExtensions = createMemo<Set<string> | null>(() => {
              const value = filter();
              const filters = props.request.filters;
              if (value === "all" || !filters.length) return null;
              const chosen = value === "supported" ? filters : [filters[Number(value)]].filter(Boolean);
              return new Set(chosen.flatMap((item) => item.extensions));
       });

       const matchesFilter = (entry: FsEntry) => {
              const allowed = allowedExtensions();
              if (entry.dir || !allowed) return true;
              const name = entry.name.toLowerCase();
              for (const extension of allowed) if (name.endsWith(`.${extension}`)) return true;
              return false;
       };

       /** Files can't be picked in folder mode, so they're shown dimmed. */
       const selectable = (entry: FsEntry) => mode() !== "folder" || entry.dir;

       const entries = createMemo(() => {
              const current = listing();
              if (!current) return [];
              const needle = query().trim().toLowerCase();
              const { key, dir } = sort();
              return current.entries
                     .filter((entry) => (showHidden() || !entry.hidden) && matchesFilter(entry))
                     .filter((entry) => !needle || entry.name.toLowerCase().includes(needle))
                     .sort((a, b) => {
                            if (a.dir !== b.dir) return a.dir ? -1 : 1;
                            const order =
                                   key === "size"
                                          ? a.size - b.size
                                          : key === "modified"
                                                 ? a.modified - b.modified
                                                 : 0;
                            return (order || collator.compare(a.name, b.name)) * dir;
                     });
       });

       const selectedEntries = createMemo(() => entries().filter((entry) => selected().has(entry.name)));
       const selectedFiles = createMemo(() => selectedEntries().filter((entry) => !entry.dir));
       const hiddenCount = createMemo(() => listing()?.entries.filter((entry) => entry.hidden).length ?? 0);

       const existingSaveTarget = createMemo(() => {
              const name = saveName().trim();
              return name ? listing()?.entries.find((entry) => entry.name === name) : undefined;
       });

       const actionLabel = createMemo(() => {
              if (mode() === "save") return confirmReplace() ? "Replace" : copy().action;
              if (mode() === "folder") return copy().action;
              const files = selectedFiles().length;
              if (!files && selectedEntries().length === 1) return "Open folder";
              return multiple() && files > 1 ? `${copy().action} ${files}` : copy().action;
       });

       const canSubmit = createMemo(() => {
              if (busy() || !listing()) return false;
              if (mode() === "save") return saveName().trim().length > 0 && !existingSaveTarget()?.dir;
              if (mode() === "folder") return selectedEntries().length <= 1;
              return selectedFiles().length > 0 || selectedEntries().length === 1;
       });

       const footerNote = createMemo(() => {
              if (mode() === "folder") {
                     const target = selectedEntries()[0]?.name ?? listing()?.crumbs.at(-1)?.name ?? "";
                     return target ? `Folder: ${target}` : "";
              }
              if (mode() === "save") return "";
              const count = selectedFiles().length;
              if (!count) return plural(entries().length, "item");
              const bytes = selectedFiles().reduce((sum, entry) => sum + entry.size, 0);
              return `${plural(count, "file")} selected · ${formatBytes(bytes)}`;
       });

       const clearSelection = () => {
              setSelected(new Set<string>());
              setAnchor(-1);
       };

       const scrollToFocus = (index: number) => {
              list?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
       };

       const navigate = async (path: string, options: { record?: boolean; fallback?: string } = {}) => {
              const seq = ++loadSeq;
              setLoading(true);
              setError("");
              setSubmitError("");
              try {
                     const next = await listDirectory(path);
                     if (seq !== loadSeq) return;
                     const previous = listing()?.path;
                     if (options.record !== false && previous && previous !== next.path) {
                            setHistory((stack) => [...stack.slice(-49), previous]);
                     }
                     setListing(next);
                     setQuery("");
                     clearSelection();
                     setFocusIndex(entries().length ? 0 : -1);
                     list?.scrollTo({ top: 0 });
                     requestAnimationFrame(() => {
                            if (crumbBar) crumbBar.scrollLeft = crumbBar.scrollWidth;
                     });
              } catch (cause) {
                     if (seq !== loadSeq) return;
                     if (options.fallback && options.fallback !== path) {
                            void navigate(options.fallback, { record: false });
                            return;
                     }
                     setError(cause instanceof Error ? cause.message : String(cause));
              } finally {
                     if (seq === loadSeq) setLoading(false);
              }
       };

       const startPathEdit = (initial?: string) => {
              setEditingPath(initial ?? listing()?.path ?? "");
              requestAnimationFrame(() => {
                     pathInput?.focus();
                     if (initial === undefined) pathInput?.select();
              });
       };

       const commitPath = () => {
              let value = editingPath()?.trim() ?? "";
              setEditingPath(null);
              const home = homePath();
              if (home && (value === "~" || value.startsWith("~/"))) value = home + value.slice(1);
              if (value) void navigate(value);
              list?.focus();
       };

       const goBack = () => {
              const stack = history();
              const previous = stack.at(-1);
              if (!previous) return;
              setHistory(stack.slice(0, -1));
              void navigate(previous, { record: false });
       };

       const goUp = () => {
              const parent = listing()?.parent;
              if (parent) void navigate(parent);
       };

       const submit = async (override?: FsEntry) => {
              const current = listing();
              if (!current || busy()) return;
              setSubmitError("");

              let names: string[];
              if (mode() === "save") {
                     const name = saveName().trim();
                     if (!name) return;
                     if (existingSaveTarget() && !existingSaveTarget()!.dir && !confirmReplace()) {
                            setConfirmReplace(true);
                            return;
                     }
                     names = [name];
              } else if (mode() === "folder") {
                     names = override ? [override.name] : selectedEntries().map((entry) => entry.name);
              } else {
                     const chosen = override ? [override] : selectedEntries();
                     // A single folder in the selection means "open it", not "pick it".
                     if (chosen.length === 1 && chosen[0].dir) {
                            void navigate(`${current.path.replace(/[\\/]$/, "")}${separator()}${chosen[0].name}`);
                            return;
                     }
                     names = chosen.filter((entry) => !entry.dir).map((entry) => entry.name);
                     if (!names.length) return;
              }

              setBusy(true);
              try {
                     await chooseEntries(current.path, names);
              } catch (cause) {
                     setSubmitError(cause instanceof Error ? cause.message : String(cause));
              } finally {
                     setBusy(false);
              }
       };

       const separator = () => (listing()?.path.includes("\\") && !listing()?.path.includes("/") ? "\\" : "/");

       const childPath = (entry: FsEntry) => {
              const base = listing()?.path ?? "";
              return `${base.replace(/[\\/]$/, "")}${separator()}${entry.name}`;
       };

       const activate = (entry: FsEntry) => {
              if (entry.dir) {
                     void navigate(childPath(entry));
              } else if (mode() === "save") {
                     setSaveName(entry.name);
                     void submit();
              } else if (selectable(entry)) {
                     void submit(entry);
              }
       };

       const selectIndex = (index: number, event?: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
              const entry = entries()[index];
              if (!entry) return;
              setFocusIndex(index);
              setConfirmReplace(false);

              if (mode() === "save") {
                     clearSelection();
                     if (!entry.dir) setSaveName(entry.name);
                     setSelected(new Set([entry.name]));
                     return;
              }
              if (!selectable(entry)) return;

              const toggle = event && (event.ctrlKey || event.metaKey);
              if (multiple() && event?.shiftKey && anchor() >= 0) {
                     const [from, to] = [Math.min(anchor(), index), Math.max(anchor(), index)];
                     const names = entries()
                            .slice(from, to + 1)
                            .filter((item) => !item.dir)
                            .map((item) => item.name);
                     setSelected(new Set(toggle ? [...selected(), ...names] : names));
                     return;
              }
              if (multiple() && toggle) {
                     const next = new Set(selected());
                     if (next.has(entry.name)) next.delete(entry.name);
                     else next.add(entry.name);
                     // Folders only make sense as a single selection.
                     for (const item of entries()) if (item.dir && item.name !== entry.name) next.delete(item.name);
                     if (entry.dir) for (const name of [...next]) if (name !== entry.name) next.delete(name);
                     setSelected(next);
                     setAnchor(index);
                     return;
              }
              setSelected(new Set([entry.name]));
              setAnchor(index);
       };

       const onListKeyDown = (event: KeyboardEvent) => {
              const count = entries().length;
              const move = (index: number) => {
                     if (!count) return;
                     const next = Math.max(0, Math.min(count - 1, index));
                     selectIndex(next, { shiftKey: event.shiftKey, ctrlKey: false, metaKey: false });
                     scrollToFocus(next);
              };

              if (event.altKey && event.key === "ArrowUp") {
                     event.preventDefault();
                     goUp();
              } else if (event.altKey && event.key === "ArrowLeft") {
                     event.preventDefault();
                     goBack();
              } else if (event.key === "ArrowDown") {
                     event.preventDefault();
                     move(focusIndex() + 1);
              } else if (event.key === "ArrowUp") {
                     event.preventDefault();
                     move(focusIndex() - 1);
              } else if (event.key === "Home") {
                     event.preventDefault();
                     move(0);
              } else if (event.key === "End") {
                     event.preventDefault();
                     move(count - 1);
              } else if (event.key === "PageDown" || event.key === "PageUp") {
                     event.preventDefault();
                     move(focusIndex() + (event.key === "PageDown" ? 10 : -10));
              } else if (event.key === "Enter") {
                     event.preventDefault();
                     // Enter opens a focused folder; Ctrl+Enter confirms the dialog.
                     const entry = entries()[focusIndex()];
                     if (entry?.dir && !(event.ctrlKey || event.metaKey)) activate(entry);
                     else void submit();
              } else if (event.key === "Backspace") {
                     event.preventDefault();
                     goUp();
              } else if (event.key === "a" && (event.ctrlKey || event.metaKey) && multiple()) {
                     event.preventDefault();
                     setSelected(new Set(entries().filter((entry) => !entry.dir).map((entry) => entry.name)));
              } else if (event.key === "/" || event.key === "~") {
                     event.preventDefault();
                     startPathEdit(event.key);
              } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
                     window.clearTimeout(typeaheadTimer);
                     typeahead += event.key.toLowerCase();
                     typeaheadTimer = window.setTimeout(() => (typeahead = ""), 700);
                     const index = entries().findIndex((entry) => entry.name.toLowerCase().startsWith(typeahead));
                     if (index >= 0) move(index);
              }
       };

       const toggleSort = (key: SortKey) => {
              setSort((current) => ({ key, dir: current.key === key ? (current.dir === 1 ? -1 : 1) : key === "name" ? 1 : -1 }));
       };

       onMount(() => {
              const onKeyDown = (event: KeyboardEvent) => {
                     if (event.defaultPrevented) return;
                     if (event.key === "Escape") {
                            event.preventDefault();
                            if (event.target === pathInput) {
                                   setEditingPath(null);
                                   list?.focus();
                            } else if (event.target === searchInput && query()) setQuery("");
                            else if (confirmReplace()) setConfirmReplace(false);
                            else cancelFileDialog();
                     } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "h") {
                            event.preventDefault();
                            setShowHidden((value) => !value);
                     } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
                            event.preventDefault();
                            startPathEdit();
                     } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
                            event.preventDefault();
                            searchInput?.focus();
                     }
              };
              window.addEventListener("keydown", onKeyDown);
              onCleanup(() => {
                     window.removeEventListener("keydown", onKeyDown);
                     window.clearTimeout(typeaheadTimer);
                     returnFocus?.focus?.();
              });

              void (async () => {
                     let home: string | undefined;
                     try {
                            const loaded = await listPlaces();
                            setPlaces(loaded);
                            setHomePath(loaded.folders.find((place) => place.kind === "home")?.path ?? null);
                            home = loaded.folders.find((place) => place.kind === "home")?.path ?? loaded.volumes[0]?.path;
                     } catch {
                            // The listing below still works without the sidebar.
                     }
                     // Chromium passes its remembered last folder; it only falls back to home here.
                     const start = props.request.directory ?? home ?? "/";
                     await navigate(start, { record: false, fallback: home });
                     if (mode() === "save" && nameInput) {
                            nameInput.focus();
                            const dot = nameInput.value.lastIndexOf(".");
                            nameInput.setSelectionRange(0, dot > 0 ? dot : nameInput.value.length);
                     } else {
                            list?.focus();
                     }
              })();
       });

       const placeActive = (place: FsPlace) => listing()?.path === place.path;

       const SortHeader = (headerProps: { key: SortKey; label: string }) => (
              <button
                     type="button"
                     class="fd-col-head"
                     classList={{ active: sort().key === headerProps.key }}
                     onClick={() => toggleSort(headerProps.key)}
                     aria-sort={
                            sort().key === headerProps.key ? (sort().dir === 1 ? "ascending" : "descending") : undefined
                     }
              >
                     {headerProps.label}
                     <Show when={sort().key === headerProps.key}>
                            <Icon name="chevronDown" size={11} class={`fd-sort-caret ${sort().dir === 1 ? "up" : ""}`} />
                     </Show>
              </button>
       );

       return (
              <div
                     class="modal-backdrop fd-backdrop"
                     onPointerDown={(event) => {
                            if (event.target === event.currentTarget) cancelFileDialog();
                     }}
              >
                     <section class="fd" role="dialog" aria-modal="true" aria-labelledby="fd-title">
                            <header class="fd-head">
                                   <div class="modal-heading">
                                          <span class="modal-mark">
                                                 <Icon name={mode() === "save" ? "save" : "folder"} size={17} />
                                          </span>
                                          <div>
                                                 <p class="eyebrow">This computer</p>
                                                 <h2 id="fd-title" class="modal-title">
                                                        {props.request.title || copy().title}
                                                 </h2>
                                          </div>
                                   </div>
                                   <button type="button" class="icon-btn" onClick={cancelFileDialog} aria-label="Cancel">
                                          <Icon name="close" size={17} />
                                   </button>
                            </header>

                            <div class="fd-toolbar">
                                   <div class="fd-nav">
                                          <button
                                                 type="button"
                                                 class="icon-btn"
                                                 onClick={goBack}
                                                 disabled={!history().length}
                                                 aria-label="Back"
                                                 title="Back (Alt+←)"
                                          >
                                                 <Icon name="chevronLeft" size={15} />
                                          </button>
                                          <button
                                                 type="button"
                                                 class="icon-btn"
                                                 onClick={goUp}
                                                 disabled={!listing()?.parent}
                                                 aria-label="Parent folder"
                                                 title="Parent folder (Alt+↑)"
                                          >
                                                 <Icon name="arrowUp" size={15} />
                                          </button>
                                   </div>
                                   <Show
                                          when={editingPath() !== null}
                                          fallback={
                                          <nav
                                                 class="fd-crumbs"
                                                 ref={crumbBar}
                                                 aria-label="Folder path"
                                                 title="Click to type a path (Ctrl+L)"
                                                 onClick={(event) => {
                                                        if (event.target === event.currentTarget) startPathEdit();
                                                 }}
                                          >
                                                 <For each={listing()?.crumbs ?? []}>
                                                        {(crumb, index) => (
                                                               <>
                                                                      <Show when={index() > 0}>
                                                                             <Icon name="chevronRight" size={11} class="fd-crumb-sep" />
                                                                      </Show>
                                                                      <button
                                                                             type="button"
                                                                             class="fd-crumb"
                                                                             classList={{ current: index() === (listing()?.crumbs.length ?? 0) - 1 }}
                                                                             onClick={() => void navigate(crumb.path)}
                                                                      >
                                                                             {crumb.name}
                                                                      </button>
                                                               </>
                                                        )}
                                                 </For>
                                          </nav>
                                          }
                                   >
                                          <input
                                                 ref={pathInput}
                                                 class="fd-path-input"
                                                 value={editingPath() ?? ""}
                                                 onInput={(event) => setEditingPath(event.currentTarget.value)}
                                                 onKeyDown={(event) => {
                                                        if (event.key === "Enter") {
                                                               event.preventDefault();
                                                               commitPath();
                                                        }
                                                 }}
                                                 onBlur={() => setEditingPath(null)}
                                                 spellcheck={false}
                                                 autocomplete="off"
                                                 aria-label="Folder path"
                                          />
                                   </Show>
                                   <label class="search-field fd-search">
                                          <Icon name="search" size={13} class="search-icon" />
                                          <input
                                                 ref={searchInput}
                                                 class="search-input"
                                                 type="text"
                                                 placeholder="Filter"
                                                 value={query()}
                                                 onInput={(event) => {
                                                        setQuery(event.currentTarget.value);
                                                        setFocusIndex(entries().length ? 0 : -1);
                                                 }}
                                                 onKeyDown={(event) => {
                                                        if (event.key === "ArrowDown" || event.key === "Enter") {
                                                               event.preventDefault();
                                                               list?.focus();
                                                               if (event.key === "Enter" && entries()[0]) selectIndex(0);
                                                        }
                                                 }}
                                                 aria-label="Filter this folder"
                                          />
                                   </label>
                                   <button
                                          type="button"
                                          class="icon-btn"
                                          classList={{ active: showHidden() }}
                                          onClick={() => setShowHidden((value) => !value)}
                                          aria-pressed={showHidden()}
                                          aria-label="Show hidden files"
                                          title={`${showHidden() ? "Hide" : "Show"} hidden files (Ctrl+H)`}
                                   >
                                          <Icon name={showHidden() ? "eye" : "eyeOff"} size={15} />
                                   </button>
                            </div>

                            <div class="fd-body">
                                   <aside class="fd-places">
                                          <Show when={places()?.folders.length}>
                                                 <p class="fd-places-label">Places</p>
                                                 <For each={places()?.folders}>
                                                        {(place) => (
                                                               <button
                                                                      type="button"
                                                                      class="fd-place"
                                                                      classList={{ active: placeActive(place) }}
                                                                      onClick={() => void navigate(place.path)}
                                                                      title={place.path}
                                                               >
                                                                      <Icon name={PLACE_ICONS[place.kind]} size={14} />
                                                                      <span>{place.name}</span>
                                                               </button>
                                                        )}
                                                 </For>
                                          </Show>
                                          <Show when={places()?.volumes.length}>
                                                 <p class="fd-places-label">Devices</p>
                                                 <For each={places()?.volumes}>
                                                        {(place) => (
                                                               <button
                                                                      type="button"
                                                                      class="fd-place"
                                                                      classList={{ active: placeActive(place) }}
                                                                      onClick={() => void navigate(place.path)}
                                                                      title={place.path}
                                                               >
                                                                      <Icon name={PLACE_ICONS[place.kind]} size={14} />
                                                                      <span>{place.name}</span>
                                                               </button>
                                                        )}
                                                 </For>
                                          </Show>
                                   </aside>

                                   <div class="fd-main">
                                          <div class="fd-row fd-columns" aria-hidden="true">
                                                 <SortHeader key="name" label="Name" />
                                                 <SortHeader key="size" label="Size" />
                                                 <SortHeader key="modified" label="Modified" />
                                          </div>
                                          <div
                                                 ref={list}
                                                 class="fd-list"
                                                 classList={{ loading: loading() }}
                                                 role="listbox"
                                                 aria-label="Folder contents"
                                                 aria-multiselectable={multiple()}
                                                 aria-busy={loading()}
                                                 tabindex={0}
                                                 onKeyDown={onListKeyDown}
                                                 onFocus={() => {
                                                        if (focusIndex() < 0 && entries().length) setFocusIndex(0);
                                                 }}
                                          >
                                                 <Show
                                                        when={!error()}
                                                        fallback={
                                                               <div class="fd-empty">
                                                                      <Icon name="info" size={18} />
                                                                      <span>{error()}</span>
                                                                      <Show when={listing()}>
                                                                             <button
                                                                                    type="button"
                                                                                    class="btn"
                                                                                    onClick={() => void navigate(listing()!.path, { record: false })}
                                                                             >
                                                                                    Back to {listing()!.crumbs.at(-1)?.name}
                                                                             </button>
                                                                      </Show>
                                                               </div>
                                                        }
                                                 >
                                                        <For each={entries()}>
                                                               {(entry, index) => (
                                                                      <div
                                                                             class="fd-row fd-entry"
                                                                             classList={{
                                                                                    selected: selected().has(entry.name),
                                                                                    focused: index() === focusIndex(),
                                                                                    disabled: !selectable(entry) && mode() !== "save",
                                                                                    "is-hidden": entry.hidden,
                                                                             }}
                                                                             role="option"
                                                                             aria-selected={selected().has(entry.name)}
                                                                             data-index={index()}
                                                                             onPointerDown={(event) => {
                                                                                    if (event.button !== 0) return;
                                                                                    selectIndex(index(), event);
                                                                             }}
                                                                             onDblClick={() => activate(entry)}
                                                                      >
                                                                             <span class="fd-name">
                                                                                    <Icon name={entryIcon(entry)} size={15} class={`fd-icon ${entry.dir ? "dir" : ""}`} />
                                                                                    <span class="fd-name-text" title={entry.name}>
                                                                                           {entry.name}
                                                                                    </span>
                                                                             </span>
                                                                             <span class="fd-meta">{entry.dir ? "—" : formatBytes(entry.size)}</span>
                                                                             <span class="fd-meta">{formatModified(entry.modified)}</span>
                                                                      </div>
                                                               )}
                                                        </For>
                                                        <Show when={!loading() && !entries().length}>
                                                               <div class="fd-empty">
                                                                      <Icon name="folder" size={18} />
                                                                      <span>
                                                                             {query()
                                                                                    ? `Nothing here matches “${query()}”.`
                                                                                    : listing()?.entries.length
                                                                                           ? hiddenCount() && !showHidden()
                                                                                                  ? `Only hidden or filtered items here.`
                                                                                                  : "No matching files in this folder."
                                                                                           : "This folder is empty."}
                                                                      </span>
                                                               </div>
                                                        </Show>
                                                        <Show when={listing()?.truncated}>
                                                               <p class="fd-truncated">Showing the first 20,000 items. Use the filter to narrow down.</p>
                                                        </Show>
                                                 </Show>
                                          </div>
                                   </div>
                            </div>

                            <footer class="fd-foot">
                                   <Show
                                          when={mode() === "save"}
                                          fallback={
                                                 <div class="fd-foot-info">
                                                        <Show when={mode() !== "folder" && filterOptions().length > 1}>
                                                               <SelectMenu
                                                                      value={filter()}
                                                                      options={filterOptions()}
                                                                      onChange={(value) => {
                                                                             setFilter(value);
                                                                             clearSelection();
                                                                      }}
                                                                      ariaLabel="File types"
                                                                      triggerClass="fd-filter-trigger"
                                                                      menuClass="fd-filter-menu"
                                                               />
                                                        </Show>
                                                        <span class="fd-note">{footerNote()}</span>
                                                 </div>
                                          }
                                   >
                                          <label class="fd-save-name">
                                                 <span class="field-label">Name</span>
                                                 <input
                                                        ref={nameInput}
                                                        class="text-input"
                                                        value={saveName()}
                                                        onInput={(event) => {
                                                               setSaveName(event.currentTarget.value);
                                                               setConfirmReplace(false);
                                                        }}
                                                        onKeyDown={(event) => {
                                                               if (event.key === "Enter") {
                                                                      event.preventDefault();
                                                                      void submit();
                                                               }
                                                        }}
                                                        spellcheck={false}
                                                        aria-label="File name"
                                                 />
                                          </label>
                                   </Show>

                                   <div class="fd-actions">
                                          <Show when={submitError() || confirmReplace()}>
                                                 <span class="fd-warning" role="alert">
                                                        {submitError() || `“${saveName().trim()}” already exists. Replace it?`}
                                                 </span>
                                          </Show>
                                          <button type="button" class="btn" onClick={cancelFileDialog}>
                                                 Cancel
                                          </button>
                                          <button
                                                 type="button"
                                                 class="btn"
                                                 classList={{ "btn-accent": !confirmReplace(), "btn-danger": confirmReplace() }}
                                                 disabled={!canSubmit()}
                                                 onClick={() => void submit()}
                                          >
                                                 {actionLabel()}
                                          </button>
                                   </div>
                            </footer>
                     </section>
              </div>
       );
}

/** Mounted once at the root; renders only while the desktop shell has a dialog open. */
export function FileDialog() {
       return (
              <Show when={fileDialogRequest()} keyed>
                     {(request) => <FilePicker request={request} />}
              </Show>
       );
}
