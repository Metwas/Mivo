import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { apiForm } from "../lib/api";
import {
  fitRect,
  offset,
  panBy,
  resetView,
  screenToWorld,
  setCamera,
  setViewportSize,
  size,
  worldToScreen,
  zoom,
  zoomAt,
  zoomBy,
  type Rect,
} from "../lib/editorViewport";
import { drawDotGrid } from "../lib/editorGrid";
import { refreshLibrary } from "../lib/library";
import { pickFiles } from "../lib/platform";
import { theme } from "../lib/theme";
import { notify } from "../lib/toast";
import type { MediaItem } from "../lib/types";
import { Icon } from "./Icon";

interface ImageCanvasEditorProps {
  item: MediaItem;
  onClose: () => void;
}

interface EditorItem {
  id: string;
  name: string;
  src: string;
  image: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

type Corner = "nw" | "ne" | "sw" | "se";

const MIN_ITEM_SIZE = 24;
const SAVE_FORMATS = [
  { value: "png", label: "PNG · lossless" },
  { value: "webp", label: "WebP · smallest" },
  { value: "jpeg", label: "JPEG · universal" },
  { value: "jxl", label: "JXL · JPEG XL" },
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const localDelta = (dx: number, dy: number, rotation: number) => {
  const radians = (rotation * Math.PI) / 180;
  return {
    dx: dx * Math.cos(radians) + dy * Math.sin(radians),
    dy: -dx * Math.sin(radians) + dy * Math.cos(radians),
  };
};

const cornersOf = (item: EditorItem): { x: number; y: number }[] => {
  const centerX = item.x + item.w / 2;
  const centerY = item.y + item.h / 2;
  const radians = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [
    [-item.w / 2, -item.h / 2],
    [item.w / 2, -item.h / 2],
    [item.w / 2, item.h / 2],
    [-item.w / 2, item.h / 2],
  ].map(([x, y]) => ({
    x: centerX + x * cos - y * sin,
    y: centerY + x * sin + y * cos,
  }));
};

const boundsOf = (items: EditorItem[]): Rect | null => {
  if (items.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    for (const corner of cornersOf(item)) {
      minX = Math.min(minX, corner.x);
      minY = Math.min(minY, corner.y);
      maxX = Math.max(maxX, corner.x);
      maxY = Math.max(maxY, corner.y);
    }
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
};

export function ImageCanvasEditor(props: ImageCanvasEditorProps) {
  let root: HTMLDivElement | undefined;
  let stage: HTMLDivElement | undefined;
  let gridCanvas: HTMLCanvasElement | undefined;
  let objectUrls: string[] = [];
  let disposed = false;
  let panGesture: { pointerId: number; startX: number; startY: number; originX: number; originY: number } | null = null;
  let pinch: { distance: number; zoom: number; worldX: number; worldY: number } | null = null;
  let gestureCleanup: (() => void) | null = null;
  let gridFrame = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let spaceHeld = false;

  const [items, setItems] = createSignal<EditorItem[]>([]);
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [gridOn, setGridOn] = createSignal(true);
  const [exportOpen, setExportOpen] = createSignal(false);
  const [exportFormat, setExportFormat] = createSignal("png");
  const [exportQuality, setExportQuality] = createSignal(86);
  const [exportScale, setExportScale] = createSignal(100);
  const [exportBusy, setExportBusy] = createSignal(false);
  const [exportError, setExportError] = createSignal<string | null>(null);

  const selected = createMemo(() => items().find((item) => item.id === selectedId()) ?? null);
  const contentBounds = createMemo(() => boundsOf(items()));

  const localPoint = (event: { clientX: number; clientY: number }) => {
    const rect = stage?.getBoundingClientRect();
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    };
  };

  const renderGrid = () => {
    gridFrame = 0;
    if (!gridCanvas || !root) return;
    const context = gridCanvas.getContext("2d");
    if (!context) return;
    if (!gridOn()) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, gridCanvas.width, gridCanvas.height);
      return;
    }
    const styles = getComputedStyle(root);
    drawDotGrid(context, {
      width: gridCanvas.clientWidth,
      height: gridCanvas.clientHeight,
      zoom: zoom(),
      offset: offset(),
      dotColor: styles.getPropertyValue("--grid-dot").trim() || "rgba(128,128,128,.25)",
      majorColor:
        styles.getPropertyValue("--grid-dot-major").trim() || "rgba(128,128,128,.4)",
    });
  };

