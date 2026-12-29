import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface VideoProbe {
  width: number;
  height: number;
  duration: number;
  /** A JPEG frame for the thumbnail, or null when one couldn't be extracted. */
  frame: Uint8Array | null;
}

const PROBE_TIMEOUT_MS = 30_000;
const POSTER_MAX_WIDTH = 960;

let toolsAvailable: boolean | null = null;

async function succeeds(command: string[]): Promise<boolean> {
  try {
    const process = Bun.spawn(command, { stdout: "ignore", stderr: "ignore" });
    return (await process.exited) === 0;
  } catch {
    return false;
  }
}

async function hasTools(): Promise<boolean> {
  toolsAvailable ??=
    (await succeeds(["ffprobe", "-version"])) && (await succeeds(["ffmpeg", "-version"]));
  return toolsAvailable;
}

/** Run a command with a hard timeout; resolves with stdout, or null on failure. */
async function run(command: string[]): Promise<string | null> {
  const process = Bun.spawn(command, { stdout: "pipe", stderr: "ignore" });
  const timer = setTimeout(() => process.kill(), PROBE_TIMEOUT_MS);
  try {
    const [output, code] = await Promise.all([new Response(process.stdout).text(), process.exited]);
    return code === 0 ? output : null;
  } finally {
    clearTimeout(timer);
  }
}

interface ProbeOutput {
  streams?: {
    width?: number;
    height?: number;
    tags?: { rotate?: string };
    side_data_list?: { rotation?: number }[];
  }[];
  format?: { duration?: string };
}

/**
 * Read a video's dimensions, duration and a poster frame with ffprobe/ffmpeg.
 *
 * Used when the uploading client couldn't decode the video itself (for example the desktop
 * app's Chromium build, which ships without H.264/HEVC/AAC). Returns null when ffmpeg isn't
 * installed or the file can't be read, so the upload still succeeds without metadata.
 */
export async function probeVideo(file: Blob): Promise<VideoProbe | null> {
  if (!(await hasTools())) return null;

  const directory = await mkdtemp(join(tmpdir(), "mivo-probe-"));
  try {
    const input = join(directory, "input");
    // A file on disk lets ffmpeg seek, which MP4s with the index at the end require.
    await Bun.write(input, file);

    const probe = await run([
      "ffprobe",
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height:stream_tags=rotate:stream_side_data=rotation:format=duration",
      "-of",
      "json",
      input,
    ]);
    if (!probe) return null;

    const parsed = JSON.parse(probe) as ProbeOutput;
    const stream = parsed.streams?.[0];
    let width = Math.max(0, Math.round(stream?.width ?? 0));
    let height = Math.max(0, Math.round(stream?.height ?? 0));
    const duration = Math.max(0, Number(parsed.format?.duration ?? 0) || 0);

    // Phone videos are often stored landscape with a rotation flag; report the displayed size.
    const rotation =
      stream?.side_data_list?.find((data) => typeof data.rotation === "number")?.rotation ??
      Number(stream?.tags?.rotate ?? 0);
    if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];

    const poster = join(directory, "poster.jpg");
    const seek = duration > 0.4 ? Math.min(0.25, duration / 2) : 0;
    const extracted = await run([
      "ffmpeg",
      "-v",
      "error",
      "-ss",
      String(seek),
      "-i",
      input,
      "-frames:v",
      "1",
      "-vf",
      `scale='min(${POSTER_MAX_WIDTH},iw)':-2`,
      "-q:v",
      "4",
      "-y",
      poster,
    ]);
    const frame = extracted === null ? null : await readFile(poster).catch(() => null);

    return { width, height, duration, frame: frame?.byteLength ? new Uint8Array(frame) : null };
  } catch (error) {
    console.warn("[mivo] Could not probe video:", error instanceof Error ? error.message : error);
    return null;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
