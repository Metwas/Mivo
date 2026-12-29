import type { JSX } from "solid-js";
import { Show } from "solid-js";
import type { ViewMode } from "../lib/types";
import { Icon } from "./Icon";
import { SelectMenu } from "./SelectMenu";

export interface SortOption {
  value: string;
  label: string;
}

interface ContentToolbarProps {
  heading: JSX.Element;
  trailing?: JSX.Element;
  sortLabel?: string;
  sortValue?: string;
  sortOptions?: SortOption[];
  onSort?: (value: string) => void;
  view?: ViewMode;
  onView?: (view: ViewMode) => void;
}

export function ContentToolbar(props: ContentToolbarProps) {
  return (
    <header class="content-toolbar">
      <div class="content-toolbar-main">{props.heading}</div>

      <div class="content-toolbar-end">
        <Show when={props.trailing}>{props.trailing}</Show>

        <Show when={(props.sortOptions && props.onSort) || (props.view && props.onView)}>
          <div class="content-toolbar-actions">
            <Show when={props.sortOptions && props.onSort}>
              <SelectMenu
                value={props.sortValue ?? ""}
                options={props.sortOptions ?? []}
                onChange={(value) => props.onSort?.(value)}
                ariaLabel={`Sort ${props.sortLabel ?? "items"}`}
                icon="sort"
              />
            </Show>

            <Show when={props.view && props.onView}>
              <div class="view-toggle" role="group" aria-label="View layout">
                <button
                  type="button"
                  class="view-option"
                  classList={{ active: props.view === "grid" }}
                  onClick={() => props.onView?.("grid")}
                  aria-label="Grid view"
                  aria-pressed={props.view === "grid"}
                  title="Grid view"
                >
                  <Icon name="grid" size={15} />
                </button>
                <button
                  type="button"
                  class="view-option"
                  classList={{ active: props.view === "list" }}
                  onClick={() => props.onView?.("list")}
                  aria-label="List view"
                  aria-pressed={props.view === "list"}
                  title="List view"
                >
                  <Icon name="list" size={15} />
                </button>
              </div>
            </Show>
          </div>
        </Show>
      </div>
    </header>
  );
}
