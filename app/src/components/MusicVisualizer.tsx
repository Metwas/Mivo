import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { formatDuration } from "../lib/format";
import {
  closeVisualizer,
  currentIndex,
  currentTrack,
  duration,
  getAnalyser,
  muted,
  next,
  playing,
  previous,
  queue,
  seek,
  setVolume,
  time,
  togglePlay,
  volume,
} from "../lib/player";
import { accentColor } from "../lib/theme";
import { Icon } from "./Icon";
import { TrackCover } from "./TrackCover";
import { VolumeControl } from "./VolumeControl";

const SHADER_KEY = "mivo:visualizer-shader";

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_PREFIX = `
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_bass;
uniform float u_mid;
uniform float u_treble;
uniform float u_progress;
uniform float u_playing;
uniform vec3 u_accent;
const float PI = 3.14159265;
`;

interface ShaderDefinition {
  name: string;
  source: string;
}

const SHADERS: ShaderDefinition[] = [
  {
    name: "Aurora",
    source: `${FRAGMENT_PREFIX}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float t = u_time * 0.2;
  float energy = u_bass * 0.75 + u_mid * 0.25;
  vec3 col = vec3(0.004, 0.007, 0.014);

  for (int i = 0; i < 5; i++) {
    float f = float(i);
    float y = sin(uv.x * (1.2 + f * 0.34) + t * (1.1 + f * 0.18) + f * 1.7) * 0.24;
    y += sin(uv.x * (2.7 - f * 0.2) - t * 1.7 + f) * 0.07;
    y += sin(uv.x * (0.8 + f * 0.45) + t * 0.65) * 0.12;
    float d = abs(uv.y - y * (1.0 + energy * 0.55));
    float glow = 0.012 / (d + 0.015);
    vec3 tint = mix(u_accent, vec3(0.25, 0.9, 0.72), f / 5.0);
    col += tint * glow * (0.2 + energy * 0.85);
  }

  col *= smoothstep(1.65, 0.12, length(uv));
  col += u_accent * 0.01;
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    name: "Ripple",
    source: `${FRAGMENT_PREFIX}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float t = u_time * 0.9;
  float d = length(uv);
  float ring = sin(d * 14.0 - t * 3.0 - u_bass * 8.0);
  ring = pow(max(0.0, ring), 6.0);
  float secondary = sin(d * 25.0 + t * 1.3 - u_mid * 5.0);
  secondary = pow(max(0.0, secondary), 10.0) * 0.55;
  float core = exp(-d * 2.4);

  vec3 col = u_accent * (ring * 0.4 + core * (0.12 + u_bass * 0.55));
  col += vec3(0.25, 0.9, 0.78) * secondary * (0.2 + u_treble * 0.7);
  col *= smoothstep(1.8, 0.1, d);
  col += u_accent * 0.008;
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    name: "Tunnel",
    source: `${FRAGMENT_PREFIX}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float r = length(uv) + 0.001;
  float a = atan(uv.y, uv.x);
  float depth = 1.0 / r;
  float bands = sin(a * 8.0 + depth * (2.4 + u_mid * 3.0) + u_time * 1.35);
  float glow = smoothstep(0.45, 1.0, bands);
  float spokes = smoothstep(0.7, 1.0, sin(a * 16.0 - u_time * 0.8) * 0.5 + 0.5);

  vec3 col = u_accent * (
    glow * exp(-r * 0.5) * (0.35 + u_bass * 0.75)
    + spokes * exp(-r * 1.5) * u_treble * 0.28
  );
  col += vec3(0.015, 0.03, 0.06) * (1.0 - r * 0.4);
  col *= smoothstep(1.7, 0.02, r);
  col += u_accent * 0.008;
  gl_FragColor = vec4(col, 1.0);
}
`,
  }
];

