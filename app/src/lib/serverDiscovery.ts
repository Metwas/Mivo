import { normalizeApiBase } from "./api";

export interface ServerProbe {
       /** Normalised API base ("" means same origin). */
       base: string;
       /** Absolute URL used for the probe. */
       url: string;
       latency: number;
       health: {
              ok?: boolean;
              service?: string;
              version?: string;
              storage?: string;
              [key: string]: unknown;
       };
}

const TEST_TIMEOUT_MS = 5000;
const DETECT_TIMEOUT_MS = 1200;

const probe = async (base: string, timeoutMs: number): Promise<ServerProbe> => {
       const target = base || window.location.origin;
       const url = `${target}/api/health`;
       const started = performance.now();
       const controller = new AbortController();
       const timer = window.setTimeout(() => controller.abort(), timeoutMs);

       try {
              const response = await fetch(url, {
                     cache: "no-store",
                     signal: controller.signal,
                     headers: { Accept: "application/json" },
              });
              if (!response.ok) throw new Error(`Server returned ${response.status}`);
              let health: ServerProbe["health"];
              try {
                     health = (await response.json()) as ServerProbe["health"];
              } catch {
                     throw new Error("Not a Mivo server");
              }
              if (health?.ok !== true) throw new Error("Not a Mivo server");
              const looksLikeMivo =
                     health.service === "mivo" ||
                     (health.service === undefined && ("storage" in health || "demo" in health));
              if (!looksLikeMivo) throw new Error("Not a Mivo server");
              return {
                     base,
                     url: target,
                     latency: Math.max(1, Math.round(performance.now() - started)),
                     health,
              };
       } catch (error) {
              if (error instanceof Error && error.name === "AbortError") {
                     throw new Error(`No response from ${target}`);
              }
              if (error instanceof TypeError) {
                     const hint =
                            target === window.location.origin
                                   ? "Check that the server is running."
                                   : `If the server is running, allow ${window.location.origin} in its WEB_ORIGINS setting.`;
                     throw new Error(`Could not reach ${target}. ${hint}`);
              }
              throw error;
       } finally {
              window.clearTimeout(timer);
       }
};

/** Probe a user-entered server URL (empty means the current origin). */
export async function testServer(value: string): Promise<ServerProbe> {
       const base = normalizeApiBase(value);
       if (base === null) throw new Error("Enter a valid http(s) server URL");
       return probe(base, TEST_TIMEOUT_MS);
}

const localHost = (hostname: string) =>
       hostname === "localhost" ||
       hostname === "127.0.0.1" ||
       hostname === "[::1]" ||
       hostname === "::1" ||
       hostname.endsWith(".local");

/**
 * Probe common local Mivo ports. Prefer the current origin when the app itself
 * is served locally, and prefer localhost when the app is hosted remotely.
 */
export async function detectLocalServers(): Promise<ServerProbe[]> {
       const candidates = new Set<string>();
       const add = (value: string) => {
              const normalised = normalizeApiBase(value);
              if (normalised !== null) candidates.add(normalised);
       };

       const hostedLocally = localHost(window.location.hostname);
       if (hostedLocally) add("");

       for (const host of ["localhost", "127.0.0.1"]) {
              for (const port of [8787, 47820]) {
                     add(`http://${host}:${port}`);
              }
       }

       if (window.location.protocol === "https:") {
              for (const host of ["localhost", "127.0.0.1"]) {
                     for (const port of [8787, 47820]) {
                            add(`https://${host}:${port}`);
                     }
              }
       }

       if (!hostedLocally && window.location.hostname) {
              for (const port of [8787, 47820]) {
                     add(`http://${window.location.hostname}:${port}`);
              }
              add("");
       }

       const ordered = [...candidates];
       const results = await Promise.allSettled(
              ordered.map((base) => probe(base, DETECT_TIMEOUT_MS)),
       );
       return results
              .map((result) => (result.status === "fulfilled" ? result.value : null))
              .filter((result): result is ServerProbe => result !== null);
}
