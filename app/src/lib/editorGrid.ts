import type { Point } from "./editorViewport";

export interface GridOptions {
       width: number;
       height: number;
       zoom: number;
       offset: Point;
       dotColor: string;
       majorColor: string;
}

const TAU = Math.PI * 2;
const BASE_SPACING = 32;

function smoothstep(edge0: number, edge1: number, value: number): number {
       const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
       return t * t * (3 - 2 * t);
}

function drawLattice(
       context: CanvasRenderingContext2D,
       step: number,
       offset: Point,
       width: number,
       height: number,
       radius: number,
       color: string,
       alpha: number,
       skipEven: boolean,
): void {
       if (step <= 0 || alpha <= 0.002) return;

       const i0 = Math.ceil(-offset.x / step);
       const i1 = Math.floor((width - offset.x) / step);
       const j0 = Math.ceil(-offset.y / step);
       const j1 = Math.floor((height - offset.y) / step);

       context.fillStyle = color;
       context.globalAlpha = alpha;
       context.beginPath();

       for (let i = i0; i <= i1; i += 1) {
              if (skipEven && i % 2 === 0) {
                     for (let j = j0; j <= j1; j += 1) {
                            if (j % 2 === 0) continue;
                            const x = offset.x + i * step;
                            const y = offset.y + j * step;
                            context.moveTo(x + radius, y);
                            context.arc(x, y, radius, 0, TAU);
                     }
                     continue;
              }

              for (let j = j0; j <= j1; j += 1) {
                     const x = offset.x + i * step;
                     const y = offset.y + j * step;
                     context.moveTo(x + radius, y);
                     context.arc(x, y, radius, 0, TAU);
              }
       }

       context.fill();
       context.globalAlpha = 1;
}

/**
 * Infinite dot lattice with adaptive density, adapted from Bloom's canvas.
 * The dots use Mivo's theme-aware grid colors.
 */
export function drawDotGrid(
       context: CanvasRenderingContext2D,
       options: GridOptions,
): void {
       const { width, height, zoom, offset, dotColor, majorColor } = options;
       if (width <= 0 || height <= 0) return;

       const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
       const pixelWidth = Math.max(1, Math.round(width * dpr));
       const pixelHeight = Math.max(1, Math.round(height * dpr));

       if (context.canvas.width !== pixelWidth) context.canvas.width = pixelWidth;
       if (context.canvas.height !== pixelHeight) context.canvas.height = pixelHeight;

       context.setTransform(dpr, 0, 0, dpr, 0, 0);
       context.clearRect(0, 0, width, height);

       let fine = BASE_SPACING;
       while (fine * zoom < 20) fine *= 2;
       while (fine * zoom > 40) fine /= 2;

       const fineStep = fine * zoom;
       const extraAlpha = smoothstep(20, 30, fineStep);

       drawLattice(context, fineStep * 2, offset, width, height, 1, dotColor, 1, false);
       drawLattice(context, fineStep, offset, width, height, 1.05, dotColor, extraAlpha, true);
       drawLattice(context, fineStep * 4, offset, width, height, 1.85, majorColor, 1, false);
}