const BARS_MODE: ShaderDefinition = { name: "Bars", source: "" };
const MODES: ShaderDefinition[] = [...SHADERS, BARS_MODE];
const BARS_INDEX = SHADERS.length;
const BAR_COUNT = 56;
const LOG_7 = Math.log(7);

function readShaderIndex(): number {
  try {
    const stored = Number(localStorage.getItem(SHADER_KEY));
    if (Number.isInteger(stored) && stored >= 0 && stored < MODES.length) return stored;
  } catch {
    // Use the first mode.
  }
  return 0;
}

function persist(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The current session still reflects the choice.
  }
}

let cachedAccentColor = "";
const cachedAccentRgb: [number, number, number] = [0, 0, 0];

function accentRgb(): [number, number, number] {
  const color = accentColor();
  if (color === cachedAccentColor) return cachedAccentRgb;

  cachedAccentColor = color;
  cachedAccentRgb[0] = Number.parseInt(color.slice(1, 3), 16) / 255;
  cachedAccentRgb[1] = Number.parseInt(color.slice(3, 5), 16) / 255;
  cachedAccentRgb[2] = Number.parseInt(color.slice(5, 7), 16) / 255;
  return cachedAccentRgb;
}

interface AccentPalette {
  rgb: string;
  brightRgb: string;
  dimRgb: string;
  shadow: string;
}

let cachedPaletteColor = "";
let cachedPalette: AccentPalette = { rgb: "", brightRgb: "", dimRgb: "", shadow: "" };

function accentPalette(): AccentPalette {
  const color = accentColor();
  if (color === cachedPaletteColor) return cachedPalette;

  const [red, green, blue] = accentRgb();
  const toByte = (value: number) => Math.round(value * 255);
  const rgb = `${toByte(red)}, ${toByte(green)}, ${toByte(blue)}`;
  const brightRgb = `${toByte(red + (1 - red) * 0.24)}, ${toByte(
    green + (1 - green) * 0.24,
  )}, ${toByte(blue + (1 - blue) * 0.24)}`;
  const dimRgb = `${toByte(red * 0.56)}, ${toByte(green * 0.56)}, ${toByte(blue * 0.56)}`;

  cachedPaletteColor = color;
  cachedPalette = {
    rgb,
    brightRgb,
    dimRgb,
    shadow: `rgba(${rgb}, 0.34)`,
  };
  return cachedPalette;
}

