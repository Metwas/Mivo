import { createSignal } from "solid-js";
import { apiFetch, apiForm, apiJson, getApiBase, resolveContentUrl } from "./api";
import { collectionName } from "./collections";
import {
       mediaKindFromFile,
       readImageDimensions,
       readVideoDetails,
} from "./fileMeta";
import { stripExtension } from "./format";
import { notify } from "./toast";
import type { ArtSlot, MediaItem, MediaKind } from "./types";

const [items, setItems] = createSignal<MediaItem[]>([]);
const [ready, setReady] = createSignal(false);
const [adding, setAdding] = createSignal(false);

export { items, ready, adding };

let cachedItems: MediaItem[] | undefined;
let cachedItemMap = new Map<string, MediaItem>();

function itemById(id: string): MediaItem | undefined {
       const list = items();
       if (list !== cachedItems) {
              const map = new Map<string, MediaItem>();
              for (let index = 0; index < list.length; index += 1) {
                     const item = list[index];
                     map.set(item.id, item);
              }
              cachedItems = list;
              cachedItemMap = map;
       }
       return cachedItemMap.get(id);
}

function adaptItem(item: MediaItem, base: string): MediaItem {
       return {
              ...item,
              src: resolveContentUrl(item.src, base),
              thumbnail: item.thumbnail ? resolveContentUrl(item.thumbnail, base) : undefined,
              poster: item.poster ? resolveContentUrl(item.poster, base) : undefined,
              cover: item.cover ? resolveContentUrl(item.cover, base) : undefined,
              backdrop: item.backdrop ? resolveContentUrl(item.backdrop, base) : undefined,
       };
}

function replaceItem(updated: MediaItem): MediaItem {
       setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
       return updated;
}

export interface ItemDetails {
       name?: string;
       description?: string | null;
       seriesId?: string | null;
       season?: number | null;
       episode?: number | null;
}

/** Saves movie details: title, description and its place in a series. */
export async function updateItemDetails(id: string, details: ItemDetails): Promise<MediaItem> {
       const base = await getApiBase();
       const data = await apiJson<{ item: MediaItem }>(`/api/media/${id}`, {
              method: "PATCH",
              body: JSON.stringify(details),
       });
       return replaceItem(adaptItem(data.item, base));
}

/** Sets custom poster or backdrop art, or with no file goes back to the video's own frame. */
export async function setItemArt(id: string, slot: ArtSlot, file: File | null): Promise<MediaItem> {
       const base = await getApiBase();
       let data: { item: MediaItem };
       if (file) {
              const form = new FormData();
              form.append("file", file);
              data = await apiForm<{ item: MediaItem }>(`/api/media/${id}/art/${slot}`, form);
       } else {
              data = await apiJson<{ item: MediaItem }>(`/api/media/${id}/art/${slot}`, { method: "DELETE" });
       }
       return replaceItem(adaptItem(data.item, base));
}

async function loadItems(): Promise<void> {
       const [base, data] = await Promise.all([
              getApiBase(),
              apiJson<{ items: MediaItem[] }>("/api/media"),
       ]);
       const adapted: MediaItem[] = [];
       for (let index = 0; index < data.items.length; index += 1) {
              adapted.push(adaptItem(data.items[index], base));
       }
       setItems(adapted);
       watchProcessing();
}

const PROCESSING_POLL_MS = 1_500;
let processingTimer = 0;

/** Where a video is in its server-side conversion. */
export interface Conversion {
       state: "converting" | "queued";
       /** 0 to 1 while converting, once the server knows. */
       progress: number | null;
       /** For queued videos: how many are ahead, counting the one converting now. */
       position: number;
}

const [conversions, setConversions] = createSignal<Map<string, Conversion>>(new Map());

export function conversionOf(id: string): Conversion | undefined {
       return conversions().get(id);
}

/** Short status for a converting video, e.g. "Converting 42%" or "Queued". */
export function conversionLabel(id: string): string {
       const job = conversionOf(id);
       if (!job) return "Converting";
       if (job.state === "queued") return "Queued";
       return job.progress === null ? "Converting" : `Converting ${Math.round(job.progress * 100)}%`;
}

/**
 * Videos converted on the server for playback swap their file when done. While any are converting,
 * poll their progress (a small request) and reload the library once one finishes.
 */
function watchProcessing(): void {
       window.clearTimeout(processingTimer);
       if (!items().some((item) => item.processing)) {
              setConversions(new Map());
              return;
       }
       processingTimer = window.setTimeout(() => void pollProcessing(), PROCESSING_POLL_MS);
}

