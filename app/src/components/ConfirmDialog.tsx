import { onCleanup, onMount } from "solid-js";
import { Icon } from "./Icon";

interface ConfirmDialogProps {
  title: string;
  text: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  let cancelRef: HTMLButtonElement | undefined;

  onMount(() => {
    cancelRef?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div
      class="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onCancel();
      }}
    >
      <div class="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <div class="confirm-icon">
          <Icon name="trash" size={20} />
        </div>
        <h2 id="confirm-title" class="confirm-title">
          {props.title}
        </h2>
        <p class="confirm-text">{props.text}</p>
        <div class="confirm-actions">
          <button type="button" class="btn" onClick={props.onCancel} ref={(element) => (cancelRef = element)}>
            Keep
          </button>
          <button type="button" class="btn btn-danger" onClick={props.onConfirm}>
            {props.confirmLabel ?? "Remove"}
          </button>
        </div>
      </div>
    </div>
  );
}
