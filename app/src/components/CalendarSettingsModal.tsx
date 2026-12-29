import { For, Show, createSignal } from "solid-js";
import * as C from "../lib/calendar";
import { Icon } from "./Icon";
import { SelectMenu } from "./SelectMenu";

const DAY_START_OPTIONS = Array.from({ length: 13 }, (_, hour) => ({
  value: String(hour),
  label: `${String(hour).padStart(2, "0")}:00`,
}));

function SettingsPanel() {
  const [confirm, setConfirm] = createSignal(false);
  const close = () => C.setSettingsOpen(false);

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ events: C.events, groups: C.groups }, null, 2)], {
      type: "application/json",
    });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "mivo-calendar.json";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };

  return (
    <div class="cal-scrim" onPointerDown={(event) => event.target === event.currentTarget && close()}>
      <div class="cal-modal cal-settings" role="dialog" aria-modal="true" aria-label="Calendar settings">
        <div class="cal-modal-head">
          <div>
            <p class="cal-eyebrow">Calendar</p>
            <h2>Settings</h2>
          </div>
          <button type="button" class="icon-btn" onClick={close} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div class="cal-settings-row">
          <span>Week starts on</span>
          <div class="view-toggle cal-view-toggle" role="group" aria-label="Week starts on">
            <For each={[{ value: 1, label: "Monday" }, { value: 0, label: "Sunday" }] as const}>
              {(option) => (
                <button
                  type="button"
                  class="view-option"
                  classList={{ active: C.weekStart() === option.value }}
                  aria-pressed={C.weekStart() === option.value}
                  onClick={() => C.setWeekStart(option.value)}
                >
                  {option.label}
                </button>
              )}
            </For>
          </div>
        </div>

        <div class="cal-settings-row">
          <span>Week and day views scroll to</span>
          <SelectMenu
            value={String(C.dayStart())}
            options={DAY_START_OPTIONS}
            onChange={(value) => C.setDayStart(Number(value))}
            ariaLabel="Week and day views scroll to"
            triggerClass="cal-day-start-trigger"
            menuClass="cal-day-start-options"
          />
        </div>

        <p class="cal-note">
          {C.events.length} events in {C.groups.length} groups, saved to your account.
        </p>

        <div class="cal-settings-row">
          <span>Export events and groups as JSON</span>
          <button type="button" class="btn" onClick={exportData}>
            Export
          </button>
        </div>

        <div class="cal-settings-row">
          <span>Clear calendar data</span>
          <Show
            when={confirm()}
            fallback={
              <button type="button" class="btn btn-danger" onClick={() => setConfirm(true)}>
                Clear…
              </button>
            }
          >
            <span class="cal-confirm">
              <button type="button" class="btn" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                class="btn btn-danger"
                onClick={() => {
                  C.resetData();
                  setConfirm(false);
                }}
              >
                Clear everything
              </button>
            </span>
          </Show>
        </div>

        <div class="cal-modal-actions">
          <span class="grow" />
          <button type="button" class="btn btn-accent" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export function CalendarSettingsModal() {
  return (
    <Show when={C.settingsOpen()}>
      <SettingsPanel />
    </Show>
  );
}
