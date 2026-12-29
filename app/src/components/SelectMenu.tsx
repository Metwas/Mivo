import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Icon, type IconName } from "./Icon";

export interface SelectMenuOption {
  value: string;
  label: string;
}

interface SelectMenuProps {
  value: string;
  options: SelectMenuOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  icon?: IconName;
  class?: string;
  triggerClass?: string;
  menuClass?: string;
}

let nextMenuId = 0;

export function SelectMenu(props: SelectMenuProps) {
  const menuId = `select-menu-${++nextMenuId}`;
  const [open, setOpen] = createSignal(false);
  const [activeIndex, setActiveIndex] = createSignal(0);
  let root: HTMLDivElement | undefined;
  let trigger: HTMLButtonElement | undefined;
  let menu: HTMLDivElement | undefined;

  const selectedIndex = createMemo(() => {
    for (let index = 0; index < props.options.length; index += 1) {
      if (props.options[index].value === props.value) return index;
    }
    return 0;
  });

  const selectedLabel = createMemo(() => {
    const index = selectedIndex();
    return props.options[index]?.label ?? "";
  });

  const focusOption = (index: number) => {
    const options = menu?.querySelectorAll<HTMLButtonElement>(".select-option");
    const option = options?.[index];
    if (!option) return;
    setActiveIndex(index);
    option.focus();
    option.scrollIntoView({ block: "nearest" });
  };

  const openMenu = (index = selectedIndex()) => {
    if (props.options.length === 0) return;
    setOpen(true);
    setActiveIndex(index);
    requestAnimationFrame(() => focusOption(index));
  };

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger?.focus();
  };

  const choose = (index: number) => {
    const option = props.options[index];
    if (!option) return;
    props.onChange(option.value);
    closeMenu(true);
  };

  const onTriggerKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open()) {
      event.preventDefault();
      closeMenu();
    } else if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMenu();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(props.options.length - 1);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusOption((activeIndex() + 1) % props.options.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusOption((activeIndex() - 1 + props.options.length) % props.options.length);
        break;
      case "Home":
        event.preventDefault();
        focusOption(0);
        break;
      case "End":
        event.preventDefault();
        focusOption(props.options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(activeIndex());
        break;
      case "Escape":
        event.preventDefault();
        closeMenu(true);
        break;
      case "Tab":
        closeMenu();
        break;
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!open()) return;
    if (root && event.target instanceof Node && root.contains(event.target)) return;
    closeMenu();
  };

  onMount(() => document.addEventListener("pointerdown", onPointerDown));
  onCleanup(() => document.removeEventListener("pointerdown", onPointerDown));

  return (
    <div ref={root} class={`select-menu-root ${props.class ?? ""}`}>
      <button
        ref={trigger}
        type="button"
        class={`select-shell select-trigger ${props.icon ? "has-icon" : ""} ${props.triggerClass ?? ""}`}
        onClick={() => (open() ? closeMenu() : openMenu())}
        onKeyDown={onTriggerKeyDown}
        aria-label={props.ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open()}
        aria-controls={menuId}
      >
        <Show when={props.icon}>
          {(icon) => <Icon name={icon()} size={14} class="select-icon" />}
        </Show>
        <span class="select-value">{selectedLabel()}</span>
        <Icon name="chevronDown" size={13} class={`select-caret ${open() ? "open" : ""}`} />
      </button>

      <Show when={open()}>
        <div
          ref={menu}
          id={menuId}
          class={`select-menu ${props.menuClass ?? ""}`}
          role="listbox"
          aria-label={props.ariaLabel}
          onKeyDown={onMenuKeyDown}
        >
          <For each={props.options}>
            {(option, index) => (
              <button
                type="button"
                class="select-option"
                classList={{
                  active: option.value === props.value,
                  focused: index() === activeIndex(),
                }}
                role="option"
                aria-selected={option.value === props.value}
                tabindex={-1}
                data-index={index()}
                onPointerEnter={() => setActiveIndex(index())}
                onClick={() => choose(index())}
              >
                <span>{option.label}</span>
                <Show when={option.value === props.value}>
                  <Icon name="check" size={12} />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
