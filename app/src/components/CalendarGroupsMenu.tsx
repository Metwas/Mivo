import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import * as C from "../lib/calendar";
import { Icon } from "./Icon";

export function CalendarGroupsMenu() {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;

  const close = () => setOpen(false);

  onMount(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!open()) return;
      if (root && event.target instanceof Node && root.contains(event.target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !open()) return;
      event.stopPropagation();
      close();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  const toggleGroup = (id: string) => {
    C.setGroups((group) => group.id === id, "on", (visible) => !visible);
  };

  return (
    <div class="cal-groups-menu-root" ref={root}>
      <button
        type="button"
        class="icon-btn cal-groups-trigger"
        classList={{ active: open() }}
        aria-label="Groups"
        title="Groups"
        aria-haspopup="menu"
        aria-expanded={open()}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="tag" size={16} />
      </button>

      <Show when={open()}>
        <div class="cal-groups-menu" role="menu" aria-label="Calendar groups">
          <div class="cal-groups-menu-head">
            <span>Groups</span>
            <Show
              when={C.groups.some((group) => !group.on)}
              fallback={<span>{C.groups.length}</span>}
            >
              <button
                type="button"
                class="cal-groups-showall"
                onClick={() => C.setGroups((group) => !group.on, "on", true)}
              >
                Show all
              </button>
            </Show>
          </div>

          <Show
            when={C.groups.length > 0}
            fallback={
              <p class="cal-groups-empty">
                No groups yet. Add one to color-code events and filter the calendar.
              </p>
            }
          >
            <div class="cal-groups-list">
              <For each={C.groups}>
                {(group) => (
                  <div
                    class="cal-group-row"
                    classList={{ off: !group.on }}
                    style={{ "--c": group.color }}
                  >
                    <button
                      type="button"
                      class="cal-group-row-toggle"
                      aria-pressed={group.on}
                      title={group.on ? `Hide ${group.name}` : `Show ${group.name}`}
                      onClick={() => toggleGroup(group.id)}
                    >
                      <i />
                      <span>{group.name}</span>
                    </button>
                    <button
                      type="button"
                      class="cal-group-row-edit"
                      aria-label={`Edit ${group.name}`}
                      title={`Edit ${group.name}`}
                      onClick={() => {
                        close();
                        C.setEditingGroup({ ...group });
                      }}
                    >
                      <Icon name="pencil" size={12} />
                    </button>
                  </div>
                )}
              </For>
            </div>
          </Show>

          <button
            type="button"
            class="cal-groups-menu-add"
            onClick={() => {
              close();
              C.setEditingGroup({});
            }}
          >
            <Icon name="plus" size={13} />
            New group
          </button>
        </div>
      </Show>
    </div>
  );
}
