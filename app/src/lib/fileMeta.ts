import { stripExtension } from "./format";

export type MediaKind = "photo" | "video";

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif", "gif", "bmp", "svg", "heic", "heif"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "ogv", "mkv"]);

function extensionOfFile(file: File): string {
       const index = file.name.lastIndexOf(".");
       return index >= 0 ? file.name.slice(index + 1).toLowerCase() : "";
}

export function mediaKindFromFile(file: File): MediaKind | null {
       if (file.type.startsWith("image/")) return "photo";
       if (file.type.startsWith("video/")) return "video";
       const extension = extensionOfFile(file);
       if (IMAGE_EXTENSIONS.has(extension)) return "photo";
       if (VIDEO_EXTENSIONS.has(extension)) return "video";
       return null;
}

export async function readImageDimensions(
       file: File,
): Promise<{ width: number; height: number }> {
       try {
              const bitmap = await createImageBitmap(file);
              const size = { width: bitmap.width, height: bitmap.height };
              bitmap.close();
              return size;
       } catch {
              const url = URL.createObjectURL(file);
              try {
                     const image = new Image();
                     image.src = url;
                     await image.decode();
                     return { width: image.naturalWidth, height: image.naturalHeight };
              } finally {
                     URL.revokeObjectURL(url);
              }
       }
}

export interface VideoDetails {
       width: number;
       height: number;
       duration: number;
       poster?: string;
}

export async function readVideoDetails(url: string): Promise<VideoDetails> {
       const video = document.createElement("video");
       video.preload = "auto";
       video.muted = true;
       video.playsInline = true;
       video.src = url;

       await new Promise<void>((resolve, reject) => {
              const timer = window.setTimeout(() => reject(new Error("Video timed out")), 8000);
              video.onloadeddata = () => {
                     window.clearTimeout(timer);
                     resolve();
              };
              video.onerror = () => {
                     window.clearTimeout(timer);
                     reject(new Error("Could not read video"));
              };
       });

       const duration = Number.isFinite(video.duration) ? video.duration : 0;
       let poster: string | undefined;
       try {
              if (duration > 0.4) {
                     await new Promise<void>((resolve) => {
                            const timer = window.setTimeout(resolve, 700);
                            video.onseeked = () => {
                                   window.clearTimeout(timer);
                                   resolve();
                            };
                            video.currentTime = Math.min(0.25, duration / 2);
                     });
              }
              const canvas = document.createElement("canvas");
              const maxWidth = 960;
              const scale = Math.min(1, maxWidth / video.videoWidth);
              canvas.width = Math.round(video.videoWidth * scale);
              canvas.height = Math.round(video.videoHeight * scale);
              canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
              poster = canvas.toDataURL("image/jpeg", 0.72);
       } catch {
              poster = undefined;
       }

       return {
              width: video.videoWidth,
              height: video.videoHeight,
              duration,
              poster,
       };
}

export async function readAudioDuration(url: string): Promise<number> {
       return new Promise((resolve, reject) => {
              const audio = document.createElement("audio");
              audio.preload = "metadata";
              let settled = false;
              const timer = window.setTimeout(() => {
                     if (settled) return;
                     settled = true;
                     audio.removeAttribute("src");
                     reject(new Error("Audio timed out"));
              }, 8000);

              audio.onloadedmetadata = () => {
                     if (settled) return;
                     settled = true;
                     window.clearTimeout(timer);
                     const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
                     audio.removeAttribute("src");
                     if (duration <= 0) reject(new Error("Could not read audio"));
                     else resolve(duration);
              };
              audio.onerror = () => {
                     if (settled) return;
                     settled = true;
                     window.clearTimeout(timer);
                     reject(new Error("Could not read audio"));
              };
              audio.src = url;
              audio.load();
       });
}

export async function avatarDataUrl(file: File, size = 256): Promise<string> {
       const objectUrl = URL.createObjectURL(file);
       try {
              const image = new Image();
              image.src = objectUrl;
              await image.decode();
              const side = Math.min(image.naturalWidth, image.naturalHeight);
              if (!side) throw new Error("Could not read this image");

              const canvas = document.createElement("canvas");
              canvas.width = size;
              canvas.height = size;
              const context = canvas.getContext("2d");
              if (!context) throw new Error("Could not process this image");
              context.drawImage(
                     image,
                     (image.naturalWidth - side) / 2,
                     (image.naturalHeight - side) / 2,
                     side,
                     side,
                     0,
                     0,
                     size,
                     size,
              );
              return canvas.toDataURL("image/png");
       } finally {
              URL.revokeObjectURL(objectUrl);
       }
}

export function trackName(
       filename: string,
): { title: string; artist: string; album: string } {
       let base = stripExtension(filename)
              .replace(/[_]+/g, " ")
              .replace(/\s+/g, " ")
              .trim();
       base = base.replace(/^\d{1,3}\s*[-.)]?\s+/, "").trim() || base;

       const match = base.match(/^(.+?)\s+-\s+(.+)$/);
       if (match) {
              return { artist: match[1].trim(), title: match[2].trim(), album: "Imports" };
       }
       return { title: base, artist: "Unknown artist", album: "Imports" };
}

const COVER_COLORS = [
       "#c9f24a",
       "#8e9cff",
       "#f2b45c",
       "#57d9cd",
       "#ff8fb1",
       "#ff8d6b",
       "#b9a7ff",
       "#6ee7b7",
];

export function coverColorFor(title: string, artist: string): string {
       const value = `${title}:${artist}`;
       let hash = 0;
       for (let index = 0; index < value.length; index += 1) {
              hash = (hash * 31 + value.charCodeAt(index)) | 0;
       }
       return COVER_COLORS[Math.abs(hash) % COVER_COLORS.length];
}
