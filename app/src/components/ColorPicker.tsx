import { createSignal } from "solid-js";
import { hexToHsv, hsvToHex, normalizeHex } from "../lib/color";
import { Icon } from "./Icon";

interface ColorPickerProps {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  title?: string;
  id?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function ColorPicker(props: ColorPickerProps) {
  const initial = hexToHsv(props.value);
  const [hue, setHue] = createSignal(initial.h);
  const [saturation, setSaturation] = createSignal(initial.s);
  const [brightness, setBrightness] = createSignal(initial.v);
  const [hexDraft, setHexDraft] = createSignal(
    hsvToHex(initial.h, initial.s, initial.v).toUpperCase(),
  );
  const [invalid, setInvalid] = createSignal(false);

  let svArea: HTMLDivElement | undefined;
  let hueBar: HTMLDivElement | undefined;
  let svDragging = false;
  let hueDragging = false;

  const currentHex = () => hsvToHex(hue(), saturation(), brightness());

  const apply = () => {
    const next = currentHex();
    setHexDraft(next.toUpperCase());
    setInvalid(false);
    props.onChange(next);
  };

  const updateSv = (event: PointerEvent) => {
    if (!svArea) return;
    const rect = svArea.getBoundingClientRect();
    const nextSaturation = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const nextBrightness = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    setSaturation(nextSaturation);
    setBrightness(nextBrightness);
    apply();
  };

  const updateHue = (event: PointerEvent) => {
    if (!hueBar) return;
    const rect = hueBar.getBoundingClientRect();
    setHue(clamp((event.clientX - rect.left) / rect.width, 0, 1) * 360);
    apply();
  };

  const onSvKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    if (event.key === "ArrowLeft") setSaturation((value) => clamp(value - step, 0, 1));
    else if (event.key === "ArrowRight") setSaturation((value) => clamp(value + step, 0, 1));
    else if (event.key === "ArrowUp") setBrightness((value) => clamp(value + step, 0, 1));
    else if (event.key === "ArrowDown") setBrightness((value) => clamp(value - step, 0, 1));
    else return;
    event.preventDefault();
    apply();
  };

  const onHueKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 2;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      setHue((value) => (value - step + 360) % 360);
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      setHue((value) => (value + step) % 360);
    } else {
      return;
    }
    event.preventDefault();
    apply();
  };

  const onHexInput = (value: string) => {
    setHexDraft(value);
    const normalized = normalizeHex(value);
    if (!normalized) {
      setInvalid(true);
      return;
    }
    const next = hexToHsv(normalized);
    setHue(next.h);
    setSaturation(next.s);
    setBrightness(next.v);
    setHexDraft(normalized.toUpperCase());
    setInvalid(false);
    props.onChange(normalized);
  };

  const onHexBlur = () => {
    if (invalid()) {
      setHexDraft(currentHex().toUpperCase());
      setInvalid(false);
    }
  };

  return (
    <div class="color-picker" id={props.id ?? "accent-color-picker"}>
      <div class="color-picker-head">
        <span>{props.title ?? "Custom accent"}</span>
        <button
          type="button"
          class="color-picker-close"
          onClick={props.onClose}
          aria-label="Close color picker"
          title="Close"
        >
          <Icon name="close" size={13} />
        </button>
      </div>

      <div
        ref={svArea}
        class="color-sv"
        role="slider"
        tabindex="0"
        aria-label="Saturation and brightness"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={Math.round(saturation() * 100)}
        aria-valuetext={`${Math.round(saturation() * 100)}% saturation, ${Math.round(
          brightness() * 100,
        )}% brightness`}
        style={{ "--hue": `${hue()}` }}
        onPointerDown={(event) => {
          svDragging = true;
          svArea?.setPointerCapture(event.pointerId);
          updateSv(event);
        }}
        onPointerMove={(event) => {
          if (svDragging) updateSv(event);
        }}
        onPointerUp={() => {
          svDragging = false;
        }}
        onPointerCancel={() => {
          svDragging = false;
        }}
        onKeyDown={onSvKeyDown}
      >
        <span
          class="color-sv-handle"
          style={{
            left: `${saturation() * 100}%`,
            top: `${(1 - brightness()) * 100}%`,
          }}
        />
      </div>

      <div
        ref={hueBar}
        class="color-hue"
        role="slider"
        tabindex="0"
        aria-label="Hue"
        aria-valuemin="0"
        aria-valuemax="360"
        aria-valuenow={Math.round(hue())}
        onPointerDown={(event) => {
          hueDragging = true;
          hueBar?.setPointerCapture(event.pointerId);
          updateHue(event);
        }}
        onPointerMove={(event) => {
          if (hueDragging) updateHue(event);
        }}
        onPointerUp={() => {
          hueDragging = false;
        }}
        onPointerCancel={() => {
          hueDragging = false;
        }}
        onKeyDown={onHueKeyDown}
      >
        <span class="color-hue-handle" style={{ left: `${(hue() / 360) * 100}%` }} />
      </div>

      <div class="color-picker-foot">
        <span class="color-preview" style={{ "--preview": currentHex() }} aria-hidden="true" />
        <input
          type="text"
          class="color-hex-input"
          classList={{ invalid: invalid() }}
          value={hexDraft()}
          maxlength="7"
          spellcheck={false}
          onInput={(event) => onHexInput(event.currentTarget.value)}
          onBlur={onHexBlur}
          aria-label="Hex color"
        />
        <button type="button" class="text-btn" onClick={props.onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
