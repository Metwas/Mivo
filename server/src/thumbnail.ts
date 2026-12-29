export const THUMBNAIL_WIDTH = 640;
export const THUMBNAIL_HEIGHT = 480;
export const THUMBNAIL_QUALITY = 74;
export const THUMBNAIL_MIME = "image/jpeg";

/** Keep an enormous original from exhausting memory while generating a preview. */
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 120_000_000;

/**
 * Decode an uploaded image (or a frame captured from a video) and produce the
 * compact JPEG stored in the configured storage adapter. The result fits inside
 * 640×480 and keeps its aspect ratio. Returns null when the source format cannot
 * be decoded, so the original upload can still succeed.
 */
export async function createThumbnail(source: Uint8Array): Promise<Uint8Array | null> {
  if (source.byteLength === 0 || source.byteLength > MAX_SOURCE_BYTES) return null;

  try {
    const output = await new Bun.Image(source, {
      maxPixels: MAX_SOURCE_PIXELS,
      autoOrient: true,
    })
      .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: THUMBNAIL_QUALITY, progressive: true })
      .bytes();
    return output.byteLength > 0 ? output : null;
  } catch (error) {
    console.warn(
      "[mivo] Could not create a thumbnail:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/** Resize custom poster or backdrop art to fit inside `width`×`height`, as a good-quality JPEG. */
export async function createArt(source: Uint8Array, width: number, height: number): Promise<Uint8Array | null> {
  if (source.byteLength === 0 || source.byteLength > MAX_SOURCE_BYTES) return null;
  try {
    const output = await new Bun.Image(source, { maxPixels: MAX_SOURCE_PIXELS, autoOrient: true })
      .resize(width, height, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 88, progressive: true })
      .bytes();
    return output.byteLength > 0 ? output : null;
  } catch (error) {
    console.warn("[mivo] Could not read artwork:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Turn the browser-captured video poster into bytes for thumbnail processing. */
export function decodeImageDataUrl(dataUrl: string): Uint8Array | null {
  if (!dataUrl.startsWith("data:image/")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return null;
  const header = dataUrl.slice(0, comma);
  if (!/;base64$/i.test(header)) return null;
  try {
    const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
    return bytes.byteLength > 0 ? new Uint8Array(bytes) : null;
  } catch {
    return null;
  }
}
