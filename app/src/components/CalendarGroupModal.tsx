import { For, Show, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import * as C from "../lib/calendar";
import { ColorPicker } from "./ColorPicker";
import { Icon } from "./Icon";

const PRESETS = [
  "#3b82f6",
  "#06b6d4",
  "#10b981",
  "#84cc16",
  "#f59e0b",
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#a855f7",
  "#64748b",
];

function GroupForm(props: { init: Partial<C.CalGroup> }) {
  const isNew = !props.init.id;
  const [group, setGroup] = createStore({
    name: props.init.name ?? "",
    color: props.init.color ?? PRESETS[C.groups.length % PRESETS.length],
  });
  const [confirm, setConfirm] = createSignal(false);
  const [colorOpen, setColorOpen] = createSignal(false);
  const others = () => C.groups.filter((item) => item.id !== props.init.id);
  const [destination, setDestination] = createSignal(others()[0]?.id ?? "");
  const count = () => C.events.filter((event) => event.group === props.init.id).length;
  const customColor = () => !PRESETS.includes(group.color.toLowerCase());
  const close = () => C.setEditingGroup(null);

  const pick = (color: string) => {
    setGroup("color", color);
    setColorOpen(false);
  };

  const save = (event: Event) => {
    event.preventDefault();
    if (!group.name.trim()) return;
    C.saveGroup({
      id: props.init.id ?? "",
      name: group.name.trim(),
      color: group.color,
      on: props.init.on ?? true,
    });
    close();
  };

  const deleteWarning = () => {
    if (!count()) {
      return others().length
        ? "No events use this group."
        : "This group will be removed. Events without a group stay visible in the calendar.";
    }
    if (others().length) {
      return `${count()} event${count() === 1 ? "" : "s"} will move to:`;
    }
    return `${count()} event${count() === 1 ? "" : "s"} will become ungrouped.`;
  };

  return (
    <div class="cal-scrim" onPointerDown={(event) => event.target === event.currentTarget && close()}>
      <form
        class="cal-modal"
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? "New group" : "Edit group"}
      >
        <div class="cal-modal-head">
          <div>
            <p class="cal-eyebrow">{isNew ? "New group" : "Edit group"}</p>
            <h2>{isNew ? "Create a group" : "Group settings"}</h2>
          </div>
          <button type="button" class="icon-btn" onClick={close} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <input
          class="cal-title-input"
          placeholder="Group name"
          value={group.name}
          autofocus
          onInput={(event) => setGroup("name", event.currentTarget.value)}
        />

        <div class="accent-field">
          <div class="accent-field-head">
            <span class="accent-field-label">Group color</span>
            <span class="accent-field-value">{group.color.toUpperCase()}</span>
          </div>
          <div class="accent-options" role="radiogroup" aria-label="Group color">
            <For each={PRESETS}>
              {(color) => (
                <button
                  type="button"
                  class="accent-swatch"
                  classList={{ active: group.color.toLowerCase() === color }}
                  style={{ "--swatch": color }}
                  onClick={() => pick(color)}
                  aria-label={color}
                  aria-pressed={group.color.toLowerCase() === color}
                  title={color}
                >
                  <Show when={group.color.toLowerCase() === color}>
                    <Icon name="check" size={11} strokeWidth={2.8} />
                  </Show>
                </button>
              )}
            </For>
            <button
              type="button"
              class="accent-custom"
              classList={{ active: customColor() || colorOpen() }}
              style={{ "--swatch": group.color }}
              title="Custom group color"
              onClick={() => setColorOpen((open) => !open)}
              aria-label="Custom group color"
              aria-expanded={colorOpen()}
            >
              <span class="accent-custom-ring" aria-hidden="true">
                <Icon name="palette" size={12} />
              </span>
            </button>
          </div>
          <Show when={colorOpen()}>
            <ColorPicker
              value={group.color}
              onChange={(value) => setGroup("color", value)}
              onClose={() => setColorOpen(false)}
              title="Custom group color"
              id="cal-group-color-picker"
            />
          </Show>
        </div>

        <Show when={confirm()}>
          <div class="cal-warn">
            <span>{deleteWarning()}</span>
            <Show when={count() && others().length}>
              <select value={destination()} onChange={(event) => setDestination(event.currentTarget.value)}>
                <For each={others()}>{(item) => <option value={item.id}>{item.name}</option>}</For>
              </select>
            </Show>
            <div class="cal-modal-actions">
              <span class="grow" />
              <button type="button" class="btn" onClick={() => setConfirm(false)}>
                Keep group
              </button>
              <button
                type="button"
                class="btn btn-danger"
                onClick={() => {
                  C.removeGroup(props.init.id!, others().length > 0 ? destination() : "");
                  close();
                }}
              >
                Delete group
              </button>
            </div>
          </div>
        </Show>

        <div class="cal-modal-actions">
          <Show when={!isNew && !confirm()}>
            <button type="button" class="btn btn-danger" onClick={() => setConfirm(true)}>
              Delete
            </button>
          </Show>
          <span class="grow" />
          <button type="button" class="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" class="btn btn-accent">
            Save group
          </button>
        </div>
      </form>
    </div>
  );
}

export function CalendarGroupModal() {
  return (
    <Show when={C.editingGroup()} keyed>
      {(init) => <GroupForm init={init} />}
    </Show>
  );
}
