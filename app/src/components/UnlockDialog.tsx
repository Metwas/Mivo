import { createSignal, onCleanup, onMount } from "solid-js";
import type { Collection } from "../lib/collections";
import { Icon } from "./Icon";

interface UnlockDialogProps {
  collection: Collection;
  onClose: () => void;
  onUnlock: (passcode: string) => Promise<void>;
}

export function UnlockDialog(props: UnlockDialogProps) {
  let input: HTMLInputElement | undefined;
  const [passcode, setPasscode] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    setError("");

    if (passcode().length === 0) {
      setError("Enter the passcode to continue.");
      return;
    }

    setBusy(true);
    try {
      await props.onUnlock(passcode());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not unlock this collection.");
      input?.select();
    } finally {
      setBusy(false);
    }
  };

  onMount(() => {
    input?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy()) props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div
      class="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy()) props.onClose();
      }}
    >
      <form
        class="modal-card unlock-dialog"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-title"
      >
        <div class="unlock-mark" style={{ "--collection-color": props.collection.color }}>
          <Icon name="lock" size={24} />
        </div>

        <p class="eyebrow">Secure collection</p>
        <h2 id="unlock-title" class="modal-title">
          Unlock “{props.collection.name}”
        </h2>
        <p class="modal-copy">
          Enter the passcode to view this collection. It stays unlocked until you lock it or
          sign out.
        </p>

        <label class="field">
          <span class="field-label">Passcode</span>
          <input
            ref={(element) => (input = element)}
            type="password"
            class="text-input"
            value={passcode()}
            onInput={(event) => setPasscode(event.currentTarget.value)}
            placeholder="Enter passcode"
            autocomplete="current-password"
            maxLength={128}
          />
        </label>

        {error() && (
          <p class="form-error" role="alert">
            {error()}
          </p>
        )}

        <div class="modal-actions">
          <button type="button" class="btn" onClick={props.onClose} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-accent" disabled={busy()}>
            {busy() ? <span class="spinner" aria-hidden="true" /> : <Icon name="unlock" size={14} />}
            Unlock
          </button>
        </div>
      </form>
    </div>
  );
}
