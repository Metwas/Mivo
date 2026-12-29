import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, type MediaRow } from "./db";
import { storage } from "./storage";
import { createThumbnail, THUMBNAIL_MIME } from "./thumbnail";

export interface ConvertOptions {
  format: string;
  quality?: number;
  /** Percentage of the original dimensions, 10–100. */
  scale?: number;
}

export class ConvertError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "ConvertError";
  }
}

const IMAGE_FORMATS: Record<string, { extension: string; mime: string }> = {
  jpeg: { extension: "jpg", mime: "image/jpeg" },
  jpg: { extension: "jpg", mime: "image/jpeg" },
  png: { extension: "png", mime: "image/png" },
  webp: { extension: "webp", mime: "image/webp" },
  avif: { extension: "avif", mime: "image/avif" },
  jxl: { extension: "jxl", mime: "image/jxl" },
};

const VIDEO_FORMATS: Record<string, { extension: string; mime: string }> = {
  mp4: { extension: "mp4", mime: "video/mp4" },
  webm: { extension: "webm", mime: "video/webm" },
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const insertMedia = db.query(
  `INSERT INTO media (
     id, user_id, collection_id, kind, name, mime, storage_key, thumb_key,
     demo_path, demo_poster, poster, width, height, duration, bytes, favorite,
     exif, credit, demo, demo_key, created_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, 0, NULL, NULL, 0, NULL, ?)`,
);

let ffmpegAvailable: boolean | null = null;
let cjxlAvailable: boolean | null = null;

const updateMedia = db.query(
  `UPDATE media SET kind = 'photo', mime = ?, storage_key = ?, thumb_key = ?,
     poster = NULL, width = ?, height = ?, bytes = ?, duration = NULL,
     exif = NULL, demo = 0, demo_path = NULL, demo_poster = NULL
   WHERE id = ? AND user_id = ?`,
);


const hasFfmpeg = async (): Promise<boolean> => {
  if (ffmpegAvailable !== null) return ffmpegAvailable;
  try {
    const process = Bun.spawn(["ffmpeg", "-version"], {
      stdout: "ignore",
      stderr: "ignore",
    });
    ffmpegAvailable = (await process.exited) === 0;
  } catch {
    ffmpegAvailable = false;
  }
  return ffmpegAvailable;
};

const hasCjxl = async (): Promise<boolean> => {
  if (cjxlAvailable !== null) return cjxlAvailable;
  try {
    const process = Bun.spawn(["cjxl", "--version"], {
      stdout: "ignore",
      stderr: "ignore",
    });
    cjxlAvailable = (await process.exited) === 0;
  } catch {
    cjxlAvailable = false;
  }
  return cjxlAvailable;
};

const encodeJxl = async (source: Uint8Array, quality: number): Promise<Uint8Array> => {
  if (await hasCjxl()) {
    const directory = await mkdtemp(join(tmpdir(), "mivo-jxl-"));
    try {
      const inputPath = join(directory, "input.png");
      const outputPath = join(directory, "output.jxl");
      await Bun.write(inputPath, source);
      const process = Bun.spawn(
        ["cjxl", inputPath, outputPath, "-q", String(quality), "-e", "4"],
        { stdout: "ignore", stderr: "pipe" },
      );
      const code = await process.exited;
      if (code === 0) return new Uint8Array(await readFile(outputPath));
      const error = await new Response(process.stderr).text();
      throw new Error(error.trim().split("\n").slice(-2).join(" "));
    } catch (error) {
      if (!(await hasFfmpeg())) {
        throw new ConvertError(
          error instanceof Error ? error.message : "Could not encode JPEG XL",
          422,
        );
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  if (!(await hasFfmpeg())) {
    throw new ConvertError(
      "JPEG XL needs cjxl or ffmpeg with libjxl installed on the server",
      503,
    );
  }

  const directory = await mkdtemp(join(tmpdir(), "mivo-jxl-"));
  try {
    const inputPath = join(directory, "input.png");
    const outputPath = join(directory, "output.jxl");
    await Bun.write(inputPath, source);
    const distance = Math.max(0, (100 - quality) / 25);
    const process = Bun.spawn(
      [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        "-c:v",
        "libjxl",
        "-distance",
        String(distance),
        "-effort",
        "7",
        outputPath,
      ],
      { stdout: "ignore", stderr: "pipe" },
    );
    const code = await process.exited;
    if (code !== 0) {
      const error = await new Response(process.stderr).text();
      throw new ConvertError(
        error.trim().split("\n").slice(-2).join(" ") || "Could not encode JPEG XL",
        422,
      );
    }
    return new Uint8Array(await readFile(outputPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const readStorageBytes = async (key: string): Promise<Uint8Array> => {
  const stored = await storage.get(key);
  if (!stored) throw new ConvertError("The source file could not be read", 404);
  return new Uint8Array(await new Response(stored.stream).arrayBuffer());
};

const copyThumbnail = async (row: MediaRow, mediaId: string): Promise<string | null> => {
  if (!row.thumb_key) return null;
  const stored = await storage.get(row.thumb_key);
  if (!stored) return null;
  const bytes = new Uint8Array(await new Response(stored.stream).arrayBuffer());
  const key = `${row.user_id}/thumbs/${mediaId}.jpg`;
  await storage.put(key, bytes, THUMBNAIL_MIME);
  return key;
};

const saveMedia = async (
  row: MediaRow,
  mediaId: string,
  storageKey: string,
  thumbKey: string | null,
  kind: "photo" | "video",
  format: string,
  mime: string,
  width: number,
  height: number,
  duration: number | null,
  bytes: number,
): Promise<MediaRow> => {
  const name = `${row.name} · ${format.toUpperCase()}`.slice(0, 160);
  insertMedia.run(
    mediaId,
    row.user_id,
    row.collection_id,
    kind,
    name,
    mime,
    storageKey,
    thumbKey,
    kind === "video" ? (row.poster ?? null) : null,
    width,
    height,
    duration,
    bytes,
    Date.now(),
  );

  const saved = db
    .query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?")
    .get(mediaId);
  if (!saved) throw new ConvertError("Could not save the converted file", 500);
  return saved;
};

const encodeAvifWithFfmpeg = async (
  source: Uint8Array,
  quality: number,
  width: number,
  height: number,
): Promise<Uint8Array> => {
  if (!(await hasFfmpeg())) {
    throw new ConvertError("This server has no AVIF encoder available", 422);
  }

  const directory = await mkdtemp(join(tmpdir(), "mivo-avif-"));
  try {
    const inputPath = join(directory, "input.bin");
    const outputPath = join(directory, "output.avif");
    await Bun.write(inputPath, source);
    const crf = Math.max(0, Math.min(63, Math.round(50 - quality * 0.35)));
    const process = Bun.spawn(
      [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        "-vf",
        `scale=${width}:${height}`,
        "-c:v",
        "libaom-av1",
        "-crf",
        String(crf),
        "-still-picture",
        "1",
        outputPath,
      ],
      { stdout: "ignore", stderr: "pipe" },
    );
    const code = await process.exited;
    if (code !== 0) {
      const error = await new Response(process.stderr).text();
      throw new ConvertError(
        error.trim().split("\n").slice(-2).join(" ") || "Could not encode AVIF",
        422,
      );
    }
    return new Uint8Array(await readFile(outputPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const convertImage = async (
  row: MediaRow,
  mediaId: string,
  format: string,
  quality: number,
  scale: number,
): Promise<MediaRow> => {
  const source = IMAGE_FORMATS[format];
  if (!source) throw new ConvertError("Unsupported image format for this file");
  if (!row.storage_key) throw new ConvertError("The source file is unavailable", 404);

  const input = await readStorageBytes(row.storage_key);
  let image = new Bun.Image(input, { autoOrient: true });
  const metadata = await image.metadata();
  const sourceWidth = metadata.width || row.width || 1;
  const sourceHeight = metadata.height || row.height || 1;
  const outputWidth = Math.max(1, Math.round(sourceWidth * scale));
  const outputHeight = Math.max(1, Math.round(sourceHeight * scale));

  if (scale < 1) {
    image = image.resize(outputWidth, outputHeight, { fit: "inside" });
  }

  let output: Uint8Array;
  try {
    if (format === "jpg" || format === "jpeg") {
      output = await image.jpeg({ quality, progressive: true }).bytes();
    } else if (format === "webp") {
      output = await image.webp({ quality }).bytes();
    } else if (format === "avif") {
      output = await image.avif({ quality }).bytes();
    } else if (format === "jxl") {
      output = await encodeJxl(input, quality);
    } else {
      output = await image.png().bytes();
    }
  } catch (error) {
    if (format === "avif") {
      output = await encodeAvifWithFfmpeg(input, quality, outputWidth, outputHeight);
    } else {
      throw new ConvertError(
        `This server could not encode ${format.toUpperCase()} images`,
        422,
      );
    }
  }

  const storageKey = `${row.user_id}/${mediaId}.${source.extension}`;
  let thumbKey: string | null = null;
  await storage.put(storageKey, output, source.mime);
  try {
    const thumbnail = (await createThumbnail(output)) ?? (await createThumbnail(input));
    if (thumbnail) {
      thumbKey = `${row.user_id}/thumbs/${mediaId}.jpg`;
      await storage.put(thumbKey, thumbnail, THUMBNAIL_MIME);
    }
  } catch {
    thumbKey = null;
  }

  try {
    return await saveMedia(
      row,
      mediaId,
      storageKey,
      thumbKey,
      "photo",
      format,
      source.mime,
      outputWidth,
      outputHeight,
      null,
      output.byteLength,
    );
  } catch (error) {
    await storage.delete(storageKey);
    if (thumbKey) await storage.delete(thumbKey);
    throw error;
  }
};

const convertVideo = async (
  row: MediaRow,
  mediaId: string,
  format: string,
  quality: number,
  scale: number,
): Promise<MediaRow> => {
  const target = VIDEO_FORMATS[format];
  if (!target) throw new ConvertError("Unsupported video format for this file");
  if (!row.storage_key) throw new ConvertError("The source file is unavailable", 404);
  if (!(await hasFfmpeg())) {
    throw new ConvertError(
      "Video conversion requires ffmpeg on the Mivo server. Install ffmpeg and try again.",
      503,
    );
  }

  const directory = await mkdtemp(join(tmpdir(), "mivo-convert-"));
  try {
    const sourceExtension = row.mime.includes("webm") ? "webm" : "mp4";
    const inputPath = join(directory, `input.${sourceExtension}`);
    const outputPath = join(directory, `output.${target.extension}`);
    const stored = await storage.get(row.storage_key);
    if (!stored) throw new ConvertError("The source file could not be read", 404);
    await Bun.write(inputPath, new Response(stored.stream));

    const crf = Math.max(16, Math.min(34, Math.round(36 - quality * 0.2)));
    const args = ["-y", "-loglevel", "error", "-i", inputPath, "-map", "0:v:0", "-map", "0:a?"];
    if (scale < 1) {
      args.push(
        "-vf",
        `scale=trunc(iw*${scale}/2)*2:trunc(ih*${scale}/2)*2`,
      );
    }
    if (format === "webm") {
      args.push(
        "-c:v",
        "libvpx-vp9",
        "-crf",
        String(crf + 4),
        "-b:v",
        "0",
        "-c:a",
        "libopus",
        "-b:a",
        "96k",
      );
    } else {
      args.push(
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        String(crf),
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
      );
    }
    args.push(outputPath);

    const process = Bun.spawn(["ffmpeg", ...args], {
      stdout: "ignore",
      stderr: "pipe",
    });
    const code = await process.exited;
    if (code !== 0) {
      const error = await new Response(process.stderr).text();
      throw new ConvertError(
        error.trim().split("\n").slice(-2).join(" ") || "ffmpeg could not convert this video",
        422,
      );
    }

    const output = new Uint8Array(await readFile(outputPath));
    const storageKey = `${row.user_id}/${mediaId}.${target.extension}`;
    await storage.put(storageKey, output, target.mime);
    let thumbKey: string | null = null;
    try {
      thumbKey = await copyThumbnail(row, mediaId);
    } catch {
      thumbKey = null;
    }

    const width = Math.max(2, Math.round((row.width * scale) / 2) * 2);
    const height = Math.max(2, Math.round((row.height * scale) / 2) * 2);
    try {
      return await saveMedia(
        row,
        mediaId,
        storageKey,
        thumbKey,
        "video",
        format,
        target.mime,
        width,
        height,
        row.duration,
        output.byteLength,
      );
    } catch (error) {
      await storage.delete(storageKey);
      if (thumbKey) await storage.delete(thumbKey);
      throw error;
    }
  } catch (error) {
    if (error instanceof ConvertError) throw error;
    throw new ConvertError(
      error instanceof Error ? error.message : "Could not convert this video",
      500,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

export interface SaveEditedOptions {
  format: string;
  quality?: number;
  mode: "overwrite" | "copy";
}

const SAVE_FORMATS: Record<string, { extension: string; mime: string }> = {
  png: { extension: "png", mime: "image/png" },
  jpeg: { extension: "jpg", mime: "image/jpeg" },
  webp: { extension: "webp", mime: "image/webp" },
  jxl: { extension: "jxl", mime: "image/jxl" },
};

export async function saveEditedPhoto(
  row: MediaRow,
  master: Uint8Array,
  options: SaveEditedOptions,
): Promise<MediaRow> {
  if (row.kind !== "photo") {
    throw new ConvertError("Only images can be saved from the canvas editor");
  }
  const format = options.format.toLowerCase();
  const target = SAVE_FORMATS[format];
  if (!target) throw new ConvertError("Unsupported image save format");
  if (options.mode !== "overwrite" && options.mode !== "copy") {
    throw new ConvertError("Invalid save mode");
  }

  const quality = clamp(Number(options.quality ?? 86) || 86, 1, 100);
  const image = new Bun.Image(master, { autoOrient: true });
  const metadata = await image.metadata();
  const width = metadata.width || row.width || 1;
  const height = metadata.height || row.height || 1;

  let output: Uint8Array;
  if (format === "png") {
    output = master;
  } else if (format === "jpeg") {
    output = await new Bun.Image(master, { autoOrient: true })
      .jpeg({ quality, progressive: true })
      .bytes();
  } else if (format === "webp") {
    output = await new Bun.Image(master, { autoOrient: true }).webp({ quality }).bytes();
  } else {
    output = await encodeJxl(master, quality);
  }

  const copy = options.mode === "copy";
  const mediaId = copy ? randomUUID() : row.id;
  const storageKey = `${row.user_id}/${mediaId}.${target.extension}`;
  const thumbnail = await createThumbnail(master);
  let thumbKey: string | null = thumbnail ? `${row.user_id}/thumbs/${mediaId}.jpg` : null;

  await storage.put(storageKey, output, target.mime);
  if (thumbnail && thumbKey) {
    try {
      await storage.put(thumbKey, thumbnail, THUMBNAIL_MIME);
    } catch {
      // A missing preview is better than failing the save.
      thumbKey = null;
    }
  }

  try {
    if (copy) {
      insertMedia.run(
        mediaId,
        row.user_id,
        row.collection_id,
        "photo",
        `${row.name} edit`.slice(0, 160),
        target.mime,
        storageKey,
        thumbKey,
        null,
        width,
        height,
        null,
        output.byteLength,
        Date.now(),
      );
    } else {
      const previousStorage = row.storage_key;
      const previousThumb = row.thumb_key;
      updateMedia.run(
        target.mime,
        storageKey,
        thumbKey,
        width,
        height,
        output.byteLength,
        row.id,
        row.user_id,
      );
      if (previousStorage && previousStorage !== storageKey) {
        await storage.delete(previousStorage);
      }
      if (previousThumb && previousThumb !== thumbKey) {
        await storage.delete(previousThumb);
      }
    }
  } catch (error) {
    if (copy || storageKey !== row.storage_key) await storage.delete(storageKey);
    if (thumbKey && (copy || thumbKey !== row.thumb_key)) await storage.delete(thumbKey);
    throw error;
  }

  const saved = db
    .query<MediaRow, [string]>("SELECT * FROM media WHERE id = ?")
    .get(mediaId);
  if (!saved) throw new ConvertError("Could not save the edited image", 500);
  return saved;
}

export async function convertMedia(
  row: MediaRow,
  options: ConvertOptions,
): Promise<MediaRow> {
  if (row.demo) throw new ConvertError("Sample media cannot be converted");
  if (!row.storage_key) throw new ConvertError("The source file is unavailable", 404);

  const format = options.format.toLowerCase();
  const quality = clamp(Number(options.quality ?? 82) || 82, 1, 100);
  const scale = clamp(Number(options.scale ?? 100) || 100, 10, 100) / 100;
  const mediaId = randomUUID();

  if (row.kind === "video") {
    return convertVideo(row, mediaId, format, quality, scale);
  }
  return convertImage(row, mediaId, format, quality, scale);
}
