import { createHmac } from "node:crypto";
import { config, MEDIA_TOKEN_TTL } from "./config";
import type { CollectionRow, MediaRow, SeriesRow, TrackRow } from "./db";

function safeJson<T>(value: string | null): T | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

function signature(payload: string): string {
  return createHmac("sha256", config.secret).update(payload).digest("base64url");
}

export type FileKind = "media" | "thumb" | "track" | "cover" | "backdrop" | "series-cover" | "series-backdrop";

export function signFileToken(
  kind: FileKind,
  id: string,
  userId: string,
  expiresAt = Date.now() + MEDIA_TOKEN_TTL,
): string {
  const payload = `${kind}.${id}.${userId}.${expiresAt}`;
  return `${expiresAt}.${signature(payload)}`;
}

export function verifyFileToken(
  kind: FileKind,
  id: string,
  userId: string,
  token: string,
): boolean {
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expiresAt = Number(token.slice(0, dot));
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const payload = `${kind}.${id}.${userId}.${expiresAt}`;
  return signature(payload) === token.slice(dot + 1);
}

function filePath(kind: FileKind, row: MediaRow | TrackRow | SeriesRow, version?: string | null): string {
  // Custom art is stored under a new key each time it changes, so the key also busts caches.
  const suffix = version ? `&v=${encodeURIComponent(version.slice(-12))}` : "";
  return `/api/files/${kind}/${row.id}?token=${signFileToken(kind, row.id, row.user_id)}${suffix}`;
}

export function serializeSeries(row: SeriesRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    cover: row.cover_key ? filePath("series-cover", row, row.cover_key) : undefined,
    backdrop: row.backdrop_key ? filePath("series-backdrop", row, row.backdrop_key) : undefined,
    createdAt: row.created_at,
  };
}

export interface SerializedCollection {
  id: string;
  name: string;
  color: string;
  secure: boolean;
  system: boolean;
  locked: boolean;
  createdAt: number;
}

export function serializeCollection(
  row: CollectionRow,
  unlocked: Set<string>,
): SerializedCollection {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    secure: Boolean(row.secure),
    system: Boolean(row.system),
    locked: Boolean(row.secure) && !unlocked.has(row.id),
    createdAt: row.created_at,
  };
}

export function serializeMedia(row: MediaRow) {
  // The file can be swapped for a playback copy under the same id; versioning the URL by
  // format keeps browsers from replaying a cached original.
  const src = row.demo
    ? (row.demo_path ?? "")
    : `${filePath("media", row)}&v=${row.mime.split("/")[1] ?? ""}`;

  // Demo video posters double as thumbnails. Uploaded media gets a generated
  // thumbnail in the storage adapter; legacy rows may still carry a data URL.
  const thumbnail = row.demo
    ? (row.demo_poster ?? undefined)
    : row.thumb_key
      ? filePath("thumb", row)
      : row.kind === "video"
        ? (row.poster ?? undefined)
        : undefined;
  const poster = row.demo
    ? (row.demo_poster ?? undefined)
    : row.kind === "video"
      ? (row.thumb_key ? thumbnail : (row.poster ?? undefined))
      : undefined;

  return {
    id: row.id,
    kind: row.kind === "video" ? "video" : "photo",
    name: row.name,
    src,
    thumbnail,
    poster,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    createdAt: row.created_at,
    collectionId: row.collection_id,
    duration: row.duration ?? undefined,
    exif: safeJson<Record<string, string | number>>(row.exif),
    credit: safeJson<{ name: string; url: string }>(row.credit),
    favorite: Boolean(row.favorite),
    demo: Boolean(row.demo),
    processing: row.processing === 1,
    conversionFailed: row.processing === 2 || undefined,
    description: row.description ?? undefined,
    cover: row.cover_key ? filePath("cover", row, row.cover_key) : undefined,
    backdrop: row.backdrop_key ? filePath("backdrop", row, row.backdrop_key) : undefined,
    seriesId: row.series_id ?? undefined,
    season: row.season ?? undefined,
    episode: row.episode ?? undefined,
  };
}

export function serializeTrack(row: TrackRow) {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    src: row.demo ? (row.demo_path ?? "") : filePath("track", row),
    duration: row.duration,
    bytes: row.bytes,
    createdAt: row.created_at,
    color: row.color,
    demo: Boolean(row.demo),
  };
}
