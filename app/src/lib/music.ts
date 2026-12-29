import { createSignal } from "solid-js";
import { apiFetch, apiForm, apiJson, getApiBase, resolveContentUrl } from "./api";
import { coverColorFor, readAudioDuration, trackName } from "./fileMeta";
import { removeTracksFromQueue, updateQueuedTracks } from "./player";
import { notify } from "./toast";
import type { Track } from "./types";

const AUDIO_EXTENSIONS = new Set(["mp3", "m4a", "aac", "wav", "flac", "ogg", "oga", "opus", "weba"]);

const [tracks, setTracks] = createSignal<Track[]>([]);
const [addingMusic, setAddingMusic] = createSignal(false);

export { tracks as musicTracks, addingMusic };

export function isAudioFile(file: File): boolean {
       if (file.type.startsWith("audio/")) return true;
       const index = file.name.lastIndexOf(".");
       if (index < 0) return false;
       return AUDIO_EXTENSIONS.has(file.name.slice(index + 1).toLowerCase());
}

function adaptTrack(track: Track, base: string): Track {
       return { ...track, src: resolveContentUrl(track.src, base) };
}

export async function initMusic(): Promise<void> {
       const [base, data] = await Promise.all([
              getApiBase(),
              apiJson<{ tracks: Track[] }>("/api/tracks"),
       ]);
       const adapted: Track[] = [];
       for (let index = 0; index < data.tracks.length; index += 1) {
              adapted.push(adaptTrack(data.tracks[index], base));
       }
       setTracks(adapted);
}

export async function refreshMusic(): Promise<void> {
       const [base, data] = await Promise.all([
              getApiBase(),
              apiJson<{ tracks: Track[] }>("/api/tracks"),
       ]);
       const adapted: Track[] = [];
       for (let index = 0; index < data.tracks.length; index += 1) {
              adapted.push(adaptTrack(data.tracks[index], base));
       }
       setTracks(adapted);
}

export function resetMusic(): void {
       setTracks([]);
       setAddingMusic(false);
}

export async function addMusicFiles(files: FileList | File[]): Promise<number> {
       const all = Array.from(files);
       const selected: File[] = [];
       for (let index = 0; index < all.length; index += 1) {
              if (isAudioFile(all[index])) selected.push(all[index]);
       }
       if (selected.length === 0) {
              notify("Those files are not audio tracks", "danger");
              return 0;
       }

       setAddingMusic(true);
       try {
              let added = 0;
              const imported: Track[] = [];
              const base = await getApiBase();

              for (const file of selected) {
                     const objectUrl = URL.createObjectURL(file);
                     try {
                            const duration = await readAudioDuration(objectUrl);
                            const { title, artist, album } = trackName(file.name);
                            const form = new FormData();
                            form.append("file", file);
                            form.append("title", title);
                            form.append("artist", artist);
                            form.append("album", album);
                            form.append("duration", String(duration));
                            form.append("createdAt", String(file.lastModified || Date.now()));
                            form.append("color", coverColorFor(title, artist));

                            const data = await apiForm<{ track: Track }>("/api/tracks", form);
                            imported.push(adaptTrack(data.track, base));
                            added += 1;
                     } catch (error) {
                            notify(
                                   `Could not import ${file.name}: ${error instanceof Error ? error.message : "unknown error"}`,
                                   "danger",
                            );
                     } finally {
                            URL.revokeObjectURL(objectUrl);
                     }
              }

              if (imported.length > 0) {
                     const snapshot = new Array<Track>(imported.length);
                     for (let index = 0; index < imported.length; index += 1) {
                            snapshot[index] = imported[imported.length - 1 - index];
                     }
                     setTracks((current) => {
                            const next = new Array<Track>(snapshot.length + current.length);
                            for (let index = 0; index < snapshot.length; index += 1) next[index] = snapshot[index];
                            for (let index = 0; index < current.length; index += 1) {
                                   next[snapshot.length + index] = current[index];
                            }
                            return next;
                     });

                     notify(
                            added === 1 ? "1 track added to your music library" : `${added} tracks added to your music library`,
                            "accent",
                     );
              }

              return added;
       } finally {
              setAddingMusic(false);
       }
}

export interface TrackMetadataPatch {
       title?: string;
       artist?: string;
       album?: string;
}

export async function updateMusicTracks(
       ids: string[],
       patch: TrackMetadataPatch,
): Promise<void> {
       if (ids.length === 0) return;
       const currentTracks = tracks();
       const byId = new Map<string, Track>();
       for (let index = 0; index < currentTracks.length; index += 1) {
              const track = currentTracks[index];
              byId.set(track.id, track);
       }

       const changed: Track[] = [];
       const seen = new Set<string>();

       try {
              for (let index = 0; index < ids.length; index += 1) {
                     const id = ids[index];
                     if (seen.has(id)) continue;
                     seen.add(id);
                     const local = byId.get(id);
                     if (!local) continue;
                     const data = await apiJson<{ track: Track }>(`/api/tracks/${id}`, {
                            method: "PATCH",
                            body: JSON.stringify(patch),
                     });
                     changed.push({
                            ...local,
                            title: data.track.title,
                            artist: data.track.artist,
                            album: data.track.album,
                     });
              }

              if (changed.length > 0) {
                     const changedMap = new Map<string, Track>();
                     for (let index = 0; index < changed.length; index += 1) {
                            const track = changed[index];
                            changedMap.set(track.id, track);
                     }
                     setTracks((current) => {
                            const next = new Array<Track>(current.length);
                            for (let index = 0; index < current.length; index += 1) {
                                   const track = current[index];
                                   next[index] = changedMap.get(track.id) ?? track;
                            }
                            return next;
                     });
                     updateQueuedTracks(changed);
              }

              notify(
                     changed.length === 1 ? "Track details updated" : `${changed.length} tracks updated`,
                     "accent",
              );
       } catch (error) {
              await refreshMusic();
              throw error;
       }
}

export async function removeMusicTracks(ids: string[]): Promise<void> {
       if (ids.length === 0) return;
       const idSet = new Set<string>();
       for (let index = 0; index < ids.length; index += 1) idSet.add(ids[index]);

       const currentTracks = tracks();
       const removed: Track[] = [];
       for (let index = 0; index < currentTracks.length; index += 1) {
              if (idSet.has(currentTracks[index].id)) removed.push(currentTracks[index]);
       }
       if (removed.length === 0) return;

       try {
              await apiFetch("/api/tracks/delete", {
                     method: "POST",
                     body: JSON.stringify({ ids }),
              });
              setTracks((current) => {
                     const next: Track[] = [];
                     for (let index = 0; index < current.length; index += 1) {
                            if (!idSet.has(current[index].id)) next.push(current[index]);
                     }
                     return next;
              });
              removeTracksFromQueue(idSet);
              notify(removed.length === 1 ? "1 track removed" : `${removed.length} tracks removed`);
       } catch (error) {
              await refreshMusic();
              notify(error instanceof Error ? error.message : "Could not remove tracks", "danger");
       }
}

export function totalTrackDuration(list = tracks()): number {
       let total = 0;
       for (let index = 0; index < list.length; index += 1) total += list[index].duration;
       return total;
}
