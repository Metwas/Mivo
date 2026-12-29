import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { apiJson } from "../lib/api";
import { refreshLibrary } from "../lib/library";
import { notify } from "../lib/toast";
import type { MediaItem } from "../lib/types";
import { Icon } from "./Icon";

interface MediaConvertDialogProps {
  item: MediaItem;
  onClose: () => void;
}

const IMAGE_FORMATS = [
  { value: "webp", label: "WebP · good compression" },
  { value: "jpeg", label: "JPEG · universal" },
  { value: "png", label: "PNG · lossless" },
  { value: "avif", label: "AVIF · smallest files" },
  { value: "jxl", label: "JXL · JPEG XL" },
];

const VIDEO_FORMATS = [
  { value: "mp4", label: "MP4 · H.264" },
  { value: "webm", label: "WebM · VP9" },
];

export function MediaConvertDialog(props: MediaConvertDialogProps) {
  const isVideo = props.item.kind === "video";
  const formats = isVideo ? VIDEO_FORMATS : IMAGE_FORMATS;
  const [format, setFormat] = createSignal(formats[0].value);
  const [quality, setQuality] = createSignal(80);
  const [scale, setScale] = createSignal(100);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const lossy = () => format() !== "png";

  const close = () => {
    if (!busy()) props.onClose();
  };

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const convert = async () => {
    if (busy()) return;
    setBusy(true);
    setError(null);
    try {
      await apiJson<{ item: MediaItem }>("/api/media/convert", {
        method: "POST",
        body: JSON.stringify({
          id: props.item.id,
          format: format(),
          quality: quality(),
          scale: scale(),
        }),
      });
      await refreshLibrary();
      notify(
        `${isVideo ? "Video" : "Image"} converted to ${format().toUpperCase()}`,
        "accent",
      );
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not convert this file");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      class="modal-backdrop media-convert-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section class="modal-card media-convert-card" role="dialog" aria-modal="true" aria-label="Convert media">
        <header class="modal-head">
          <div class="modal-heading">
            <span class="modal-mark">
              <Icon name="convert" size={17} />
            </span>
            <div>
              <p class="eyebrow">Convert</p>
              <h2 class="modal-title">{isVideo ? "Compress video" : "Convert image"}</h2>
            </div>
          </div>
          <button type="button" class="icon-btn" onClick={close} aria-label="Close" disabled={busy()}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <div class="modal-body">
          <p class="media-convert-note">
            {isVideo
              ? "Creates a new library item using ffmpeg on the server. The original video is kept."
              : "Creates a new library item using fast server-side image encoding. The original image is kept."}
          </p>

          <label class="field">
            <span class="field-label">Format</span>
            <select
              class="text-input"
              value={format()}
              onChange={(event) => setFormat(event.currentTarget.value)}
              disabled={busy()}
            >
              <For each={formats}>
                {(option) => <option value={option.value}>{option.label}</option>}
              </For>
            </select>
          </label>

          <label class="field">
            <span class="field-label">Quality · {quality()}%</span>
            <input
              type="range"
              min="10"
              max="100"
              step="1"
              value={quality()}
              disabled={!lossy() || busy()}
              onInput={(event) => setQuality(Number(event.currentTarget.value))}
            />
          </label>

          <label class="field">
            <span class="field-label">Scale</span>
            <select
              class="text-input"
              value={String(scale())}
              onChange={(event) => setScale(Number(event.currentTarget.value))}
              disabled={busy()}
            >
              <option value="100">100% · original</option>
              <option value="75">75%</option>
              <option value="50">50%</option>
              <option value="25">25%</option>
            </select>
          </label>

          <Show when={error()}>
            <p class="form-error">{error()}</p>
          </Show>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn" onClick={close} disabled={busy()}>
            Cancel
          </button>
          <button type="button" class="btn btn-accent" onClick={convert} disabled={busy()}>
            <Show when={busy()} fallback={<Icon name="convert" size={14} />}>
              <span class="spinner" aria-hidden="true" />
            </Show>
            {busy() ? "Converting…" : "Convert copy"}
          </button>
        </div>
      </section>
    </div>
  );
}
