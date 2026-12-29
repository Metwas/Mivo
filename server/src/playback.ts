import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, type MediaRow } from "./db";
import { storage } from "./storage";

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
let encoderAvailable: boolean | null = null;

const findRow = db.query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?");
const clearProcessing = db.query<unknown, [string]>("UPDATE media SET processing = 0 WHERE id = ?");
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

export function queuePlaybackCopy(mediaId: string): void {
  if (!queue.includes(mediaId)) queue.push(mediaId);
  void drain();
}

/** Re-queue jobs interrupted by a restart. */
export function resumePlaybackCopies(): void {
  const rows = db.query<{ id: string }, []>("SELECT id FROM media WHERE processing = 1").all();
  for (const row of rows) queuePlaybackCopy(row.id);
}

async function drain(): Promise<void> {
  if (running) return;
  running = true;
  try {
    while (queue.length > 0) {
      const id = queue.shift()!;
      try {
        await transcode(id);
      } catch (error) {
        console.warn(
          `[mivo] Could not convert video ${id} for playback:`,
          error instanceof Error ? error.message : error,
        );
        clearProcessing.run(id);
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
    clearProcessing.run(id);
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

    // ffmpeg applies rotation metadata while encoding, so the copy is stored upright.
    const process = Bun.spawn(
      [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        input,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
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
      { stdout: "ignore", stderr: "pipe" },
    );
    const code = await process.exited;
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
