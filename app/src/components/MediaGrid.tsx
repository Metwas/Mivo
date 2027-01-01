import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { collectionById, collectionName } from "../lib/collections";
import { formatBytes, formatDate, formatDuration, formatShortDate } from "../lib/format";
import type { MediaItem, ViewMode } from "../lib/types";
import { conversionOf, conversionLabel } from "../lib/library";
import { Icon } from "./Icon";

/** A thin bar along the bottom of a tile while its video converts. */
function ConversionBar(props: { id: string }) {
  const progress = () => conversionOf(props.id)?.progress ?? null;
  return (
    <span class="tile-convert" classList={{ waiting: progress() === null }} aria-hidden="true">
      <i style={{ width: `${(progress() ?? 0) * 100}%` }} />
    </span>
  );
}

interface MediaGridProps {
  items: MediaItem[];
  view: ViewMode;
  selected: Set<string>;
  onOpen: (id: string) => void;
  onSelect: (id: string) => void;
  onFavorite: (id: string) => void;
}

interface TileProps {
  item: MediaItem;
  index: number;
  selected: boolean;
  onOpen: (id: string) => void;
  onSelect: (id: string) => void;
  onFavorite: (id: string) => void;
}

function openFromKeyboard(event: KeyboardEvent, item: MediaItem, onOpen: (id: string) => void) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    onOpen(item.id);
  }
}

function MediaTile(props: TileProps) {
  const [loaded, setLoaded] = createSignal(false);
  const [previewing, setPreviewing] = createSignal(false);
  let videoElement: HTMLVideoElement | undefined;

  const item = () => props.item;

  const startPreview = () => {
    if (item().kind !== "video" || !videoElement) return;
    void videoElement
      .play()
      .then(() => setPreviewing(true))
      .catch(() => setPreviewing(false));
  };

  const stopPreview = () => {
    if (!videoElement) return;
    videoElement.pause();
    videoElement.currentTime = 0;
    setPreviewing(false);
  };

  return (
    <figure
      class="tile"
      classList={{ selected: props.selected }}
      style={{ "animation-delay": `${Math.min(props.index, 14) * 22}ms` }}
    >
      <div
        class="tile-visual"
        classList={{ "is-loaded": loaded(), "is-previewing": previewing() }}
        role="button"
        tabindex="0"
        aria-label={`Open ${item().name}`}
        onClick={() => props.onOpen(item().id)}
        onKeyDown={(event) => openFromKeyboard(event, item(), props.onOpen)}
        onPointerEnter={startPreview}
        onPointerLeave={stopPreview}
      >
        <Show
          when={item().kind === "photo"}
          fallback={
            <video
              ref={(element) => (videoElement = element)}
              class="tile-image"
              classList={{ loaded: loaded() }}
              src={item().src}
              poster={item().thumbnail ?? item().poster}
              muted
              loop
              playsinline
              preload="metadata"
              onLoadedData={() => setLoaded(true)}
            />
          }
        >
          <img
            class="tile-image"
            classList={{ loaded: loaded() }}
            src={item().thumbnail ?? item().src}
            alt={item().name}
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={() => setLoaded(true)}
          />
        </Show>

        <div class="tile-top">
          <button
            type="button"
            class="select-box"
            classList={{ checked: props.selected }}
            onClick={(event) => {
              event.stopPropagation();
              props.onSelect(item().id);
            }}
            aria-label={props.selected ? `Deselect ${item().name}` : `Select ${item().name}`}
            aria-pressed={props.selected}
          >
            <Show when={props.selected}>
              <Icon name="check" size={12} strokeWidth={2.6} />
            </Show>
          </button>

          <button
            type="button"
            class="fav-btn"
            classList={{ "is-favorite": item().favorite }}
            onClick={(event) => {
              event.stopPropagation();
              props.onFavorite(item().id);
            }}
            aria-label={item().favorite ? `Remove ${item().name} from favorites` : `Favorite ${item().name}`}
            aria-pressed={item().favorite}
          >
            <Icon name="heart" size={14} fill={item().favorite} />
          </button>
        </div>

        <Show when={item().kind === "video"}>
          <Show
            when={item().processing}
            fallback={
              <span
                class="chip chip-duration"
                classList={{ "chip-failed": !!item().conversionFailed }}
                title={item().conversionFailed ? "Couldn't convert this video; it may not play in the desktop app" : undefined}
              >
                {item().conversionFailed ? "Can't convert" : formatDuration(item().duration)}
              </span>
            }
          >
            <span class="chip chip-duration chip-processing" title="Converting so it plays everywhere">
              {conversionLabel(item().id)}
            </span>
            <ConversionBar id={item().id} />
          </Show>
          <span class="play-badge" classList={{ hidden: previewing() }}>
            <Icon name="play" size={15} />
          </span>
        </Show>
      </div>

      <figcaption class="tile-caption">
        <button type="button" class="tile-title" onClick={() => props.onOpen(item().id)}>
          {item().name}
        </button>
        <span class="tile-sub">
          {item().kind === "video" ? formatDuration(item().duration) : formatShortDate(item().createdAt)}
        </span>
      </figcaption>
    </figure>
  );
}

