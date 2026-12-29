export const TOKEN_KEY = "mivo:auth-token";

export interface ApiErrorShape {
       error?: string;
}

export class ApiError extends Error {
       constructor(
              message: string,
              readonly status: number,
       ) {
              super(message);
              this.name = "ApiError";
       }
}

export const API_BASE_KEY = "mivo:api-base";

/**
 * Normalise a server URL. Empty means "use the origin that served the app";
 * null is only used to reset the build-time default.
 */
export function normalizeApiBase(value: string): string | null {
       const trimmed = value.trim();
       if (!trimmed) return "";

       let candidate = trimmed;
       if (candidate.startsWith("/") || candidate.startsWith(".")) return null;
       if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
              let host = "";
              try {
                     host = new URL(`http://${candidate}`).hostname;
              } catch {
                     return null;
              }
              const localAddress =
                     host === "localhost" ||
                     host.endsWith(".localhost") ||
                     host.endsWith(".local") ||
                     host === "0.0.0.0" ||
                     host === "::1" ||
                     host === "[::1]" ||
                     host.startsWith("127.") ||
                     host.startsWith("10.") ||
                     host.startsWith("192.168.") ||
                     /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
                     !host.includes(".");
              candidate = `${localAddress ? "http" : "https"}://${candidate}`;
       }

       try {
              const url = new URL(candidate);
              if (url.protocol !== "http:" && url.protocol !== "https:") return null;
              url.search = "";
              url.hash = "";
              const normalised = url.href.replace(/\/+$/, "");
              return normalised === window.location.origin ? "" : normalised;
       } catch {
              return null;
       }
}

const BUILD_API_BASE = normalizeApiBase((import.meta.env.VITE_API_BASE as string | undefined) ?? "") ?? "";

export function getDefaultApiBase(): string {
       return BUILD_API_BASE;
}

export function getStoredApiBase(): string | null {
       try {
              const value = localStorage.getItem(API_BASE_KEY);
              if (value === null) return null;
              return normalizeApiBase(value) ?? "";
       } catch {
              return null;
       }
}

export function getApiBaseNow(): string {
       const stored = getStoredApiBase();
       return stored !== null ? stored : BUILD_API_BASE;
}

export function saveApiBase(value: string | null): string | null {
       const normalised = value === null ? null : normalizeApiBase(value);
       if (value !== null && normalised === null) return null;
       try {
              if (normalised === null) localStorage.removeItem(API_BASE_KEY);
              else localStorage.setItem(API_BASE_KEY, normalised);
       } catch {
              return null;
       }
       return normalised ?? "";
}

export function getApiBase(): Promise<string> {
       return Promise.resolve(getApiBaseNow());
}

export function getStoredToken(): string | null {
       try {
              return localStorage.getItem(TOKEN_KEY);
       } catch {
              return null;
       }
}

export function setStoredToken(token: string): void {
       try {
              localStorage.setItem(TOKEN_KEY, token);
       } catch {
              // The session still works while this document is open.
       }
}

export function clearStoredToken(): void {
       try {
              localStorage.removeItem(TOKEN_KEY);
       } catch {
              // Ignore storage failures.
       }
}

function unauthorized(): void {
       clearStoredToken();
       window.dispatchEvent(new Event("mivo:unauthorized"));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
       const base = await getApiBase();
       const token = getStoredToken();
       const headers = new Headers(init.headers);

       if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
              headers.set("Content-Type", "application/json");
       }
       if (token) headers.set("Authorization", `Bearer ${token}`);

       const controller = new AbortController();
       const timeout = setTimeout(() => controller.abort(), 180_000);
       const cancel = () => controller.abort();
       init.signal?.addEventListener("abort", cancel, { once: true });

       let response: Response | null = null;
       let lastError: unknown = null;
       const attempts = 2;

       try {
              for (let attempt = 0; attempt < attempts; attempt += 1) {
                     try {
                            response = await fetch(`${base}${path}`, {
                                   ...init,
                                   headers,
                                   signal: controller.signal,
                            });
                            break;
                     } catch (error) {
                            lastError = error;
                            if (controller.signal.aborted) break;
                            await sleep(150);
                     }
              }
       } finally {
              clearTimeout(timeout);
              init.signal?.removeEventListener("abort", cancel);
       }

       if (!response) {
              const message = controller.signal.aborted
                     ? "The request timed out. Try again."
                     : lastError instanceof Error
                            ? lastError.message
                            : "Could not reach the Mivo server";
              throw new ApiError(message, 0);
       }

       if (response.ok) {
              const refreshed = response.headers.get("x-mivo-token");
              if (refreshed) setStoredToken(refreshed);
       }

       if (response.status === 401 && token) unauthorized();

       if (!response.ok) {
              let message = response.statusText || "Request failed";
              try {
                     const data = (await response.json()) as ApiErrorShape;
                     if (data.error) message = data.error;
              } catch {
                     // Keep the status text.
              }
              throw new ApiError(message, response.status);
       }

       return response;
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
       const response = await apiFetch(path, init);
       return (await response.json()) as T;
}

export async function apiForm<T>(path: string, form: FormData): Promise<T> {
       const response = await apiFetch(path, { method: "POST", body: form });
       return (await response.json()) as T;
}

/**
 * Uploaded file URLs are returned as `/api/files/...` and may need to be resolved
 * against a separate API origin during development. Bundled demo paths
 * (/media/..., /music/...) intentionally stay relative.
 */
export function resolveContentUrl(src: string, base: string): string {
       if (!base) return src;
       if (src.startsWith("/api/")) return `${base}${src}`;
       return src;
}

export function absoluteUrl(src: string): string {
       return new URL(src, window.location.href).toString();
}
