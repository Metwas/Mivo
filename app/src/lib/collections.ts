import { createSignal } from "solid-js";
import { apiFetch, apiJson } from "./api";

export const COLLECTION_COLORS = [
       "#c9f24a",
       "#8e9cff",
       "#f2b45c",
       "#57d9cd",
       "#ff8fb1",
       "#ff8d6b",
       "#b9a7ff",
       "#9a9a92",
];

export interface Collection {
       id: string;
       name: string;
       color: string;
       secure: boolean;
       system: boolean;
       locked: boolean;
       createdAt: number;
}

const [collections, setCollections] = createSignal<Collection[]>([]);
const [collectionsReady, setCollectionsReady] = createSignal(false);

export { collections, collectionsReady };

export async function refreshCollections(): Promise<void> {
       const data = await apiJson<{ collections: Collection[] }>("/api/collections");
       setCollections(data.collections);
}

export async function initCollections(): Promise<void> {
       try {
              await refreshCollections();
       } finally {
              setCollectionsReady(true);
       }
}

export function resetCollections(): void {
       setCollections([]);
       setCollectionsReady(false);
}

let cachedCollections: Collection[] | undefined;
let cachedCollectionMap = new Map<string, Collection>();

function collectionMap(): Map<string, Collection> {
       const list = collections();
       if (list === cachedCollections) return cachedCollectionMap;

       const map = new Map<string, Collection>();
       for (let index = 0; index < list.length; index += 1) {
              const collection = list[index];
              map.set(collection.id, collection);
       }
       cachedCollections = list;
       cachedCollectionMap = map;
       return map;
}

export function collectionById(id: string | null | undefined): Collection | undefined {
       return id ? collectionMap().get(id) : undefined;
}

export function collectionName(id: string | null | undefined): string {
       return collectionById(id)?.name ?? "Uncategorized";
}

export function isCollectionLocked(collection: Collection): boolean {
       return Boolean(collection.locked);
}

export async function unlockCollection(id: string, passcode: string): Promise<void> {
       await apiFetch(`/api/collections/${id}/unlock`, {
              method: "POST",
              body: JSON.stringify({ passcode }),
       });
       await refreshCollections();
}

export async function lockCollection(id: string): Promise<void> {
       await apiFetch(`/api/collections/${id}/lock`, { method: "POST" });
       await refreshCollections();
}

export interface NewCollection {
       name: string;
       color: string;
       secure: boolean;
       passcode?: string;
}

export async function addCollection(input: NewCollection): Promise<Collection> {
       const data = await apiJson<{ collection: Collection }>("/api/collections", {
              method: "POST",
              body: JSON.stringify(input),
       });
       setCollections((current) => [...current, data.collection]);
       await refreshCollections();
       return data.collection;
}

export async function updateCollection(
       id: string,
       patch: Partial<NewCollection>,
): Promise<Collection> {
       const data = await apiJson<{ collection: Collection }>(`/api/collections/${id}`, {
              method: "PATCH",
              body: JSON.stringify(patch),
       });
       await refreshCollections();
       return data.collection;
}

export async function removeCollection(id: string): Promise<void> {
       await apiFetch(`/api/collections/${id}`, { method: "DELETE" });
       setCollections((current) => current.filter((collection) => collection.id !== id));
}

export function canDeleteCollection(collection: Collection): boolean {
       return !collection.system;
}
