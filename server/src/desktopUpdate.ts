/**
 * Desktop self-update: checks GitHub Releases, downloads the new build and stages it in
 * `<data>/updates`. The Rust shell (desktop/src/update.rs) installs the staged file after
 * Chromium and this server have exited.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config";
import { VERSION } from "./version";

type Phase = "idle" | "available" | "downloading" | "ready" | "error";

interface Asset {
       name: string;
       size: number;
       sha256: string;
}

interface Release extends Asset {
       version: string;
}

/** "appimage" or "windows"; set by the shell only when this install can replace itself. */
const KIND = process.env.MIVO_UPDATE_KIND ?? "";
// Replaced at build time (scripts/build-server.ts) with the owner/repo that publishes releases.
const REPO = process.env.MIVO_UPDATE_REPO ?? "";
/** Override for testing against a local release server. */
const RELEASES = process.env.MIVO_UPDATE_URL || (REPO ? `https://github.com/${REPO}/releases` : "");
const PLATFORM = `${KIND}-${process.arch === "arm64" ? "aarch64" : "x86_64"}`;
const SUPPORTED = Boolean(KIND && RELEASES);

const CHECK_TIMEOUT_MS = 10_000;
const STALL_TIMEOUT_MS = 60_000;

const dir = path.join(config.dataDir, "updates");
const readyFile = path.join(dir, "ready.json");
const errorFile = path.join(dir, "error.txt");

let phase: Phase = "idle";
let release: Release | null = null;
let received = 0;
let failure = "";
let dismissed = false;
let resumed = false;
let checking: Promise<void> | null = null;
let abort: AbortController | null = null;

function status() {
       return {
              supported: SUPPORTED,
              current: VERSION,
              phase,
              latest: release?.version ?? null,
              size: release?.size ?? 0,
              received,
              error: failure || null,
              dismissed,
       };
}

function isNewer(version: string): boolean {
       return Bun.semver.order(version, VERSION) > 0;
}

/** Removes finished, abandoned and failed downloads. */
async function clearUpdates(): Promise<void> {
       if (!existsSync(dir)) return;
       for (const entry of await readdir(dir)) {
              await rm(path.join(dir, entry), { recursive: true, force: true }).catch(() => {});
       }
}

/**
 * Runs once, on the first request from the window: picks up an update that was downloaded but not
 * installed yet, and otherwise cleans up whatever the previous update left behind.
 */
async function resume(): Promise<void> {
       if (resumed) return;
       resumed = true;

       try {
              const staged = JSON.parse(readFileSync(readyFile, "utf8")) as Release;
              if (isNewer(staged.version) && Bun.file(path.join(dir, staged.name)).size === staged.size) {
                     release = staged;
                     received = staged.size;
                     phase = "ready";
                     return;
              }
       } catch {
              // Nothing is staged.
       }

       if (existsSync(errorFile)) {
              console.error("[mivo] last update failed:", readFileSync(errorFile, "utf8"));
              failure = "The last update couldn't be installed";
       }
       await clearUpdates();
}

function parseRelease(data: unknown): Release | null {
       const manifest = data as { version?: unknown; platforms?: Record<string, Partial<Asset>> } | null;
       const asset = manifest?.platforms?.[PLATFORM];
       if (typeof manifest?.version !== "string" || !asset) return null;

       const { name, size, sha256 } = asset;
       if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(manifest.version)) return null;
       // The name becomes a local path, so accept a plain file name only.
       if (typeof name !== "string" || !/^[A-Za-z0-9][\w.-]*$/.test(name)) return null;
       if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0) return null;
       if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) return null;
       return { version: manifest.version, name, size, sha256 };
}

async function check(): Promise<void> {
       await resume();
       if (phase === "downloading" || phase === "ready") return;

       const response = await fetch(`${RELEASES}/latest/download/latest.json`, {
              signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
       });
       // No release has been published yet.
       if (response.status === 404) return;
       if (!response.ok) throw new Error(`Update check failed (${response.status})`);

       const latest = parseRelease(await response.json());
       release = latest && isNewer(latest.version) ? latest : null;
       phase = release ? "available" : "idle";
}

