import { createSignal, Show } from "solid-js";
import {
  clearStoredToken,
  getApiBaseNow,
  getDefaultApiBase,
  normalizeApiBase,
  saveApiBase,
} from "../lib/api";
import { detectLocalServers, testServer } from "../lib/serverDiscovery";
import { Icon } from "./Icon";

export function ServerEndpointSettings() {
  const [serverUrl, setServerUrl] = createSignal(getApiBaseNow());
  const [serverStatus, setServerStatus] = createSignal<string>("");
  const [serverTone, setServerTone] = createSignal<"default" | "accent" | "danger">("default");
  const [serverBusy, setServerBusy] = createSignal<"test" | "detect" | "apply" | null>(null);

  const activeServer = () => getApiBaseNow() || window.location.origin;
  const buildDefault = getDefaultApiBase();

  const setServerMessage = (message: string, tone: "default" | "accent" | "danger" = "default") => {
    setServerStatus(message);
    setServerTone(tone);
  };

  const probeMessage = (probe: Awaited<ReturnType<typeof testServer>>) =>
    `Connected to Mivo${probe.health.version ? ` ${probe.health.version}` : ""} at ${probe.url} · ${probe.latency} ms`;

  const testConnection = async () => {
    if (serverBusy()) return;
    setServerBusy("test");
    setServerMessage("Testing server…");
    try {
      const probe = await testServer(serverUrl());
      setServerMessage(probeMessage(probe), "accent");
    } catch (error) {
      setServerMessage(
        error instanceof Error ? error.message : "Could not reach this server",
        "danger",
      );
    } finally {
      setServerBusy(null);
    }
  };

  const detectServer = async () => {
    if (serverBusy()) return;
    setServerBusy("detect");
    setServerMessage("Scanning local Mivo servers…");
    try {
      const found = await detectLocalServers();
      if (found.length === 0) {
        throw new Error(
          window.location.protocol === "https:"
            ? "No local Mivo server found. An HTTPS app may not be able to reach an HTTP localhost server."
            : "No local Mivo server found. Check that it is running and allows this origin.",
        );
      }
      const best = found[0];
      setServerUrl(best.base || window.location.origin);
      setServerMessage(`Found Mivo at ${best.url} · ${best.latency} ms`, "accent");
    } catch (error) {
      setServerMessage(
        error instanceof Error ? error.message : "Could not detect a local server",
        "danger",
      );
    } finally {
      setServerBusy(null);
    }
  };

  const useSameOrigin = () => {
    setServerUrl("");
    setServerMessage(`Using this origin: ${window.location.origin}`);
  };

  const useBuildDefault = () => {
    setServerUrl(buildDefault);
    setServerMessage(buildDefault ? `Build default: ${buildDefault}` : "Build default is same-origin");
  };

  const applyServer = async () => {
    if (serverBusy()) return;
    const normalised = normalizeApiBase(serverUrl());
    if (normalised === null) {
      setServerMessage("Enter a valid http(s) server URL", "danger");
      return;
    }
    setServerBusy("apply");
    setServerMessage("Testing before switching…");
    try {
      const probe = await testServer(serverUrl());
      if (probe.base === getApiBaseNow()) {
        setServerMessage(`Already using ${probe.url}`, "accent");
        return;
      }
      if (saveApiBase(normalised) === null) {
        throw new Error("Could not save this server");
      }
      clearStoredToken();
      setServerMessage("Server saved. Reloading…", "accent");
      window.setTimeout(() => window.location.reload(), 250);
    } catch (error) {
      setServerMessage(
        error instanceof Error ? error.message : "Could not switch servers",
        "danger",
      );
    } finally {
      setServerBusy(null);
    }
  };

  return (
    <div class="server-config">
      <label class="field">
        <span class="field-label">Server URL</span>
        <div class="server-input-row">
          <input
            type="url"
            class="text-input"
            value={serverUrl()}
            onInput={(event) => {
              setServerUrl(event.currentTarget.value);
              setServerMessage("");
            }}
            placeholder={`Same origin: ${window.location.origin}`}
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            disabled={serverBusy() !== null}
          />
          <button
            type="button"
            class="btn server-detect-btn"
            onClick={() => void detectServer()}
            disabled={serverBusy() !== null}
            title="Find a Mivo server running on this machine"
          >
            <Show when={serverBusy() === "detect"} fallback={<Icon name="refresh" size={14} />}>
              <span class="spinner" aria-hidden="true" />
            </Show>
            Auto-detect
          </button>
        </div>
      </label>

      <div class="server-active">
        <span class="status-dot" aria-hidden="true" />
        <span>
          Active: <strong>{activeServer()}</strong>
        </span>
      </div>

      <div class="server-actions">
        <button type="button" class="text-btn" onClick={useSameOrigin} disabled={serverBusy() !== null}>
          Use this origin
        </button>
        <Show when={buildDefault}>
          <button type="button" class="text-btn" onClick={useBuildDefault} disabled={serverBusy() !== null}>
            Build default
          </button>
        </Show>
        <span class="grow" />
        <button
          type="button"
          class="btn"
          onClick={() => void testConnection()}
          disabled={serverBusy() !== null}
        >
          <Show when={serverBusy() === "test"} fallback={<Icon name="refresh" size={14} />}>
            <span class="spinner" aria-hidden="true" />
          </Show>
          Test
        </button>
        <button
          type="button"
          class="btn btn-accent"
          onClick={() => void applyServer()}
          disabled={serverBusy() !== null}
        >
          <Show when={serverBusy() === "apply"} fallback={<Icon name="check" size={14} />}>
            <span class="spinner" aria-hidden="true" />
          </Show>
          Apply
        </button>
      </div>

      <Show when={serverStatus()}>
        <p
          class="server-status"
          classList={{ ok: serverTone() === "accent", error: serverTone() === "danger" }}
          role="status"
        >
          {serverStatus()}
        </p>
      </Show>

      {/* One span: .field-note is a flex row, which would split text and <code> into columns. */}
      <p class="field-note">
        <span>
          Leave empty to use the origin that served this app. Examples:{" "}
          <code>http://localhost:8787</code> or <code>https://mivo.example.com</code>. Switching
          servers signs you out and requires the new server to allow this app's origin in{" "}
          <code>WEB_ORIGINS</code>.
        </span>
      </p>
    </div>
  );
}
