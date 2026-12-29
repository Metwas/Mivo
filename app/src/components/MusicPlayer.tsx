import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { formatDuration } from "../lib/format";
import {
  closePlayer,
  currentIndex,
  currentTrack,
  cycleRepeat,
  duration,
  muted,
  next,
  playing,
  previous,
  queue,
  repeat,
  seek,
  setVolume,
  shuffle,
  time,
  toggleMute,
  togglePlay,
  toggleShuffle,
  toggleVisualizer,
  visualizerOpen,
  volume,
} from "../lib/player";
import { Icon } from "./Icon";
import { TrackCover } from "./TrackCover";

function repeatLabel(): string {
  if (repeat() === "one") return "Repeat one";
  if (repeat() === "all") return "Repeat all";
  return "Repeat off";
}

export function MusicPlayer() {
  const track = () => currentTrack();
  const live = () => Boolean(track()?.live);
  const maxTime = () => duration() || track()?.duration || 0;
  const progress = () => (maxTime() > 0 ? Math.min(100, (time() / maxTime()) * 100) : 0);
  const volumePercent = () => Math.round(volume() * 100);
  const [volumeOpen, setVolumeOpen] = createSignal(false);
  const [compactVolume, setCompactVolume] = createSignal(false);
  let volumeControl: HTMLDivElement | undefined;
  let volumeTrack: HTMLDivElement | undefined;
  let volumeDragging = false;

  onMount(() => {
    const query = window.matchMedia("(max-width: 960px)");
    const sync = () => {
      setCompactVolume(query.matches);
      if (!query.matches) setVolumeOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!volumeOpen()) return;
      if (volumeControl && event.target instanceof Node && volumeControl.contains(event.target)) return;
      setVolumeOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVolumeOpen(false);
    };

    setCompactVolume(query.matches);
    query.addEventListener("change", sync);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      query.removeEventListener("change", sync);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  const volumeButtonLabel = () =>
    compactVolume()
      ? volumeOpen()
        ? "Close volume control"
        : "Open volume control"
      : muted()
        ? "Unmute"
        : "Mute";

  const onVolumeButton = () => {
    if (compactVolume()) setVolumeOpen((open) => !open);
    else toggleMute();
  };

  const updateVolumeFromPointer = (event: PointerEvent) => {
    if (!volumeTrack) return;
    const rect = volumeTrack.getBoundingClientRect();
    const level = 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setVolume(Math.round(level * 100) / 100);
  };

  const onVolumePointerDown = (event: PointerEvent) => {
    event.preventDefault();
    volumeDragging = true;
    volumeTrack?.setPointerCapture(event.pointerId);
    updateVolumeFromPointer(event);
  };

  const onVolumePointerMove = (event: PointerEvent) => {
    if (volumeDragging) updateVolumeFromPointer(event);
  };

  const stopVolumeDrag = () => {
    volumeDragging = false;
  };

  const onVolumeKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.05;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") setVolume(Math.min(1, volume() + step));
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") setVolume(Math.max(0, volume() - step));
    else if (event.key === "Home") setVolume(0);
    else if (event.key === "End") setVolume(1);
    else return;
    event.preventDefault();
  };

  return (
    <section class="music-player" aria-label="Music player">
      <Show when={track()}>
        {(current) => (
          <>
            <Show
              when={!live()}
              fallback={
                <div class="player-live-bar" aria-hidden="true">
                  <span />
                </div>
              }
            >
              <input
                type="range"
                class="player-timeline"
                min="0"
                max={maxTime()}
                step="0.1"
                value={time()}
                onInput={(event) => seek(Number(event.currentTarget.value))}
                style={{ "--range": `${progress()}%` }}
                aria-label="Seek track"
                disabled={maxTime() <= 0}
              />
            </Show>

            <div class="player-track">
              <TrackCover track={current()} size={46} />
              <div class="player-track-copy">
                <p class="player-title" title={current().title}>
                  <span class="player-title-text">{current().title}</span>
                  <Show when={queue().length > 1}>
                    <span
                      class="player-queue-position"
                      title={`Track ${currentIndex() + 1} of ${queue().length}`}
                    >
                      {currentIndex() + 1} / {queue().length}
                    </span>
                  </Show>
                </p>
                <p class="player-artist" title={`${current().artist} · ${current().album}`}>
                  {current().artist}
                  <span>·</span>
                  {current().album}
                </p>
              </div>
            </div>

            <div class="player-center">
              <div class="player-controls">
                <button
                  type="button"
                  class="player-mini"
                  classList={{ active: shuffle() }}
                  onClick={toggleShuffle}
                  aria-label={shuffle() ? "Disable shuffle" : "Enable shuffle"}
                  aria-pressed={shuffle()}
                  title={shuffle() ? "Shuffle on" : "Shuffle off"}
                >
                  <Icon name="shuffle" size={14} />
                </button>
                <button
                  type="button"
                  class="player-step"
                  onClick={previous}
                  aria-label="Previous track"
                  title="Previous track"
                >
                  <Icon name="chevronLeft" size={17} />
                </button>
                <button
                  type="button"
                  class="player-play"
                  onClick={togglePlay}
                  aria-label={playing() ? "Pause" : "Play"}
                  title={playing() ? "Pause" : "Play"}
                >
                  <Icon name={playing() ? "pause" : "play"} size={18} />
                </button>
                <button
                  type="button"
                  class="player-step"
                  onClick={() => next()}
                  aria-label="Next track"
                  title="Next track"
                >
                  <Icon name="chevronRight" size={17} />
                </button>
                <button
                  type="button"
                  class="player-mini"
                  classList={{ active: repeat() !== "off" }}
                  onClick={cycleRepeat}
                  aria-label={repeatLabel()}
                  title={repeatLabel()}
                >
                  <Icon name="repeat" size={14} />
                  <Show when={repeat() === "one"}>
                    <span class="repeat-one">1</span>
                  </Show>
                </button>
              </div>

              <div class="player-time-row" classList={{ live: live() }} aria-hidden="true">
                <Show
                  when={live()}
                  fallback={
                    <>
                      <span>{formatDuration(time())}</span>
                      <span class="player-time-sep">/</span>
                      <span>{formatDuration(maxTime())}</span>
                    </>
                  }
                >
                  <span class="live-pulse" aria-hidden="true" />
                  <span class="player-live-label">Live</span>
                  <span class="player-time-sep">·</span>
                  <span>Internet radio</span>
                </Show>
              </div>
            </div>

            <div class="player-aux">
              <div ref={volumeControl} class="player-volume-control" classList={{ open: volumeOpen() }}>
                <button
                  type="button"
                  class="player-mini player-volume-toggle"
                  onClick={onVolumeButton}
                  aria-label={volumeButtonLabel()}
                  title={volumeButtonLabel()}
                  aria-expanded={compactVolume() ? volumeOpen() : undefined}
                  aria-controls={compactVolume() ? "player-volume-popover" : undefined}
                >
                  <Icon name={muted() || volume() === 0 ? "volumeOff" : "volume"} size={15} />
                </button>

                <div
                  id="player-volume-popover"
                  class="player-volume-popover"
                  aria-hidden={!volumeOpen()}
                >
                  <span class="player-volume-readout">{volumePercent()}%</span>
                  <div
                    ref={volumeTrack}
                    class="player-volume-slider"
                    role="slider"
                    tabindex="0"
                    aria-label="Volume"
                    aria-orientation="vertical"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={volumePercent()}
                    aria-valuetext={`${volumePercent()}%`}
                    onPointerDown={onVolumePointerDown}
                    onPointerMove={onVolumePointerMove}
                    onPointerUp={stopVolumeDrag}
                    onPointerCancel={stopVolumeDrag}
                    onKeyDown={onVolumeKeyDown}
                  >
                    <span class="player-volume-track" aria-hidden="true">
                      <span
                        class="player-volume-fill"
                        style={{ height: `${volumePercent()}%` }}
                      />
                      <span
                        class="player-volume-thumb"
                        style={{ bottom: `${volumePercent()}%` }}
                      />
                    </span>
                  </div>
                  <button
                    type="button"
                    class="player-volume-mute"
                    onClick={toggleMute}
                    aria-label={muted() ? "Unmute" : "Mute"}
                    title={muted() ? "Unmute" : "Mute"}
                  >
                    <Icon name={muted() || volume() === 0 ? "volumeOff" : "volume"} size={13} />
                  </button>
                </div>

                <input
                  type="range"
                  class="player-volume"
                  min="0"
                  max="1"
                  step="0.01"
                  value={volume()}
                  onInput={(event) => setVolume(Number(event.currentTarget.value))}
                  style={{ "--range": `${volumePercent()}%` }}
                  aria-label="Volume"
                />
              </div>

              <button
                type="button"
                class="player-visualizer-btn"
                classList={{ active: visualizerOpen() }}
                onClick={toggleVisualizer}
                aria-label={visualizerOpen() ? "Close music visualizer" : "Open music visualizer"}
                aria-pressed={visualizerOpen()}
                title="Music visualizer"
              >
                <Icon name="visualizer" size={15} />
              </button>
              <span class="player-sep" />
              <button
                type="button"
                class="player-close"
                onClick={closePlayer}
                aria-label="Close music player"
                title="Close player"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          </>
        )}
      </Show>
    </section>
  );
}
