import { createSignal } from "solid-js";

/**
 * Live video enhancement on the GPU: each frame is upscaled to the screen's real pixel size
 * with Catmull-Rom bicubic filtering, then sharpened with AMD FidelityFX's RCAS (robust
 * contrast-adaptive sharpening, from FSR 1). Plain WebGL 2, no models or downloads.
 */

const KEY = "mivo:enhance";
/** Output is capped at 4K so 8K screens or huge scale factors don't cost too much. */
const MAX_OUTPUT = { width: 3840, height: 2160 };
/** RCAS strength in stops: 0 is the strongest, each stop halves it. 0.2 is FSR's usual default. */
const SHARPNESS_STOPS = 0.2;

const [enabled, setEnabled] = createSignal(localStorage.getItem(KEY) !== "0");

export const enhanceEnabled = enabled;

export function setEnhanceEnabled(value: boolean): void {
       setEnabled(value);
       try {
              localStorage.setItem(KEY, value ? "1" : "0");
       } catch {
              // Still applies for this session.
       }
}

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
       // One triangle that covers the screen.
       vec2 position = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
       uv = position;
       gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
}`;

const UPSCALE = `#version 300 es
precision highp float;
uniform sampler2D source;
uniform vec2 sourceSize;
in vec2 uv;
out vec4 color;

// Catmull-Rom bicubic in 9 bilinear taps.
void main() {
       vec2 samplePos = uv * sourceSize;
       vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
       vec2 f = samplePos - texPos1;

       vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
       vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
       vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
       vec2 w3 = f * f * (-0.5 + 0.5 * f);

       vec2 w12 = w1 + w2;
       vec2 texPos0 = (texPos1 - 1.0) / sourceSize;
       vec2 texPos3 = (texPos1 + 2.0) / sourceSize;
       vec2 texPos12 = (texPos1 + w2 / w12) / sourceSize;

       vec4 result = vec4(0.0);
       result += texture(source, vec2(texPos0.x, texPos0.y)) * w0.x * w0.y;
       result += texture(source, vec2(texPos12.x, texPos0.y)) * w12.x * w0.y;
       result += texture(source, vec2(texPos3.x, texPos0.y)) * w3.x * w0.y;
       result += texture(source, vec2(texPos0.x, texPos12.y)) * w0.x * w12.y;
       result += texture(source, vec2(texPos12.x, texPos12.y)) * w12.x * w12.y;
       result += texture(source, vec2(texPos3.x, texPos12.y)) * w3.x * w12.y;
       result += texture(source, vec2(texPos0.x, texPos3.y)) * w0.x * w3.y;
       result += texture(source, vec2(texPos12.x, texPos3.y)) * w12.x * w3.y;
       result += texture(source, vec2(texPos3.x, texPos3.y)) * w3.x * w3.y;
       color = vec4(clamp(result.rgb, 0.0, 1.0), 1.0);
}`;

const SHARPEN = `#version 300 es
precision highp float;
uniform sampler2D source;
uniform float sharpness;
out vec4 color;

// FidelityFX RCAS: sharpen up to the point where it would clip, using the 4 neighbours.
const float RCAS_LIMIT = 0.25 - 1.0 / 16.0;

void main() {
       ivec2 p = ivec2(gl_FragCoord.xy);
       ivec2 last = textureSize(source, 0) - 1;
       vec3 b = texelFetch(source, clamp(p + ivec2(0, 1), ivec2(0), last), 0).rgb;
       vec3 d = texelFetch(source, clamp(p + ivec2(-1, 0), ivec2(0), last), 0).rgb;
       vec3 e = texelFetch(source, p, 0).rgb;
       vec3 f = texelFetch(source, clamp(p + ivec2(1, 0), ivec2(0), last), 0).rgb;
       vec3 h = texelFetch(source, clamp(p + ivec2(0, -1), ivec2(0), last), 0).rgb;

       vec3 mn4 = min(min(b, d), min(f, h));
       vec3 mx4 = max(max(b, d), max(f, h));
       vec3 hitMin = mn4 / (4.0 * mx4 + 1e-5);
       vec3 hitMax = (1.0 - mx4) / (4.0 * mn4 - 4.0 - 1e-5);
       vec3 lobeRGB = max(-hitMin, hitMax);
       float lobe = max(-RCAS_LIMIT, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * sharpness;

       // Ease off on noise: flat areas with one odd pixel get less sharpening.
       float bL = dot(b, vec3(0.5, 1.0, 0.5));
       float dL = dot(d, vec3(0.5, 1.0, 0.5));
       float eL = dot(e, vec3(0.5, 1.0, 0.5));
       float fL = dot(f, vec3(0.5, 1.0, 0.5));
       float hL = dot(h, vec3(0.5, 1.0, 0.5));
       float nz = 0.25 * (bL + dL + fL + hL) - eL;
       float range = max(max(max(bL, dL), max(eL, fL)), hL) - min(min(min(bL, dL), min(eL, fL)), hL);
       nz = clamp(abs(nz) / max(range, 1e-5), 0.0, 1.0);
       lobe *= -0.5 * nz + 1.0;

       vec3 result = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
       color = vec4(clamp(result, 0.0, 1.0), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, fragment: string): WebGLProgram | null {
       const program = gl.createProgram();
       if (!program) return null;
       for (const [type, source] of [
              [gl.VERTEX_SHADER, VERTEX],
              [gl.FRAGMENT_SHADER, fragment],
       ] as const) {
              const shader = gl.createShader(type);
              if (!shader) return null;
              gl.shaderSource(shader, source);
              gl.compileShader(shader);
              if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                     console.warn("[mivo] Enhance shader failed:", gl.getShaderInfoLog(shader));
                     return null;
              }
              gl.attachShader(program, shader);
       }
       gl.linkProgram(program);
       if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
              console.warn("[mivo] Enhance program failed:", gl.getProgramInfoLog(program));
              return null;
       }
       return program;
}

function makeTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
       const texture = gl.createTexture();
       gl.bindTexture(gl.TEXTURE_2D, texture);
       gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
       gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
       gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
       gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
       return texture;
}

export interface EnhanceSize {
       source: { width: number; height: number };
       output: { width: number; height: number };
}

/** Draws `video` enhanced into `canvas`, fitted like object-fit: contain. Returns null without WebGL 2. */
export function createEnhancer(
       canvas: HTMLCanvasElement,
       video: HTMLVideoElement,
       onSize: (size: EnhanceSize | null) => void,
) {
       const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
       if (!gl) return null;
       const upscale = compile(gl, UPSCALE);
       const sharpen = compile(gl, SHARPEN);
       const frameTexture = makeTexture(gl);
       const scaledTexture = makeTexture(gl);
       const framebuffer = gl.createFramebuffer();
       if (!upscale || !sharpen || !frameTexture || !scaledTexture || !framebuffer) return null;

       gl.bindVertexArray(gl.createVertexArray());
       gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

       let running = false;
       let frameRequest = 0;
       let outputWidth = 0;
       let outputHeight = 0;
       let failed = false;

       /** Fits the canvas over the picture and sizes its pixels to the screen's. */
       const layout = () => {
              const box = canvas.parentElement?.getBoundingClientRect();
              if (!box || !video.videoWidth || !video.videoHeight) return false;
              const scale = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
              const cssWidth = video.videoWidth * scale;
              const cssHeight = video.videoHeight * scale;
              canvas.style.width = `${cssWidth}px`;
              canvas.style.height = `${cssHeight}px`;
              canvas.style.left = `${(box.width - cssWidth) / 2}px`;
              canvas.style.top = `${(box.height - cssHeight) / 2}px`;

              const ratio = window.devicePixelRatio || 1;
              const fit = Math.min(1, MAX_OUTPUT.width / (cssWidth * ratio), MAX_OUTPUT.height / (cssHeight * ratio));
              const width = Math.max(1, Math.round(cssWidth * ratio * fit));
              const height = Math.max(1, Math.round(cssHeight * ratio * fit));
              if (width !== outputWidth || height !== outputHeight) {
                     outputWidth = width;
                     outputHeight = height;
                     canvas.width = width;
                     canvas.height = height;
                     gl.bindTexture(gl.TEXTURE_2D, scaledTexture);
                     gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                     gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
                     gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scaledTexture, 0);
                     onSize({
                            source: { width: video.videoWidth, height: video.videoHeight },
                            output: { width, height },
                     });
              }
              return true;
       };

       const draw = () => {
              if (failed || video.readyState < 2 || !layout()) return;
              try {
                     gl.bindTexture(gl.TEXTURE_2D, frameTexture);
                     gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
              } catch (error) {
                     // A video the page may not read (another origin) can't be enhanced.
                     console.warn("[mivo] Enhance can't read this video:", error);
                     failed = true;
                     onSize(null);
                     return;
              }

              gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
              gl.viewport(0, 0, outputWidth, outputHeight);
              gl.useProgram(upscale);
              gl.uniform1i(gl.getUniformLocation(upscale, "source"), 0);
              gl.uniform2f(gl.getUniformLocation(upscale, "sourceSize"), video.videoWidth, video.videoHeight);
              gl.drawArrays(gl.TRIANGLES, 0, 3);

              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
              gl.bindTexture(gl.TEXTURE_2D, scaledTexture);
              gl.useProgram(sharpen);
              gl.uniform1i(gl.getUniformLocation(sharpen, "source"), 0);
              gl.uniform1f(gl.getUniformLocation(sharpen, "sharpness"), 2 ** -SHARPNESS_STOPS);
              gl.drawArrays(gl.TRIANGLES, 0, 3);
       };

       // Draw each new video frame as it's presented; fall back to animation frames.
       const schedule = () => {
              if (!running) return;
              if ("requestVideoFrameCallback" in video) {
                     frameRequest = video.requestVideoFrameCallback(() => {
                            draw();
                            schedule();
                     });
              } else {
                     frameRequest = requestAnimationFrame(() => {
                            draw();
                            schedule();
                     });
              }
       };

       const onResize = () => draw();

       return {
              get failed() {
                     return failed;
              },
              start() {
                     if (running) return;
                     running = true;
                     window.addEventListener("resize", onResize);
                     draw();
                     schedule();
              },
              /** Redraws the current frame, for seeks while paused. */
              redraw: draw,
              stop() {
                     running = false;
                     window.removeEventListener("resize", onResize);
                     if ("cancelVideoFrameCallback" in video) video.cancelVideoFrameCallback(frameRequest);
                     cancelAnimationFrame(frameRequest);
              },
       };
}