function MediaRow(props: TileProps) {
  const item = () => props.item;

  return (
    <div
      class="list-row"
      classList={{ selected: props.selected }}
      role="row"
      tabindex="0"
      onClick={() => props.onOpen(item().id)}
      onKeyDown={(event) => openFromKeyboard(event, item(), props.onOpen)}
    >
      <div class="list-select">
        <button
          type="button"
          class="select-box select-box-always"
          classList={{ checked: props.selected }}
          onClick={(event) => {
            event.stopPropagation();
            props.onSelect(item().id);
          }}
          aria-label={props.selected ? `Deselect ${item().name}` : `Select ${item().name}`}
          aria-pressed={props.selected}
        >
          <Show when={props.selected}>
            <Icon name="check" size={12} strokeWidth={2.6} />
          </Show>
        </button>
      </div>

      <div class="list-name">
        <div class="list-thumb">
          <Show
            when={item().kind === "photo"}
            fallback={
              <Show
                when={item().thumbnail ?? item().poster}
                fallback={
                  <span class="list-thumb-fallback">
                    <Icon name="play" size={12} />
                  </span>
                }
              >
                {(poster) => <img src={poster()} alt="" loading="lazy" draggable={false} />}
              </Show>
            }
          >
            <img
              src={item().thumbnail ?? item().src}
              alt=""
              loading="lazy"
              draggable={false}
            />
          </Show>
          <Show when={item().kind === "video"}>
            <span class="list-play">
              <Icon name="play" size={8} />
            </span>
          </Show>
        </div>
        <div class="list-name-text">
          <span class="list-title">{item().name}</span>
          <span class="list-kind">
            {item().kind === "video" ? `Video · ${formatDuration(item().duration)}` : "Photo"}
          </span>
        </div>
      </div>

      <div class="list-album">
        <span
          class="album-dot"
          style={{ background: collectionById(item().collectionId)?.color ?? "var(--faint)" }}
        />
        {collectionName(item().collectionId)}
      </div>

      <div class="list-date">{formatDate(item().createdAt)}</div>
      <div class="list-size">{formatBytes(item().bytes)}</div>

      <div class="list-actions">
        <button
          type="button"
          class="fav-btn fav-btn-plain"
          classList={{ "is-favorite": item().favorite }}
          onClick={(event) => {
            event.stopPropagation();
            props.onFavorite(item().id);
          }}
          aria-label={item().favorite ? `Remove ${item().name} from favorites` : `Favorite ${item().name}`}
          aria-pressed={item().favorite}
        >
          <Icon name="heart" size={15} fill={item().favorite} />
        </button>
      </div>
    </div>
  );
}

