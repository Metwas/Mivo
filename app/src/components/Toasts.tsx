import { For } from "solid-js";
import { dismissToast, toasts } from "../lib/toast";
import { Icon } from "./Icon";

export function Toasts() {
  return (
    <div class="toasts" aria-live="polite" aria-atomic="false">
      <For each={toasts()}>
        {(toast) => (
          <div class="toast" classList={{ "toast-accent": toast.tone === "accent", "toast-danger": toast.tone === "danger" }}>
            <span class="toast-mark">
              <Icon name={toast.tone === "danger" ? "info" : "check"} size={12} strokeWidth={2.2} />
            </span>
            <span class="toast-text">{toast.message}</span>
            <button type="button" class="toast-close" onClick={() => dismissToast(toast.id)} aria-label="Dismiss">
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
      </For>
    </div>
  );
}