async function download(target: Release, signal: AbortSignal, stall: () => void): Promise<void> {
       await mkdir(dir, { recursive: true });
       await clearUpdates();

       const response = await fetch(`${RELEASES}/download/v${target.version}/${target.name}`, { signal });
       if (!response.ok || !response.body) throw new Error(`Download failed (${response.status})`);

       const partial = path.join(dir, `${target.name}.part`);
       const hash = new Bun.CryptoHasher("sha256");
       const file = await open(partial, "w", 0o700);
       try {
              for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
                     stall();
                     received += chunk.byteLength;
                     if (received > target.size) break;
                     hash.update(chunk);
                     await file.writeFile(chunk);
              }
              await file.sync();
       } finally {
              await file.close();
       }

       signal.throwIfAborted();
       if (received !== target.size || hash.digest("hex") !== target.sha256) {
              throw new Error("The download was incomplete or damaged");
       }

       await rename(partial, path.join(dir, target.name));
       // Written last: the shell only installs what this file points at.
       await writeFile(readyFile, JSON.stringify(target));
}

function startDownload(target: Release): void {
       const controller = new AbortController();
       let timer: ReturnType<typeof setTimeout> | undefined;
       const stall = () => {
              clearTimeout(timer);
              timer = setTimeout(() => controller.abort(new Error("The download stalled")), STALL_TIMEOUT_MS);
       };

       abort = controller;
       phase = "downloading";
       received = 0;
       failure = "";
       dismissed = false;
       stall();

       void download(target, controller.signal, stall)
              .then(() => {
                     phase = "ready";
              })
              .catch(async (error) => {
                     const cancelled = controller.signal.aborted && controller.signal.reason === "cancelled";
                     if (!cancelled) console.error("[mivo] update download failed", error);
                     await clearUpdates();
                     received = 0;
                     failure = cancelled ? "" : error instanceof Error ? error.message : "Download failed";
                     phase = cancelled ? "available" : "error";
                     dismissed = cancelled;
              })
              .finally(() => {
                     clearTimeout(timer);
                     abort = null;
              });
}

/**
 * These routes have no login (the prompt can appear on the sign-in screen), so they only answer
 * the app's own window: the custom header forces a CORS preflight that is never granted, and the
 * loopback host check stops DNS rebinding.
 */
function isOwnWindow(request: Request, url: URL): boolean {
       return (
              request.headers.get("x-mivo-update") === "1" &&
              (url.hostname === "127.0.0.1" || url.hostname === "localhost")
       );
}

export async function handleDesktopUpdate(request: Request, url: URL): Promise<Response> {
       if (!isOwnWindow(request, url)) return Response.json({ error: "Forbidden" }, { status: 403 });

       const action = url.pathname.slice("/api/desktop/update".length);
       if (action === "" && request.method === "GET") return Response.json(status());
       if (request.method !== "POST") return Response.json({ error: "Not found" }, { status: 404 });
       if (!SUPPORTED) return Response.json(status());

       switch (action) {
              case "/check":
                     try {
                            checking ??= check().finally(() => {
                                   checking = null;
                            });
                            await checking;
                     } catch (error) {
                            console.error("[mivo] update check failed", error);
                            return Response.json({ error: "Could not check for updates" }, { status: 502 });
                     }
                     return Response.json(status());
              case "/download":
                     if (release && (phase === "available" || phase === "error")) startDownload(release);
                     return Response.json(status());
              case "/cancel":
                     abort?.abort("cancelled");
                     return Response.json(status());
              case "/dismiss":
                     dismissed = true;
                     failure = "";
                     if (phase === "error") phase = "available";
                     return Response.json(status());
              default:
                     return Response.json({ error: "Not found" }, { status: 404 });
       }
}