function averageRange(data: Uint8Array, start: number, end: number): number {
  let sum = 0;
  for (let index = start; index < end; index += 1) sum += data[index] ?? 0;
  return sum / Math.max(1, end - start) / 255;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

interface ProgramInfo {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
  position: number;
}

export function MusicVisualizer() {
  const [modeIndex, setModeIndex] = createSignal(readShaderIndex());
  const [webglReady, setWebglReady] = createSignal(false);
  const track = () => currentTrack();
  const live = () => Boolean(track()?.live);
  const playlistPosition = () => `${pad(currentIndex() + 1)} / ${pad(queue().length)}`;
  const progress = () => {
    const max = duration() || track()?.duration || 0;
    return max > 0 ? Math.min(100, (time() / max) * 100) : 0;
  };
  const shader = () => MODES[modeIndex()];

  let canvas: HTMLCanvasElement | undefined;
  let barsCanvas: HTMLCanvasElement | undefined;
  let barsContext: CanvasRenderingContext2D | null = null;
  let gl: WebGLRenderingContext | null = null;
  let programs: ProgramInfo[] = [];
  let buffer: WebGLBuffer | null = null;
  let observer: ResizeObserver | undefined;
  let frame = 0;
  let running = false;
  let audioAnalyser: AnalyserNode | null = null;
  let frequencyData: Uint8Array<ArrayBuffer> | null = null;
  let analyserFailed = false;
  let bass = 0;
  let mid = 0;
  let treble = 0;
  const barLevels = new Float32Array(BAR_COUNT);
  const barTargets = new Float32Array(BAR_COUNT);
  let barBinStarts: Uint16Array | null = null;
  let barBinEnds: Uint16Array | null = null;
  let barBinLength = 0;
  let barsGradient: CanvasGradient | null = null;
  let barsGradientKey = "";
  let barsMetricsKey = "";
  let barsMetrics = {
    margin: 0,
    gap: 0,
    barWidth: 1,
    baseY: 0,
    maxBar: 0,
  };

  const cycleShader = (delta: number) => {
    const nextIndex = (modeIndex() + delta + MODES.length) % MODES.length;
    setModeIndex(nextIndex);
    persist(SHADER_KEY, String(nextIndex));
    if (!running) start();
  };

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const sizeCanvas = (target: HTMLCanvasElement | undefined) => {
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width * ratio));
      const height = Math.max(1, Math.round(rect.height * ratio));
      if (target.width !== width || target.height !== height) {
        target.width = width;
        target.height = height;
      }
    };

    if (canvas) {
      sizeCanvas(canvas);
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    }
    sizeCanvas(barsCanvas);
  };

  const compile = (type: number, source: string): WebGLShader | null => {
    if (!gl) return null;
    const shaderObject = gl.createShader(type);
    if (!shaderObject) return null;
    gl.shaderSource(shaderObject, source);
    gl.compileShader(shaderObject);
    if (!gl.getShaderParameter(shaderObject, gl.COMPILE_STATUS)) {
      console.warn("[mivo] Visualizer shader failed:", gl.getShaderInfoLog(shaderObject));
      gl.deleteShader(shaderObject);
      return null;
    }
    return shaderObject;
  };

  const createProgram = (fragmentSource: string): ProgramInfo | null => {
    if (!gl) return null;
    const vertex = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) return null;

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("[mivo] Visualizer program failed:", gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return null;
    }

    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    for (const name of [
      "u_resolution",
      "u_time",
      "u_bass",
      "u_mid",
      "u_treble",
      "u_progress",
      "u_playing",
      "u_accent",
    ]) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms, position: gl.getAttribLocation(program, "a_position") };
  };

  const setupGl = (): boolean => {
    if (!canvas) return false;
    gl =
      canvas.getContext("webgl", {
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      }) ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return false;

    programs = SHADERS.map((definition) => createProgram(definition.source)).filter(
      (entry): entry is ProgramInfo => entry !== null,
    );
    if (programs.length === 0) return false;

    buffer = gl.createBuffer();
    if (!buffer) return false;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.disable(gl.DEPTH_TEST);
    resize();
    return true;
  };

  const ensureBarBins = (length: number) => {
    if (barBinStarts && barBinEnds && barBinLength === length) return;

    const starts = new Uint16Array(BAR_COUNT);
    const ends = new Uint16Array(BAR_COUNT);
    const minBin = 1;
    const maxBin = Math.max(minBin + 1, Math.min(length - 1, 260));

    for (let index = 0; index < BAR_COUNT; index += 1) {
      const start = Math.floor(minBin * Math.pow(maxBin / minBin, index / BAR_COUNT));
      const end = Math.max(
        start + 1,
        Math.floor(minBin * Math.pow(maxBin / minBin, (index + 1) / BAR_COUNT)),
      );
      starts[index] = start;
      ends[index] = end;
    }

    barBinStarts = starts;
    barBinEnds = ends;
    barBinLength = length;
  };

  const readEnergy = () => {
    const now = performance.now() / 1000;
    let bassTarget = 0.035 + 0.012 * Math.sin(now * 1.1);
    let midTarget = 0.025 + 0.01 * Math.sin(now * 0.9 + 1.4);
    let trebleTarget = 0.02 + 0.008 * Math.sin(now * 1.4 + 2.1);

    if (playing()) {
      if (!audioAnalyser && !analyserFailed) {
        audioAnalyser = getAnalyser();
        if (audioAnalyser) {
          frequencyData = new Uint8Array(audioAnalyser.frequencyBinCount);
          ensureBarBins(frequencyData.length);
        } else {
          analyserFailed = true;
        }
      }
      if (audioAnalyser && frequencyData) {
        audioAnalyser.getByteFrequencyData(frequencyData);
        ensureBarBins(frequencyData.length);
        bassTarget = 0.04 + averageRange(frequencyData, 0, Math.floor(frequencyData.length * 0.08));
        midTarget =
          0.03 +
          averageRange(
            frequencyData,
            Math.floor(frequencyData.length * 0.08),
            Math.floor(frequencyData.length * 0.34),
          );
        trebleTarget =
          0.02 +
          averageRange(
            frequencyData,
            Math.floor(frequencyData.length * 0.34),
            Math.floor(frequencyData.length * 0.82),
          );
      }
    }

    bass += (bassTarget - bass) * 0.16;
    mid += (midTarget - mid) * 0.14;
    treble += (trebleTarget - treble) * 0.12;

    if (playing() && audioAnalyser && frequencyData && barBinStarts && barBinEnds) {
      const starts = barBinStarts;
      const ends = barBinEnds;
      for (let index = 0; index < BAR_COUNT; index += 1) {
        const start = starts[index];
        const end = ends[index];
        let sum = 0;
        let peak = 0;
        for (let bin = start; bin < end; bin += 1) {
          const value = frequencyData[bin] ?? 0;
          sum += value;
          if (value > peak) peak = value;
        }
        const average = sum / Math.max(1, end - start) / 255;
        const tilt = 1 - (index / BAR_COUNT) * 0.12;
        const level = (average * 0.72 + (peak / 255) * 0.28) * tilt;
        const shaped = Math.log1p(Math.max(0, level) * 6) / LOG_7;
        barTargets[index] = Math.min(0.92, shaped * 0.96 + 0.012);
      }
    } else {
      const now = performance.now() / 1000;
      for (let index = 0; index < BAR_COUNT; index += 1) {
        barTargets[index] =
          0.02 + 0.018 * (0.5 + 0.5 * Math.sin(now * 1.25 + index * 0.42));
      }
    }

    for (let index = 0; index < BAR_COUNT; index += 1) {
      const target = barTargets[index] ?? 0;
      const current = barLevels[index] ?? 0;
      barLevels[index] = current + (target - current) * (target > current ? 0.22 : 0.08);
    }
  };

  const drawBars = () => {
    if (!barsCanvas) return;
    if (!barsContext) barsContext = barsCanvas.getContext("2d");
    if (!barsContext) return;

    const context = barsContext;
    const width = barsCanvas.width;
    const height = barsCanvas.height;
    context.clearRect(0, 0, width, height);

    const sizeKey = `${width}x${height}`;
    if (sizeKey !== barsMetricsKey) {
      const margin = width * 0.035;
      const gap = Math.max(1, width * 0.0027);
      barsMetrics = {
        margin,
        gap,
        barWidth: Math.max(1, (width - margin * 2 - gap * (BAR_COUNT - 1)) / BAR_COUNT),
        baseY: height * 0.9,
        maxBar: height * 0.36,
      };
      barsMetricsKey = sizeKey;
      barsGradient = null;
      barsGradientKey = "";
    }

    const { margin, gap, barWidth, baseY, maxBar } = barsMetrics;
    const palette = accentPalette();

    // Tall bars reach the bright top of this gradient; short bars only use the
    // dim lower section. Taller bars therefore also read as more opaque.
    const gradientKey = `${sizeKey}:${palette.rgb}`;
    if (!barsGradient || gradientKey !== barsGradientKey) {
      const gradient = context.createLinearGradient(0, baseY - maxBar, 0, baseY);
      gradient.addColorStop(0, `rgba(${palette.brightRgb}, 0.94)`);
      gradient.addColorStop(0.5, `rgba(${palette.rgb}, 0.55)`);
      gradient.addColorStop(1, `rgba(${palette.dimRgb}, 0.2)`);
      barsGradient = gradient;
      barsGradientKey = gradientKey;
    }

    context.save();
    context.fillStyle = barsGradient;
    context.shadowColor = palette.shadow;
    context.shadowBlur = 11;

    for (let index = 0; index < BAR_COUNT; index += 1) {
      const level = Math.max(0.018, Math.min(1, barLevels[index] ?? 0));
      const barHeight = Math.max(2, level * maxBar);
      const x = margin + index * (barWidth + gap);
      context.globalAlpha = 0.45 + Math.pow(level, 0.8) * 0.55;
      context.fillRect(x, baseY - barHeight, barWidth, barHeight);
    }

    context.restore();
    context.fillStyle = `rgba(${palette.rgb}, 0.18)`;
    context.fillRect(margin, baseY, width - margin * 2, Math.max(1, width * 0.001));
  };

  const draw = (timestamp: number) => {
    if (!running) return;
    frame = requestAnimationFrame(draw);
    readEnergy();

    if (modeIndex() === BARS_INDEX) {
      drawBars();
      return;
    }

    if (!gl || !canvas) return;
    gl.clearColor(0.008, 0.012, 0.02, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const current = programs[modeIndex()] ?? programs[0];
    if (!current || !buffer) return;

    const maxTime = duration() || track()?.duration || 0;
    const [red, green, blue] = accentRgb();

    gl.useProgram(current.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(current.position);
    gl.vertexAttribPointer(current.position, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(current.uniforms.u_resolution ?? null, canvas.width, canvas.height);
    gl.uniform1f(current.uniforms.u_time ?? null, timestamp / 1000);
    gl.uniform1f(current.uniforms.u_bass ?? null, bass);
    gl.uniform1f(current.uniforms.u_mid ?? null, mid);
    gl.uniform1f(current.uniforms.u_treble ?? null, treble);
    gl.uniform1f(
      current.uniforms.u_progress ?? null,
      maxTime > 0 ? Math.min(1, time() / maxTime) : 0,
    );
    gl.uniform1f(current.uniforms.u_playing ?? null, playing() ? 1 : 0);
    gl.uniform3f(current.uniforms.u_accent ?? null, red, green, blue);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const start = () => {
    if (running) return;
    if (modeIndex() !== BARS_INDEX && !webglReady()) return;
    running = true;
    frame = requestAnimationFrame(draw);
  };

  const stop = () => {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const close = () => {
    stop();
    closeVisualizer();
  };

  onMount(() => {
    barsContext = barsCanvas?.getContext("2d") ?? null;
    setWebglReady(setupGl());
    if (canvas) {
      observer = new ResizeObserver(() => resize());
      observer.observe(canvas);
      if (barsCanvas) observer.observe(barsCanvas);
    }
    window.addEventListener("resize", resize);
    void getAnalyser();
    start();

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (typing) return;

      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === " ") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        previous();
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        // Up and down (and the D-pad in big screen) change the volume.
        event.preventDefault();
        const level = muted() ? 0 : volume();
        setVolume(level + (event.key === "ArrowUp" ? 0.05 : -0.05));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      stop();
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
    });
  });

  return (
    <div class="visualizer" role="dialog" aria-modal="true" aria-label="Music visualizer">
      <canvas
        ref={(element) => (canvas = element)}
        class="visualizer-canvas"
        classList={{ "bars-mode": modeIndex() === BARS_INDEX }}
        aria-hidden="true"
      />
      <div class="visualizer-vignette" aria-hidden="true" />
      <canvas
        ref={(element) => (barsCanvas = element)}
        class="visualizer-bars-canvas"
        classList={{ active: modeIndex() === BARS_INDEX }}
        aria-hidden="true"
      />

      <header class="visualizer-top">
        <button
          type="button"
          class="visualizer-action visualizer-close"
          onClick={close}
          aria-label="Close visualizer"
          title="Close visualizer (Esc)"
        >
          <Icon name="close" size={17} />
        </button>
      </header>

      <main class="visualizer-stage">
        <Show when={track()}>
          {(current) => (
            <>
              <div class="visualizer-art">
                <TrackCover track={current()} size={260} />
                <span class="visualizer-art-glow" aria-hidden="true" />
              </div>

              <section class="visualizer-copy">
                <div class="visualizer-position">
                  <span>
                    {live() ? "Live radio" : queue().length > 1 ? "Playlist" : "Now playing"}
                  </span>
                  <span class="visualizer-position-count">{playlistPosition()}</span>
                </div>
                <h1>{current().title}</h1>
                <p class="visualizer-byline">
                  <span>{current().artist}</span>
                  <span class="visualizer-dot">·</span>
                  <span>{current().album}</span>
                </p>

                <Show
                  when={live()}
                  fallback={
                    <div class="visualizer-progress">
                      <input
                        type="range"
                        class="player-timeline visualizer-timeline"
                        min="0"
                        max={duration() || current().duration || 0}
                        step="0.1"
                        value={time()}
                        onInput={(event) => seek(Number(event.currentTarget.value))}
                        style={{ "--range": `${progress()}%` }}
                        aria-label="Seek track"
                        disabled={(duration() || current().duration || 0) <= 0}
                      />
                      <div class="visualizer-time">
                        <span>{formatDuration(time())}</span>
                        <span>{formatDuration(duration() || current().duration || 0)}</span>
                      </div>
                    </div>
                  }
                >
                  <div class="visualizer-live-status">
                    <span class="live-pulse" aria-hidden="true" />
                    <span>Live stream</span>
                    <span class="visualizer-live-rule" aria-hidden="true" />
                    <span>{current().album}</span>
                  </div>
                </Show>

                <div class="visualizer-transport">
                  <button
                    type="button"
                    class="visualizer-step"
                    onClick={previous}
                    aria-label="Previous track"
                    title="Previous track"
                  >
                    <Icon name="chevronLeft" size={18} />
                  </button>
                  <button
                    type="button"
                    class="visualizer-play"
                    onClick={togglePlay}
                    aria-label={playing() ? "Pause" : "Play"}
                    title={playing() ? "Pause" : "Play"}
                  >
                    <Icon name={playing() ? "pause" : "play"} size={21} />
                  </button>
                  <button
                    type="button"
                    class="visualizer-step"
                    onClick={() => next()}
                    aria-label="Next track"
                    title="Next track"
                  >
                    <Icon name="chevronRight" size={18} />
                  </button>
                </div>
              </section>
            </>
          )}
        </Show>
      </main>

      <footer class="visualizer-bottom">
        <div class="visualizer-shader-picker">
          <span class="visualizer-shader-label">Visual</span>
          <button
            type="button"
            class="visualizer-shader-arrow"
            onClick={() => cycleShader(-1)}
            aria-label="Previous shader"
            title="Previous shader"
          >
            <Icon name="chevronLeft" size={15} />
          </button>
          <span class="visualizer-shader-name">{shader().name}</span>
          <button
            type="button"
            class="visualizer-shader-arrow"
            onClick={() => cycleShader(1)}
            aria-label="Next shader"
            title="Next shader"
          >
            <Icon name="chevronRight" size={15} />
          </button>
        </div>
        <VolumeControl class="visualizer-volume" />
      </footer>

      <Show when={!webglReady() && modeIndex() !== BARS_INDEX}>
        <div class="visualizer-unavailable">
          <Icon name="visualizer" size={26} />
          <p>WebGL isn't available for this shader. Switch to Bars for the audio spectrum.</p>
        </div>
      </Show>
    </div>
  );
}
