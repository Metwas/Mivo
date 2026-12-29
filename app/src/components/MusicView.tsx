import {
       createEffect,
       createMemo,
       createSignal,
       For,
       Show,
} from "solid-js";
import { formatDate, formatDuration, plural } from "../lib/format";
import {
       removeMusicTracks,
       totalTrackDuration,
       updateMusicTracks,
       type TrackMetadataPatch,
} from "../lib/music";
import { currentTrack, playing, playQueue, togglePlay } from "../lib/player";
import type { Track, ViewMode } from "../lib/types";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { ContentToolbar, type SortOption } from "./ContentToolbar";
import { PAGE_SIZES, Pagination } from "./Pagination";
import { TrackCover } from "./TrackCover";
import { TrackEditor } from "./TrackEditor";

interface MusicViewProps {
       tracks: Track[];
       totalTracks: number;
       query: string;
       adding: boolean;
       onImport: () => void;
       sort: string;
       sortOptions: SortOption[];
       onSort: (value: string) => void;
       view: ViewMode;
       onView: (view: ViewMode) => void;
       onPageChange?: () => void;
}

const MUSIC_PAGE_SIZE_KEY = "mivo:musicPageSize";
const DEFAULT_MUSIC_PAGE_SIZE = 24;

function readMusicPageSize(): number {
       try {
              const stored = Number(localStorage.getItem(MUSIC_PAGE_SIZE_KEY));
              if (PAGE_SIZES.some((size) => size === stored)) return stored;
       } catch {
              // Use the default page size when storage is unavailable.
       }
       return DEFAULT_MUSIC_PAGE_SIZE;
}

function formatSpan(seconds: number): string {
       const hours = Math.floor(seconds / 3600);
       const minutes = Math.max(1, Math.round((seconds % 3600) / 60));
       if (hours > 0) return `${hours} hr ${minutes} min`;
       return `${minutes} min`;
}