async function pollProcessing(): Promise<void> {
       try {
              const data = await apiJson<{ processing: string[]; jobs: (Conversion & { id: string })[] }>("/api/media/processing");
              setConversions(new Map(data.jobs.map((job) => [job.id, job])));
              const still = new Set(data.processing);
              const finished = items().filter((item) => item.processing && !still.has(item.id));
              if (finished.length > 0) {
                     await loadItems();
                     const byId = new Map(items().map((item) => [item.id, item]));
                     const failed = finished.filter((item) => byId.get(item.id)?.conversionFailed);
                     const ready = finished.filter((item) => !byId.get(item.id)?.conversionFailed);
                     if (ready.length > 0) {
                            notify(ready.length === 1 ? `${ready[0].name} is ready to play` : `${ready.length} videos are ready to play`, "accent");
                     }
                     if (failed.length > 0) {
                            notify(
                                   failed.length === 1
                                          ? `Couldn't convert ${failed[0].name}, so it may not play in the desktop app`
                                          : `Couldn't convert ${failed.length} videos, so they may not play in the desktop app`,
                                   "danger",
                                   6000,
                            );
                     }
                     return;
              }
       } catch {
              // Try again on the next tick.
       }
       watchProcessing();
}

export async function initLibrary(): Promise<void> {
       try {
              await loadItems();
       } finally {
              setReady(true);
       }
}

export async function refreshLibrary(): Promise<void> {
       await loadItems();
}

export function resetLibrary(): void {
       window.clearTimeout(processingTimer);
       setItems([]);
       setReady(false);
       setAdding(false);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
       return new Promise<T>((resolve, reject) => {
              const timer = window.setTimeout(() => reject(new Error(message)), ms);
              promise.then(
                     (value) => {
                            window.clearTimeout(timer);
                            resolve(value);
                     },
                     (error) => {
                            window.clearTimeout(timer);
                            reject(error);
                     },
              );
       });
}

export async function addFiles(
       files: FileList | File[],
       targetCollectionId?: string,
       allowedKinds: MediaKind[] = ["photo", "video"],
): Promise<number> {
       const all = Array.from(files);
       const selected: File[] = [];

       for (let index = 0; index < all.length; index += 1) {
              const file = all[index];
              const kind = mediaKindFromFile(file);

              if (kind !== null && allowedKinds.indexOf(kind) > -1) {
                     selected.push(file);
              }
       }

       if (selected.length === 0) {
              if (allowedKinds.length === 1) {
                     notify(
                            allowedKinds.indexOf("photo") > -1
                                   ? "Choose photos to import into this view"
                                   : "Choose videos to import into this view",
                            "danger",
                     );
              } else {
                     notify("Those files are not photos or videos", "danger");
              }
              return 0;
       }

       if (selected.length < all.length) {
              const skipped = all.length - selected.length;
              notify(
                     skipped === 1
                            ? "1 file was skipped because it does not match this view"
                            : `${skipped} files were skipped because they do not match this view`,
                     "default",
              );
       }

       setAdding(true);

       try {
              let added = 0;
              const imported: MediaItem[] = [];
              const base = await getApiBase();

              for (const file of selected) {
                     try {
                            const kind = mediaKindFromFile(file);
                            if (!kind) continue;

                            let width = 0;
                            let height = 0;
                            let duration: number | undefined;
                            let poster: string | undefined;
                            let playable = true;

                            if (kind === "photo") {
                                   const dimensions = await withTimeout(
                                          readImageDimensions(file),
                                          15_000,
                                          "Image processing timed out",
                                   );
                                   width = dimensions.width;
                                   height = dimensions.height;
                            } else {
                                   const objectUrl = URL.createObjectURL(file);
                                   try {
                                          const details = await withTimeout(
                                                 readVideoDetails(objectUrl),
                                                 20_000,
                                                 "Video processing timed out",
                                          );
                                          width = details.width;
                                          height = details.height;
                                          duration = details.duration;
                                          poster = details.poster;
                                   } catch {
                                          // This browser can't decode the codec (the desktop app has no
                                          // H.264/HEVC). The server reads size, length and poster, and
                                          // converts the video to a format every client can play.
                                          playable = false;
                                   } finally {
                                          URL.revokeObjectURL(objectUrl);
                                   }
                            }

                            const form = new FormData();
                            form.append("file", file);
                            form.append("kind", kind);
                            form.append("name", stripExtension(file.name));
                            form.append("width", String(width));
                            form.append("height", String(height));
                            form.append("createdAt", String(file.lastModified || Date.now()));
                            if (duration && Number.isFinite(duration)) form.append("duration", String(duration));
                            if (poster) form.append("poster", poster);
                            if (kind === "video") form.append("playable", playable ? "1" : "0");
                            if (targetCollectionId) form.append("collectionId", targetCollectionId);

                            const data = await apiForm<{ item: MediaItem }>("/api/media", form);
                            imported.push(adaptItem(data.item, base));
                            added += 1;
                     } catch (error) {
                            notify(
                                   `Could not import ${file.name}: ${error instanceof Error ? error.message : "unknown error"}`,
                                   "danger",
                            );
                     }
              }

              if (imported.length > 0) {
                     const snapshot = new Array<MediaItem>(imported.length);
                     for (let index = 0; index < imported.length; index += 1) {
                            snapshot[index] = imported[imported.length - 1 - index];
                     }
                     setItems((current) => {
                            const next = new Array<MediaItem>(snapshot.length + current.length);
                            for (let index = 0; index < snapshot.length; index += 1) next[index] = snapshot[index];
                            for (let index = 0; index < current.length; index += 1) {
                                   next[snapshot.length + index] = current[index];
                            }
                            return next;
                     });
                     watchProcessing();

                     const destination = targetCollectionId ? collectionName(targetCollectionId) : "your library";

                     notify(
                            added === 1 ? `1 item added to ${destination}` : `${added} items added to ${destination}`,
                            "accent",
                     );
              }

              return added;
       } finally {
              setAdding(false);
       }
}

