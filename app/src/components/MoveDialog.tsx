import { For, onCleanup, onMount, Show } from "solid-js";
import { isCollectionLocked, type Collection } from "../lib/collections";
import { plural } from "../lib/format";
import { items } from "../lib/library";
import { Icon } from "./Icon";

interface MoveDialogProps {
  count: number;
  collections: Collection[];
  currentCollectionId?: string;
  onClose: () => void;
  onMove: (collectionId: string) => void;
}

export function MoveDialog(props: MoveDialogProps) {
  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const countFor = (collectionId: string) =>
    items().filter((item) => item.collectionId === collectionId).length;

  return (
    <div
      class="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section
        class="modal-card move-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-title"
      >
        <header class="modal-head">
          <div class="modal-heading">
            <span class="modal-mark">
              <Icon name="folder" size={17} />
            </span>
            <div>
              <p class="eyebrow">Organize</p>
              <h2 id="move-title" class="modal-title">
                Add to collection
              </h2>
            </div>
          </div>
          <button type="button" class="icon-btn" onClick={props.onClose} aria-label="Close">
            <Icon name="close" size={17} />
          </button>
        </header>

        <p class="modal-copy">
          Move {plural(props.count, "selected item")} into a collection.
        </p>

        <div class="move-list">
          <For each={props.collections}>
            {(collection) => {
              const locked = () => isCollectionLocked(collection);
              const current = () => collection.id === props.currentCollectionId;
              return (
                <button
                  type="button"
                  class="move-option"
                  classList={{ current: current() }}
                  disabled={locked() || current()}
                  onClick={() => props.onMove(collection.id)}
                  title={
                    locked()
                      ? "Unlock this collection first"
                      : current()
                        ? "Items are already in this collection"
                        : `Move to ${collection.name}`
                  }
                >
                  <span
                    class="move-color"
                    style={{ background: collection.color }}
                    aria-hidden="true"
                  />
                  <span class="move-name">{collection.name}</span>
                  <span class="move-count">
                    {locked() ? "Locked" : plural(countFor(collection.id), "item")}
                  </span>
                  <Show when={locked()}>
                    <span class="move-lock" title="Locked collection">
                      <Icon name="lock" size={12} />
                    </span>
                  </Show>
                  <Show when={current()}>
                    <span class="move-tag">Current</span>
                  </Show>
                  <Show when={!locked() && !current()}>
                    <span class="move-arrow">
                      <Icon name="chevronRight" size={14} />
                    </span>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn" onClick={props.onClose}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}
