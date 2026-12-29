import { absoluteUrl } from "./api";

export type FilePickKind = "media" | "photo" | "video" | "image" | "music";

const PHOTO_ACCEPT =
       "image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp";
const VIDEO_ACCEPT =
       "video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v";

const ACCEPT_BY_KIND: Record<FilePickKind, string> = {
       media: `${PHOTO_ACCEPT},${VIDEO_ACCEPT}`,
       photo: PHOTO_ACCEPT,
       video: VIDEO_ACCEPT,
       image: PHOTO_ACCEPT,
       music:
              "audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/flac,audio/ogg,.mp3,.m4a,.aac,.wav,.flac,.ogg,.oga,.opus",
};

export function acceptForPickKind(kind: FilePickKind): string {
       return ACCEPT_BY_KIND[kind];
}

function pickWithInput(kind: FilePickKind): Promise<File[]> {
       return new Promise((resolve) => {
              const input = document.createElement("input");
              input.type = "file";
              input.multiple = true;
              input.accept = acceptForPickKind(kind);
              input.style.position = "fixed";
              input.style.opacity = "0";
              input.style.pointerEvents = "none";
              input.tabIndex = -1;
              input.setAttribute("aria-hidden", "true");
              document.body.appendChild(input);

              let settled = false;
              const finish = (files: File[]) => {
                     if (settled) {
                            return;
                     }

                     settled = true;
                     window.clearTimeout(safety);
                     input.remove();
                     resolve(files);
              };

              const safety = window.setTimeout(() => finish([]), 5 * 60_000);

              input.addEventListener("change", () => finish(Array.from(input.files ?? [])));
              input.addEventListener("cancel", () => finish([]));
              input.click();
       });
}

export async function pickFiles(kind: FilePickKind): Promise<File[]> {
       return pickWithInput(kind);
}

interface SaveFileOptions {
       url: string;
       filename: string;
}

const EXTENSION_BY_MIME: Record<string, string> = {
       "image/jpeg": "jpg",
       "image/png": "png",
       "image/webp": "webp",
       "image/avif": "avif",
       "image/jxl": "jxl",
       "image/gif": "gif",
       "image/bmp": "bmp",
       "image/heic": "heic",
       "image/heif": "heif",
       "video/mp4": "mp4",
       "video/webm": "webm",
       "video/quicktime": "mov",
       "video/x-m4v": "m4v",
       "video/ogg": "ogv",
       "video/x-matroska": "mkv",
       "audio/mpeg": "mp3",
       "audio/mp4": "m4a",
       "audio/aac": "aac",
       "audio/wav": "wav",
       "audio/flac": "flac",
       "audio/ogg": "ogg",
};

function filenameWithMimeExtension(filename: string, mime: string): string {
       const extension = EXTENSION_BY_MIME[mime.split(";")[0].trim().toLowerCase()];

       if (!extension) {
              return filename;
       }

       const base = filename.replace(/\.[^.]+$/, "");
       return `${base}.${extension}`;
}

export async function saveFile(options: SaveFileOptions): Promise<boolean> {
       const response = await fetch(absoluteUrl(options.url));

       if (!response.ok) {
              throw new Error("Could not download this file");
       }

       const blob = await response.blob();

       const objectUrl = URL.createObjectURL(blob);
       const anchor = document.createElement("a");
       anchor.href = objectUrl;
       anchor.download = filenameWithMimeExtension(options.filename, blob.type || response.headers.get("content-type") || "");
       document.body.appendChild(anchor);
       anchor.click();
       anchor.remove();
       window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
       return true;
}
