export type MediaKind = "photo" | "video";

export type ThemeName = "oled" | "dim" | "light" | "blue" | "green" | "neon";

export type ViewMode = "grid" | "list";

export type SortMode = "newest" | "oldest" | "name" | "largest";

export type MusicSort = "newest" | "oldest" | "title" | "artist" | "album" | "longest";

export interface Exif {
       camera: string;
       lens: string;
       focal: string;
       aperture: string;
       shutter: string;
       iso: number;
}

export interface Credit {
       name: string;
       url: string;
}

export interface MediaItem {
       id: string;
       kind: MediaKind;
       name: string;
       src: string;
       /** Small generated preview used by grids, lists, and collection covers. */
       thumbnail?: string;
       poster?: string;
       width: number;
       height: number;
       bytes: number;
       /** Unix timestamp in milliseconds. */
       createdAt: number;
       collectionId: string | null;
       duration?: number;
       exif?: Exif;
       credit?: Credit;
       favorite: boolean;
       /** Built-in sample asset, not a user upload. */
       demo?: boolean;
       /** The server is still converting this video into a format every client can play. */
       processing?: boolean;
       /** The server couldn't convert this video; the original is kept and may not play everywhere. */
       conversionFailed?: boolean;
       /** Movie details: a synopsis and custom portrait poster and wide backdrop art. */
       description?: string;
       cover?: string;
       backdrop?: string;
       /** Episodes belong to a series, numbered by season and episode. */
       seriesId?: string;
       season?: number;
       episode?: number;
}

export interface Series {
       id: string;
       title: string;
       description?: string;
       cover?: string;
       backdrop?: string;
       createdAt: number;
}

export type ArtSlot = "cover" | "backdrop";

export type LibraryFilter =
       | { type: "all" }
       | { type: "photos" }
       | { type: "videos" }
       | { type: "favorites" }
       | { type: "collection"; collectionId: string };

export interface Track {
       id: string;
       title: string;
       artist: string;
       album: string;
       src: string;
       duration: number;
       bytes: number;
       createdAt: number;
       color: string;
       demo?: boolean;
       /** Continuous internet-radio stream rather than a finite track. */
       live?: boolean;
       stationId?: string;
}

export interface RadioStation {
       id: string;
       name: string;
       genre: string;
       location: string;
       description: string;
       color: string;
       bitrate: string;
       codec: string;
       homepage: string;
       streamUrl: string;
}
