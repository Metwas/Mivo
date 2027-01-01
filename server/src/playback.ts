import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, type MediaRow } from "./db";
import { storage } from "./storage";
import { probeVideo } from "./videoProbe";

/**
 * Playback copies for videos the uploading client couldn't decode.
 *
 * The desktop app's Chromium build has no H.264/HEVC/AAC, so its uploads are re-encoded to
 * VP9/Opus WebM, which every client can play. Jobs run one at a time in the background; the
 * item keeps its id and the stored file is swapped once the copy is ready. A failed job leaves
 * the original in place.
 */

const queue: string[] = [];
let running = false;
/** The job being encoded, and how far through it is (0 to 1; null until ffmpeg reports). */
let current: { id: string; progress: number | null } | null = null;
let encoderAvailable: boolean | null = null;

const findRow = db.query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?");
// processing: 0 done, 1 converting or queued, 2 the conversion failed (the original is kept).
const markFailed = db.query<unknown, [string]>("UPDATE media SET processing = 2 WHERE id = ?");
const swapFile = db.query<unknown, [string, number, string, string]>(
  `UPDATE media SET storage_key = ?, mime = 'video/webm', bytes = ?, processing = 0
   WHERE id = ? AND storage_key = ?`,
);

async function hasEncoder(): Promise<boolean> {
  if (encoderAvailable !== null) return encoderAvailable;
  try {
    const process = Bun.spawn(["ffmpeg", "-hide_banner", "-encoders"], {
      stdout: "pipe",
      stderr: "ignore",
    });
    const [output, code] = await Promise.all([new Response(process.stdout).text(), process.exited]);
    encoderAvailable = code === 0 && output.includes("libvpx-vp9") && output.includes("libopus");
  } catch {
    encoderAvailable = false;
  }
  if (!encoderAvailable) {
    console.warn("[mivo] ffmpeg with libvpx-vp9 and libopus is needed to convert videos for playback");
  }
  return encoderAvailable;
}

export interface PlaybackJob {
  id: string;
  state: "converting" | "queued";
  /** 0 to 1 while converting, when the length is known. */
  progress: number | null;
  /** 1 for the next job to start after the current one. */
  position: number;
}

/** Where each of these videos is in conversion. Ones not converting or queued are left out. */
export function playbackJobs(ids: string[]): PlaybackJob[] {
  const wanted = new Set(ids);
  const jobs: PlaybackJob[] = [];
  if (current && wanted.has(current.id)) {
    jobs.push({ id: current.id, state: "converting", progress: current.progress, position: 0 });
  }
  queue.forEach((id, index) => {
    if (wanted.has(id)) jobs.push({ id, state: "queued", progress: null, position: index + 1 });
  });
  return jobs;
}

export function queuePlaybackCopy(mediaId: string): void {
  if (!queue.includes(mediaId)) queue.push(mediaId);
  void drain();
}

/** Re-queue jobs interrupted by a restart, and retry failed ones in case this version can convert them. */
export function resumePlaybackCopies(): void {
  db.run("UPDATE media SET processing = 1 WHERE processing = 2");
  const rows = db.query<{ id: string }, []>("SELECT id FROM media WHERE processing = 1").all();
  for (const row of rows) queuePlaybackCopy(row.id);
}

async function drain(): Promise<void> {
  if (running) return;
  running = true;
  try {
    while (queue.length > 0) {
      const id = queue.shift()!;
      current = { id, progress: null };
      try {
        await transcode(id);
      } catch (error) {
        console.warn(
          `[mivo] Could not convert video ${id} for playback:`,
          error instanceof Error ? error.message : error,
        );
        markFailed.run(id);
      } finally {
        current = null;
      }
    }
  } finally {
    running = false;
  }
}

async function transcode(id: string): Promise<void> {
  const row = findRow.get(id);
  if (!row?.processing || !row.storage_key) return;
  if (!(await hasEncoder())) {
    markFailed.run(id);
    return;
  }

  const sourceKey = row.storage_key;
  const directory = await mkdtemp(join(tmpdir(), "mivo-playback-"));
  try {
    const input = join(directory, "input");
    const output = join(directory, "output.webm");
    const stored = await storage.get(sourceKey);
    if (!stored) throw new Error("The source file is missing");
    await Bun.write(input, new Response(stored.stream));

    // The length turns ffmpeg's position into a percentage; read it from the file if the upload didn't say.
    let length = row.duration ?? 0;
    if (!(length > 0)) length = (await probeVideo(Bun.file(input)))?.duration ?? 0;

    // Some screen recorders label ordinary YUV video as RGB ("gbr"). The VP9 encoder refuses that,
    // so read it as standard BT.709, which is what the pixels are.
    const colour = await readColour(input);
    const relabel =
      (colour.space === "gbr" || colour.space === "rgb") && colour.format.startsWith("yuv")
        ? ["-vf", "setparams=colorspace=bt709"]
        : [];

    // ffmpeg applies rotation metadata while encoding, so the copy is stored upright.
    const process = Bun.spawn(
      [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-nostats",
        "-progress",
        "pipe:1",
        "-i",
        input,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        ...relabel,
        "-c:v",
        "libvpx-vp9",
        "-crf",
        "32",
        "-b:v",
        "0",
        "-row-mt",
        "1",
        "-deadline",
        "good",
        "-cpu-used",
        "4",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "libopus",
        "-b:a",
        "128k",
        output,
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const reading = readProgress(process.stdout, length, (value) => {
      if (current?.id === id) current.progress = value;
    });
    const code = await process.exited;
    await reading;
    if (code !== 0) {
      const error = await new Response(process.stderr).text();
      throw new Error(error.trim().split("\n").slice(-2).join(" ") || `ffmpeg exited with ${code}`);
    }

    const targetKey = `${row.user_id}/${row.id}.webm`;
    const bytes = (await stat(output)).size;
    await storage.put(targetKey, Bun.file(output), "video/webm");

    // The item may have been deleted or replaced while encoding; only swap the file we read.
    const result = swapFile.run(targetKey, bytes, id, sourceKey);
    if (result.changes === 0) {
      if (targetKey !== sourceKey) await storage.delete(targetKey);
      return;
    }
    if (targetKey !== sourceKey) await storage.delete(sourceKey);
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

/** Reads ffmpeg's -progress output ("out_time_us=…" lines) and reports the share done. */
async function readProgress(
  stream: ReadableStream<Uint8Array>,
  length: number,
  report: (value: number) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffered = "";
  try {
    const reader = stream.getReader();
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      buffered += decoder.decode(chunk, { stream: true });
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const line of lines) {
        const [key, value] = line.split("=");
        if (key === "out_time_us" && length > 0) {
          const seconds = Number(value) / 1_000_000;
          if (Number.isFinite(seconds)) report(Math.min(0.99, Math.max(0, seconds / length)));
        }
      }
    }
  } catch {
    // Progress is only for display; the encode itself decides success.
  }
}

/** The first video stream's colour matrix and pixel format, as ffprobe reports them. */
async function readColour(path: string): Promise<{ space: string; format: string }> {
  try {
    const process = Bun.spawn(
      [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=color_space,pix_fmt",
        "-of",
        "default=nw=1",
        path,
      ],
      { stdout: "pipe", stderr: "ignore" },
    );
    const output = await new Response(process.stdout).text();
    await process.exited;
    const value = (key: string) => output.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]?.trim() ?? "";
    return { space: value("color_space"), format: value("pix_fmt") };
  } catch {
    return { space: "", format: "" };
  }
}
