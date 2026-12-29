import { createEffect, createSignal, onCleanup, onMount, type JSX } from "solid-js";

const DEFAULT_MIN_SCALE = 1;
const DEFAULT_MAX_SCALE = 6;
const TAP_SLOP = 5;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_DISTANCE = 32;

export interface ZoomPanHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
}

interface ZoomPanProps {
  children: JSX.Element;
  class?: string;
  disabled?: boolean;
  resetKey?: string | number;
  minScale?: number;
  maxScale?: number;
  onReady?: (handle: ZoomPanHandle) => void;
  onScaleChange?: (scale: number) => void;
  onTap?: () => void;
}

interface Size {
  viewportWidth: number;
  viewportHeight: number;
  baseWidth: number;
  baseHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function ZoomPan(props: ZoomPanProps) {
  const [scale, setScale] = createSignal(1);
  const [translateX, setTranslateX] = createSignal(0);
  const [translateY, setTranslateY] = createSignal(0);

  let viewport: HTMLDivElement | undefined;
  let content: HTMLDivElement | undefined;
  const pointers = new Map<number, { x: number; y: number }>();
  let drag: {
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null = null;
  let pinch: { distance: number; scale: number; contentX: number; contentY: number } | null = null;
  let suppressClick = false;
  let suppressTimer = 0;
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  const minScale = () => props.minScale ?? DEFAULT_MIN_SCALE;
  const maxScale = () => props.maxScale ?? DEFAULT_MAX_SCALE;

  const measure = (): Size | null => {
    const media = content?.querySelector<HTMLElement>("[data-zoom-media]");
    if (!viewport || !media) return null;
    return {
      viewportWidth: viewport.clientWidth,
      viewportHeight: viewport.clientHeight,
      baseWidth: media.offsetWidth,
      baseHeight: media.offsetHeight,
    };
  };

  const constrain = (x: number, y: number, nextScale: number, size = measure()) => {
    if (!size) return [x, y] as const;
    const maxX = Math.max(0, (size.baseWidth * nextScale - size.viewportWidth) / 2);
    const maxY = Math.max(0, (size.baseHeight * nextScale - size.viewportHeight) / 2);
    return [clamp(x, -maxX, maxX), clamp(y, -maxY, maxY)] as const;
  };

  const reset = () => {
    setScale(1);
    setTranslateX(0);
    setTranslateY(0);
    props.onScaleChange?.(1);
  };

  const zoomAt = (targetScale: number, clientX?: number, clientY?: number) => {
    if (props.disabled || !viewport) return;
    const size = measure();
    if (!size) return;

    const rect = viewport.getBoundingClientRect();
    const localX = (clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2;
    const localY = (clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2;
    const currentScale = scale();
    const nextScale = clamp(targetScale, minScale(), maxScale());
    const contentX = (localX - translateX()) / currentScale;
    const contentY = (localY - translateY()) / currentScale;
    const [nextX, nextY] = constrain(
      localX - contentX * nextScale,
      localY - contentY * nextScale,
      nextScale,
      size,
    );

    if (nextScale <= 1.001) {
      reset();
      return;
    }

    setScale(nextScale);
    setTranslateX(nextX);
    setTranslateY(nextY);
    props.onScaleChange?.(nextScale);
  };

  const zoomIn = () => zoomAt(scale() * 1.5);
  const zoomOut = () => zoomAt(scale() / 1.5);

  const suppressNextClick = () => {
    suppressClick = true;
    window.clearTimeout(suppressTimer);
    suppressTimer = window.setTimeout(() => {
      suppressClick = false;
    }, 250);
  };

  const handleTap = (clientX: number, clientY: number) => {
    const now = performance.now();
    const isDoubleTap =
      now - lastTapTime < DOUBLE_TAP_MS &&
      Math.hypot(clientX - lastTapX, clientY - lastTapY) < DOUBLE_TAP_DISTANCE;

    if (isDoubleTap) {
      lastTapTime = 0;
      zoomAt(scale() > 1.05 ? 1 : 2.5, clientX, clientY);
      suppressNextClick();
      return;
    }

    lastTapTime = now;
    lastTapX = clientX;
    lastTapY = clientY;
    props.onTap?.();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (props.disabled) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      viewport?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is unavailable on a few older browsers.
    }

    if (pointers.size === 1) {
      setLastDrag(event, scale() > 1.001);
    } else if (pointers.size === 2 && viewport) {
      const points = Array.from(pointers.values());
      const first = points[0];
      const second = points[1];
      if (!first || !second) return;
      const rect = viewport.getBoundingClientRect();
      const midX = (first.x + second.x) / 2 - rect.left - rect.width / 2;
      const midY = (first.y + second.y) / 2 - rect.top - rect.height / 2;
      const currentScale = scale();
      pinch = {
        distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
        scale: currentScale,
        contentX: (midX - translateX()) / currentScale,
        contentY: (midY - translateY()) / currentScale,
      };
      drag = null;
    }
  };

  const setLastDrag = (event: PointerEvent, active: boolean) => {
    drag = active
      ? {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: translateX(),
          originY: translateY(),
          moved: false,
        }
      : null;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pinch && pointers.size >= 2 && viewport) {
      const points = Array.from(pointers.values());
      const first = points[0];
      const second = points[1];
      if (!first || !second) return;

      const rect = viewport.getBoundingClientRect();
      const midX = (first.x + second.x) / 2 - rect.left - rect.width / 2;
      const midY = (first.y + second.y) / 2 - rect.top - rect.height / 2;
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const nextScale = clamp(
        pinch.scale * (distance / pinch.distance),
        minScale(),
        maxScale(),
      );
      const nextX = midX - pinch.contentX * nextScale;
      const nextY = midY - pinch.contentY * nextScale;
      const [clampedX, clampedY] = constrain(nextX, nextY, nextScale);

      if (nextScale <= 1.001) {
        reset();
      } else {
        setScale(nextScale);
        setTranslateX(clampedX);
        setTranslateY(clampedY);
        props.onScaleChange?.(nextScale);
      }
      return;
    }

    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (Math.hypot(deltaX, deltaY) > TAP_SLOP) drag.moved = true;
    const [nextX, nextY] = constrain(
      drag.originX + deltaX,
      drag.originY + deltaY,
      scale(),
    );
    setTranslateX(nextX);
    setTranslateY(nextY);
  };

  const onPointerUp = (event: PointerEvent) => {
    const hadPinch = pinch !== null;
    pointers.delete(event.pointerId);

    if (pinch) {
      if (pointers.size < 2) {
        pinch = null;
        suppressNextClick();
        if (pointers.size === 1) {
          const entry = pointers.entries().next().value as
            | [number, { x: number; y: number }]
            | undefined;
          if (entry) {
            drag = {
              pointerId: entry[0],
              startX: entry[1].x,
              startY: entry[1].y,
              originX: translateX(),
              originY: translateY(),
              moved: true,
            };
          }
        }
      }
      return;
    }

    const wasDrag = drag;
    const shouldTap =
      !hadPinch &&
      !suppressClick &&
      (!wasDrag || (!wasDrag.moved && wasDrag.pointerId === event.pointerId));

    if (wasDrag && wasDrag.pointerId === event.pointerId) {
      if (wasDrag.moved) suppressNextClick();
      drag = null;
    }

    if (shouldTap) handleTap(event.clientX, event.clientY);
  };

  const onPointerCancel = () => {
    pointers.clear();
    drag = null;
    pinch = null;
    suppressNextClick();
  };

  const onClick = (event: MouseEvent) => {
    if (!suppressClick) return;
    suppressClick = false;
    window.clearTimeout(suppressTimer);
    event.preventDefault();
    event.stopPropagation();
  };

  createEffect(() => {
    const key = props.resetKey;
    if (key !== undefined) reset();
  });

  createEffect(() => {
    if (props.disabled) reset();
  });

  onMount(() => {
    props.onScaleChange?.(1);
    props.onReady?.({ zoomIn, zoomOut, reset });

    const root = viewport;
    if (!root) return;

    const onWheel = (event: WheelEvent) => {
      if (props.disabled) return;
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0015);
      zoomAt(scale() * factor, event.clientX, event.clientY);
    };

    const observer = new ResizeObserver(() => {
      if (scale() > 1.001) {
        const [nextX, nextY] = constrain(translateX(), translateY(), scale());
        setTranslateX(nextX);
        setTranslateY(nextY);
      }
    });

    root.addEventListener("wheel", onWheel, { passive: false });
    observer.observe(root);
    onCleanup(() => {
      root.removeEventListener("wheel", onWheel);
      observer.disconnect();
      window.clearTimeout(suppressTimer);
    });
  });

  return (
    <div
      ref={viewport}
      class={`zoom-pan ${props.class ?? ""}`}
      classList={{ "is-zoomed": scale() > 1.001, "is-disabled": Boolean(props.disabled) }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
    >
      <div
        ref={content}
        class="zoom-pan-content"
        style={{
          transform: `translate3d(${translateX()}px, ${translateY()}px, 0) scale(${scale()})`,
        }}
      >
        {props.children}
      </div>
    </div>
  );
}