export function MediaGrid(props: MediaGridProps) {
  let surface: HTMLDivElement | undefined;
  let gridElement: HTMLDivElement | undefined;
  let listBody: HTMLDivElement | undefined;
  let scrollElement: HTMLElement | null = null;
  let resizeObserver: ResizeObserver | undefined;
  let observedElement: HTMLElement | null = null;
  let observedWidth = -1;
  let frame = 0;

  const OVERSCAN = 2;
  const [virtualReady, setVirtualReady] = createSignal(false);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewportHeight, setViewportHeight] = createSignal(0);
  const [anchorTop, setAnchorTop] = createSignal(0);
  const [columns, setColumns] = createSignal(4);
  const [gridRowHeight, setGridRowHeight] = createSignal(280);
  const [listRowHeight, setListRowHeight] = createSignal(58);

  const isList = () => props.view === "list";
  const rowHeight = () => (isList() ? listRowHeight() : gridRowHeight());
  const totalRows = createMemo(() => {
    const count = props.items.length;
    if (count === 0) return 0;
    return isList() ? count : Math.ceil(count / columns());
  });

  const range = createMemo(() => {
    const count = props.items.length;
    if (!virtualReady() || count === 0) return { start: 0, end: count };

    const rows = totalRows();
    const maxRow = Math.max(rows - 1, 0);
    const startPx = scrollTop() - anchorTop();
    const endPx = startPx + viewportHeight();
    const startRow = Math.min(
      Math.max(Math.floor(startPx / rowHeight()) - OVERSCAN, 0),
      maxRow,
    );
    const endRow = Math.min(
      Math.max(Math.ceil(endPx / rowHeight()) + OVERSCAN, startRow + 1),
      rows,
    );

    if (isList()) return { start: startRow, end: Math.min(endRow, count) };
    return {
      start: startRow * columns(),
      end: Math.min(endRow * columns(), count),
    };
  });

  const visibleItems = createMemo(() => props.items.slice(range().start, range().end));

  const topPadding = createMemo(() => {
    if (!virtualReady()) return 0;
    const startRow = isList() ? range().start : Math.floor(range().start / columns());
    return startRow * rowHeight();
  });

  const bottomPadding = createMemo(() => {
    if (!virtualReady()) return 0;
    const endRow = isList() ? range().end : Math.ceil(range().end / columns());
    return Math.max(0, (totalRows() - endRow) * rowHeight());
  });

  const measure = () => {
    if (!scrollElement) return;
    const anchor = isList() ? listBody : gridElement;
    if (!anchor) return;

    const scrollRect = scrollElement.getBoundingClientRect();
    setViewportHeight(scrollElement.clientHeight);
    setScrollTop(scrollElement.scrollTop);
    setAnchorTop(anchor.getBoundingClientRect().top - scrollRect.top + scrollElement.scrollTop);

    if (isList()) {
      const row = listBody?.querySelector<HTMLElement>(".list-row");
      if (row && Math.abs(row.offsetHeight - listRowHeight()) > 0.5) {
        setListRowHeight(row.offsetHeight);
      }
      return;
    }

    if (!gridElement) return;
    const styles = getComputedStyle(gridElement);
    const tracks = styles.gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
    if (tracks.length > 0) setColumns(tracks.length);

    const tile = gridElement.querySelector<HTMLElement>(".tile");
    if (tile) {
      const gap = Number.parseFloat(styles.rowGap) || 0;
      const next = tile.offsetHeight + gap;
      if (next > 0 && Math.abs(next - gridRowHeight()) > 0.5) setGridRowHeight(next);
    }
  };

  const scheduleMeasure = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  };

  const attachObserver = () => {
    const target = isList() ? listBody : gridElement;
    if (!target || target === observedElement) return;

    resizeObserver?.disconnect();
    observedElement = target;
    observedWidth = -1;
    resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (Math.abs(width - observedWidth) < 0.5) return;
      observedWidth = width;
      measure();
    });
    resizeObserver.observe(target);
  };

  onMount(() => {
    scrollElement = (surface?.closest(".content-scroll") as HTMLElement | null) ?? null;
    scrollElement?.addEventListener("scroll", scheduleMeasure, { passive: true });
    window.addEventListener("resize", scheduleMeasure);

    requestAnimationFrame(() => {
      attachObserver();
      measure();
      setVirtualReady(true);
    });

    onCleanup(() => {
      scrollElement?.removeEventListener("scroll", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
      resizeObserver?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    });
  });

  createEffect(() => {
    props.view;
    props.items;
    const pending = requestAnimationFrame(() => {
      attachObserver();
      measure();
    });
    onCleanup(() => cancelAnimationFrame(pending));
  });

  return (
    <div class="media-surface" ref={surface}>
      <Show
        when={isList()}
        fallback={
          <div
            ref={gridElement}
            class="media-grid"
            classList={{ "is-virtual": virtualReady() }}
            role="list"
            aria-label="Media grid"
            style={{
              "padding-top": `${topPadding()}px`,
              "padding-bottom": `${bottomPadding()}px`,
            }}
          >
            <For each={visibleItems()}>
              {(item, index) => (
                <MediaTile
                  item={item}
                  index={range().start + index()}
                  selected={props.selected.has(item.id)}
                  onOpen={props.onOpen}
                  onSelect={props.onSelect}
                  onFavorite={props.onFavorite}
                />
              )}
            </For>
          </div>
        }
      >
        <div class="media-list" role="table" aria-label="Media list">
          <div class="list-head" role="row">
            <span />
            <span>Name</span>
            <span>Collection</span>
            <span>Captured</span>
            <span>Size</span>
            <span />
          </div>
          <div
            ref={listBody}
            class="list-body"
            style={{
              "padding-top": `${topPadding()}px`,
              "padding-bottom": `${bottomPadding()}px`,
            }}
          >
            <For each={visibleItems()}>
              {(item, index) => (
                <MediaRow
                  item={item}
                  index={range().start + index()}
                  selected={props.selected.has(item.id)}
                  onOpen={props.onOpen}
                  onSelect={props.onSelect}
                  onFavorite={props.onFavorite}
                />
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}

export function LibrarySkeleton() {
  return (
    <div class="media-grid" aria-hidden="true">
      <For each={Array.from({ length: 10 })}>
        {() => (
          <div class="tile skeleton-tile">
            <div class="skeleton-visual" />
            <div class="skeleton-line" />
          </div>
        )}
      </For>
    </div>
  );
}
