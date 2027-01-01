import { randomUUID } from "node:crypto";
import path from "node:path";
import { existsSync } from "node:fs";
import {
       authenticate,
       createSession,
       createUser,
       deleteSession,
       findUserByEmail,
       findUserById,
       hashPassword,
       normalizeEmail,
       purgeExpiredSessions,
       takeRefreshedToken,
       verifyPassword,
       type AuthContext,
} from "./auth";
import { getCalendar, saveCalendar } from "./calendar";
import { config, paths } from "./config";
import { handleDesktopUpdate } from "./desktopUpdate";
import { ConvertError, convertMedia, saveEditedPhoto } from "./convert";
import {
       db,
       publicUser,
       type CollectionRow,
       type MediaRow,
       type SeriesRow,
       type TrackRow,
} from "./db";
import {
       serializeCollection,
       serializeMedia,
       serializeSeries,
       serializeTrack,
       verifyFileToken,
       type FileKind,
} from "./serialize";
import {
       RADIO_STATIONS,
       radioStationById,
       serializeRadioStation,
} from "./radio";

import { storage } from "./storage";
import { createArt, createThumbnail, decodeImageDataUrl, THUMBNAIL_MIME } from "./thumbnail";
import { playbackJobs, queuePlaybackCopy, resumePlaybackCopies } from "./playback";
import { probeVideo } from "./videoProbe";
import { VERSION } from "./version";

const DEFAULT_ORIGINS = [
       "http://localhost:5173",
       "http://127.0.0.1:5173",
       // Stable loopback origin used by the bundled desktop shell.
       "http://localhost:47820",
       "http://127.0.0.1:47820",
];

function corsHeaders(request: Request): Record<string, string> {
       const origin = request.headers.get("origin");
       if (!origin) return {};
       const allowed = DEFAULT_ORIGINS.includes(origin) || config.webOrigins.includes(origin);
       if (!allowed) return {};
       return {
              "Access-Control-Allow-Origin": origin,
              Vary: "Origin",
              "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
              "Access-Control-Allow-Headers": "Authorization,Content-Type,Range",
              "Access-Control-Expose-Headers":
                     "Content-Length,Content-Range,Accept-Ranges,X-Mivo-Token",
              "Access-Control-Max-Age": "86400",
              ...(request.headers.get("access-control-request-private-network") === "true"
                     ? { "Access-Control-Allow-Private-Network": "true" }
                     : {}),
       };
}

function json(
       request: Request,
       data: unknown,
       status = 200,
       extra: Record<string, string> = {},
): Response {
       return new Response(JSON.stringify(data), {
              status,
              headers: {
                     "Content-Type": "application/json; charset=utf-8",
                     "X-Content-Type-Options": "nosniff",
                     ...corsHeaders(request),
                     ...extra,
              },
       });
}

function fail(request: Request, message: string, status = 400): Response {
       return json(request, { error: message }, status);
}

function ownedSeries(userId: string, id: string): SeriesRow | null {
       return db.query<SeriesRow, [string, string]>("SELECT * FROM series WHERE user_id = ? AND id = ?").get(userId, id);
}

async function readJson<T>(request: Request): Promise<T | null> {
       try {
              return (await request.json()) as T;
       } catch {
              return null;
       }
}

function getAuth(request: Request): AuthContext | Response {
       const auth = authenticate(request);
       if (!auth) return fail(request, "Authentication required", 401);
       return auth;
}

function unlockedCollections(sessionId: string): Set<string> {
       const rows = db
              .query<{ collection_id: string }, [string]>(
                     "SELECT collection_id FROM collection_unlocks WHERE session_id = ?",
              )
              .all(sessionId);
       return new Set(rows.map((row) => row.collection_id));
}

function collectionList(userId: string, sessionId: string) {
       const rows = db
              .query<CollectionRow, [string]>(
                     "SELECT * FROM collections WHERE user_id = ? ORDER BY system ASC, created_at ASC",
              )
              .all(userId);
       const unlocked = unlockedCollections(sessionId);
       return rows.map((row) => serializeCollection(row, unlocked));
}

function mediaList(userId: string, sessionId: string) {
       const rows = db
              .query<MediaRow, [string, string]>(
                     `SELECT m.* FROM media m
       LEFT JOIN collections c ON c.id = m.collection_id
       WHERE m.user_id = ?
         AND (m.collection_id IS NULL OR c.secure = 0 OR EXISTS (
           SELECT 1 FROM collection_unlocks u
           WHERE u.session_id = ? AND u.collection_id = c.id
         ))
       ORDER BY m.created_at DESC`,
              )
              .all(userId, sessionId);
       return rows.map(serializeMedia);
}

function trackList(userId: string) {
       const rows = db
              .query<TrackRow, [string]>("SELECT * FROM tracks WHERE user_id = ? ORDER BY created_at DESC")
              .all(userId);
       return rows.map(serializeTrack);
}

function ownedCollection(userId: string, id: string): CollectionRow | null {
       return (
              db
                     .query<CollectionRow, [string, string]>(
                            "SELECT * FROM collections WHERE id = ? AND user_id = ?",
                     )
                     .get(id, userId) ?? null
       );
}

function isCollectionLocked(collection: CollectionRow, sessionId: string): boolean {
       if (!collection.secure) return false;
       return !unlockedCollections(sessionId).has(collection.id);
}

function mediaMime(file: File): string {
       if (file.type) return file.type;
       const ext = file.name.split(".").pop()?.toLowerCase();
       if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
       if (ext === "png") return "image/png";
       if (ext === "webp") return "image/webp";
       if (ext === "avif") return "image/avif";
       if (ext === "gif") return "image/gif";
       if (ext === "bmp") return "image/bmp";
       if (ext === "heic") return "image/heic";
       if (ext === "heif") return "image/heif";
       if (ext === "mp4") return "video/mp4";
       if (ext === "webm") return "video/webm";
       if (ext === "mov") return "video/quicktime";
       if (ext === "m4v") return "video/x-m4v";
       if (ext === "ogv") return "video/ogg";
       if (ext === "mkv") return "video/x-matroska";
       if (ext === "mp3") return "audio/mpeg";
       if (ext === "wav") return "audio/wav";
       if (ext === "m4a") return "audio/mp4";
       if (ext === "aac") return "audio/aac";
       if (ext === "flac") return "audio/flac";
       if (ext === "ogg" || ext === "oga" || ext === "opus") return "audio/ogg";
       return "application/octet-stream";
}

