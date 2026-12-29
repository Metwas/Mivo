import { createSignal } from "solid-js";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;

export interface Point {
       x: number;
       y: number;
}

export interface Rect {
       x: number;
       y: number;
       w: number;
       h: number;
}

export interface Size {
       w: number;
       h: number;
}

const clamp = (value: number, min: number, max: number) =>
       Math.min(max, Math.max(min, value));

const [zoom, setZoomSignal] = createSignal(1);
// Screen-space position of the world origin.
const [offset, setOffsetSignal] = createSignal<Point>({ x: 0, y: 0 });
const [size, setSizeSignal] = createSignal<Size>({ w: 0, h: 0 });

export { zoom, offset, size };

export function setViewportSize(width: number, height: number): void {
       const previous = size();
       if (previous.w === width && previous.h === height) return;
       setSizeSignal({ w: width, h: height });
       setOffsetSignal((current) => ({
              x: current.x + (width - previous.w) / 2,
              y: current.y + (height - previous.h) / 2,
       }));
}

export function screenToWorld(point: Point): Point {
       const z = zoom();
       const o = offset();
       return { x: (point.x - o.x) / z, y: (point.y - o.y) / z };
}

export function worldToScreen(point: Point): Point {
       const z = zoom();
       const o = offset();
       return { x: point.x * z + o.x, y: point.y * z + o.y };
}

export function setCamera(nextZoom: number, nextOffset: Point): void {
       setZoomSignal(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM));
       setOffsetSignal(nextOffset);
}

export function panBy(dx: number, dy: number): void {
       setOffsetSignal((current) => ({ x: current.x + dx, y: current.y + dy }));
}

/** Zoom while keeping the world point under `screen` fixed. */
export function zoomAt(nextZoom: number, screen: Point): void {
       const current = zoom();
       const target = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
       if (Math.abs(target - current) < 0.00001) return;

       const ratio = target / current;
       const o = offset();
       setZoomSignal(target);
       setOffsetSignal({
              x: screen.x - (screen.x - o.x) * ratio,
              y: screen.y - (screen.y - o.y) * ratio,
       });
}

export function zoomBy(factor: number): void {
       const viewport = size();
       zoomAt(zoom() * factor, { x: viewport.w / 2, y: viewport.h / 2 });
}

export function resetView(): void {
       const viewport = size();
       setZoomSignal(1);
       setOffsetSignal({ x: viewport.w / 2, y: viewport.h / 2 });
}

export function fitRect(rect: Rect, padding = 88): void {
       const viewport = size();
       if (viewport.w === 0 || viewport.h === 0) return;
       if (rect.w <= 0 || rect.h <= 0) {
              resetView();
              return;
       }

       const availableW = Math.max(1, viewport.w - padding * 2);
       const availableH = Math.max(1, viewport.h - padding * 2);
       const nextZoom = clamp(
              Math.min(availableW / rect.w, availableH / rect.h, 2),
              MIN_ZOOM,
              MAX_ZOOM,
       );

       setZoomSignal(nextZoom);
       setOffsetSignal({
              x: viewport.w / 2 - (rect.x + rect.w / 2) * nextZoom,
              y: viewport.h / 2 - (rect.y + rect.h / 2) * nextZoom,
       });
}
