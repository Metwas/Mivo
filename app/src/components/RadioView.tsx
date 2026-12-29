import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { currentTrack, playing, togglePlay } from "../lib/player";
import { playRadioStation } from "../lib/radio";
import type { RadioStation, ViewMode } from "../lib/types";
import { ContentToolbar } from "./ContentToolbar";
import { Icon } from "./Icon";
import { PAGE_SIZES, Pagination } from "./Pagination";

interface RadioViewProps {
  stations: RadioStation[];
  ready: boolean;
  error: string;
  query: string;
  view: ViewMode;
  onView: (view: ViewMode) => void;
  onRefresh: () => void;
  onPageChange?: () => void;
}

const RADIO_PAGE_SIZE_KEY = "mivo:radioPageSize";
const DEFAULT_RADIO_PAGE_SIZE = 12;

function readRadioPageSize(): number {
  try {
    const stored = Number(localStorage.getItem(RADIO_PAGE_SIZE_KEY));
    if (PAGE_SIZES.some((size) => size === stored)) return stored;
  } catch {
    // Use the default page size when storage is unavailable.
  }
  return DEFAULT_RADIO_PAGE_SIZE;
}

function stationTrackId(station: RadioStation): string {
  return `radio:${station.id}`;
}

export function RadioView(props: RadioViewProps) {
  const [page, setPage] = createSignal(1);
  const [pageSize, setPageSize] = createSignal(readRadioPageSize());
  const searching = () => props.query.trim().length > 0;
  const visible = createMemo(() => {
    const search = props.query.trim().toLowerCase();
    if (!search) return props.stations;
    return props.stations.filter((station) =>
      [station.name, station.genre, station.location, station.description]
        .join(" ")
        .toLowerCase()
        .includes(search),
    );
  });

  const pageCount = createMemo(() => Math.max(1, Math.ceil(visible().length / pageSize())));
  const currentPage = createMemo(() => Math.min(page(), pageCount()));
  const pagedStations = createMemo(() => {
    const start = (currentPage() - 1) * pageSize();
    return visible().slice(start, start + pageSize());
  });

  createEffect(() => {
    props.query;
    setPage(1);
  });

  createEffect(() => {
    if (page() > pageCount()) setPage(pageCount());
  });

  const goToPage = (next: number) => {
    const target = Math.max(1, Math.min(next, pageCount()));
    if (target === page()) return;
    setPage(target);
    props.onPageChange?.();
  };

  const choosePageSize = (size: number) => {
    if (!PAGE_SIZES.some((option) => option === size)) return;
    setPageSize(size);
    setPage(1);
    try {
      localStorage.setItem(RADIO_PAGE_SIZE_KEY, String(size));
    } catch {
      // Preference is still applied for this session.
    }
    props.onPageChange?.();
  };

  const activate = (station: RadioStation) => {
    if (currentTrack()?.id === stationTrackId(station)) {
      togglePlay();
      return;
    }
    void playRadioStation(station);
  };

  return (
    <>
      <ContentToolbar
        heading={
          <div class="content-heading">
            <h1>Internet radio</h1>
            <p class="content-meta">
              <span>
                {searching()
                  ? `${visible().length} of ${props.stations.length} stations`
                  : `${props.stations.length} stations`}
              </span>
              <span class="meta-dot">·</span>
              <span>Live public streams</span>
            </p>
          </div>
        }
        view={props.view}
        onView={props.onView}
      />

      <Show
        when={!props.error}
        fallback={
          <div class="empty-state radio-empty">
            <div class="empty-mark">
              <Icon name="radio" size={27} />
            </div>
            <h2>Radio stations unavailable</h2>
            <p>{props.error}</p>
            <button type="button" class="btn btn-accent" onClick={props.onRefresh}>
              <Icon name="refresh" size={14} />
              Try again
            </button>
          </div>
        }
      >
        <Show
          when={props.ready}
          fallback={
            <div class="radio-grid" aria-hidden="true">
              <For each={[0, 1, 2, 3, 4, 5]}>
                {() => (
                  <div class="radio-card radio-skeleton">
                    <span class="radio-skeleton-art" />
                    <span class="radio-skeleton-line" />
                    <span class="radio-skeleton-line short" />
                  </div>
                )}
              </For>
            </div>
          }
        >
          <Show
            when={visible().length > 0}
            fallback={
              <div class="empty-state radio-empty">
                <div class="empty-mark">
                  <Icon name="search" size={26} />
                </div>
                <h2>No stations found</h2>
                <p>There is nothing matching “{props.query.trim()}”.</p>
              </div>
            }
          >
            <Show
              when={props.view === "grid"}
              fallback={
                <div class="radio-list" role="list" aria-label="Radio stations">
                  <div class="radio-list-head" role="row">
                    <span>Station</span>
                    <span>Genre</span>
                    <span>Location</span>
                    <span>Stream</span>
                    <span />
                  </div>
                  <For each={pagedStations()}>
                    {(station) => {
                      const isCurrent = () => currentTrack()?.id === stationTrackId(station);
                      const isPlaying = () => isCurrent() && playing();
                      return (
                        <div
                          class="radio-row"
                          classList={{ current: isCurrent(), playing: isPlaying() }}
                          role="button"
                          tabindex="0"
                          aria-current={isCurrent() ? "true" : undefined}
                          aria-label={`${isPlaying() ? "Pause" : "Play"} ${station.name}, ${station.genre}`}
                          onClick={() => activate(station)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              activate(station);
                            }
                          }}
                        >
                          <div class="radio-row-station">
                            <span
                              class="radio-row-art"
                              style={{ "--station-color": station.color }}
                              aria-hidden="true"
                            >
                              <Icon name="radio" size={19} />
                            </span>
                            <span class="radio-row-copy">
                              <span class="radio-row-name">
                                {station.name}
                                <span class="radio-row-live">
                                  <i aria-hidden="true" />
                                  <span>Live</span>
                                </span>
                              </span>
                              <span class="radio-row-description">{station.description}</span>
                            </span>
                          </div>

                          <span class="radio-row-genre">{station.genre}</span>
                          <span class="radio-row-location">{station.location}</span>
                          <span class="radio-row-stream">
                            {station.bitrate} · {station.codec}
                          </span>

                          <span class="radio-row-actions">
                            <a
                              class="radio-site-link"
                              href={station.homepage}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open ${station.name} website`}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <Icon name="arrowUpRight" size={13} />
                            </a>
                            <span class="radio-row-play" aria-hidden="true">
                              <Icon name={isPlaying() ? "pause" : "play"} size={14} />
                            </span>
                          </span>
                        </div>
                      );
                    }}
                  </For>
                </div>
              }
            >
              <div class="radio-grid">
                <For each={pagedStations()}>
                  {(station) => {
                    const isCurrent = () => currentTrack()?.id === stationTrackId(station);
                    const isPlaying = () => isCurrent() && playing();
                    return (
                      <article
                        class="radio-card"
                        classList={{ current: isCurrent(), playing: isPlaying() }}
                        style={{ "--station-color": station.color }}
                      >
                        <div
                          class="radio-card-open"
                          role="button"
                          tabindex="0"
                          aria-label={`${isPlaying() ? "Pause" : "Play"} ${station.name}, ${station.genre}`}
                          onClick={() => activate(station)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              activate(station);
                            }
                          }}
                        >
                          <div class="radio-art">
                            <span class="radio-art-ring radio-art-ring-one" aria-hidden="true" />
                            <span class="radio-art-ring radio-art-ring-two" aria-hidden="true" />
                            <Icon name="radio" size={42} />
                            <span class="radio-live-chip">
                              <i aria-hidden="true" />
                              Live
                            </span>
                            <span class="radio-bitrate">{station.bitrate}</span>
                            <span class="radio-card-play" aria-hidden="true">
                              <Icon name={isPlaying() ? "pause" : "play"} size={18} />
                            </span>
                          </div>

                          <div class="radio-card-copy">
                            <p class="radio-name">{station.name}</p>
                            <p class="radio-meta">
                              {station.genre}
                              <span>·</span>
                              {station.location}
                            </p>
                            <p class="radio-description">{station.description}</p>
                          </div>
                        </div>

                        <div class="radio-card-foot">
                          <span>{station.codec} stream</span>
                          <a
                            class="radio-site-link"
                            href={station.homepage}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(event) => event.stopPropagation()}
                          >
                            Station site
                            <Icon name="arrowUpRight" size={11} />
                          </a>
                        </div>
                      </article>
                    );
                  }}
                </For>
              </div>
            </Show>
            <Pagination
              label="Radio pages"
              page={currentPage()}
              pageCount={pageCount()}
              pageSize={pageSize()}
              total={visible().length}
              onPage={goToPage}
              onPageSize={choosePageSize}
            />
          </Show>
        </Show>
      </Show>
    </>
  );
}
