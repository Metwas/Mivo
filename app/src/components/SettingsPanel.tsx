import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { launchInBigScreen, setLaunchInBigScreen } from "../lib/bigscreen";
import { version } from "../../../package.json";
import { collections } from "../lib/collections";
import { isDesktopWindow } from "../lib/desktopWindow";
import { setThemedDialog, themedDialog } from "../lib/fileDialog";
import { formatBytes, plural } from "../lib/format";
import { items } from "../lib/library";
import { musicTracks } from "../lib/music";
import {
  accent,
  accentColor,
  ACCENT_OPTIONS,
  setAccent,
  setTheme,
  theme,
  THEME_OPTIONS,
} from "../lib/theme";
import { ColorPicker } from "./ColorPicker";
import { Icon } from "./Icon";
import { ServerEndpointSettings } from "./ServerEndpointSettings";
import { UpdateSettings } from "./UpdateSettings";

interface SettingsPanelProps {
  onClose: () => void;
}

export function SettingsPanel(props: SettingsPanelProps) {
  const [colorOpen, setColorOpen] = createSignal(false);
  const customAccent = () =>
    accent() !== null && !ACCENT_OPTIONS.some((option) => option.value === accent());

  const totals = createMemo(() => {
    const list = items();
    return {
      items: list.length,
      tracks: musicTracks().length,
      collections: collections().length,
      bytes: list.reduce((sum, item) => sum + item.bytes, 0),
      secure: collections().filter((collection) => collection.secure).length,
    };
  });

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div
      class="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section
        class="modal-card settings-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <header class="modal-head">
          <div class="modal-heading">
            <span class="modal-mark">
              <Icon name="settings" size={17} />
            </span>
            <div>
              <p class="eyebrow">Preferences</p>
              <h2 id="settings-title" class="modal-title">
                Settings
              </h2>
            </div>
          </div>
          <button type="button" class="icon-btn" onClick={props.onClose} aria-label="Close settings">
            <Icon name="close" size={17} />
          </button>
        </header>

        <div class="modal-body">
          <section class="settings-section">
            <div class="settings-section-head">
              <h3>Appearance</h3>
              <p>Choose how Mivo looks on this device.</p>
            </div>
            <div class="theme-cards" role="group" aria-label="Theme">
              <For each={THEME_OPTIONS}>
                {(option) => (
                  <button
                    type="button"
                    class="theme-card"
                    classList={{ active: theme() === option.value }}
                    onClick={() => setTheme(option.value)}
                    aria-pressed={theme() === option.value}
                  >
                    <span class="theme-preview" data-preview={option.value} aria-hidden="true">
                      <span class="preview-rail" />
                      <span class="preview-accent" />
                      <span class="preview-copy">
                        <span class="preview-line preview-line-strong" />
                        <span class="preview-line" />
                        <span class="preview-line preview-line-short" />
                      </span>
                    </span>
                    <span class="theme-card-body">
                      <span class="theme-card-copy">
                        <span class="theme-card-name">{option.label}</span>
                        <span class="theme-card-hint">{option.hint}</span>
                      </span>
                      <span class="theme-check" aria-hidden="true">
                        <Icon name="check" size={11} strokeWidth={2.8} />
                      </span>
                    </span>
                  </button>
                )}
              </For>
            </div>

            <div class="accent-field">
              <div class="accent-field-head">
                <span class="accent-field-label">Accent color</span>
                <span class="accent-field-value">{accentColor().toUpperCase()}</span>
              </div>
              <div class="accent-options" role="radiogroup" aria-label="Accent color">
                <For each={ACCENT_OPTIONS}>
                  {(option) => (
                    <button
                      type="button"
                      class="accent-swatch"
                      classList={{ active: accentColor() === option.value }}
                      style={{ "--swatch": option.value }}
                      onClick={() => {
                        setAccent(option.value);
                        setColorOpen(false);
                      }}
                      aria-label={`${option.label} accent`}
                      aria-pressed={accentColor() === option.value}
                      title={option.label}
                    >
                      <Show when={accentColor() === option.value}>
                        <Icon name="check" size={11} strokeWidth={2.8} />
                      </Show>
                    </button>
                  )}
                </For>
                <button
                  type="button"
                  class="accent-custom"
                  classList={{ active: customAccent() || colorOpen() }}
                  style={{ "--swatch": accentColor() }}
                  title="Custom accent color"
                  onClick={() => setColorOpen((open) => !open)}
                  aria-label="Custom accent color"
                  aria-expanded={colorOpen()}
                  aria-controls={colorOpen() ? "accent-color-picker" : undefined}
                >
                  <span class="accent-custom-ring" aria-hidden="true">
                    <Icon name="palette" size={12} />
                  </span>
                </button>
              </div>
              <Show when={colorOpen()}>
                <ColorPicker
                  value={accentColor()}
                  onChange={(value) => setAccent(value)}
                  onClose={() => setColorOpen(false)}
                />
              </Show>
              <div class="accent-field-foot">
                <span>Buttons, highlights, titles, and the visualizer.</span>
                <button
                  type="button"
                  class="text-btn"
                  onClick={() => {
                    setAccent(null);
                    setColorOpen(false);
                  }}
                  disabled={accent() === null}
                >
                  Reset
                </button>
              </div>
            </div>
          </section>

          <section class="settings-section">
            <div class="settings-section-head">
              <h3>Media server</h3>
              <p>Choose the local or hosted Mivo backend this app connects to.</p>
            </div>

            <ServerEndpointSettings />
          </section>

          <section class="settings-section">
            <div class="settings-section-head">
              <h3>Big screen</h3>
              <p>A full-screen, TV-friendly mode for the couch, with gamepad support.</p>
            </div>
            <div class="secure-row">
              <span class="secure-icon" classList={{ active: launchInBigScreen() }}>
                <Icon name="tv" size={16} />
              </span>
              <div class="secure-copy">
                <span class="secure-title">Start in big screen</span>
                <span class="secure-hint">
                  Open Mivo straight into big screen, like a console. You can also launch it once with{" "}
                  <code>mivo-desktop --bigscreen</code>.
                </span>
              </div>
              <button
                type="button"
                class="switch"
                classList={{ active: launchInBigScreen() }}
                role="switch"
                aria-checked={launchInBigScreen()}
                onClick={() => setLaunchInBigScreen(!launchInBigScreen())}
                aria-label="Start in big screen"
              >
                <span class="switch-thumb" />
              </button>
            </div>
          </section>

          <Show when={isDesktopWindow()}>
            <section class="settings-section">
              <div class="settings-section-head">
                <h3>Desktop</h3>
                <p>How the desktop app works with files on this computer.</p>
              </div>
              <div class="secure-row">
                <span class="secure-icon" classList={{ active: themedDialog() }}>
                  <Icon name="folder" size={16} />
                </span>
                <div class="secure-copy">
                  <span class="secure-title">Themed file picker</span>
                  <span class="secure-hint">
                    Choose files with Mivo's own picker. Turn off to use your system's file dialog.
                  </span>
                </div>
                <button
                  type="button"
                  class="switch"
                  classList={{ active: themedDialog() }}
                  role="switch"
                  aria-checked={themedDialog()}
                  onClick={() => setThemedDialog(!themedDialog())}
                  aria-label="Use the themed file picker"
                >
                  <span class="switch-thumb" />
                </button>
              </div>
              <UpdateSettings />
            </section>
          </Show>

          <section class="settings-section">
            <div class="settings-section-head">
              <h3>Library</h3>
              <p>Your content lives in this Mivo workspace.</p>
            </div>
            <dl class="settings-stats">
              <div>
                <dt>Media</dt>
                <dd>{totals().items}</dd>
              </div>
              <div>
                <dt>Tracks</dt>
                <dd>{totals().tracks}</dd>
              </div>
              <div>
                <dt>Collections</dt>
                <dd>{totals().collections}</dd>
              </div>
              <div>
                <dt>Secure</dt>
                <dd>{totals().secure}</dd>
              </div>
              <div>
                <dt>Storage</dt>
                <dd>{formatBytes(totals().bytes)}</dd>
              </div>
            </dl>
            <p class="settings-note">
              <span class="status-dot" />
              {plural(totals().items, "media item")} · {plural(totals().tracks, "track")} in your
              workspace.
            </p>
          </section>
        </div>

        <footer class="settings-footer">
          <span>Mivo {version}</span>
          <span>Settings save automatically</span>
        </footer>
      </section>
    </div>
  );
}
