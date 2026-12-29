import { createSignal } from "solid-js";
import { apiForm, apiJson, getApiBase, resolveContentUrl } from "./api";
import type { ArtSlot, Series } from "./types";

const [series, setSeries] = createSignal<Series[]>([]);
let loading: Promise<void> | null = null;

export { series };

function adapt(entry: Series, base: string): Series {
       return {
              ...entry,
              cover: entry.cover ? resolveContentUrl(entry.cover, base) : undefined,
              backdrop: entry.backdrop ? resolveContentUrl(entry.backdrop, base) : undefined,
       };
}

function sorted(list: Series[]): Series[] {
       return [...list].sort((a, b) => a.title.localeCompare(b.title));
}

function replace(updated: Series): Series {
       setSeries((current) => sorted(current.some((entry) => entry.id === updated.id)
              ? current.map((entry) => (entry.id === updated.id ? updated : entry))
              : [...current, updated]));
       return updated;
}

/** Loads the user's series once; later calls reuse it. */
export function loadSeries(force = false): Promise<void> {
       if (loading && !force) return loading;
       loading = (async () => {
              const [base, data] = await Promise.all([getApiBase(), apiJson<{ series: Series[] }>("/api/series")]);
              setSeries(sorted(data.series.map((entry) => adapt(entry, base))));
       })().catch((error) => {
              loading = null;
              throw error;
       });
       return loading;
}

export function resetSeries(): void {
       loading = null;
       setSeries([]);
}

export function seriesById(id: string | null | undefined): Series | undefined {
       return id ? series().find((entry) => entry.id === id) : undefined;
}

export async function createSeries(title: string): Promise<Series> {
       const base = await getApiBase();
       const data = await apiJson<{ series: Series }>("/api/series", {
              method: "POST",
              body: JSON.stringify({ title }),
       });
       return replace(adapt(data.series, base));
}

export async function updateSeries(id: string, details: { title?: string; description?: string | null }): Promise<Series> {
       const base = await getApiBase();
       const data = await apiJson<{ series: Series }>(`/api/series/${id}`, {
              method: "PATCH",
              body: JSON.stringify(details),
       });
       return replace(adapt(data.series, base));
}

/** Sets custom series art, or with no file removes it. */
export async function setSeriesArt(id: string, slot: ArtSlot, file: File | null): Promise<Series> {
       const base = await getApiBase();
       let data: { series: Series };
       if (file) {
              const form = new FormData();
              form.append("file", file);
              data = await apiForm<{ series: Series }>(`/api/series/${id}/art/${slot}`, form);
       } else {
              data = await apiJson<{ series: Series }>(`/api/series/${id}/art/${slot}`, { method: "DELETE" });
       }
       return replace(adapt(data.series, base));
}
