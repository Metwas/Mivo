export interface HsvColor {
       h: number;
       s: number;
       v: number;
}

function clamp(value: number, min: number, max: number): number {
       return Math.min(max, Math.max(min, value));
}

export function normalizeHex(value: string): string | null {
       const raw = value.trim().replace(/^#/, "");
       if (/^[0-9a-f]{3}$/i.test(raw)) {
              return `#${raw
                     .split("")
                     .map((part) => `${part}${part}`)
                     .join("")
                     .toLowerCase()}`;
       }
       if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`;
       return null;
}

export function hexToHsv(value: string): HsvColor {
       const hex = normalizeHex(value) ?? "#c9f24a";
       const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
       const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
       const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
       const max = Math.max(red, green, blue);
       const min = Math.min(red, green, blue);
       const delta = max - min;

       let hue = 0;
       if (delta > 0) {
              if (max === red) hue = ((green - blue) / delta) % 6;
              else if (max === green) hue = (blue - red) / delta + 2;
              else hue = (red - green) / delta + 4;
              hue *= 60;
              if (hue < 0) hue += 360;
       }

       return {
              h: hue,
              s: max === 0 ? 0 : delta / max,
              v: max,
       };
}

export function hsvToHex(hue: number, saturation: number, brightness: number): string {
       const h = ((hue % 360) + 360) % 360;
       const s = clamp(saturation, 0, 1);
       const v = clamp(brightness, 0, 1);
       const chroma = v * s;
       const section = h / 60;
       const x = chroma * (1 - Math.abs((section % 2) - 1));
       const match = v - chroma;

       let red = 0;
       let green = 0;
       let blue = 0;
       if (section < 1) [red, green, blue] = [chroma, x, 0];
       else if (section < 2) [red, green, blue] = [x, chroma, 0];
       else if (section < 3) [red, green, blue] = [0, chroma, x];
       else if (section < 4) [red, green, blue] = [0, x, chroma];
       else if (section < 5) [red, green, blue] = [x, 0, chroma];
       else[red, green, blue] = [chroma, 0, x];

       const toHex = (channel: number) =>
              Math.round((channel + match) * 255)
                     .toString(16)
                     .padStart(2, "0");

       return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}
