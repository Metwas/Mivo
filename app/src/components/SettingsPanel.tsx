import { createMemo, createSignal, For, type JSX, Match, onCleanup, onMount, Show, Switch } from "solid-js";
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
import { updateStatus } from "../lib/update";
import { Icon, type IconName } from "./Icon";
import { ServerEndpointSettings } from "./ServerEndpointSettings";
import { UpdateSettings } from "./UpdateSettings";

type Category = "appearance" | "bigscreen" | "desktop" | "updates" | "server" | "library";

interface CategoryEntry {
  id: Category;
  label: string;
  icon: IconName;
  /** Extra words the search matches, so a setting is found by its own name. */
  keywords: string;
  /** Hides the category where it does not apply, such as desktop settings in a browser. */
  available?: () => boolean;
}

/** The category list; each inner array is a group set apart by a gap. */
const CATEGORIES: CategoryEntry[][] = [
  [
    { id: "appearance", label: "Appearance", icon: "palette", keywords: "theme accent color colour dark light" },
    { id: "bigscreen", label: "Big screen", icon: "tv", keywords: "start launch console gamepad fullscreen" },
    { id: "desktop", label: "Desktop", icon: "folder", keywords: "file picker dialog", available: isDesktopWindow },
  ],
  [
    { id: "server", label: "Media server", icon: "drive", keywords: "url backend connection detect host network" },
    { id: "library", label: "Library", icon: "stack", keywords: "storage media tracks collections statistics" },
  ],
  [
    {
      id: "updates",
      label: "Updates",
      icon: "refresh",
      keywords: "version upgrade release check new",
      available: () => Boolean(updateStatus()?.supported),
    },
  ],
];

/** The category shown last, kept while the app is open. */
const [category, setCategory] = createSignal<Category>("appearance");

function Group(props: { title: string; hint?: string; children: JSX.Element }) {
  return (
    <section class="settings-group">
      <h3>{props.title}</h3>
      <Show when={props.hint}>
        <p class="settings-group-hint">{props.hint}</p>
      </Show>
      {props.children}
    </section>
  );
}

interface SettingsPanelProps {
  onClose: () => void;
}

export function SettingsPanel(props: SettingsPanelProps) {
  const [colorOpen, setColorOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  let content: HTMLDivElement | undefined;
  let nav: HTMLElement | undefined;

  const groups = createMemo(() => {
    const words = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return CATEGORIES.map((group) =>
      group.filter((entry) => {
        if (entry.available && !entry.available()) return false;
        const text = `${entry.label} ${entry.keywords}`.toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    ).filter((group) => group.length > 0);
  }, undefined, {
    // Update progress is polled several times a second while downloading. Only a change in which
    // categories show should rebuild the list; rebuilding it drops keyboard and gamepad focus.
    equals: (before, after) =>
      before.length === after.length &&
      before.every((group, index) => group.map((entry) => entry.id).join() === after[index].map((entry) => entry.id).join()),
  });
  const title = () => CATEGORIES.flat().find((entry) => entry.id === category())?.label;

  const open = (id: Category) => {
    setCategory(id);
    setColorOpen(false);
    content?.scrollTo({ top: 0 });
  };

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
    nav?.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div class="settings-page" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <aside class="settings-side">
        <header class="settings-side-head">
          <button type="button" class="icon-btn" onClick={props.onClose} aria-label="Close settings" title="Close (Esc)">
            <Icon name="chevronLeft" size={18} />
          </button>
          <h1 id="settings-title">Settings</h1>
        </header>
        <label class="settings-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            placeholder="Search settings"
            aria-label="Search settings"
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              const first = groups()[0]?.[0];
              if (event.key === "Enter" && first) open(first.id);
            }}
          />
        </label>
        <nav class="settings-nav" aria-label="Settings categories" ref={nav}>
          <For each={groups()} fallback={<p class="settings-nav-empty">No settings found</p>}>
            {(group) => (
              <div class="settings-nav-group">
                <For each={group}>
                  {(entry) => (
                    <button
                      type="button"
                      class="settings-nav-item"
                      classList={{ active: category() === entry.id }}
                      aria-current={category() === entry.id ? "page" : undefined}
                      onClick={() => open(entry.id)}
                    >
                      <Icon name={entry.icon} size={17} />
                      {entry.label}
                    </button>
                  )}
                </For>
              </div>
            )}
          </For>
        </nav>
        <footer class="settings-side-foot">Mivo {version}</footer>
      </aside>

      <div class="settings-content" ref={content}>
        <div class="settings-column">
          <h2>{title()}</h2>
          <Switch>
            <Match when={category() === "appearance"}>
              <Group title="Theme" hint="Choose how Mivo looks on this device.">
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
              </Group>
              <Group title="Accent">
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
              </Group>
            </Match>

            <Match when={category() === "bigscreen"}>
              <Group title="Startup" hint="A full-screen, TV-friendly mode for the couch, with gamepad support.">
                <div class="settings-card">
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
                </div>
              </Group>
            </Match>

            <Match when={category() === "desktop"}>
              <Group title="Files">
                <div class="settings-card">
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
                </div>
              </Group>
            </Match>

            <Match when={category() === "updates"}>
              <Group title="Version" hint="Mivo asks before it downloads anything.">
                <div class="settings-card">
                  <UpdateSettings />
                </div>
              </Group>
            </Match>

            <Match when={category() === "server"}>
              <Group title="Connection" hint="Choose the local or hosted Mivo backend this app connects to.">
                <div class="settings-card">
                  <ServerEndpointSettings />
                </div>
              </Group>
            </Match>

            <Match when={category() === "library"}>
              <Group title="Overview" hint="Your content lives in this Mivo workspace.">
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
              </Group>
            </Match>
          </Switch>
        </div>
      </div>
    </div>
  );
}
