import { batch, createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { collectionName } from "../lib/collections";
import { relativeDay } from "../lib/format";
import type { MediaItem } from "../lib/types";
import { Icon } from "./Icon";
import { ZoomPan, type ZoomPanHandle } from "./ZoomPan";

const PHOTO_DURATION = 5000;
const LOOP_KEY = "mivo:playlistLoop";

interface PlaylistPlayerProps {
  items: MediaItem[];
  title: string;
  onClose: () => void;
}

function readLoopPreference(): boolean {
  try {
    return localStorage.getItem(LOOP_KEY) === "true";
  } catch {
    return false;
  }
}

export function PlaylistPlayer(props: PlaylistPlayerProps) {
  let playerElement: HTMLDivElement | undefined;
  let videoElement: HTMLVideoElement | undefined;
  let zoomHandle: ZoomPanHandle | undefined;

  const [index, setIndex] = createSignal(0);
  const [chromeHidden, setChromeHidden] = createSignal(false);
  const [cycle, setCycle] = createSignal(0);
  const [playing, setPlaying] = createSignal(true);
  const [loop, setLoop] = createSignal(readLoopPreference());
  const [muted, setMuted] = createSignal(true);
  const [progress, setProgress] = createSignal(0);

  const current = () => props.items[index()] ?? null;
  const currentEntry = createMemo(() => {
    const item = current();
    return item ? { item, key: `${item.id}:${cycle()}` } : null;
  });
  const total = () => props.items.length;

  const advance = () => {
    if (index() < total() - 1) {
      batch(() => {
        setIndex(index() + 1);
        setPlaying(true);
        setCycle((value) => value + 1);
      });
      return;
    }
    if (loop()) {
      batch(() => {
        setIndex(0);
        setPlaying(true);
        setCycle((value) => value + 1);
      });
      return;
    }
    props.onClose();
  };

  const previous = () => {
    if (index() > 0) {
      batch(() => {
        setIndex(index() - 1);
        setPlaying(true);
        setCycle((value) => value + 1);
      });
    } else if (loop()) {
      batch(() => {
        setIndex(total() - 1);
        setPlaying(true);
        setCycle((value) => value + 1);
      });
    }
  };

  // Starting playback on a freshly mounted video can reject with AbortError
  // while the element is still being attached (or when it is replaced by the
  // next item). Ignore those and only report real playback failures.
  const playVideo = (video: HTMLVideoElement) => {
    void video
      .play()
      .then(() => {
        if (video === videoElement) setPlaying(true);
      })
      .catch((error: unknown) => {
        if (video !== videoElement) return;
        const name = error instanceof DOMException ? error.name : "";
        // Autoplay policies may block unmuted playback when the playlist
        // advances on its own. Fall back to muted playback instead of
        // stalling the playlist.
        if (name === "NotAllowedError" && !video.muted) {
          video.muted = true;
          setMuted(true);
          void video.play().then(
            () => {
              if (video === videoElement) setPlaying(true);
            },
            () => {
              if (video === videoElement) setPlaying(false);
            },
          );
          return;
        }
        if (name !== "AbortError") setPlaying(false);
      });
  };

  const togglePlayback = () => {
    const item = current();
    if (!item) return;

    if (item.kind === "video" && videoElement) {
      if (playing()) {
        videoElement.pause();
        setPlaying(false);
      } else {
        playVideo(videoElement);
      }
      return;
    }
    setPlaying((value) => !value);
  };

  const toggleLoop = () => {
    const next = !loop();
    setLoop(next);
    try {
      localStorage.setItem(LOOP_KEY, String(next));
    } catch {
      // The preference still applies for this session.
    }
  };

  const toggleMute = () => {
    const next = !muted();
    setMuted(next);
    if (videoElement) videoElement.muted = next;
  };

  const onStageClick = () => {
    if (chromeHidden()) {
      setChromeHidden(false);
      return;
    }
    togglePlayback();
  };

  // Photo timing and progress.
  createEffect(() => {
    const item = current();
    const active = playing();
    cycle();
    if (!item || item.kind !== "photo") return;

    setProgress(0);
    if (!active) return;

    const started = performance.now();
    const timer = window.setInterval(() => {
      const value = Math.min(1, (performance.now() - started) / PHOTO_DURATION);
      setProgress(value);
      if (value >= 1) {
        window.clearInterval(timer);
        advance();
      }
    }, 80);

    onCleanup(() => window.clearInterval(timer));
  });

  // Keep video playback and mute state in sync with the active item.
  createEffect(() => {
    const entry = currentEntry();
    if (!entry || entry.item.kind !== "video") {
      // The video element is gone once another item is shown; don't keep a
      // reference to a detached element around.
      videoElement = undefined;
      return;
    }
    setProgress(0);
    const video = videoElement;
    if (!video) return;
    video.muted = muted();
    if (playing()) {
      playVideo(video);
    } else {
      video.pause();
    }
  });

  onMount(() => {
    const player = playerElement;
    player?.focus();
    if (player?.requestFullscreen) {
      void player.requestFullscreen().catch(() => undefined);
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.key) {
        case "Escape":
          props.onClose();
          break;
        case " ":
          event.preventDefault();
          togglePlayback();
          break;
        case "ArrowRight":
          event.preventDefault();
          advance();
          break;
        case "ArrowLeft":
          event.preventDefault();
          previous();
          break;
        case "l":
        case "L":
          toggleLoop();
          break;
        case "m":
        case "M":
          if (current()?.kind === "video") toggleMute();
          break;
        case "h":
        case "H":
          setChromeHidden((hidden) => !hidden);
          break;
        case "+":
        case "=":
          event.preventDefault();
          zoomHandle?.zoomIn();
          break;
        case "-":
        case "_":
          event.preventDefault();
          zoomHandle?.zoomOut();
          break;
        case "0":
          event.preventDefault();
          zoomHandle?.reset();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      window.removeEventListener("keydown", onKeyDown);
      if (document.fullscreenElement && player?.contains(document.fullscreenElement)) {
        void document.exitFullscreen().catch(() => undefined);
      }
    });
  });

  return (
    <div
      ref={(element) => (playerElement = element)}
      class="playlist-player"
      classList={{ "ui-hidden": chromeHidden() }}
      role="dialog"
      aria-modal="true"
      aria-label={`Playlist: ${props.title}`}
      tabindex="-1"
    >
      <header class="playlist-top">
        <div class="playlist-heading">
          <p class="playlist-eyebrow">Playlist</p>
          <h2 class="playlist-title">{props.title}</h2>
        </div>
        <div class="playlist-top-actions">
          <button
            type="button"
            class="playlist-pill"
            classList={{ active: loop() }}
            onClick={toggleLoop}
            aria-pressed={loop()}
            title="Loop playlist (L)"
          >
            <Icon name="repeat" size={14} />
            <span>{loop() ? "Looping" : "Play once"}</span>
          </button>
          <button
            type="button"
            class="playlist-close"
            onClick={() => setChromeHidden(true)}
            aria-label="Hide interface"
            title="Hide interface (H)"
          >
            <Icon name="maximize" size={17} />
          </button>
          <button
            type="button"
            class="playlist-close"
            onClick={props.onClose}
            aria-label="Close playlist"
            title="Close (Esc)"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>

      <div class="playlist-stage" onClick={onStageClick}>
        <ZoomPan
          class="playlist-zoom-pan"
          resetKey={currentEntry()?.key}
          disabled={!currentEntry()}
          onReady={(handle) => (zoomHandle = handle)}
        >
          <Show when={currentEntry()} keyed>
            {(entry) => (
              <Show
                when={entry.item.kind === "video"}
                fallback={
                  <img
                    class="playlist-media"
                    data-zoom-media
                    src={entry.item.src}
                    alt={entry.item.name}
                    draggable={false}
                  />
                }
              >
                <video
                  ref={(element) => (videoElement = element)}
                  class="playlist-media"
                  data-zoom-media
                  src={entry.item.src}
                  poster={entry.item.thumbnail ?? entry.item.poster}
                  autoplay
                  playsinline
                  muted={muted()}
                  onTimeUpdate={(event) => {
                    const video = event.currentTarget;
                    if (video.duration > 0) setProgress(video.currentTime / video.duration);
                  }}
                  onEnded={(event) => {
                    if (event.currentTarget === videoElement) advance();
                  }}
                  onPlay={(event) => {
                    if (event.currentTarget === videoElement) setPlaying(true);
                  }}
                  onPause={(event) => {
                    const video = event.currentTarget;
                    // Ignore pause events from a video that has already been
                    // replaced by the next item.
                    if (video !== videoElement || !video.isConnected) return;
                    if (!video.ended) setPlaying(false);
                  }}
                  onError={(event) => {
                    if (event.currentTarget === videoElement) advance();
                  }}
                  aria-label={entry.item.name}
                />
              </Show>
            )}
          </Show>
        </ZoomPan>

        <Show when={!playing()}>
          <span class="playlist-paused" aria-hidden="true">
            <Icon name="play" size={30} />
          </span>
        </Show>

        <div class="playlist-counter">
          {String(index() + 1).padStart(2, "0")}
          <span>/</span>
          {String(total()).padStart(2, "0")}
        </div>
      </div>

      <footer class="playlist-bottom">
        <div class="playlist-progress" aria-hidden="true">
          <span style={{ width: `${Math.round(progress() * 100)}%` }} />
        </div>

        <div class="playlist-info">
          <p class="playlist-name">{current()?.name}</p>
          <p class="playlist-meta">
            {current() ? collectionName(current()!.collectionId) : ""}
            <span>·</span>
            {current()?.kind === "video" ? "Video" : "Photo"}
            <span>·</span>
            {current() ? relativeDay(current()!.createdAt) : ""}
          </p>
        </div>

        <div class="playlist-controls">
          <button type="button" class="playlist-control" onClick={previous} aria-label="Previous item" title="Previous">
            <Icon name="chevronLeft" size={18} />
          </button>
          <button
            type="button"
            class="playlist-control playlist-control-main"
            onClick={togglePlayback}
            aria-label={playing() ? "Pause" : "Play"}
            title={playing() ? "Pause (Space)" : "Play (Space)"}
          >
            <Icon name={playing() ? "pause" : "play"} size={18} />
          </button>
          <button type="button" class="playlist-control" onClick={advance} aria-label="Next item" title="Next">
            <Icon name="chevronRight" size={18} />
          </button>
        </div>

        <div class="playlist-tools">
          <Show when={current()?.kind === "video"}>
            <button
              type="button"
              class="playlist-tool"
              onClick={toggleMute}
              aria-label={muted() ? "Unmute video" : "Mute video"}
              title={muted() ? "Unmute (M)" : "Mute (M)"}
            >
              <Icon name={muted() ? "volumeOff" : "volume"} size={15} />
            </button>
          </Show>
          <span class="playlist-hint">
            <kbd>Space</kbd> Pause <span>·</span> <kbd>H</kbd> Hide UI <span>·</span>{" "}
            <kbd>Esc</kbd> Close
          </span>
        </div>
      </footer>
    </div>
  );
}
