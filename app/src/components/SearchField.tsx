import { Show } from "solid-js";
import { Icon } from "./Icon";

interface SearchFieldProps {
  id: string;
  query: string;
  onQuery: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  class?: string;
}

export function SearchField(props: SearchFieldProps) {
  return (
    <div class={`search-field ${props.class ?? ""}`}>
      <Icon name="search" size={16} class="search-icon" />
      <input
        id={props.id}
        type="search"
        class="search-input"
        placeholder={props.placeholder}
        value={props.query}
        onInput={(event) => props.onQuery(event.currentTarget.value)}
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        aria-label={props.ariaLabel ?? "Search"}
      />
      <Show when={props.query.length > 0} fallback={<kbd class="search-kbd">/</kbd>}>
        <button
          type="button"
          class="search-clear"
          onClick={() => props.onQuery("")}
          aria-label="Clear search"
        >
          <Icon name="close" size={13} />
        </button>
      </Show>
    </div>
  );
}
