import { createSignal } from "solid-js";
import { notify } from "./toast";
import type { Track } from "./types";

export type RepeatMode = "off" | "all" | "one";

const VOLUME_KEY = "mivo:music-volume";
const MUTED_KEY = "mivo:music-muted";
const SHUFFLE_KEY = "mivo:music-shuffle";
const REPEAT_KEY = "mivo:music-repeat";

function readNumber(key: string, fallback: number): number {
       try {
              const stored = localStorage.getItem(key);
              if (stored === null) return fallback;
              const value = Number(stored);
              return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
       } catch {
              return fallback;
       }
}

function readBoolean(key: string, fallback: boolean): boolean {
       try {
              const value = localStorage.getItem(key);
              return value === null ? fallback : value === "true";
       } catch {
              return fallback;
       }
}

function readRepeat(): RepeatMode {
       try {
              const value = localStorage.getItem(REPEAT_KEY);
              if (value === "all" || value === "one" || value === "off") return value;
       } catch {
              // Fall through to the default.
       }
       return "off";
}

function persist(key: string, value: string): void {
       try {
              localStorage.setItem(key, value);
       } catch {
              // The session still reflects the preference.
       }
}

const [queue, setQueue] = createSignal<Track[]>([]);
const [currentIndex, setCurrentIndex] = createSignal(0);
const [playing, setPlaying] = createSignal(false);
const [time, setTime] = createSignal(0);
const [duration, setDuration] = createSignal(0);
const [volume, setVolumeSignal] = createSignal(readNumber(VOLUME_KEY, 0.8));
const [muted, setMutedSignal] = createSignal(readBoolean(MUTED_KEY, false));
const [shuffle, setShuffleSignal] = createSignal(readBoolean(SHUFFLE_KEY, false));
const [repeat, setRepeatSignal] = createSignal<RepeatMode>(readRepeat());
const [visualizerOpen, setVisualizerOpen] = createSignal(false);

export {
       queue,
       currentIndex,
       playing,
       time,
       duration,
       volume,
       muted,
       shuffle,
       repeat,
       visualizerOpen,
};

export const currentTrack = () => queue()[currentIndex()] ?? null;

let audio: HTMLAudioElement | null = null;
let audioContext: AudioContext | null = null;
let analyser: AnalyserNode | null = null;

function updateMediaSession(track: Track | null): void {
       if (!("mediaSession" in navigator)) return;
       try {
              if (!track) {
                     navigator.mediaSession.metadata = null;
                     return;
              }
              if ("MediaMetadata" in window) {
                     navigator.mediaSession.metadata = new MediaMetadata({
                            title: track.title,
                            artist: track.artist,
                            album: track.album,
                     });
              }
       } catch {
              // Media Session support is optional.
       }
}

function setupMediaSession(): void {
       if (!("mediaSession" in navigator)) return;
       try {
              navigator.mediaSession.setActionHandler("play", () => resume());
              navigator.mediaSession.setActionHandler("pause", () => pause());
              navigator.mediaSession.setActionHandler("previoustrack", () => previous());
              navigator.mediaSession.setActionHandler("nexttrack", () => next());
              navigator.mediaSession.setActionHandler("seekto", (details) => {
                     if (typeof details.seekTime === "number") seek(details.seekTime);
              });
       } catch {
              // Some browsers only support a subset of handlers.
       }
}

function handleEnded(): void {
       const liveTrack = currentTrack();
       if (liveTrack?.live) {
              // Icecast connections occasionally drop. Reconnect the same station rather
              // than stopping the radio playback.
              window.setTimeout(() => {
                     if (currentTrack()?.id === liveTrack.id) loadCurrent(true);
              }, 1200);
              return;
       }

       if (repeat() === "one") {
              if (audio) {
                     audio.currentTime = 0;
                     setTime(0);
                     void audio.play().catch(() => setPlaying(false));
              }
              return;
       }

       const list = queue();
       if (list.length === 0) return;

       if (shuffle() && list.length > 1) {
              let nextIndex = currentIndex();
              while (nextIndex === currentIndex()) {
                     nextIndex = Math.floor(Math.random() * list.length);
              }
              setCurrentIndex(nextIndex);
              loadCurrent(true);
              return;
       }

       if (currentIndex() < list.length - 1) {
              setCurrentIndex(currentIndex() + 1);
              loadCurrent(true);
              return;
       }

       if (repeat() === "all") {
              setCurrentIndex(0);
              loadCurrent(true);
              return;
       }

       setPlaying(false);
       setTime(duration());
}

