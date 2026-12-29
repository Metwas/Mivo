import { createSignal } from "solid-js";
import type { ThemeName } from "./types";

const THEME_KEY = "mivo:theme";
const ACCENT_KEY = "mivo:accent";
const THEMES: ThemeName[] = ["oled", "dim", "light", "blue", "green", "neon"];
const THEME_COLORS: Record<ThemeName, string> = {
       oled: "#000000",
       dim: "#0e0e10",
       light: "#f2f2ed",
       blue: "#050912",
       green: "#040b07",
       neon: "#0b0016",
};

export const DEFAULT_ACCENT = "#c9f24a";

export const ACCENT_OPTIONS = [
       { value: "#c9f24a", label: "Lime" },
       { value: "#63e6a4", label: "Mint" },
       { value: "#57d9cd", label: "Aqua" },
       { value: "#7aa2ff", label: "Sky" },
       { value: "#c084fc", label: "Violet" },
       { value: "#f472b6", label: "Rose" },
       { value: "#ff8f5a", label: "Ember" },
       { value: "#f7d774", label: "Gold" },
];

function readTheme(): ThemeName {
       try {
              const stored = localStorage.getItem(THEME_KEY);
              if (stored && THEMES.includes(stored as ThemeName)) return stored as ThemeName;
       } catch {
              // Use the default theme when storage is unavailable.
       }
       return "oled";
}

function normalizeAccent(value: string | null): string | null {
       if (!value || !/^#[0-9a-f]{6}$/i.test(value)) return null;
       return value.toLowerCase();
}

function readAccent(): string | null {
       try {
              return normalizeAccent(localStorage.getItem(ACCENT_KEY));
       } catch {
              return null;
       }
}

function hexToRgb(hex: string): [number, number, number] {
       return [
              Number.parseInt(hex.slice(1, 3), 16),
              Number.parseInt(hex.slice(3, 5), 16),
              Number.parseInt(hex.slice(5, 7), 16),
       ];
}

function rgbToHex(red: number, green: number, blue: number): string {
       const channel = (value: number) =>
              Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
       return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

function mixHex(from: string, to: string, amount: number): string {
       const a = hexToRgb(from);
       const b = hexToRgb(to);
       const ratio = Math.max(0, Math.min(1, amount));
       return rgbToHex(
              a[0] + (b[0] - a[0]) * ratio,
              a[1] + (b[1] - a[1]) * ratio,
              a[2] + (b[2] - a[2]) * ratio,
       );
}

function relativeLuminance(hex: string): number {
       const [red, green, blue] = hexToRgb(hex).map((value) => {
              const channel = value / 255;
              return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
       });
       return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function applyAccent(themeName: ThemeName): void {
       const root = document.documentElement;
       const color = accent();

       if (!color) {
              root.style.removeProperty("--accent");
              root.style.removeProperty("--accent-text");
              root.style.removeProperty("--accent-ink");
              root.style.removeProperty("--accent-soft");
              return;
       }

       const luminance = relativeLuminance(color);
       const text =
              themeName === "light"
                     ? mixHex(
                            color,
                            "#000000",
                            luminance > 0.42 ? 0.34 + (luminance - 0.42) * 0.35 : 0.12,
                     )
                     : mixHex(color, "#ffffff", luminance < 0.3 ? 0.55 : 0.16);
       const ink = luminance > 0.45 ? "#0b0d05" : "#ffffff";
       const [red, green, blue] = hexToRgb(color);
       const softAlpha = themeName === "light" ? 0.16 : 0.11;

       root.style.setProperty("--accent", color);
       root.style.setProperty("--accent-text", text);
       root.style.setProperty("--accent-ink", ink);
       root.style.setProperty("--accent-soft", `rgba(${red}, ${green}, ${blue}, ${softAlpha})`);
}

const [theme, setThemeSignal] = createSignal<ThemeName>(readTheme());
const [accent, setAccentSignal] = createSignal<string | null>(readAccent());

export { theme, accent };

export function accentColor(): string {
       return accent() ?? DEFAULT_ACCENT;
}

export function setTheme(next: ThemeName): void {
       setThemeSignal(next);
       document.documentElement.dataset.theme = next;

       const themeColor = THEME_COLORS[next];
       document.documentElement.style.backgroundColor = themeColor;
       document.body.style.backgroundColor = themeColor;
       document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
       applyAccent(next);

       try {
              localStorage.setItem(THEME_KEY, next);
       } catch {
              // Preference is still applied for this session.
       }
}

export function setAccent(value: string | null): void {
       const normalized = value === null ? null : normalizeAccent(value);
       if (value !== null && !normalized) return;

       setAccentSignal(normalized);
       applyAccent(theme());

       try {
              if (normalized) localStorage.setItem(ACCENT_KEY, normalized);
              else localStorage.removeItem(ACCENT_KEY);
       } catch {
              // Preference is still applied for this session.
       }
}

export const THEME_OPTIONS: { value: ThemeName; label: string; hint: string }[] = [
       { value: "oled", label: "OLED", hint: "True black" },
       { value: "dim", label: "Dim", hint: "Soft black" },
       { value: "light", label: "Light", hint: "Paper white" },
       { value: "blue", label: "Blue", hint: "Midnight blue" },
       { value: "green", label: "Green", hint: "Forest green" },
       { value: "neon", label: "Neon", hint: "Full synthwave" },
];

applyAccent(theme());
