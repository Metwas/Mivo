import { createSignal } from "solid-js";
import { apiJson, getApiBase, resolveContentUrl } from "./api";
import { playQueue } from "./player";
import type { RadioStation, Track } from "./types";

const [stations, setStations] = createSignal<RadioStation[]>([]);
const [ready, setReady] = createSignal(false);
const [error, setError] = createSignal("");
let requested = false;

export { stations as radioStations, ready as radioReady, error as radioError };

async function load(): Promise<void> {
       try {
              const data = await apiJson<{ stations: RadioStation[] }>("/api/radio");
              setStations(data.stations);
              setError("");
       } catch (caught) {
              setError(caught instanceof Error ? caught.message : "Could not load radio stations");
       } finally {
              setReady(true);
       }
}

export async function initRadio(): Promise<void> {
       if (requested) return;
       requested = true;
       await load();
}

export async function refreshRadio(): Promise<void> {
       requested = true;
       setReady(false);
       await load();
}

export function resetRadio(): void {
       requested = false;
       setStations([]);
       setReady(false);
       setError("");
}

export function radioTrack(station: RadioStation, base: string): Track {
       return {
              id: `radio:${station.id}`,
              title: station.name,
              artist: station.genre,
              album: "Internet radio",
              src: resolveContentUrl(station.streamUrl, base),
              duration: 0,
              bytes: 0,
              createdAt: 0,
              color: station.color,
              live: true,
              stationId: station.id,
       };
}

export async function playRadioStation(station: RadioStation): Promise<void> {
       const list = stations();
       const index = Math.max(
              0,
              list.findIndex((entry) => entry.id === station.id),
       );
       const base = await getApiBase();
       const tracks = (list.length > 0 ? list : [station]).map((entry) => radioTrack(entry, base));
       playQueue(tracks, index);
}