function ensureAudio(): HTMLAudioElement {
       if (audio) return audio;

       const element = new Audio();
       element.preload = "metadata";
       element.crossOrigin = "anonymous";
       element.volume = volume();
       element.muted = muted();

       element.addEventListener("timeupdate", () => {
              if (!currentTrack()?.live) setTime(element.currentTime);
       });
       element.addEventListener("durationchange", () => {
              if (Number.isFinite(element.duration)) setDuration(element.duration);
       });
       element.addEventListener("loadedmetadata", () => {
              if (Number.isFinite(element.duration)) setDuration(element.duration);
       });
       element.addEventListener("play", () => {
              setPlaying(true);
              if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
       });
       element.addEventListener("pause", () => {
              setPlaying(false);
              if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
       });
       element.addEventListener("ended", handleEnded);
       element.addEventListener("error", () => {
              setPlaying(false);
              const track = currentTrack();
              if (track) notify(`Could not play “${track.title}”`, "danger");
       });

       audio = element;
       setupMediaSession();
       return element;
}

function loadCurrent(autoplay: boolean): void {
       const track = currentTrack();
       if (!track) return;

       const element = ensureAudio();
       setTime(0);
       setDuration(track.duration > 0 ? track.duration : 0);
       element.src = track.src;
       element.load();
       updateMediaSession(track);

       if (autoplay) {
              setPlaying(true);
              void element.play().catch(() => setPlaying(false));
       }
}

export function playQueue(tracks: Track[], startIndex = 0): void {
       if (tracks.length === 0) return;
       const index = Math.min(Math.max(0, startIndex), tracks.length - 1);
       setQueue([...tracks]);
       setCurrentIndex(index);
       loadCurrent(true);
}

export function resume(): void {
       const track = currentTrack();
       if (!track) return;
       const element = ensureAudio();
       if (!element.src) {
              loadCurrent(true);
              return;
       }
       if (element.ended) {
              element.currentTime = 0;
              setTime(0);
       }
       setPlaying(true);
       void element.play().catch(() => setPlaying(false));
}

export function pause(): void {
       setPlaying(false);
       audio?.pause();
}

export function pauseMusic(): void {
       if (playing()) pause();
}

export function togglePlay(): void {
       if (playing()) pause();
       else resume();
}

export function seek(seconds: number): void {
       const element = audio;
       if (!element || currentTrack()?.live) return;
       const max = Number.isFinite(duration()) ? duration() : (currentTrack()?.duration ?? 0);
       const next = Math.min(Math.max(0, seconds), max);
       element.currentTime = next;
       setTime(next);
}

export function next(): void {
       const list = queue();
       if (list.length === 0) return;

       if (shuffle() && list.length > 1) {
              let nextIndex = currentIndex();
              while (nextIndex === currentIndex()) {
                     nextIndex = Math.floor(Math.random() * list.length);
              }
              setCurrentIndex(nextIndex);
              loadCurrent(true);
              return;
       }

       if (currentIndex() < list.length - 1) {
              setCurrentIndex(currentIndex() + 1);
              loadCurrent(true);
              return;
       }

       if (repeat() === "all") {
              setCurrentIndex(0);
              loadCurrent(true);
              return;
       }

       if (audio) {
              audio.pause();
              audio.currentTime = 0;
       }
       setTime(0);
}

export function previous(): void {
       const list = queue();
       if (list.length === 0) return;

       if (!currentTrack()?.live && (audio?.currentTime ?? 0) > 3) {
              seek(0);
              return;
       }

       if (currentIndex() > 0) {
              setCurrentIndex(currentIndex() - 1);
              loadCurrent(true);
              return;
       }

       if (repeat() === "all") {
              setCurrentIndex(list.length - 1);
              loadCurrent(true);
              return;
       }

       seek(0);
}