function extensionFor(name: string, mime: string): string {
       const ext = name.split(".").pop()?.toLowerCase();
       if (ext && /^[a-z0-9]{2,5}$/.test(ext)) return ext;
       if (mime === "image/jpeg") return "jpg";
       if (mime === "image/png") return "png";
       if (mime === "image/webp") return "webp";
       if (mime === "video/mp4") return "mp4";
       if (mime === "video/webm") return "webm";
       if (mime === "audio/mpeg") return "mp3";
       if (mime === "audio/wav") return "wav";
       if (mime === "audio/ogg") return "ogg";
       return "bin";
}

const FILE_KINDS = new Set<FileKind>(["media", "thumb", "track", "cover", "backdrop", "series-cover", "series-backdrop"]);

/** The stored file a link points at, with the owner used to check its token. */
interface FileRecord {
       key: string | null;
       userId: string;
       id: string;
       mime: string;
       /** For downloads. */
       filename: string;
       demo?: boolean;
}

function fileRecord(kind: FileKind, id: string): FileRecord | null {
       if (kind === "track") {
              const row = db.query<TrackRow, [string]>("SELECT * FROM tracks WHERE id = ?").get(id);
              return row && { key: row.storage_key, userId: row.user_id, id: row.id, mime: row.mime, filename: row.title, demo: Boolean(row.demo) };
       }
       if (kind === "series-cover" || kind === "series-backdrop") {
              const row = db.query<SeriesRow, [string]>("SELECT * FROM series WHERE id = ?").get(id);
              return row && { key: kind === "series-cover" ? row.cover_key : row.backdrop_key, userId: row.user_id, id: row.id, mime: "image/jpeg", filename: row.title };
       }
       const row = db.query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?").get(id);
       if (!row) return null;
       const key =
              kind === "thumb" ? row.thumb_key : kind === "cover" ? row.cover_key : kind === "backdrop" ? row.backdrop_key : row.storage_key;
       const art = kind === "cover" || kind === "backdrop";
       // Custom art is the user's own upload, even on a demo item.
       return { key, userId: row.user_id, id: row.id, mime: art ? "image/jpeg" : row.mime, filename: row.name, demo: Boolean(row.demo) && !art };
}

async function serveFile(request: Request, kind: FileKind, id: string): Promise<Response> {
       const url = new URL(request.url);
       const token = url.searchParams.get("token") ?? "";
       const row = fileRecord(kind, id);
       if (!row) return fail(request, "File not found", 404);
       if (row.demo) return fail(request, "Demo assets are served from the app", 404);

       const storageKey = row.key;
       if (!storageKey) return fail(request, "File missing", 404);
       if (!verifyFileToken(kind, row.id, row.userId, token)) {
              return fail(request, "Invalid or expired file token", 403);
       }

       const headers = new Headers(corsHeaders(request));
       const rangeHeader = request.headers.get("range");
       let start = 0;
       let end = 0;
       let range: { start: number; end: number } | undefined;

       const full = await storage.get(storageKey);
       if (!full) return fail(request, "File missing", 404);
       const size = full.size;

       if (rangeHeader) {
              const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
              if (match) {
                     start = match[1] ? Number(match[1]) : 0;
                     end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
                     if (start > end || start >= size) {
                            headers.set("Content-Range", `bytes */${size}`);
                            return new Response(null, { status: 416, headers });
                     }
                     range = { start, end };
              }
       }

       const object = range ? await storage.get(storageKey, range) : full;
       if (!object) return fail(request, "File missing", 404);

       const length = range ? end - start + 1 : size;
       headers.set(
              "Content-Type",
              kind === "thumb" ? THUMBNAIL_MIME : row.mime || "application/octet-stream",
       );
       headers.set("Content-Length", String(length));
       headers.set("Accept-Ranges", "bytes");
       headers.set("Cache-Control", "private, max-age=3600");
       headers.set("X-Content-Type-Options", "nosniff");
       if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
       if (url.searchParams.get("download") === "1") {
              const filename = row.filename;
              headers.set(
                     "Content-Disposition",
                     `attachment; filename="${encodeURIComponent(filename || "mivo")}"`,
              );
       }

       if (request.method === "HEAD") {
              return new Response(null, { status: range ? 206 : 200, headers });
       }
       return new Response(object.stream, { status: range ? 206 : 200, headers });
}

async function proxyRadioStream(request: Request, id: string): Promise<Response> {
       const station = radioStationById(id);
       if (!station) return fail(request, "Radio station not found", 404);

       const headers = new Headers(corsHeaders(request));
       headers.set("Content-Type", "audio/mpeg");
       headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
       headers.set("Pragma", "no-cache");
       headers.set("Accept-Ranges", "none");
       headers.set("X-Content-Type-Options", "nosniff");
       headers.set("Cross-Origin-Resource-Policy", "cross-origin");

       if (request.method === "HEAD") {
              return new Response(null, { status: 200, headers });
       }

       const controller = new AbortController();
       const abort = () => controller.abort();
       request.signal.addEventListener("abort", abort, { once: true });

       try {
              const upstream = await fetch(station.streamUrl, {
                     redirect: "follow",
                     signal: controller.signal,
                     headers: {
                            Accept: "audio/mpeg,audio/*;q=0.9,*/*;q=0.5",
                            "Icy-MetaData": "0",
                            "User-Agent": "Mivo/0.2",
                     },
              });

              if (!upstream.ok || !upstream.body) {
                     request.signal.removeEventListener("abort", abort);
                     return fail(request, "Radio stream is unavailable", 502);
              }

              const contentType = upstream.headers.get("content-type");
              if (contentType?.startsWith("audio/")) {
                     headers.set("Content-Type", contentType);
              }

              return new Response(upstream.body, { status: 200, headers });
       } catch (error) {
              request.signal.removeEventListener("abort", abort);
              if (controller.signal.aborted) {
                     return new Response(null, { status: 204, headers });
              }
              console.warn(
                     `[mivo] Radio stream failed (${station.id}):`,
                     error instanceof Error ? error.message : error,
              );
              return fail(request, "Radio stream is unavailable", 502);
       }
}

