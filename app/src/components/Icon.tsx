import { For, Match, Switch } from "solid-js";

export type IconName =
  | "stack"
  | "photo"
  | "video"
  | "heart"
  | "search"
  | "upload"
  | "close"
  | "chevronLeft"
  | "chevronRight"
  | "chevronDown"
  | "info"
  | "download"
  | "trash"
  | "sort"
  | "grid"
  | "list"
  | "menu"
  | "check"
  | "sun"
  | "moon"
  | "contrast"
  | "folder"
  | "play"
  | "arrowUpRight"
  | "imagePlus"
  | "panelClose"
  | "panelOpen"
  | "settings"
  | "lock"
  | "unlock"
  | "pencil"
  | "plus"
  | "minus"
  | "maximize"
  | "pause"
  | "repeat"
  | "volume"
  | "volumeOff"
  | "music"
  | "shuffle"
  | "palette"
  | "visualizer"
  | "radio"
  | "refresh"
  | "calendar"
  | "tag"
  | "convert"
  | "save"
  | "text"
  | "home"
  | "file"
  | "drive"
  | "arrowUp"
  | "eye"
  | "eyeOff"
  | "tv"
  | "gamepad"
  | "film"
  | "logOut"
  | "rewind"
  | "forward"
  | "skipForward"
  | "sparkles";

const strokeIcons: Record<Exclude<IconName, "play" | "pause">, string[]> = {
  stack: ["m12 2 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5", "m3 17 9 5 9-5"],
  photo: [
    "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Z",
    "M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
    "m21 15-5-5L5 21",
  ],
  video: [
    "M3 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z",
    "m17 10 4.55-2.6A1 1 0 0 1 23 8.3v7.4a1 1 0 0 1-1.45.9L17 14",
  ],
  heart: [
    "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z",
  ],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "m21 21-4.34-4.34"],
  upload: [
    "M12 16V4",
    "m6 10 6-6 6 6",
    "M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  ],
  close: ["M18 6 6 18", "M6 6l12 12"],
  chevronLeft: ["m15 18-6-6 6-6"],
  chevronRight: ["m9 18 6-6-6-6"],
  chevronDown: ["m6 9 6 6 6-6"],
  info: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 16v-4", "M12 8h.01"],
  download: ["M12 3v12", "m8 11 4 4 4-4", "M4 21h16"],
  trash: [
    "M3 6h18",
    "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2",
    "M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6",
    "M10 11v6",
    "M14 11v6",
  ],
  sort: ["m3 8 4-4 4 4", "M7 4v16", "m17 20 4-4 4 4", "M21 20V4"],
  grid: ["M3 3h7v7H3z", "M14 3h7v7h-7z", "M3 14h7v7H3z", "M14 14h7v7h-7z"],
  list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  menu: ["M4 6h16", "M4 12h16", "M4 18h16"],
  check: ["m5 12 4.5 4.5L19 7"],
  sun: [
    "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    "M12 2v2",
    "M12 20v2",
    "m4.93 4.93 1.41 1.41",
    "m17.66 17.66 1.41 1.41",
    "M2 12h2",
    "M20 12h2",
    "m6.34 17.66-1.41 1.41",
    "m19.07 4.93-1.41 1.41",
  ],
  moon: ["M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z"],
  contrast: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 3v18"],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"],
  arrowUpRight: ["M7 17 17 7", "M8 7h9v9"],
  imagePlus: [
    "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7",
    "M16 5h6",
    "M19 2v6",
    "M3 17l6-6 4 4 3-3 5 5",
  ],
  panelClose: [
    "M3 4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4Z",
    "M9 3v18",
    "m16 9-3 3 3 3",
  ],
  panelOpen: [
    "M3 4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4Z",
    "M9 3v18",
    "m14 9 3 3-3 3",
  ],
  settings: [
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    "M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09A1.7 1.7 0 0 0 10.2 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.03Z",
  ],
  lock: [
    "M5 11a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-8Z",
    "M8 9V7a4 4 0 0 1 8 0v2",
  ],
  unlock: [
    "M5 11a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-8Z",
    "M8 9V7a4 4 0 0 1 7.5-2",
  ],
  pencil: ["M12 20h9", "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"],
  plus: ["M12 5v14", "M5 12h14"],
  minus: ["M5 12h14"],
  maximize: [
    "M8 3H5a2 2 0 0 0-2 2v3",
    "M16 3h3a2 2 0 0 1 2 2v3",
    "M8 21H5a2 2 0 0 1-2-2v-3",
    "M16 21h3a2 2 0 0 0 2-2v-3",
  ],
  repeat: [
    "m17 2 4 4-4 4",
    "M3 11V9a4 4 0 0 1 4-4h14",
    "m7 22-4-4 4-4",
    "M21 13v2a4 4 0 0 1-4 4H3",
  ],
  volume: [
    "M11 5 6 9H2v6h4l5 4V5Z",
    "M15.5 8.5a5 5 0 0 1 0 7",
    "M18.5 5.5a10 10 0 0 1 0 13",
  ],
  volumeOff: ["M11 5 6 9H2v6h4l5 4V5Z", "m22 9-6 6", "m16 9 6 6"],
  music: [
    "M9 18V5l12-2v13",
    "M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    "M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ],
  shuffle: [
    "m18 4 3 3-3 3",
    "M3 17h2.5a4 4 0 0 0 3.2-1.6L15 7.6A4 4 0 0 1 18.2 6H21",
    "m18 14 3 3-3 3",
    "M3 7h2.5a4 4 0 0 1 3.2 1.6l1.1 1.4",
    "m13.6 15.4 1.2 1.5a4 4 0 0 0 3.2 1.6H21",
  ],
  palette: [
    "M12 21a9 9 0 1 1 0-18c4.97 0 9 3.58 9 8 0 2.21-1.79 4-4 4h-1.6a2.4 2.4 0 0 0-1.73 4.07A2 2 0 0 1 12 21Z",
    "M7.5 11.5h.01",
    "M10.5 7.5h.01",
    "M15 7.5h.01",
  ],
  visualizer: [
    "M3 12h2.2",
    "m5.2 12 2.4-6.5 4 13 3.2-9 2 2.5H21",
  ],
  radio: [
    "M4 9h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z",
    "M7 9 17.5 4",
    "M8 13h4",
    "M8 16h.01",
    "M16 13v4",
  ],
  refresh: [
    "M21 12a9 9 0 1 1-2.64-6.36",
    "M21 3v6h-6",
  ],
  calendar: [
    "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    "M16 2v4",
    "M8 2v4",
    "M3 10h18",
  ],
  tag: [
    "M12 2H3v9l9.3 9.3a1.7 1.7 0 0 0 2.4 0l6.6-6.6a1.7 1.7 0 0 0 0-2.4L12 2Z",
    "M7.5 7.5h.01",
  ],
  convert: ["M4 7h13", "m14 4 3 3-3 3", "M20 17H7", "m10 14-3 3 3 3"],
  save: [
    "M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z",
    "M17 21v-8H7v8",
    "M7 3v5h8",
  ],
  text: ["M4 7V4h16v3", "M9 20h6", "M12 4v16"],
  home: ["M3 10.5 12 3l9 7.5", "M5 9v10a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9"],
  file: [
    "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z",
    "M14 3v6h6",
  ],
  drive: [
    "M3 13h18",
    "M5.5 5h13l2.5 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5l2.5-8Z",
    "M7 16h.01",
    "M10.5 16h.01",
  ],
  arrowUp: ["M12 19V5", "m5 12 7-7 7 7"],
  eye: [
    "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  ],
  eyeOff: [
    "M9.9 4.24A9.6 9.6 0 0 1 12 4c6.4 0 10 8 10 8a17.6 17.6 0 0 1-2.16 3.19",
    "M14.12 14.12a3 3 0 1 1-4.24-4.24",
    "M17.94 17.94A10.1 10.1 0 0 1 12 20c-6.4 0-10-8-10-8a17.4 17.4 0 0 1 4.06-5.94",
    "m2 2 20 20",
  ],
  tv: ["M4 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z", "m8 3 4 4 4-4"],
  gamepad: [
    "M6 11h4",
    "M8 9v4",
    "M15 12h.01",
    "M18 10h.01",
    "M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.55-.6-6.58-.69-7.26A4 4 0 0 0 17.32 5Z",
  ],
  film: [
    "M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
    "M7 3v18",
    "M17 3v18",
    "M3 7.5h4",
    "M3 12h18",
    "M3 16.5h4",
    "M17 7.5h4",
    "M17 16.5h4",
  ],
  logOut: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  rewind: ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5"],
  sparkles: [
    "M9.94 14.06 8 20l-1.94-5.94L0 12l6.06-1.94L8 4l1.94 6.06L16 12z",
    "M19 2v4",
    "M17 4h4",
    "M20 16v4",
    "M18 18h4",
  ],
  forward: ["M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8", "M21 3v5h-5"],
  skipForward: ["M5 4.5v15l11-7.5Z", "M19 5v14"],
};

export interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  class?: string;
  fill?: boolean;
}

export function Icon(props: IconProps) {
  const size = () => props.size ?? 16;
  const strokePaths = () =>
    strokeIcons[props.name as Exclude<IconName, "play" | "pause">] ?? [];

  return (
    <Switch
      fallback={
        <svg
          viewBox="0 0 24 24"
          width={size()}
          height={size()}
          class={props.class}
          fill={props.fill ? "currentColor" : "none"}
          stroke="currentColor"
          stroke-width={props.strokeWidth ?? 1.7}
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <For each={strokePaths()}>{(path) => <path d={path} />}</For>
        </svg>
      }
    >
      <Match when={props.name === "play"}>
        <svg
          viewBox="0 0 24 24"
          width={size()}
          height={size()}
          class={props.class}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M7.4 5.5v13L16.6 12 7.4 5.5Z" />
        </svg>
      </Match>
      <Match when={props.name === "pause"}>
        <svg
          viewBox="0 0 24 24"
          width={size()}
          height={size()}
          class={props.class}
          fill="currentColor"
          aria-hidden="true"
        >
          <rect x="6.5" y="5" width="4" height="14" rx="1.2" />
          <rect x="13.5" y="5" width="4" height="14" rx="1.2" />
        </svg>
      </Match>
    </Switch>
  );
}