  const scheduleGrid = () => {
    if (gridFrame) return;
    gridFrame = requestAnimationFrame(renderGrid);
  };

  createEffect(() => {
    // Track theme changes and camera changes for the dot lattice.
    theme();
    zoom();
    offset();
    size();
    gridOn();
    scheduleGrid();
  });

  const imageFromBlob = (blob: Blob): Promise<{ image: HTMLImageElement; src: string }> =>
    new Promise((resolve, reject) => {
      const src = URL.createObjectURL(blob);
      objectUrls.push(src);
      const image = new Image();
      image.onload = () => resolve({ image, src });
      image.onerror = () => {
        URL.revokeObjectURL(src);
        objectUrls = objectUrls.filter((url) => url !== src);
        reject(new Error("Could not decode this image"));
      };
      image.src = src;
    });

  const itemFromBlob = async (blob: Blob, name: string): Promise<EditorItem> => {
    const { image, src } = await imageFromBlob(blob);
    const width = image.naturalWidth || 1;
    const height = image.naturalHeight || 1;
    return {
      id: crypto.randomUUID(),
      name,
      src,
      image,
      x: -width / 2,
      y: -height / 2,
      w: width,
      h: height,
      rotation: 0,
    };
  };

  const fitView = () => {
    const bounds = contentBounds();
    if (bounds) fitRect(bounds);
    else resetView();
  };

  const centerFirstItem = (item: EditorItem) => {
    requestAnimationFrame(() => {
      if (disposed) return;
      fitRect({ x: item.x, y: item.y, w: item.w, h: item.h });
    });
  };

  const loadInitialImage = async () => {
    try {
      const response = await fetch(props.item.src);
      if (!response.ok) throw new Error("Could not load this image");
      const item = await itemFromBlob(await response.blob(), props.item.name);
      if (disposed) return;
      setItems([item]);
      setSelectedId(item.id);
      centerFirstItem(item);
    } catch (error) {
      if (!disposed) {
        notify(error instanceof Error ? error.message : "Could not open this image", "danger");
      }
    } finally {
      if (!disposed) setLoading(false);
    }
  };

  const addImages = async () => {
    try {
      const files = await pickFiles("image");
      if (files.length === 0) return;
      const added: EditorItem[] = [];
      for (const file of files) {
        const item = await itemFromBlob(file, file.name.replace(/\.[^.]+$/, ""));
        const existing = items();
        const right = existing.length
          ? Math.max(...existing.map((entry) => entry.x + entry.w))
          : 0;
        item.x = existing.length ? right + 48 : -item.w / 2;
        item.y = -item.h / 2;
        added.push(item);
      }
      if (disposed || added.length === 0) return;
      setItems((current) => [...current, ...added]);
      setSelectedId(added[added.length - 1].id);
      requestAnimationFrame(fitView);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not add images", "danger");
    }
  };

  const updateItem = (id: string, patch: Partial<EditorItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const duplicateSelected = () => {
    const item = selected();
    if (!item) return;
    const copy: EditorItem = { ...item, id: crypto.randomUUID(), x: item.x + 28, y: item.y + 28 };
    setItems((current) => [...current, copy]);
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    const id = selectedId();
    if (!id) return;
    setItems((current) => current.filter((item) => item.id !== id));
    setSelectedId(null);
  };

  const nudgeSelected = (dx: number, dy: number) => {
    const item = selected();
    if (!item) return;
    updateItem(item.id, { x: item.x + dx, y: item.y + dy });
  };

  const moveLayer = (direction: 1 | -1) => {
    const item = selected();
    if (!item) return;
    setItems((current) => {
      const index = current.findIndex((entry) => entry.id === item.id);
      if (index === -1) return current;
      const next = [...current];
      const [entry] = next.splice(index, 1);
      next.splice(clamp(index + direction, 0, next.length), 0, entry);
      return next;
    });
  };

  const beginPan = (event: PointerEvent) => {
    panGesture = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset().x,
      originY: offset().y,
    };
    try {
      stage?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is unavailable in some embedded browsers.
    }
  };