export function MusicView(props: MusicViewProps) {
       const [page, setPage] = createSignal(1);
       const [pageSize, setPageSize] = createSignal(readMusicPageSize());
       const artists = createMemo(() => {
              const seen = new Set<string>();
              for (let index = 0; index < props.tracks.length; index += 1) {
                     seen.add(props.tracks[index].artist);
              }
              return seen.size;
       });
       const searching = () => props.query.trim().length > 0;
       const totalSeconds = createMemo(() => totalTrackDuration(props.tracks));

       const [selectedIds, setSelectedIds] = createSignal<Set<string>>(new Set<string>());
       const [editorTracks, setEditorTracks] = createSignal<Track[] | null>(null);
       const [deleteTracks, setDeleteTracks] = createSignal<Track[] | null>(null);
       const [deleting, setDeleting] = createSignal(false);

       const pageCount = createMemo(() => Math.max(1, Math.ceil(props.tracks.length / pageSize())));
       const currentPage = createMemo(() => Math.min(page(), pageCount()));
       const pagedTracks = createMemo(() => {
              const start = (currentPage() - 1) * pageSize();
              return props.tracks.slice(start, start + pageSize());
       });

       const selectedTracks = createMemo(() => {
              const selected = selectedIds();
              const list: Track[] = [];
              for (let index = 0; index < props.tracks.length; index += 1) {
                     const track = props.tracks[index];
                     if (selected.has(track.id)) list.push(track);
              }
              return list;
       });
       const allSelected = createMemo(
              () => props.tracks.length > 0 && selectedTracks().length === props.tracks.length,
       );

       createEffect(() => {
              props.query;
              props.sort;
              setPage(1);
       });

       createEffect(() => {
              if (page() > pageCount()) setPage(pageCount());
       });

       createEffect(() => {
              const valid = new Set<string>();
              for (let index = 0; index < props.tracks.length; index += 1) {
                     valid.add(props.tracks[index].id);
              }
              setSelectedIds((current) => {
                     const next = new Set<string>();
                     for (const id of current) {
                            if (valid.has(id)) next.add(id);
                     }
                     return next.size === current.size ? current : next;
              });
       });

       const goToPage = (next: number) => {
              const target = Math.max(1, Math.min(next, pageCount()));
              if (target === page()) return;
              setPage(target);
              props.onPageChange?.();
       };

       const choosePageSize = (size: number) => {
              if (!PAGE_SIZES.some((option) => option === size)) return;
              setPageSize(size);
              setPage(1);
              try {
                     localStorage.setItem(MUSIC_PAGE_SIZE_KEY, String(size));
              } catch {
                     // Preference is still applied for this session.
              }
              props.onPageChange?.();
       };

       const activate = (track: Track, index: number) => {
              if (currentTrack()?.id === track.id) {
                     togglePlay();
                     return;
              }
              playQueue(props.tracks, index);
       };

       const toggleSelected = (id: string) => {
              setSelectedIds((current) => {
                     const next = new Set(current);
                     if (next.has(id)) next.delete(id);
                     else next.add(id);
                     return next;
              });
       };

       const selectAll = () => {
              const ids = new Set<string>();
              for (let index = 0; index < props.tracks.length; index += 1) {
                     ids.add(props.tracks[index].id);
              }
              setSelectedIds(ids);
       };
       const clearSelection = () => setSelectedIds(new Set<string>());

       const playSelected = () => {
              const tracks = selectedTracks();
              if (tracks.length > 0) playQueue(tracks, 0);
       };

       const confirmDelete = async () => {
              const tracks = deleteTracks();
              if (!tracks || deleting()) return;
              setDeleting(true);
              setDeleteTracks(null);
              const ids = new Array<string>(tracks.length);
              for (let index = 0; index < tracks.length; index += 1) ids[index] = tracks[index].id;
              await removeMusicTracks(ids);
              setSelectedIds(new Set<string>());
              setDeleting(false);
       };

       return (
              <>
                     <ContentToolbar
                            sortLabel="music"
                            sortValue={props.sort}
                            sortOptions={props.sortOptions}
                            onSort={props.onSort}
                            view={props.view}
                            onView={props.onView}
                            heading={
                                   <div class="content-heading">
                                          <h1>Music</h1>
                                          <p class="content-meta">
                                                 <span>
                                                        {searching()
                                                               ? `${props.tracks.length} of ${plural(props.totalTracks, "track")}`
                                                               : plural(props.tracks.length, "track")}
                                                 </span>
                                                 <Show when={props.tracks.length > 0}>
                                                        <span class="meta-dot">·</span>
                                                        <span>{formatSpan(totalSeconds())}</span>
                                                        <Show when={artists() > 0}>
                                                               <span class="meta-dot">·</span>
                                                               <span>{plural(artists(), "artist")}</span>
                                                        </Show>
                                                 </Show>
                                          </p>
                                   </div>
                            }
                            trailing={
                                   <div class="content-actions">
                                          <button
                                                 type="button"
                                                 class="btn btn-accent"
                                                 onClick={() => playQueue(props.tracks, 0)}
                                                 disabled={props.tracks.length === 0}
                                                 title="Play the current music queue"
                                          >
                                                 <Icon name="play" size={12} />
                                                 Play all
                                          </button>
                                   </div>
                            }
                     />

                     <Show
                            when={props.tracks.length > 0}
                            fallback={
                                   <div class="empty-state music-empty">
                                          <div class="empty-mark">
                                                 <Icon name="music" size={27} />
                                          </div>
                                          <h2>{searching() ? "No tracks found" : "Your music library is empty"}</h2>
                                          <p>
                                                 {searching()
                                                        ? `We couldn't find anything for “${props.query.trim()}” in your music library.`
                                                        : "Import audio files to build a local listening queue. MP3, M4A, WAV, FLAC, and OGG are supported."}
                                          </p>
                                          <Show when={!searching()}>
                                                 <div class="empty-actions">
                                                        <button type="button" class="btn btn-accent" onClick={props.onImport} disabled={props.adding}>
                                                               <Icon name="upload" size={15} />
                                                               Import music
                                                        </button>
                                                 </div>
                                          </Show>
                                   </div>
                            }
                     >
                            <Show when={props.view === "grid"}>
                                   <div class="music-grid" role="list" aria-label="Music grid">
                                          <For each={pagedTracks()}>
                                                 {(track, index) => {
                                                        const isCurrent = () => currentTrack()?.id === track.id;
                                                        const isPlaying = () => isCurrent() && playing();
                                                        const isSelected = () => selectedIds().has(track.id);
                                                        return (
                                                               <article
                                                                      class="music-card"
                                                                      classList={{
                                                                             current: isCurrent(),
                                                                             selected: isSelected(),
                                                                             playing: isPlaying(),
                                                                      }}
                                                               >
                                                                      <div
                                                                             class="music-card-visual"
                                                                             role="button"
                                                                             tabindex="0"
                                                                             aria-label={`${isPlaying() ? "Pause" : "Play"} ${track.title} by ${track.artist}`}
                                                                             onClick={() => activate(track, (currentPage() - 1) * pageSize() + index())}
                                                                             onKeyDown={(event) => {
                                                                                    if (event.key === "Enter" || event.key === " ") {
                                                                                           event.preventDefault();
                                                                                           activate(track, (currentPage() - 1) * pageSize() + index());
                                                                                    }
                                                                             }}
                                                                      >
                                                                             <TrackCover track={track} size={160} class="music-card-cover" />
                                                                             <div class="music-card-top">
                                                                                    <button
                                                                                           type="button"
                                                                                           class="select-box select-box-always music-checkbox"
                                                                                           classList={{ checked: isSelected() }}
                                                                                           onClick={(event) => {
                                                                                                  event.stopPropagation();
                                                                                                  toggleSelected(track.id);
                                                                                           }}
                                                                                           onKeyDown={(event) => event.stopPropagation()}
                                                                                           aria-label={isSelected() ? `Deselect ${track.title}` : `Select ${track.title}`}
                                                                                           aria-pressed={isSelected()}
                                                                                    >
                                                                                           <Show when={isSelected()}>
                                                                                                  <Icon name="check" size={11} strokeWidth={2.6} />
                                                                                           </Show>
                                                                                    </button>
                                                                                    <button
                                                                                           type="button"
                                                                                           class="music-remove music-card-remove"
                                                                                           onClick={(event) => {
                                                                                                  event.stopPropagation();
                                                                                                  setDeleteTracks([track]);
                                                                                           }}
                                                                                           onKeyDown={(event) => event.stopPropagation()}
                                                                                           aria-label={`Remove ${track.title}`}
                                                                                           title={`Remove ${track.title}`}
                                                                                    >
                                                                                           <Icon name="trash" size={14} />
                                                                                    </button>
                                                                             </div>
                                                                             <span class="music-card-play" aria-hidden="true">
                                                                                    <Icon name={isPlaying() ? "pause" : "play"} size={16} />
                                                                             </span>
                                                                             <span class="music-card-duration">{formatDuration(track.duration)}</span>
                                                                      </div>
                                                                      <div class="music-card-info">
                                                                             <span class="music-card-title">{track.title}</span>
                                                                             <span class="music-card-artist">{track.artist}</span>
                                                                      </div>
                                                               </article>
                                                        );
                                                 }}
                                          </For>
                                   </div>
                            </Show>

                            <Show when={props.view === "list"}>
                                   <div class="music-list" role="table" aria-label="Music library">
                                          <div class="music-list-head" role="row">
                                                 <span />
                                                 <span />
                                                 <span class="music-head-title">Title</span>
                                                 <span class="music-head-album">Album</span>
                                                 <span class="music-head-added">Added</span>
                                                 <span class="music-head-duration">Time</span>
                                                 <span />
                                          </div>

                                          <For each={pagedTracks()}>
                                                 {(track, index) => {
                                                        const isCurrent = () => currentTrack()?.id === track.id;
                                                        const isPlaying = () => isCurrent() && playing();
                                                        const isSelected = () => selectedIds().has(track.id);
                                                        return (
                                                               <div
                                                                      class="music-row"
                                                                      classList={{
                                                                             current: isCurrent(),
                                                                             playing: isPlaying(),
                                                                             selected: isSelected(),
                                                                      }}
                                                                      role="button"
                                                                      tabindex="0"
                                                                      aria-label={`${isPlaying() ? "Pause" : "Play"} ${track.title} by ${track.artist}`}
                                                                      aria-current={isCurrent() ? "true" : undefined}
                                                                      onClick={() => activate(track, (currentPage() - 1) * pageSize() + index())}
                                                                      onKeyDown={(event) => {
                                                                             if (event.key === "Enter" || event.key === " ") {
                                                                                    event.preventDefault();
                                                                                    activate(track, (currentPage() - 1) * pageSize() + index());
                                                                             }
                                                                      }}
                                                               >
                                                                      <span class="music-select">
                                                                             <button
                                                                                    type="button"
                                                                                    class="select-box select-box-always music-checkbox"
                                                                                    classList={{ checked: isSelected() }}
                                                                                    onClick={(event) => {
                                                                                           event.stopPropagation();
                                                                                           toggleSelected(track.id);
                                                                                    }}
                                                                                    onKeyDown={(event) => event.stopPropagation()}
                                                                                    aria-label={isSelected() ? `Deselect ${track.title}` : `Select ${track.title}`}
                                                                                    aria-pressed={isSelected()}
                                                                             >
                                                                                    <Show when={isSelected()}>
                                                                                           <Icon name="check" size={11} strokeWidth={2.6} />
                                                                                    </Show>
                                                                             </button>
                                                                      </span>

                                                                      <span class="music-leading">
                                                                             <span class="music-num">{String((currentPage() - 1) * pageSize() + index() + 1).padStart(2, "0")}</span>
                                                                             <span class="music-eq" aria-hidden="true">
                                                                                    <i />
                                                                                    <i />
                                                                                    <i />
                                                                             </span>
                                                                             <span class="music-hover-play" aria-hidden="true">
                                                                                    <Icon name={isPlaying() ? "pause" : "play"} size={13} />
                                                                             </span>
                                                                      </span>

                                                                      <div class="music-title-cell">
                                                                             <TrackCover track={track} size={38} />
                                                                             <div class="music-copy">
                                                                                    <span class="music-title">{track.title}</span>
                                                                                    <span class="music-artist">{track.artist}</span>
                                                                             </div>
                                                                      </div>

                                                                      <span class="music-album">{track.album}</span>
                                                                      <span class="music-added">{formatDate(track.createdAt)}</span>
                                                                      <span class="music-duration">{formatDuration(track.duration)}</span>

                                                                      <span class="music-row-actions">
                                                                             <button
                                                                                    type="button"
                                                                                    class="music-remove"
                                                                                    onClick={(event) => {
                                                                                           event.stopPropagation();
                                                                                           setDeleteTracks([track]);
                                                                                    }}
                                                                                    onKeyDown={(event) => event.stopPropagation()}
                                                                                    aria-label={`Remove ${track.title}`}
                                                                                    title={`Remove ${track.title}`}
                                                                             >
                                                                                    <Icon name="trash" size={14} />
                                                                             </button>
                                                                      </span>
                                                               </div>
                                                        );
                                                 }}
                                          </For>
                                   </div>
                            </Show>

                            <Pagination
                                   label="Music pages"
                                   page={currentPage()}
                                   pageCount={pageCount()}
                                   pageSize={pageSize()}
                                   total={props.tracks.length}
                                   onPage={goToPage}
                                   onPageSize={choosePageSize}
                            />
                     </Show>

                     <Show when={selectedTracks().length > 0}>
                            <div class="selection-bar music-selection" role="toolbar" aria-label="Track selection actions">
                                   <span class="selection-count">
                                          {allSelected()
                                                 ? `All ${props.tracks.length} selected`
                                                 : `${selectedTracks().length} selected`}
                                   </span>
                                   <button
                                          type="button"
                                          class="selection-btn selection-all"
                                          onClick={allSelected() ? clearSelection : selectAll}
                                          aria-label={allSelected() ? "Deselect all tracks" : "Select all tracks"}
                                   >
                                          <Icon name={allSelected() ? "close" : "check"} size={13} />
                                          <span class="selection-label">{allSelected() ? "Deselect all" : "Select all"}</span>
                                   </button>
                                   <span class="selection-rule" />
                                   <button
                                          type="button"
                                          class="selection-btn selection-play"
                                          onClick={playSelected}
                                          aria-label="Play selected tracks"
                                   >
                                          <Icon name="play" size={12} />
                                          <span class="selection-label">Play</span>
                                   </button>
                                   <button
                                          type="button"
                                          class="selection-btn"
                                          onClick={() => setEditorTracks(selectedTracks())}
                                          aria-label="Edit selected tracks"
                                   >
                                          <Icon name="pencil" size={14} />
                                          <span class="selection-label">Edit</span>
                                   </button>
                                   <button
                                          type="button"
                                          class="selection-btn selection-danger"
                                          onClick={() => setDeleteTracks(selectedTracks())}
                                          aria-label="Delete selected tracks"
                                   >
                                          <Icon name="trash" size={14} />
                                          <span class="selection-label">Delete</span>
                                   </button>
                                   <button
                                          type="button"
                                          class="selection-clear"
                                          onClick={clearSelection}
                                          aria-label="Clear track selection"
                                   >
                                          <Icon name="close" size={14} />
                                   </button>
                            </div>
                     </Show>

                     <Show when={editorTracks()}>
                            {(tracks) => (
                                   <TrackEditor
                                          tracks={tracks()}
                                          onClose={() => setEditorTracks(null)}
                                          onSave={(patch: TrackMetadataPatch) => {
                                                 const selected = tracks();
                                                 const ids = new Array<string>(selected.length);
                                                 for (let index = 0; index < selected.length; index += 1) {
                                                        ids[index] = selected[index].id;
                                                 }
                                                 return updateMusicTracks(ids, patch);
                                          }}
                                   />
                            )}
                     </Show>

                     <Show when={deleteTracks()}>
                            {(tracks) => (
                                   <ConfirmDialog
                                          title={tracks().length === 1 ? "Remove this track?" : `Remove ${tracks().length} tracks?`}
                                          text={
                                                 tracks().length === 1
                                                        ? `“${tracks()[0].title}” will be removed from your music library.`
                                                        : "They will be removed from your music library."
                                          }
                                          confirmLabel={tracks().length === 1 ? "Remove track" : "Remove tracks"}
                                          onCancel={() => setDeleteTracks(null)}
                                          onConfirm={() => void confirmDelete()}
                                   />
                            )}
                     </Show>
              </>
       );
}
