import { onCleanup, onMount } from "solid-js";
import { accentColor, theme } from "../lib/theme";

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_accent;
uniform float u_light;

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / u_resolution.y;
  float t = u_time * 0.13;
  vec3 col = vec3(0.0);
  float energy = 0.0;
  float weight = 0.0;

  for (int i = 0; i < 6; i++) {
    float f = float(i);
    float y = (f - 2.5) * 0.26;
    y += sin(uv.x * (0.85 + f * 0.21) + t * (0.55 + f * 0.13) + f * 1.9) * (0.24 + f * 0.018);
    y += sin(uv.x * (2.10 - f * 0.14) - t * 0.92 + f * 1.2) * 0.075;
    y += sin(uv.x * (0.55 + f * 0.31) + t * 0.36) * 0.10;

    float d = abs(uv.y - y);
    float width = 0.060 + f * 0.008;
    float glow = width / (d + width * 0.70);
    float tight = 0.010 / (d + 0.020);
    float band = glow * 0.80 + tight * 0.20;

    vec3 tint = mix(u_accent, vec3(0.24, 0.90, 0.72), f / 5.0);
    col += tint * band;
    energy += band;
    weight += band;
  }

  float edge = 1.0 - smoothstep(1.0, 2.1, length(uv));
  col = min(col / max(weight, 1.0), vec3(1.0));
  energy *= edge;

  float light = step(0.5, u_light);
  float alpha = clamp(energy * mix(0.26, 0.095, light), 0.0, 0.94);
  vec3 tinted = col * mix(0.92, 0.70, light);
  tinted += u_accent * mix(0.01, 0.025, light);

  gl_FragColor = vec4(tinted, alpha);
}
`;

const UNIFORM_NAMES = ["u_resolution", "u_time", "u_accent", "u_light"] as const;

interface Uniforms {
       resolution: WebGLUniformLocation | null;
       time: WebGLUniformLocation | null;
       accent: WebGLUniformLocation | null;
       light: WebGLUniformLocation | null;
}

export function AuroraBackground() {
       let canvas: HTMLCanvasElement | undefined;
       let gl: WebGLRenderingContext | null = null;
       let program: WebGLProgram | null = null;
       let buffer: WebGLBuffer | null = null;
       let uniforms: Uniforms = { resolution: null, time: null, accent: null, light: null };
       let frame = 0;
       let running = false;
       let reducedMotion = false;
       let observer: ResizeObserver | undefined;

       let cachedAccent = "";
       const accentRgb: [number, number, number] = [0, 0, 0];

       const readAccent = (): [number, number, number] => {
              const color = accentColor();
              if (color === cachedAccent) return accentRgb;
              cachedAccent = color;
              accentRgb[0] = Number.parseInt(color.slice(1, 3), 16) / 255;
              accentRgb[1] = Number.parseInt(color.slice(3, 5), 16) / 255;
              accentRgb[2] = Number.parseInt(color.slice(5, 7), 16) / 255;
              return accentRgb;
       };

       const compile = (type: number, source: string): WebGLShader | null => {
              if (!gl) return null;
              const shader = gl.createShader(type);
              if (!shader) return null;
              gl.shaderSource(shader, source);
              gl.compileShader(shader);
              if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                     console.warn("[mivo] Aurora shader failed:", gl.getShaderInfoLog(shader));
                     gl.deleteShader(shader);
                     return null;
              }
              return shader;
       };

       const setup = (): boolean => {
              if (!canvas) return false;
              gl =
                     (canvas.getContext("webgl", {
                            alpha: true,
                            antialias: false,
                            premultipliedAlpha: false,
                            powerPreference: "high-performance",
                     }) as WebGLRenderingContext | null) ??
                     (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
              if (!gl) return false;

              const vertex = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
              const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
              if (!vertex || !fragment) return false;

              program = gl.createProgram();
              if (!program) return false;
              gl.attachShader(program, vertex);
              gl.attachShader(program, fragment);
              gl.linkProgram(program);
              gl.deleteShader(vertex);
              gl.deleteShader(fragment);

              if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                     console.warn("[mivo] Aurora program failed:", gl.getProgramInfoLog(program));
                     gl.deleteProgram(program);
                     program = null;
                     return false;
              }

              uniforms = {
                     resolution: null,
                     time: null,
                     accent: null,
                     light: null,
              };
              for (const name of UNIFORM_NAMES) {
                     const location = gl.getUniformLocation(program, name);
                     if (name === "u_resolution") uniforms.resolution = location;
                     else if (name === "u_time") uniforms.time = location;
                     else if (name === "u_accent") uniforms.accent = location;
                     else uniforms.light = location;
              }

              buffer = gl.createBuffer();
              if (!buffer) return false;
              gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
              gl.bufferData(
                     gl.ARRAY_BUFFER,
                     new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
                     gl.STATIC_DRAW,
              );

              gl.disable(gl.DEPTH_TEST);
              gl.enable(gl.BLEND);
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
              gl.clearColor(0, 0, 0, 0);
              return true;
       };

       const resize = () => {
              if (!canvas || !gl) return;
              const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
              const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
              const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
              if (canvas.width === width && canvas.height === height) return;
              canvas.width = width;
              canvas.height = height;
              gl.viewport(0, 0, width, height);
              if (reducedMotion) render(performance.now());
       };

       const render = (now: number) => {
              if (!gl || !program || !canvas || !buffer) return;

              gl.clear(gl.COLOR_BUFFER_BIT);
              gl.useProgram(program);
              gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
              const position = gl.getAttribLocation(program, "a_position");
              gl.enableVertexAttribArray(position);
              gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

              const [red, green, blue] = readAccent();
              gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
              gl.uniform1f(uniforms.time, now / 1000);
              gl.uniform3f(uniforms.accent, red, green, blue);
              gl.uniform1f(uniforms.light, theme() === "light" ? 1 : 0);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
       };

       const draw = (now: number) => {
              if (!running) return;
              render(now);
              frame = requestAnimationFrame(draw);
       };

       const start = () => {
              if (running) return;
              if (reducedMotion) {
                     render(performance.now());
                     return;
              }
              running = true;
              frame = requestAnimationFrame(draw);
       };

       const stop = () => {
              running = false;
              if (frame) cancelAnimationFrame(frame);
              frame = 0;
       };

       onMount(() => {
              reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              if (!setup()) return;

              resize();
              start();

              if (canvas) {
                     observer = new ResizeObserver(resize);
                     observer.observe(canvas);
                     canvas.addEventListener("webglcontextlost", (event) => {
                            event.preventDefault();
                            stop();
                     });
                     canvas.addEventListener("webglcontextrestored", () => {
                            if (setup()) {
                                   resize();
                                   start();
                            }
                     });
              }
              window.addEventListener("resize", resize);

              const onVisibility = () => {
                     if (document.hidden) stop();
                     else start();
              };
              document.addEventListener("visibilitychange", onVisibility);

              onCleanup(() => {
                     stop();
                     observer?.disconnect();
                     window.removeEventListener("resize", resize);
                     document.removeEventListener("visibilitychange", onVisibility);
              });
       });

       return <canvas ref={canvas} class="auth-aurora" aria-hidden="true" />;
}