  const onStagePointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0 && event.button !== 1) return;
    stage?.focus({ preventScroll: true });
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (event.pointerType === "touch" && pointers.size === 2) {
      const points = Array.from(pointers.values());
      const first = points[0];
      const second = points[1];
      if (!first || !second || !stage) return;
      const rect = stage.getBoundingClientRect();
      const middleX = (first.x + second.x) / 2 - rect.left;
      const middleY = (first.y + second.y) / 2 - rect.top;
      const world = screenToWorld({ x: middleX, y: middleY });
      pinch = {
        distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
        zoom: zoom(),
        worldX: world.x,
        worldY: world.y,
      };
      panGesture = null;
      return;
    }

    if (pointers.size > 1) return;
    if (event.button !== 1 && !spaceHeld) setSelectedId(null);
    beginPan(event);
  };

  const onStagePointerMove = (event: PointerEvent) => {
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (pinch && pointers.size >= 2 && stage) {
      const points = Array.from(pointers.values());
      const first = points[0];
      const second = points[1];
      if (!first || !second) return;
      const rect = stage.getBoundingClientRect();
      const middleX = (first.x + second.x) / 2 - rect.left;
      const middleY = (first.y + second.y) / 2 - rect.top;
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const nextZoom = clamp(pinch.zoom * (distance / pinch.distance), 0.05, 8);
      setCamera(nextZoom, {
        x: middleX - pinch.worldX * nextZoom,
        y: middleY - pinch.worldY * nextZoom,
      });
      return;
    }

    if (!panGesture || panGesture.pointerId !== event.pointerId) return;
    setCamera(zoom(), {
      x: panGesture.originX + (event.clientX - panGesture.startX),
      y: panGesture.originY + (event.clientY - panGesture.startY),
    });
  };

  const onStagePointerUp = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      const remaining = pointers.entries().next().value as [number, { x: number; y: number }] | undefined;
      if (remaining && !panGesture) {
        panGesture = {
          pointerId: remaining[0],
          startX: remaining[1].x,
          startY: remaining[1].y,
          originX: offset().x,
          originY: offset().y,
        };
      }
      return;
    }
    if (panGesture?.pointerId === event.pointerId) panGesture = null;
  };

  const onStagePointerCancel = () => {
    pointers.clear();
    panGesture = null;
    pinch = null;
  };

  const beginItemDrag = (event: PointerEvent, item: EditorItem) => {
    if (event.button !== 0 || spaceHeld) return;
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(item.id);
    stage?.focus({ preventScroll: true });

    const startX = event.clientX;
    const startY = event.clientY;
    const originX = item.x;
    const originY = item.y;
    const startZoom = zoom();
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / startZoom;
      const dy = (moveEvent.clientY - startY) / startZoom;
      if (!moved && Math.hypot(dx, dy) < 2 / startZoom) return;
      moved = true;
      updateItem(item.id, { x: originX + dx, y: originY + dy });
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      gestureCleanup = null;
    };
    gestureCleanup?.();
    gestureCleanup = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup, { once: true });
    window.addEventListener("pointercancel", cleanup, { once: true });
  };

  const beginResize = (event: PointerEvent, corner: Corner) => {
    const item = selected();
    if (!item || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const start = { x: item.x, y: item.y, w: item.w, h: item.h };
    const startX = event.clientX;
    const startY = event.clientY;
    const startZoom = zoom();
    const rotation = item.rotation;

    const onMove = (moveEvent: PointerEvent) => {
      const rawDx = (moveEvent.clientX - startX) / startZoom;
      const rawDy = (moveEvent.clientY - startY) / startZoom;
      const { dx, dy } = localDelta(rawDx, rawDy, rotation);
      const outwardX = corner.includes("w") ? -dx : dx;
      const outwardY = corner.includes("n") ? -dy : dy;
      const scale = Math.max(
        MIN_ITEM_SIZE / start.w,
        MIN_ITEM_SIZE / start.h,
        1 + (outwardX / start.w + outwardY / start.h) / 2,
      );
      const width = start.w * scale;
      const height = start.h * scale;
      updateItem(item.id, {
        x: corner.includes("w") ? start.x + start.w - width : start.x,
        y: corner.includes("n") ? start.y + start.h - height : start.y,
        w: width,
        h: height,
      });
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      gestureCleanup = null;
    };
    gestureCleanup?.();
    gestureCleanup = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup, { once: true });
    window.addEventListener("pointercancel", cleanup, { once: true });
  };

  const beginRotate = (event: PointerEvent) => {
    const item = selected();
    if (!item || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const center = worldToScreen({ x: item.x + item.w / 2, y: item.y + item.h / 2 });
    const startAngle = Math.atan2(event.clientY - center.y, event.clientX - center.x);
    const startRotation = item.rotation;

    const onMove = (moveEvent: PointerEvent) => {
      const angle = Math.atan2(moveEvent.clientY - center.y, moveEvent.clientX - center.x);
      let rotation = startRotation + ((angle - startAngle) * 180) / Math.PI;
      if (moveEvent.shiftKey) rotation = Math.round(rotation / 15) * 15;
      updateItem(item.id, { rotation });
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      gestureCleanup = null;
    };
    gestureCleanup?.();
    gestureCleanup = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup, { once: true });
    window.addEventListener("pointercancel", cleanup, { once: true });
  };

  const renderMaster = async (): Promise<{ blob: Blob; width: number; height: number }> => {
    const bounds = contentBounds();
    if (!bounds) throw new Error("There is nothing on the canvas to export");
    const padding = 48;
    const baseWidth = bounds.w + padding * 2;
    const baseHeight = bounds.h + padding * 2;
    const wantedScale = Number(exportScale()) / 100;
    const factor = Math.min(wantedScale, 8192 / Math.max(baseWidth, baseHeight));
    const width = Math.max(1, Math.round(baseWidth * factor));
    const height = Math.max(1, Math.round(baseHeight * factor));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create the export canvas");

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.scale(factor, factor);
    context.translate(padding - bounds.x, padding - bounds.y);

    for (const item of items()) {
      context.save();
      context.translate(item.x + item.w / 2, item.y + item.h / 2);
      context.rotate((item.rotation * Math.PI) / 180);
      context.drawImage(item.image, -item.w / 2, -item.h / 2, item.w, item.h);
      context.restore();
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
    if (!blob) throw new Error("Could not render this canvas");
    return { blob, width, height };
  };

  const saveCanvas = async (mode: "overwrite" | "copy") => {
    if (exportBusy()) return;
    setExportBusy(true);
    setExportError(null);
    try {
      const { blob, width, height } = await renderMaster();
      const extension = exportFormat() === "jpeg" ? "jpg" : exportFormat();
      const file = new File([blob], `${props.item.name}.${extension}`, {
        type: "image/png",
      });
      const form = new FormData();
      form.append("file", file);
      form.append("id", props.item.id);
      form.append("format", exportFormat());
      form.append("quality", String(exportQuality()));
      form.append("mode", mode);
      form.append("width", String(width));
      form.append("height", String(height));
      await apiForm<{ item: MediaItem }>("/api/media/save", form);
      await refreshLibrary();
      notify(mode === "overwrite" ? "Photo saved" : "Edited copy saved", "accent");
      setExportOpen(false);
      props.onClose();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not save this image");
    } finally {
      setExportBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (exportOpen()) {
      if (event.key === "Escape") {
        event.preventDefault();
        setExportOpen(false);
      }
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target?.isContentEditable
    ) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      props.onClose();
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      spaceHeld = true;
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        setExportOpen(true);
      } else if (key === "d") {
        event.preventDefault();
        duplicateSelected();
      } else if (key === "]") {
        event.preventDefault();
        moveLayer(1);
      } else if (key === "[") {
        event.preventDefault();
        moveLayer(-1);
      }
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelected();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(1.25);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomBy(1 / 1.25);
    } else if (event.key === "0") {
      event.preventDefault();
      resetView();
    } else if (event.key === "!" || (event.shiftKey && event.key === "1")) {
      event.preventDefault();
      fitView();
    } else if (event.key === "g" || event.key === "G") {
      setGridOn((value) => !value);
    } else if (event.key.startsWith("Arrow")) {
      const step = event.shiftKey ? 10 : 1;
      if (event.key === "ArrowLeft") nudgeSelected(-step, 0);
      else if (event.key === "ArrowRight") nudgeSelected(step, 0);
      else if (event.key === "ArrowUp") nudgeSelected(0, -step);
      else if (event.key === "ArrowDown") nudgeSelected(0, step);
      event.preventDefault();
    }
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code === "Space") spaceHeld = false;
  };

  onMount(() => {
    const element = stage;
    if (!element) return;
    setViewportSize(element.clientWidth, element.clientHeight);
    const observer = new ResizeObserver(() => setViewportSize(element.clientWidth, element.clientHeight));
    observer.observe(element);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(zoom() * Math.exp(-event.deltaY * 0.0015), localPoint(event));
      } else {
        panBy(-event.deltaX, -event.deltaY);
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    root?.focus({ preventScroll: true });
    void loadInitialImage();

    onCleanup(() => {
      disposed = true;
      observer.disconnect();
      element.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      if (gridFrame) cancelAnimationFrame(gridFrame);
      gestureCleanup?.();
      for (const url of objectUrls) URL.revokeObjectURL(url);
      objectUrls = [];
    });
  });

  const exportPlan = createMemo(() => {
    const bounds = contentBounds();
    if (!bounds) return null;
    const padding = 48;
    const baseWidth = bounds.w + padding * 2;
    const baseHeight = bounds.h + padding * 2;
    const wantedScale = Number(exportScale()) / 100;
    const factor = Math.min(wantedScale, 8192 / Math.max(baseWidth, baseHeight));
    return {
      width: Math.max(1, Math.round(baseWidth * factor)),
      height: Math.max(1, Math.round(baseHeight * factor)),
    };
  });

  return (
    <div class="media-editor" ref={root} tabindex="-1">
      <header class="editor-bar">
        <div class="editor-bar-left">
          <button type="button" class="icon-btn" onClick={props.onClose} aria-label="Back to viewer" title="Back to viewer">
            <Icon name="chevronLeft" size={18} />
          </button>
          <div class="editor-heading">
            <p class="eyebrow">Canvas editor</p>
            <h2>{props.item.name}</h2>
          </div>
        </div>

        <div class="editor-bar-actions">
          <button type="button" class="btn editor-add-btn" onClick={() => void addImages()} title="Add image">
            <Icon name="imagePlus" size={15} />
            <span class="btn-label">Add image</span>
          </button>
          <button
            type="button"
            class="icon-btn"
            classList={{ active: gridOn() }}
            onClick={() => setGridOn((value) => !value)}
            aria-label="Toggle dot grid"
            title="Toggle dot grid (G)"
          >
            <Icon name="grid" size={16} />
          </button>
          <div class="editor-zoom-controls">
            <button type="button" class="icon-btn" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out (−)">
              <Icon name="minus" size={15} />
            </button>
            <button type="button" class="icon-btn" onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in (+)">
              <Icon name="plus" size={15} />
            </button>
            <button type="button" class="icon-btn" onClick={fitView} aria-label="Fit canvas" title="Fit canvas (Shift+1)">
              <Icon name="maximize" size={15} />
            </button>
          </div>
          <button
            type="button"
            class="btn btn-accent editor-export-btn"
            onClick={() => setExportOpen(true)}
            title="Save photo (⌘/Ctrl+S)"
          >
            <Icon name="save" size={15} />
            <span class="btn-label">Save</span>
          </button>
        </div>
      </header>

      <div
        class="editor-stage"
        ref={stage}
        tabindex="-1"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerCancel}
      >
        <canvas class="editor-grid" ref={gridCanvas} aria-hidden="true" />
        <div
          class="editor-world"
          style={{
            transform: `translate(${offset().x}px, ${offset().y}px) scale(${zoom()})`,
          }}
        >
          <For each={items()}>
            {(item) => (
              <div
                class="editor-item"
                classList={{ selected: selectedId() === item.id }}
                style={{
                  left: `${item.x}px`,
                  top: `${item.y}px`,
                  width: `${item.w}px`,
                  height: `${item.h}px`,
                  transform: `rotate(${item.rotation}deg)`,
                  "--inv-zoom": String(1 / zoom()),
                }}
                onPointerDown={(event) => beginItemDrag(event, item)}
              >
                <img src={item.src} alt={item.name} draggable={false} />
                <Show when={selectedId() === item.id}>
                  <div class="editor-selection">
                    <For each={["nw", "ne", "se", "sw"] as Corner[]}>
                      {(corner) => (
                        <button
                          type="button"
                          class={`editor-handle handle-${corner}`}
                          aria-label={`Resize from ${corner}`}
                          onPointerDown={(event) => beginResize(event, corner)}
                        />
                      )}
                    </For>
                    <button
                      type="button"
                      class="editor-rotate-handle"
                      aria-label="Rotate image"
                      title="Rotate (Shift snaps)"
                      onPointerDown={beginRotate}
                    >
                      <Icon name="refresh" size={11} />
                    </button>
                    <span class="editor-rotate-stem" />
                  </div>
                </Show>
              </div>
            )}
          </For>
        </div>

        <Show when={loading()}>
          <div class="editor-loading">
            <span class="spinner" aria-hidden="true" />
            <span>Loading canvas…</span>
          </div>
        </Show>

        <div class="editor-hint">
          Drag to pan <span>·</span> Scroll to pan <span>·</span> ⌘/Ctrl + scroll to zoom
          <span>·</span> Shift+1 fit
        </div>
      </div>

      <Show when={selected()}>
        <div class="editor-selection-bar" role="toolbar" aria-label="Selected image actions">
          <span class="editor-selection-name">{selected()!.name}</span>
          <button type="button" class="icon-btn" onClick={duplicateSelected} aria-label="Duplicate image" title="Duplicate (⌘/Ctrl+D)">
            <Icon name="plus" size={15} />
          </button>
          <button type="button" class="icon-btn" onClick={() => moveLayer(1)} aria-label="Bring forward" title="Bring forward (⌘/Ctrl+])">
            <Icon name="chevronRight" size={15} />
          </button>
          <button type="button" class="icon-btn" onClick={() => moveLayer(-1)} aria-label="Send backward" title="Send backward (⌘/Ctrl+[)">
            <Icon name="chevronLeft" size={15} />
          </button>
          <button type="button" class="icon-btn editor-delete" onClick={deleteSelected} aria-label="Delete image" title="Delete">
            <Icon name="trash" size={15} />
          </button>
        </div>
      </Show>

      <Show when={exportOpen()}>
        <div
          class="modal-backdrop editor-export-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !exportBusy()) setExportOpen(false);
          }}
        >
          <section class="modal-card editor-export-card" role="dialog" aria-modal="true" aria-label="Save image">
            <header class="modal-head">
              <div class="modal-heading">
                <span class="modal-mark">
                  <Icon name="download" size={17} />
                </span>
                <div>
                  <p class="eyebrow">Save</p>
                  <h2 class="modal-title">Save image</h2>
                </div>
              </div>
              <button
                type="button"
                class="icon-btn"
                onClick={() => setExportOpen(false)}
                aria-label="Close export"
                disabled={exportBusy()}
              >
                <Icon name="close" size={17} />
              </button>
            </header>

            <div class="modal-body">
              <p class="media-convert-note">
                The canvas is rendered locally, then saved with the selected format and
                compression. <strong>Save</strong> replaces this photo; <strong>Save copy</strong>{" "}
                keeps the original.
              </p>
              <label class="field">
                <span class="field-label">Format</span>
                <select
                  class="text-input"
                  value={exportFormat()}
                  onChange={(event) => setExportFormat(event.currentTarget.value)}
                  disabled={exportBusy()}
                >
                  <For each={SAVE_FORMATS}>
                    {(option) => <option value={option.value}>{option.label}</option>}
                  </For>
                </select>
              </label>
              <label class="field">
                <span class="field-label">Quality · {exportQuality()}%</span>
                <input
                  type="range"
                  min="10"
                  max="100"
                  step="1"
                  value={exportQuality()}
                  disabled={exportFormat() === "png" || exportBusy()}
                  onInput={(event) => setExportQuality(Number(event.currentTarget.value))}
                />
              </label>
              <label class="field">
                <span class="field-label">Output scale</span>
                <select
                  class="text-input"
                  value={String(exportScale())}
                  onChange={(event) => setExportScale(Number(event.currentTarget.value))}
                  disabled={exportBusy()}
                >
                  <option value="100">100%</option>
                  <option value="75">75%</option>
                  <option value="50">50%</option>
                  <option value="200">200%</option>
                </select>
              </label>
              <Show when={exportPlan()}>
                <p class="field-note">
                  Output: {exportPlan()!.width} × {exportPlan()!.height} px
                </p>
              </Show>
              <Show when={exportError()}>
                <p class="form-error">{exportError()}</p>
              </Show>
            </div>

            <div class="modal-actions">
              <button type="button" class="btn" onClick={() => setExportOpen(false)} disabled={exportBusy()}>
                Cancel
              </button>
              <button type="button" class="btn" onClick={() => void saveCanvas("copy")} disabled={exportBusy()}>
                <Show when={exportBusy()} fallback={<Icon name="plus" size={14} />}>
                  <span class="spinner" aria-hidden="true" />
                </Show>
                Save copy
              </button>
              <button type="button" class="btn btn-accent" onClick={() => void saveCanvas("overwrite")} disabled={exportBusy()}>
                <Show when={exportBusy()} fallback={<Icon name="save" size={14} />}>
                  <span class="spinner" aria-hidden="true" />
                </Show>
                Save
              </button>
            </div>
          </section>
        </div>
      </Show>
    </div>
  );
}