export function setVolume(value: number): void {
       const next = Math.min(1, Math.max(0, value));
       setVolumeSignal(next);
       persist(VOLUME_KEY, String(next));
       if (audio) audio.volume = next;
       if (next > 0 && muted()) {
              setMutedSignal(false);
              persist(MUTED_KEY, "false");
              if (audio) audio.muted = false;
       }
}

export function toggleMute(): void {
       const next = !muted();
       setMutedSignal(next);
       persist(MUTED_KEY, String(next));
       if (audio) audio.muted = next;
}

export function cycleRepeat(): void {
       const order: RepeatMode[] = ["off", "all", "one"];
       const nextMode = order[(order.indexOf(repeat()) + 1) % order.length];
       setRepeatSignal(nextMode);
       persist(REPEAT_KEY, nextMode);
}

export function toggleShuffle(): void {
       const next = !shuffle();
       setShuffleSignal(next);
       persist(SHUFFLE_KEY, String(next));
}

export function closePlayer(): void {
       audio?.pause();
       if (audio) {
              audio.removeAttribute("src");
              audio.load();
       }
       setVisualizerOpen(false);
       setQueue([]);
       setCurrentIndex(0);
       setPlaying(false);
       setTime(0);
       setDuration(0);
       updateMediaSession(null);
}

export function toggleVisualizer(): void {
       if (!currentTrack()) return;
       if (!visualizerOpen()) void getAnalyser();
       setVisualizerOpen(!visualizerOpen());
}

export function closeVisualizer(): void {
       setVisualizerOpen(false);
}

/**
 * The visualizer connects the persistent audio element to a Web Audio analyser
 * once. The graph stays connected for the rest of the session.
 */
export function getAnalyser(): AnalyserNode | null {
       try {
              if (analyser) {
                     if (audioContext?.state === "suspended") void audioContext.resume().catch(() => undefined);
                     return analyser;
              }

              const element = ensureAudio();
              const AudioContextConstructor =
                     window.AudioContext ??
                     (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
              if (!AudioContextConstructor) return null;

              audioContext = new AudioContextConstructor();
              const nextAnalyser = audioContext.createAnalyser();
              nextAnalyser.fftSize = 1024;
              nextAnalyser.smoothingTimeConstant = 0.82;
              audioContext.createMediaElementSource(element).connect(nextAnalyser);
              nextAnalyser.connect(audioContext.destination);
              analyser = nextAnalyser;

              if (audioContext.state === "suspended") void audioContext.resume().catch(() => undefined);
              return analyser;
       } catch (error) {
              console.warn("[mivo] Audio analyser unavailable:", error);
              return null;
       }
}

export function updateQueuedTracks(tracks: Track[]): void {
       if (tracks.length === 0) return;

       const updates = new Map<string, Track>();
       for (let index = 0; index < tracks.length; index += 1) {
              const track = tracks[index];
              updates.set(track.id, track);
       }

       setQueue((current) => {
              let changed = false;
              const next = new Array<Track>(current.length);
              for (let index = 0; index < current.length; index += 1) {
                     const entry = current[index];
                     const update = updates.get(entry.id);
                     if (update) {
                            next[index] = { ...entry, ...update };
                            changed = true;
                     } else {
                            next[index] = entry;
                     }
              }
              return changed ? next : current;
       });
}

export function removeTracksFromQueue(ids: Set<string>): void {
       if (ids.size === 0) return;

       const list = queue();
       if (list.length === 0) return;

       const current = currentTrack();
       const currentId = current?.id;
       const index = currentIndex();
       const next: Track[] = [];
       let removedBeforeCurrent = 0;
       let currentRemoved = false;

       for (let position = 0; position < list.length; position += 1) {
              const track = list[position];
              if (ids.has(track.id)) {
                     if (track.id === currentId) currentRemoved = true;
                     else if (position < index) removedBeforeCurrent += 1;
                     continue;
              }
              next.push(track);
       }

       if (currentRemoved) {
              closePlayer();
              return;
       }
       if (next.length === list.length) return;

       setQueue(next);
       if (removedBeforeCurrent > 0) setCurrentIndex(index - removedBeforeCurrent);
}
