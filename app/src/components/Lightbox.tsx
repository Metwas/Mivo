import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { collectionById, collectionName } from "../lib/collections";
import { formatBytes, formatDate, extensionOf, formatDuration, relativeDay } from "../lib/format";
import { saveFile } from "../lib/platform";
import { notify } from "../lib/toast";
import type { MediaItem } from "../lib/types";
import { conversionLabel, conversionOf } from "../lib/library";
import { Icon } from "./Icon";
import { ImageCanvasEditor } from "./ImageCanvasEditor";
import { MediaConvertDialog } from "./MediaConvertDialog";
import { RenameMediaDialog } from "./RenameMediaDialog";
import { ZoomPan, type ZoomPanHandle } from "./ZoomPan";

interface LightboxProps {
  item: MediaItem;
  index: number;
  total: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onFavorite: (id: string) => void;
  onDelete: (id: string) => void;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

async function downloadItem(item: MediaItem): Promise<void> {
  const match = item.src.match(/\.([a-z0-9]+)(?:[?#]|$)/i);
  const extension = match && match[1].length < 6 ? match[1] : item.kind === "video" ? "mp4" : "jpg";
  try {
    await saveFile({
      url: item.src,
      filename: `${item.name}.${extension.toLowerCase()}`,
    });
  } catch (error) {
    notify(error instanceof Error ? error.message : "Could not download this file", "danger");
  }
}

function Detail(props: { label: string; value: string }) {
  return (
    <div class="detail-row">
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}

export function Lightbox(props: LightboxProps) {
  const [infoOpen, setInfoOpen] = createSignal(false);
  const [imageLoaded, setImageLoaded] = createSignal(false);
  const [chromeHidden, setChromeHidden] = createSignal(false);
  const [editorOpen, setEditorOpen] = createSignal(false);
  const [convertOpen, setConvertOpen] = createSignal(false);
  const [renameOpen, setRenameOpen] = createSignal(false);
  let videoElement: HTMLVideoElement | undefined;
  let zoomHandle: ZoomPanHandle | undefined;

  const item = () => props.item;
  let lastMediaKey = "";

  createEffect(() => {
    const current = item();
    const mediaKey = `${current.id}:${current.src}`;
    // Favoriting replaces the item object but not the media. Only reset the
    // loaded/preview state when the viewed file actually changes.
    if (mediaKey === lastMediaKey) return;
    lastMediaKey = mediaKey;
    setImageLoaded(false);
    if (current.kind === "video") {
      queueMicrotask(() => {
        videoElement?.load();
        void videoElement?.play().catch(() => undefined);
      });
    }
  });

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (editorOpen() || convertOpen() || renameOpen()) return;
      switch (event.key) {
        case "Escape":
          props.onClose();
          break;
        case "ArrowLeft":
          event.preventDefault();
          props.onPrev();
          break;
        case "ArrowRight":
          event.preventDefault();
          props.onNext();
          break;
        case "i":
        case "I":
          setInfoOpen((open) => !open);
          break;
        case "f":
        case "F":
          props.onFavorite(item().id);
          break;
        case "e":
        case "E":
          if (item().kind === "photo") setEditorOpen(true);
          break;
        case "c":
        case "C":
          setConvertOpen(true);
          break;
        case "r":
        case "R":
          setRenameOpen(true);
          break;
        case "d":
        case "D":
          void downloadItem(item());
          break;
        case "h":
        case "H":
          setChromeHidden((hidden) => !hidden);
          break;
        case "+":
        case "=":
          if (item().kind === "photo") {
            event.preventDefault();
            zoomHandle?.zoomIn();
          }
          break;
        case "-":
        case "_":
          if (item().kind === "photo") {
            event.preventDefault();
            zoomHandle?.zoomOut();
          }
          break;
        case "0":
          if (item().kind === "photo") {
            event.preventDefault();
            zoomHandle?.reset();
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div
      class="lightbox"
      classList={{ "ui-hidden": chromeHidden() }}
      role="dialog"
      aria-modal="true"
      aria-label={`${item().name} viewer`}
    >
      <header class="viewer-top">
        <div class="viewer-heading">
          <span class="viewer-count">
            {pad(props.index + 1)} <i>/</i> {pad(props.total)}
          </span>
          <span class="viewer-rule" aria-hidden="true" />
          <div class="viewer-title-group">
            <p class="viewer-title">{item().name}</p>
            <p class="viewer-sub">
              {item().kind === "video" ? "Video" : "Photo"} · {collectionName(item().collectionId)}
            </p>
          </div>
        </div>

        <div class="viewer-actions">
          <Show when={item().kind === "photo"}>
            <button
              type="button"
              class="viewer-btn"
              onClick={() => setEditorOpen(true)}
              title="Edit on canvas (E)"
              aria-label="Edit on canvas"
            >
              <Icon name="pencil" size={17} />
            </button>
          </Show>
          <button
            type="button"
            class="viewer-btn"
            onClick={() => setConvertOpen(true)}
            title="Convert or compress (C)"
            aria-label="Convert or compress"
          >
            <Icon name="convert" size={17} />
          </button>
          <button
            type="button"
            class="viewer-btn"
            onClick={() => setRenameOpen(true)}
            title="Rename (R)"
            aria-label="Rename media"
          >
            <Icon name="text" size={17} />
          </button>
          <button
            type="button"
            class="viewer-btn"
            classList={{ "is-favorite": item().favorite }}
            onClick={() => props.onFavorite(item().id)}
            title="Favorite (F)"
            aria-label={item().favorite ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={item().favorite}
          >
            <Icon name="heart" size={17} fill={item().favorite} />
          </button>
          <button
            type="button"
            class="viewer-btn"
            classList={{ active: infoOpen() }}
            onClick={() => setInfoOpen((open) => !open)}
            title="Details (I)"
            aria-label="Toggle details"
            aria-pressed={infoOpen()}
          >
            <Icon name="info" size={17} />
          </button>
          <button
            type="button"
            class="viewer-btn"
            onClick={() => void downloadItem(item())}
            title="Download (D)"
            aria-label="Download"
          >
            <Icon name="download" size={17} />
          </button>
          <button
            type="button"
            class="viewer-btn viewer-btn-danger"
            onClick={() => props.onDelete(item().id)}
            title="Remove from library"
            aria-label="Remove from library"
          >
            <Icon name="trash" size={16} />
          </button>
          <span class="viewer-rule" aria-hidden="true" />
          <button
            type="button"
            class="viewer-btn"
            onClick={() => setChromeHidden(true)}
            title="Hide interface (H)"
            aria-label="Hide interface"
          >
            <Icon name="maximize" size={17} />
          </button>
          <button type="button" class="viewer-btn viewer-close" onClick={props.onClose} title="Close (Esc)" aria-label="Close viewer">
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>

      <div class="viewer-body">
        <div
          class="viewer-stage"
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            if (chromeHidden()) setChromeHidden(false);
            else props.onClose();
          }}
        >
          <button type="button" class="viewer-nav viewer-nav-prev" onClick={props.onPrev} aria-label="Previous item">
            <Icon name="chevronLeft" size={20} />
          </button>

          <div class="viewer-media-wrap">
            <ZoomPan
              class="viewer-zoom-pan"
              resetKey={`${item().id}:${item().src}`}
              disabled={item().kind === "video"}
              onReady={(handle) => (zoomHandle = handle)}
              onTap={() => {
                if (chromeHidden()) setChromeHidden(false);
              }}
            >
              <Show
                when={item().kind === "photo"}
                fallback={
                  <video
                    ref={(element) => (videoElement = element)}
                    class="viewer-media"
                    data-zoom-media
                    src={item().src}
                    poster={item().thumbnail ?? item().poster}
                    controls
                    autoplay
                    loop
                    muted
                    playsinline
                  />
                }
              >
                <Show when={item().thumbnail}>
                  {(thumbnail) => (
                    <img
                      class="viewer-thumb"
                      src={thumbnail()}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                    />
                  )}
                </Show>
                <img
                  class="viewer-media viewer-image"
                  classList={{ loaded: imageLoaded() }}
                  data-zoom-media
                  src={item().src}
                  alt={item().name}
                  draggable={false}
                  onLoad={() => setImageLoaded(true)}
                />
              </Show>
            </ZoomPan>
            <Show when={item().conversionFailed}>
              <p class="viewer-processing" role="status">
                <Icon name="refresh" size={13} />
                Couldn't convert this video, so it may not play here. Mivo tries again the next time it starts.
              </p>
            </Show>
            <Show when={item().processing}>
              <p class="viewer-processing" role="status">
                <Icon name="refresh" size={13} />
                {conversionOf(item().id)?.state === "queued"
                  ? "Waiting to convert this video so it plays everywhere. It'll update here when ready."
                  : `${conversionLabel(item().id)}: making this video play everywhere. It'll update here when ready.`}
              </p>
            </Show>
          </div>

          <button type="button" class="viewer-nav viewer-nav-next" onClick={props.onNext} aria-label="Next item">
            <Icon name="chevronRight" size={20} />
          </button>
        </div>

        <Show when={infoOpen()}>
          <aside class="viewer-info" aria-label="Item details">
            <div class="info-head">
              <p class="eyebrow">Details</p>
              <button type="button" class="info-close" onClick={() => setInfoOpen(false)} aria-label="Close details">
                <Icon name="close" size={15} />
              </button>
            </div>

            <h2 class="info-title">{item().name}</h2>
            <p class="info-sub">
              {item().kind === "video" ? "Video" : "Photograph"} · {collectionName(item().collectionId)}
            </p>

            <div class="info-section">
              <p class="info-label">File</p>
              <dl class="detail-list">
                <Detail label="Type" value={item().kind === "video" ? "Video" : "Photo"} />
                <Detail label="Format" value={extensionOf(item().src) || (item().kind === "video" ? "MP4" : "JPG")} />
                <Detail label="Dimensions" value={`${item().width} × ${item().height}`} />
                <Detail label="Size" value={formatBytes(item().bytes)} />
                <Show when={item().kind === "video" && item().duration}>
                  <Detail label="Duration" value={formatDuration(item().duration)} />
                </Show>
                <Detail label="Captured" value={formatDate(item().createdAt)} />
                <Detail label="Added" value={relativeDay(item().createdAt)} />
                <Detail label="Collection" value={collectionName(item().collectionId)} />
              </dl>
            </div>

            <Show when={item().exif}>
              {(exif) => (
                <div class="info-section">
                  <p class="info-label">Capture</p>
                  <dl class="detail-list">
                    <Detail label="Camera" value={exif().camera} />
                    <Detail label="Lens" value={exif().lens} />
                    <Detail label="Focal length" value={exif().focal} />
                    <Detail label="Aperture" value={exif().aperture} />
                    <Detail label="Shutter" value={`${exif().shutter}s`} />
                    <Detail label="ISO" value={String(exif().iso)} />
                  </dl>
                </div>
              )}
            </Show>

            <Show when={item().credit}>
              {(credit) => (
                <div class="info-section">
                  <p class="info-label">Credit</p>
                  <a class="credit-link" href={credit().url} target="_blank" rel="noreferrer">
                    {credit().name}
                    <Icon name="arrowUpRight" size={12} />
                  </a>
                </div>
              )}
            </Show>

            <Show when={item().demo}>
              <p class="info-note">Sample asset included with the Mivo demo library.</p>
            </Show>
          </aside>
        </Show>
      </div>

      <footer class="viewer-foot">
        <div class="viewer-meta">
          <span>{formatDate(item().createdAt)}</span>
          <span class="foot-dot">·</span>
          <span>
            {item().width} × {item().height}
          </span>
          <span class="foot-dot">·</span>
          <span>{formatBytes(item().bytes)}</span>
        </div>

        <div class="viewer-hints">
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd> Navigate
          </span>
          <Show when={item().kind === "photo"}>
            <span>
              <kbd>E</kbd> Edit
            </span>
          </Show>
          <span>
            <kbd>C</kbd> Convert
          </span>
          <span>
            <kbd>R</kbd> Rename
          </span>
          <span>
            <kbd>F</kbd> Favorite
          </span>
          <span>
            <kbd>I</kbd> Details
          </span>
          <span>
            <kbd>Scroll</kbd> Zoom
          </span>
          <span>
            <kbd>H</kbd> Hide UI
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </div>

        <div class="viewer-foot-right">
          <span
            class="viewer-album-dot"
            style={{ background: collectionById(item().collectionId)?.color ?? "#c9f24a" }}
          />
          {collectionName(item().collectionId)}
        </div>
      </footer>

      <Show when={editorOpen()}>
        <ImageCanvasEditor item={item()} onClose={() => setEditorOpen(false)} />
      </Show>

      <Show when={convertOpen()}>
        <MediaConvertDialog item={item()} onClose={() => setConvertOpen(false)} />
      </Show>

      <Show when={renameOpen()}>
        <RenameMediaDialog item={item()} onClose={() => setRenameOpen(false)} />
      </Show>
    </div>
  );
}