async function handleApi(request: Request): Promise<Response> {
       const url = new URL(request.url);
       const pathname = url.pathname;
       const method = request.method.toUpperCase();

       if (method === "OPTIONS") {
              const headers = corsHeaders(request);
              if (Object.keys(headers).length === 0 && request.headers.get("origin")) {
                     return new Response(null, { status: 403 });
              }
              return new Response(null, { status: 204, headers });
       }

       if (pathname === "/api/desktop/update" || pathname.startsWith("/api/desktop/update/")) {
              return handleDesktopUpdate(request, url);
       }

       if (pathname === "/api/health") {
              return json(request, {
                     ok: true,
                     service: "mivo",
                     version: VERSION,
                     storage: config.storage.driver,
                     demo: config.seedDemo,
              });
       }

       if (pathname === "/api/config" && method === "GET") {
              return json(request, {
                     demoEnabled: config.seedDemo,
                     demoEmail: config.demoEmail,
                     demoPassword: config.demoPassword,
              });
       }

       if (pathname === "/api/auth/register" && method === "POST") {
              const body = await readJson<{ email?: string; password?: string; name?: string }>(request);
              const email = normalizeEmail(body?.email ?? "");
              const password = body?.password ?? "";
              const name = (body?.name ?? "").trim() || email.split("@")[0];

              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(request, "Enter a valid email");
              if (password.length < 8) return fail(request, "Use at least 8 characters for the password");
              if (findUserByEmail(email)) return fail(request, "An account with that email already exists", 409);

              const user = createUser(email, name.slice(0, 80), await hashPassword(password));

              const { token } = createSession(user.id);
              return json(request, { token, user: publicUser(user) }, 201);
       }

       if (pathname === "/api/auth/login" && method === "POST") {
              const body = await readJson<{ email?: string; password?: string }>(request);
              const email = normalizeEmail(body?.email ?? "");
              const password = body?.password ?? "";
              const user = findUserByEmail(email);
              if (!user || !(await verifyPassword(password, user.password_hash))) {
                     return fail(request, "Incorrect email or password", 401);
              }
              const { token } = createSession(user.id);
              return json(request, { token, user: publicUser(user) });
       }

       const auth = authenticate(request);

       if (pathname === "/api/auth/me" && method === "GET") {
              if (!auth) return fail(request, "Authentication required", 401);
              const fresh = findUserById(auth.user.id) ?? auth.user;
              return json(request, { user: publicUser(fresh) });
       }

       if (pathname === "/api/profile" && method === "PATCH") {
              if (!auth) return fail(request, "Authentication required", 401);
              const body = await readJson<{ name?: string; avatar?: string | null }>(request);
              if (!body) return fail(request, "Invalid request");

              const current = findUserById(auth.user.id);
              if (!current) return fail(request, "User not found", 404);

              const name = body.name === undefined ? current.name : body.name.trim();
              if (!name || name.length > 80) return fail(request, "Display names must be 1–80 characters");

              let avatar = current.avatar;
              if (body.avatar === null) {
                     avatar = null;
              } else if (body.avatar !== undefined) {
                     if (
                            typeof body.avatar !== "string" ||
                            !/^data:image\/(png|jpeg|webp);base64,/i.test(body.avatar) ||
                            body.avatar.length > 1_500_000
                     ) {
                            return fail(request, "Use a PNG, JPEG, or WebP profile image under 1.5 MB");
                     }
                     avatar = body.avatar;
              }

              db.query("UPDATE users SET name = ?, avatar = ? WHERE id = ?").run(
                     name,
                     avatar,
                     auth.user.id,
              );
              const updated = findUserById(auth.user.id);
              if (!updated) return fail(request, "User not found", 404);
              return json(request, { user: publicUser(updated) });
       }

       if (pathname === "/api/auth/logout" && method === "POST") {
              if (!auth) return fail(request, "Authentication required", 401);
              deleteSession(auth.session.id);
              return json(request, { ok: true });
       }

       const radioStreamMatch = pathname.match(/^\/api\/radio\/stream\/([a-z0-9-]+)$/);
       if (radioStreamMatch && (method === "GET" || method === "HEAD")) {
              return proxyRadioStream(request, radioStreamMatch[1]);
       }

       if (pathname.startsWith("/api/files/")) {
              const parts = pathname.split("/");
              const kind = parts[3];
              const id = parts[4];
              if (FILE_KINDS.has(kind as FileKind) && id) {
                     return serveFile(request, kind as FileKind, id);
              }
              return fail(request, "Not found", 404);
       }

       if (!auth) return fail(request, "Authentication required", 401);

       if (pathname === "/api/radio" && method === "GET") {
              return json(request, { stations: RADIO_STATIONS.map(serializeRadioStation) });
       }

       if (pathname === "/api/collections" && method === "POST") {
              const body = await readJson<{
                     name?: string;
                     color?: string;
                     secure?: boolean;
                     passcode?: string;
              }>(request);
              const name = (body?.name ?? "").trim();
              const color = body?.color ?? "#c9f24a";
              const secure = Boolean(body?.secure);
              const passcode = body?.passcode ?? "";

              if (!name || name.length > 48) return fail(request, "Collection names must be 1–48 characters");
              if (!/^#[0-9a-f]{6}$/i.test(color)) return fail(request, "Invalid collection color");
              if (secure && passcode.length < 4) return fail(request, "Use at least 4 characters for the passcode");

              const duplicate = db
                     .query<{ id: string }, [string, string]>(
                            "SELECT id FROM collections WHERE user_id = ? AND lower(name) = lower(?)",
                     )
                     .get(auth.user.id, name);
              if (duplicate) return fail(request, "A collection with that name already exists", 409);

              const id = randomUUID();
              db.query(
                     `INSERT INTO collections (id, user_id, name, color, secure, passcode_hash, system, slug, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
              ).run(
                     id,
                     auth.user.id,
                     name,
                     color.toLowerCase(),
                     secure ? 1 : 0,
                     secure ? await hashPassword(passcode) : null,
                     Date.now(),
              );

              if (secure) {
                     db.query(
                            "INSERT OR REPLACE INTO collection_unlocks (session_id, collection_id, created_at) VALUES (?, ?, ?)",
                     ).run(auth.session.id, id, Date.now());
              }

              const row = ownedCollection(auth.user.id, id);
              if (!row) return fail(request, "Could not create collection", 500);
              return json(
                     request,
                     { collection: serializeCollection(row, unlockedCollections(auth.session.id)) },
                     201,
              );
       }

       if (pathname === "/api/calendar" && method === "GET") {
              return json(request, getCalendar(auth.user.id));
       }

       if (pathname === "/api/calendar" && method === "PUT") {
              const body = await readJson<unknown>(request);
              if (!body) return fail(request, "Invalid calendar data");
              return json(request, saveCalendar(auth.user.id, body));
       }

       if (pathname === "/api/media/save" && method === "POST") {
              const form = await request.formData();
              const file = form.get("file");
              if (!(file instanceof File)) return fail(request, "An image is required");
              if (file.size > 300 * 1024 * 1024) return fail(request, "Files must be smaller than 300 MB", 413);

              const id = String(form.get("id") ?? "");
              const format = String(form.get("format") ?? "png").toLowerCase();
              const mode = String(form.get("mode") ?? "copy") === "overwrite" ? "overwrite" : "copy";
              if (!id) return fail(request, "A media id is required");
              if (!file.type.startsWith("image/")) return fail(request, "Only images can be saved from the editor");

              const row = db
                     .query<MediaRow, [string, string]>(
                            "SELECT * FROM media WHERE user_id = ? AND id = ?",
                     )
                     .get(auth.user.id, id);
              if (!row) return fail(request, "Media not found", 404);
              if (row.kind !== "photo") return fail(request, "Only photos can be edited on the canvas");

              try {
                     const item = await saveEditedPhoto(row, new Uint8Array(await file.arrayBuffer()), {
                            format,
                            quality: Number(form.get("quality") ?? 86),
                            mode,
                     });
                     return json(request, { item: serializeMedia(item) }, mode === "copy" ? 201 : 200);
              } catch (error) {
                     const status = error instanceof ConvertError ? error.status : 500;
                     return fail(
                            request,
                            error instanceof Error ? error.message : "Could not save this image",
                            status,
                     );
              }
       }

       if (pathname === "/api/media/convert" && method === "POST") {
              const body = await readJson<{
                     id?: string;
                     format?: string;
                     quality?: number;
                     scale?: number;
              }>(request);
              if (!body?.id || !body.format) return fail(request, "A media id and format are required");

              const row = db
                     .query<MediaRow, [string, string]>(
                            "SELECT * FROM media WHERE user_id = ? AND id = ?",
                     )
                     .get(auth.user.id, body.id);
              if (!row) return fail(request, "Media not found", 404);

              try {
                     const item = await convertMedia(row, {
                            format: body.format,
                            quality: body.quality,
                            scale: body.scale,
                     });
                     return json(request, { item: serializeMedia(item) }, 201);
              } catch (error) {
                     const status = error instanceof ConvertError ? error.status : 500;
                     return fail(
                            request,
                            error instanceof Error ? error.message : "Could not convert this media",
                            status,
                     );
              }
       }

       const mediaMatch = pathname.match(/^\/api\/media\/([0-9a-f-]+)$/i);
       if (mediaMatch && method === "PATCH") {
              const body = await readJson<{
                     name?: string;
                     description?: string | null;
                     seriesId?: string | null;
                     season?: number | null;
                     episode?: number | null;
              }>(request);
              if (!body) return fail(request, "Invalid request");

              const row = db
                     .query<MediaRow, [string, string]>(
                            "SELECT * FROM media WHERE user_id = ? AND id = ?",
                     )
                     .get(auth.user.id, mediaMatch[1]);
              if (!row) return fail(request, "Media not found", 404);

              const name = body.name === undefined ? row.name : body.name.trim();
              if (!name) return fail(request, "A media name is required");
              if (name.length > 160) return fail(request, "Media names must be 160 characters or fewer");

              const description =
                     body.description === undefined ? row.description : body.description?.trim() || null;
              if (description && description.length > 4000) return fail(request, "Descriptions must be 4000 characters or fewer");

              const seriesId = body.seriesId === undefined ? row.series_id : body.seriesId || null;
              if (seriesId && !ownedSeries(auth.user.id, seriesId)) return fail(request, "Series not found", 404);
              const number = (value: number | null | undefined, current: number | null) => {
                     if (value === undefined) return current;
                     if (value === null) return null;
                     return Number.isInteger(value) && value >= 0 && value < 10_000 ? value : current;
              };
              const season = seriesId ? number(body.season, row.season) : null;
              const episode = seriesId ? number(body.episode, row.episode) : null;

              db.query(
                     "UPDATE media SET name = ?, description = ?, series_id = ?, season = ?, episode = ? WHERE user_id = ? AND id = ?",
              ).run(name, description, seriesId, season, episode, auth.user.id, row.id);
              const updated = db
                     .query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?")
                     .get(row.id);
              if (!updated) return fail(request, "Could not rename this media", 500);
              return json(request, { item: serializeMedia(updated) });
       }

       // Custom poster or backdrop art for a video or a series: POST an image to set it, DELETE to go back.
       const artMatch = pathname.match(/^\/api\/(media|series)\/([0-9a-f-]+)\/art\/(cover|backdrop)$/i);
       if (artMatch && (method === "POST" || method === "DELETE")) {
              const [, owner, id, slot] = artMatch;
              const table = owner === "series" ? "series" : "media";
              const column = slot === "cover" ? "cover_key" : "backdrop_key";
              const row = db
                     .query<{ id: string; cover_key: string | null; backdrop_key: string | null }, [string, string]>(
                            `SELECT id, cover_key, backdrop_key FROM ${table} WHERE user_id = ? AND id = ?`,
                     )
                     .get(auth.user.id, id);
              if (!row) return fail(request, owner === "series" ? "Series not found" : "Media not found", 404);

              let key: string | null = null;
              if (method === "POST") {
                     const form = await request.formData();
                     const file = form.get("file");
                     if (!(file instanceof File)) return fail(request, "An image is required");
                     if (!mediaMime(file).startsWith("image/")) return fail(request, "Artwork must be an image");
                     const art = await createArt(
                            new Uint8Array(await file.arrayBuffer()),
                            slot === "cover" ? 1000 : 2560,
                            slot === "cover" ? 1500 : 1440,
                     );
                     if (!art) return fail(request, "Could not read that image");
                     key = `${auth.user.id}/art/${id}-${slot}-${Date.now().toString(36)}.jpg`;
                     await storage.put(key, art, "image/jpeg");
              }
              const previous = row[column];
              db.query(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(key, id);
              if (previous) await storage.delete(previous).catch(() => undefined);

              if (table === "series") {
                     const updated = ownedSeries(auth.user.id, id);
                     return updated ? json(request, { series: serializeSeries(updated) }) : fail(request, "Series not found", 404);
              }
              const updated = db.query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?").get(id);
              return updated ? json(request, { item: serializeMedia(updated) }) : fail(request, "Media not found", 404);
       }

       if (pathname === "/api/series" && method === "GET") {
              const rows = db
                     .query<SeriesRow, [string]>("SELECT * FROM series WHERE user_id = ? ORDER BY lower(title)")
                     .all(auth.user.id);
              return json(request, { series: rows.map(serializeSeries) });
       }

       if (pathname === "/api/series" && method === "POST") {
              const body = await readJson<{ title?: string; description?: string }>(request);
              const title = body?.title?.trim() ?? "";
              if (!title || title.length > 160) return fail(request, "Series titles must be 1–160 characters");
              const id = randomUUID();
              db.query(
                     "INSERT INTO series (id, user_id, title, description, created_at) VALUES (?, ?, ?, ?, ?)",
              ).run(id, auth.user.id, title, body?.description?.trim() || null, Date.now());
              const created = ownedSeries(auth.user.id, id);
              return created ? json(request, { series: serializeSeries(created) }, 201) : fail(request, "Could not create the series", 500);
       }

       const seriesMatch = pathname.match(/^\/api\/series\/([0-9a-f-]+)$/i);
       if (seriesMatch && (method === "PATCH" || method === "DELETE")) {
              const row = ownedSeries(auth.user.id, seriesMatch[1]);
              if (!row) return fail(request, "Series not found", 404);

              if (method === "DELETE") {
                     // Episodes stay in the library as plain videos.
                     db.query("UPDATE media SET series_id = NULL, season = NULL, episode = NULL WHERE series_id = ?").run(row.id);
                     db.query("DELETE FROM series WHERE id = ?").run(row.id);
                     for (const key of [row.cover_key, row.backdrop_key]) if (key) await storage.delete(key).catch(() => undefined);
                     return json(request, { ok: true });
              }

              const body = await readJson<{ title?: string; description?: string | null }>(request);
              if (!body) return fail(request, "Invalid request");
              const title = body.title === undefined ? row.title : body.title.trim();
              if (!title || title.length > 160) return fail(request, "Series titles must be 1–160 characters");
              const description = body.description === undefined ? row.description : body.description?.trim() || null;
              if (description && description.length > 4000) return fail(request, "Descriptions must be 4000 characters or fewer");
              db.query("UPDATE series SET title = ?, description = ? WHERE id = ?").run(title, description, row.id);
              const updated = ownedSeries(auth.user.id, row.id);
              return updated ? json(request, { series: serializeSeries(updated) }) : fail(request, "Series not found", 404);
       }

       if (pathname === "/api/media" && method === "GET") {
              return json(request, { items: mediaList(auth.user.id, auth.session.id) });
       }

       // Light enough to poll every second or two while videos are converting.
       if (pathname === "/api/media/processing" && method === "GET") {
              const ids = db
                     .query<{ id: string }, [string]>("SELECT id FROM media WHERE user_id = ? AND processing = 1")
                     .all(auth.user.id)
                     .map((row) => row.id);
              return json(request, { processing: ids, jobs: playbackJobs(ids) });
       }

       if (pathname === "/api/media" && method === "POST") {
              const form = await request.formData();
              const file = form.get("file");
              if (!(file instanceof File)) return fail(request, "A file is required");
              if (file.size > 300 * 1024 * 1024) return fail(request, "Files must be smaller than 300 MB", 413);

              const mime = mediaMime(file);
              if (!mime.startsWith("image/") && !mime.startsWith("video/")) {
                     return fail(request, "Only photos and videos can be added to the media library");
              }
              const kind = form.get("kind") === "video" || mime.startsWith("video/") ? "video" : "photo";
              const name = String(form.get("name") ?? file.name.replace(/\.[^.]+$/, "")).slice(0, 160);
              const requestedCollection = String(form.get("collectionId") ?? "").trim();

              let collection: CollectionRow | null = null;

              if (requestedCollection) {
                     collection = ownedCollection(auth.user.id, requestedCollection);
                     if (!collection) return fail(request, "Collection not found", 404);
                     if (isCollectionLocked(collection, auth.session.id)) {
                            return fail(request, "Unlock this collection before adding media", 403);
                     }
              }

              const id = randomUUID();
              const key = `${auth.user.id}/${id}.${extensionFor(file.name, mime)}`;
              const poster = String(form.get("poster") ?? "");
              const posterValue =
                     poster.startsWith("data:image/") && poster.length < 1_500_000 ? poster : null;
              let width = Math.max(0, Number(form.get("width") ?? 0) || 0);
              let height = Math.max(0, Number(form.get("height") ?? 0) || 0);
              let durationValue = Number(form.get("duration") ?? 0);
              const createdAt = Number(form.get("createdAt") ?? Date.now()) || Date.now();
              // The client reports when it couldn't decode the video; make a copy every client can play.
              const needsPlaybackCopy =
                     kind === "video" && form.get("playable") === "0" && !mime.includes("webm");

              // Build the preview used by grids, list rows, and video posters. Photos
              // are decoded on the server; videos use the frame captured by the client.
              let thumbnail: Uint8Array | null = null;
              if (kind === "photo" && file.size <= 40 * 1024 * 1024) {
                     thumbnail = await createThumbnail(new Uint8Array(await file.arrayBuffer()));
              } else if (kind === "video" && posterValue) {
                     const frame = decodeImageDataUrl(posterValue);
                     if (frame) thumbnail = await createThumbnail(frame);
              }

              // Clients that can't decode the video (e.g. the desktop app has no H.264/HEVC)
              // upload it without metadata; fill the gaps from ffprobe/ffmpeg.
              const missingDuration = !Number.isFinite(durationValue) || durationValue <= 0;
              if (kind === "video" && (!width || !height || missingDuration || !thumbnail)) {
                     const probe = await probeVideo(file);
                     if (probe) {
                            if (!width || !height) {
                                   width = probe.width;
                                   height = probe.height;
                            }
                            if (missingDuration) durationValue = probe.duration;
                            if (!thumbnail && probe.frame) thumbnail = await createThumbnail(probe.frame);
                     }
              }

              let thumbKey: string | null = thumbnail ? `${auth.user.id}/thumbs/${id}.jpg` : null;
              await storage.put(key, file, mime);
              if (thumbKey && thumbnail) {
                     try {
                            await storage.put(thumbKey, thumbnail, THUMBNAIL_MIME);
                     } catch (error) {
                            console.warn("[mivo] Could not store a thumbnail:", error);
                            thumbKey = null;
                     }
              }

              try {
                     db.query(
                            `INSERT INTO media (
          id, user_id, collection_id, kind, name, mime, storage_key, thumb_key, demo_path,
          demo_poster, poster, width, height, duration, bytes, favorite, exif, credit, demo,
          demo_key, processing, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, 0, NULL, NULL, 0, NULL, ?, ?)`,
                     ).run(
                            id,
                            auth.user.id,
                            collection?.id ?? null,
                            kind,
                            name || "Untitled",
                            mime,
                            key,
                            thumbKey,
                            thumbKey ? null : posterValue,
                            width,
                            height,
                            Number.isFinite(durationValue) && durationValue > 0 ? durationValue : null,
                            file.size,
                            needsPlaybackCopy ? 1 : 0,
                            createdAt,
                     );
              } catch (error) {
                     await storage.delete(key);
                     if (thumbKey) await storage.delete(thumbKey);
                     throw error;
              }

              const row = db.query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?").get(id);
              if (!row) return fail(request, "Could not save media", 500);
              if (needsPlaybackCopy) queuePlaybackCopy(id);
              return json(request, { item: serializeMedia(row) }, 201);
       }

       if (pathname === "/api/media/bulk" && method === "POST") {
              const body = await readJson<{
                     ids?: string[];
                     favorite?: boolean;
                     collectionId?: string;
              }>(request);
              const ids = Array.isArray(body?.ids) ? body.ids.filter((id) => typeof id === "string") : [];
              if (ids.length === 0) return fail(request, "No media selected");
              if (ids.length > 2000) return fail(request, "Too many items");

              let target: CollectionRow | null = null;
              if (body?.collectionId) {
                     target = ownedCollection(auth.user.id, body.collectionId);
                     if (!target) return fail(request, "Collection not found", 404);
                     if (isCollectionLocked(target, auth.session.id)) {
                            return fail(request, "Unlock this collection first", 403);
                     }
              }

              const placeholders = ids.map(() => "?").join(",");
              const owned = db
                     .query<MediaRow, string[]>(
                            `SELECT * FROM media WHERE user_id = ? AND id IN (${placeholders})`,
                     )
                     .all(auth.user.id, ...ids);
              if (owned.length === 0) return fail(request, "No matching media", 404);

              db.transaction(() => {
                     if (typeof body?.favorite === "boolean") {
                            db.query(
                                   `UPDATE media SET favorite = ? WHERE user_id = ? AND id IN (${placeholders})`,
                            ).run(body.favorite ? 1 : 0, auth.user.id, ...ids);
                     }
                     if (target) {
                            db.query(
                                   `UPDATE media SET collection_id = ? WHERE user_id = ? AND id IN (${placeholders})`,
                            ).run(target.id, auth.user.id, ...ids);
                     }
              })();

              return json(request, { updated: owned.length });
       }

       if (pathname === "/api/media/delete" && method === "POST") {
              const body = await readJson<{ ids?: string[] }>(request);
              const ids = Array.isArray(body?.ids) ? body.ids.filter((id) => typeof id === "string") : [];
              if (ids.length === 0) return fail(request, "No media selected");
              const placeholders = ids.map(() => "?").join(",");
              const owned = db
                     .query<MediaRow, string[]>(
                            `SELECT * FROM media WHERE user_id = ? AND id IN (${placeholders})`,
                     )
                     .all(auth.user.id, ...ids);

              for (const row of owned) {
                     if (row.storage_key) await storage.delete(row.storage_key);
                     if (row.thumb_key) await storage.delete(row.thumb_key);
                     if (row.cover_key) await storage.delete(row.cover_key).catch(() => undefined);
                     if (row.backdrop_key) await storage.delete(row.backdrop_key).catch(() => undefined);
              }
              db.query(`DELETE FROM media WHERE user_id = ? AND id IN (${placeholders})`).run(
                     auth.user.id,
                     ...ids,
              );
              return json(request, { deleted: owned.length });
       }

       if (pathname === "/api/collections" && method === "GET") {
              return json(request, { collections: collectionList(auth.user.id, auth.session.id) });
       }

       const collectionMatch = pathname.match(/^\/api\/collections\/([0-9a-f-]+)$/i);
       if (collectionMatch && (method === "PATCH" || method === "DELETE")) {
              const collection = ownedCollection(auth.user.id, collectionMatch[1]);
              if (!collection) return fail(request, "Collection not found", 404);

              if (method === "DELETE") {
                     if (collection.system) return fail(request, "The Uploads collection cannot be deleted", 403);
                     const mediaRows = db
                            .query<MediaRow, [string]>("SELECT * FROM media WHERE collection_id = ?")
                            .all(collection.id);
                     for (const row of mediaRows) {
                            if (row.storage_key) await storage.delete(row.storage_key);
                            if (row.thumb_key) await storage.delete(row.thumb_key);
                     }
                     db.query("DELETE FROM collections WHERE id = ? AND user_id = ?").run(
                            collection.id,
                            auth.user.id,
                     );
                     return json(request, { ok: true });
              }

              const body = await readJson<{
                     name?: string;
                     color?: string;
                     secure?: boolean;
                     passcode?: string;
              }>(request);
              if (!body) return fail(request, "Invalid request");

              const name = body.name?.trim() ?? collection.name;
              const color = body.color?.toLowerCase() ?? collection.color;
              const secure = typeof body.secure === "boolean" ? body.secure : Boolean(collection.secure);
              const passcode = body.passcode ?? "";

              if (!name || name.length > 48) return fail(request, "Collection names must be 1–48 characters");
              if (!/^#[0-9a-f]{6}$/i.test(color)) return fail(request, "Invalid collection color");
              const duplicate = db
                     .query<{ id: string }, [string, string, string]>(
                            "SELECT id FROM collections WHERE user_id = ? AND lower(name) = lower(?) AND id != ?",
                     )
                     .get(auth.user.id, name, collection.id);
              if (duplicate) return fail(request, "A collection with that name already exists", 409);

              let passcodeHash = collection.passcode_hash;
              if (secure) {
                     if (passcode) {
                            if (passcode.length < 4) return fail(request, "Use at least 4 characters for the passcode");
                            passcodeHash = await hashPassword(passcode);
                     }
                     if (!passcodeHash) return fail(request, "Set a passcode to secure this collection");
              } else {
                     passcodeHash = null;
              }

              db.query(
                     `UPDATE collections SET name = ?, color = ?, secure = ?, passcode_hash = ?
       WHERE id = ? AND user_id = ?`,
              ).run(name, color, secure ? 1 : 0, passcodeHash, collection.id, auth.user.id);

              if (secure) {
                     db.query(
                            "INSERT OR REPLACE INTO collection_unlocks (session_id, collection_id, created_at) VALUES (?, ?, ?)",
                     ).run(auth.session.id, collection.id, Date.now());
              } else {
                     db.query("DELETE FROM collection_unlocks WHERE collection_id = ?").run(collection.id);
              }

              const updated = ownedCollection(auth.user.id, collection.id);
              if (!updated) return fail(request, "Collection not found", 404);
              return json(request, {
                     collection: serializeCollection(updated, unlockedCollections(auth.session.id)),
              });
       }

       const unlockMatch = pathname.match(/^\/api\/collections\/([0-9a-f-]+)\/(unlock|lock)$/i);
       if (unlockMatch && method === "POST") {
              const collection = ownedCollection(auth.user.id, unlockMatch[1]);
              if (!collection) return fail(request, "Collection not found", 404);

              if (unlockMatch[2] === "lock") {
                     db.query(
                            "DELETE FROM collection_unlocks WHERE session_id = ? AND collection_id = ?",
                     ).run(auth.session.id, collection.id);
                     return json(request, { ok: true });
              }

              if (!collection.secure) return json(request, { ok: true });
              const body = await readJson<{ passcode?: string }>(request);
              if (!collection.passcode_hash) return fail(request, "This collection has no passcode", 409);
              if (!(await verifyPassword(body?.passcode ?? "", collection.passcode_hash))) {
                     return fail(request, "Incorrect passcode", 403);
              }
              db.query(
                     "INSERT OR REPLACE INTO collection_unlocks (session_id, collection_id, created_at) VALUES (?, ?, ?)",
              ).run(auth.session.id, collection.id, Date.now());
              return json(request, { ok: true });
       }

       if (pathname === "/api/tracks" && method === "GET") {
              return json(request, { tracks: trackList(auth.user.id) });
       }

       if (pathname === "/api/tracks" && method === "POST") {
              const form = await request.formData();
              const file = form.get("file");
              if (!(file instanceof File)) return fail(request, "An audio file is required");
              if (file.size > 150 * 1024 * 1024) return fail(request, "Audio files must be smaller than 150 MB", 413);
              const mime = mediaMime(file);
              if (!mime.startsWith("audio/")) return fail(request, "Only audio files can be imported as music");

              const id = randomUUID();
              const key = `tracks/${auth.user.id}/${id}.${extensionFor(file.name, mime)}`;
              const title = String(form.get("title") ?? file.name.replace(/\.[^.]+$/, "")).slice(0, 160);
              const artist = String(form.get("artist") ?? "Unknown artist").slice(0, 120);
              const album = String(form.get("album") ?? "Imports").slice(0, 120);
              const color = String(form.get("color") ?? "#c9f24a");
              const duration = Number(form.get("duration") ?? 0) || 0;
              const createdAt = Number(form.get("createdAt") ?? Date.now()) || Date.now();

              await storage.put(key, file, mime);
              try {
                     db.query(
                            `INSERT INTO tracks (
          id, user_id, title, artist, album, mime, storage_key, demo_path,
          duration, bytes, color, demo, demo_key, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, NULL, ?)`,
                     ).run(
                            id,
                            auth.user.id,
                            title,
                            artist,
                            album,
                            mime,
                            key,
                            duration,
                            file.size,
                            /^#[0-9a-f]{6}$/i.test(color) ? color : "#c9f24a",
                            createdAt,
                     );
              } catch (error) {
                     await storage.delete(key);
                     throw error;
              }

              const row = db.query<TrackRow, [string]>("SELECT * FROM tracks WHERE id = ?").get(id);
              if (!row) return fail(request, "Could not save track", 500);
              return json(request, { track: serializeTrack(row) }, 201);
       }

       const trackMatch = pathname.match(/^\/api\/tracks\/([0-9a-f-]+)$/i);
       if (trackMatch && method === "PATCH") {
              const row = db
                     .query<TrackRow, [string, string]>(
                            "SELECT * FROM tracks WHERE id = ? AND user_id = ?",
                     )
                     .get(trackMatch[1], auth.user.id);
              if (!row) return fail(request, "Track not found", 404);

              const body = await readJson<{ title?: string; artist?: string; album?: string }>(request);
              if (!body) return fail(request, "Invalid request");
              const title = body.title === undefined ? row.title : body.title.trim();
              const artist = body.artist === undefined ? row.artist : body.artist.trim();
              const album = body.album === undefined ? row.album : body.album.trim();
              if (!title || title.length > 160) return fail(request, "Track titles must be 1–160 characters");
              if (!artist || artist.length > 120) return fail(request, "Artist names must be 1–120 characters");
              if (!album || album.length > 120) return fail(request, "Album names must be 1–120 characters");

              db.query(
                     "UPDATE tracks SET title = ?, artist = ?, album = ? WHERE id = ? AND user_id = ?",
              ).run(title, artist, album, row.id, auth.user.id);

              const updated = db.query<TrackRow, [string]>("SELECT * FROM tracks WHERE id = ?").get(row.id);
              if (!updated) return fail(request, "Track not found", 404);
              return json(request, { track: serializeTrack(updated) });
       }

       if (pathname === "/api/tracks/delete" && method === "POST") {
              const body = await readJson<{ ids?: string[] }>(request);
              const ids = Array.isArray(body?.ids) ? body.ids.filter((id) => typeof id === "string") : [];
              if (ids.length === 0) return fail(request, "No tracks selected");
              const placeholders = ids.map(() => "?").join(",");
              const owned = db
                     .query<TrackRow, string[]>(
                            `SELECT * FROM tracks WHERE user_id = ? AND id IN (${placeholders})`,
                     )
                     .all(auth.user.id, ...ids);

              for (const row of owned) {
                     if (row.storage_key) await storage.delete(row.storage_key);
              }
              db.query(`DELETE FROM tracks WHERE user_id = ? AND id IN (${placeholders})`).run(
                     auth.user.id,
                     ...ids,
              );
              return json(request, { deleted: owned.length });
       }

       if (trackMatch && method === "DELETE") {
              const row = db
                     .query<TrackRow, [string, string]>(
                            "SELECT * FROM tracks WHERE id = ? AND user_id = ?",
                     )
                     .get(trackMatch[1], auth.user.id);
              if (!row) return fail(request, "Track not found", 404);
              if (row.storage_key) await storage.delete(row.storage_key);
              db.query("DELETE FROM tracks WHERE id = ? AND user_id = ?").run(row.id, auth.user.id);
              return json(request, { ok: true });
       }

       return fail(request, "Not found", 404);
}

async function serveStatic(request: Request): Promise<Response> {
       const url = new URL(request.url);
       let pathname = decodeURIComponent(url.pathname);
       if (pathname === "/") pathname = "/index.html";

       const normalized = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
       const candidate = path.join(config.distDir, normalized);
       if (!candidate.startsWith(config.distDir)) return new Response("Not found", { status: 404 });

       const file = Bun.file(candidate);
       if (await file.exists()) {
              const headers: Record<string, string> = {};
              if (pathname.startsWith("/assets/")) {
                     headers["Cache-Control"] = "public, max-age=31536000, immutable";
              } else if (pathname === "/index.html") {
                     headers["Cache-Control"] = "no-cache";
              } else {
                     headers["Cache-Control"] = "public, max-age=3600";
              }
              const type = file.type;
              if (type.startsWith("text/") || type === "application/javascript") {
                     headers["Content-Type"] = /charset=/i.test(type) ? type : `${type}; charset=utf-8`;
              }
              headers["X-Content-Type-Options"] = "nosniff";
              return new Response(file, { headers });
       }

       if (!path.extname(pathname) && existsSync(path.join(config.distDir, "index.html"))) {
              return new Response(Bun.file(path.join(config.distDir, "index.html")), {
                     headers: {
                            "Content-Type": "text/html; charset=utf-8",
                            "Cache-Control": "no-cache",
                     },
              });
       }

       return new Response("Not found", { status: 404 });
}

purgeExpiredSessions();
resumePlaybackCopies();

const server = Bun.serve({
       port: config.port,
       hostname: config.hostname,
       maxRequestBodySize: 320 * 1024 * 1024,
       async fetch(request) {
              try {
                     const url = new URL(request.url);
                     if (url.pathname.startsWith("/api/")) {
                            const response = await handleApi(request);
                            const refreshed = takeRefreshedToken(request);
                            if (!refreshed) return response;

                            const headers = new Headers(response.headers);
                            headers.set("X-Mivo-Token", refreshed);
                            return new Response(response.body, {
                                   status: response.status,
                                   statusText: response.statusText,
                                   headers,
                            });
                     }
                     return await serveStatic(request);
              } catch (error) {
                     console.error("[mivo] request failed", error);
                     return json(request, { error: "Internal server error" }, 500);
              }
       },
});

// Started by the desktop app: exit with it, even if it crashes or is killed. A backend left
// running holds the app's port, and the next launch would lose its settings.
const parentPid = Number(process.env.MIVO_PARENT_PID);
if (Number.isInteger(parentPid) && parentPid > 0) {
       setInterval(() => {
              try {
                     process.kill(parentPid, 0);
              } catch (error) {
                     if ((error as NodeJS.ErrnoException).code !== "EPERM") process.exit(0);
              }
       }, 1000);
}

console.log(
       `[mivo] Listening on http://${server.hostname}:${server.port} (storage: ${config.storage.driver}, data: ${paths.storage})`,
);
