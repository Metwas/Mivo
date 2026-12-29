import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { renameItem } from "../lib/library";
import type { MediaItem } from "../lib/types";
import { Icon } from "./Icon";

interface RenameMediaDialogProps {
  item: MediaItem;
  onClose: () => void;
}

export function RenameMediaDialog(props: RenameMediaDialogProps) {
  const [name, setName] = createSignal(props.item.name);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let input: HTMLInputElement | undefined;

  const close = () => {
    if (!busy()) props.onClose();
  };

  const save = async (event: Event) => {
    event.preventDefault();
    const next = name().trim();
    if (!next) {
      setError("Enter a name for this item");
      return;
    }
    if (next === props.item.name) {
      props.onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await renameItem(props.item.id, next);
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename this item");
    } finally {
      setBusy(false);
    }
  };

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    requestAnimationFrame(() => {
      input?.focus();
      input?.select();
    });
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div
      class="modal-backdrop rename-media-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <form class="modal-card rename-media-card" onSubmit={save} role="dialog" aria-modal="true" aria-label="Rename media">
        <header class="modal-head">
          <div class="modal-heading">
            <span class="modal-mark">
              <Icon name="text" size={17} />
            </span>
            <div>
              <p class="eyebrow">Rename</p>
              <h2 class="modal-title">{props.item.kind === "video" ? "Rename video" : "Rename photo"}</h2>
            </div>
          </div>
          <button type="button" class="icon-btn" onClick={close} aria-label="Close" disabled={busy()}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <div class="modal-body">
          <label class="field">
            <span class="field-label">Name</span>
            <input
              ref={input}
              class="text-input"
              value={name()}
              maxlength="160"
              onInput={(event) => setName(event.currentTarget.value)}
              aria-label="Media name"
              disabled={busy()}
            />
          </label>
          <Show when={error()}>
            <p class="form-error">{error()}</p>
          </Show>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn" onClick={close} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-accent" disabled={busy()}>
            <Show when={busy()} fallback={<Icon name="check" size={14} />}>
              <span class="spinner" aria-hidden="true" />
            </Show>
            Save name
          </button>
        </div>
      </form>
    </div>
  );
}