function notifyFavorite(count: number, favorite: boolean): void {
       if (favorite) {
              notify(count === 1 ? "Added to favorites" : `${count} items added to favorites`, "accent");
       } else {
              notify(count === 1 ? "Removed from favorites" : `${count} items removed from favorites`);
       }
}

export async function setFavorite(ids: string[], favorite: boolean): Promise<void> {
       if (ids.length === 0) {
              return;
       }

       setItems((current) => {
              const l: number = current.length;
              let i: number = 0;

              const next = new Array<MediaItem>(l);

              for (; i < l; ++i) {
                     const item = current[i];
                     next[i] = ids.indexOf(item.id) > -1 ? {
                            ...item,
                            favorite
                     } : item;
              }

              return next;
       });

       try {
              await apiFetch("/api/media/bulk", {
                     method: "POST",
                     body: JSON.stringify({ ids, favorite }),
              });

              notifyFavorite(ids.length, favorite);

       } catch (error) {
              await refreshLibrary();
              notify(error instanceof Error ? error.message : "Could not update favorites", "danger");
       }
}

export function toggleFavorite(id: string): void {
       const item = itemById(id);
       if (!item) return;
       void setFavorite([id], !item.favorite);
}

export async function renameItem(id: string, name: string): Promise<MediaItem> {
       const base = await getApiBase();
       const data = await apiJson<{ item: MediaItem }>(`/api/media/${id}`, {
              method: "PATCH",
              body: JSON.stringify({ name }),
       });
       const updated = adaptItem(data.item, base);
       setItems((current) => current.map((item) => (item.id === id ? updated : item)));
       return updated;
}

export async function removeItems(ids: string[]): Promise<void> {
       if (ids.length === 0) return;
       const idSet = new Set(ids);
       const currentItems = items();
       const removed: MediaItem[] = [];
       for (let index = 0; index < currentItems.length; index += 1) {
              if (idSet.has(currentItems[index].id)) removed.push(currentItems[index]);
       }
       setItems((current) => {
              const next: MediaItem[] = [];
              for (let index = 0; index < current.length; index += 1) {
                     if (!idSet.has(current[index].id)) next.push(current[index]);
              }
              return next;
       });

       try {
              await apiFetch("/api/media/delete", {
                     method: "POST",
                     body: JSON.stringify({ ids }),
              });
              notify(
                     removed.length === 1 ? "1 item removed" : `${removed.length} items removed`,
                     "default",
              );
       } catch (error) {
              await refreshLibrary();
              notify(error instanceof Error ? error.message : "Could not remove media", "danger");
       }
}

export async function moveItemsToCollection(ids: string[], collectionId: string): Promise<void> {
       if (ids.length === 0) return;
       const idSet = new Set(ids);
       const currentItems = items();
       const moving: MediaItem[] = [];
       for (let index = 0; index < currentItems.length; index += 1) {
              const item = currentItems[index];
              if (idSet.has(item.id) && item.collectionId !== collectionId) moving.push(item);
       }
       if (moving.length === 0) return;

       setItems((current) => {
              const next = new Array<MediaItem>(current.length);
              for (let index = 0; index < current.length; index += 1) {
                     const item = current[index];
                     next[index] = idSet.has(item.id) ? { ...item, collectionId } : item;
              }
              return next;
       });

       try {
              await apiFetch("/api/media/bulk", {
                     method: "POST",
                     body: JSON.stringify({ ids, collectionId }),
              });
              notify(
                     moving.length === 1
                            ? `Moved 1 item to ${collectionName(collectionId)}`
                            : `Moved ${moving.length} items to ${collectionName(collectionId)}`,
                     "accent",
              );
       } catch (error) {
              await refreshLibrary();
              notify(error instanceof Error ? error.message : "Could not move items", "danger");
       }
}
