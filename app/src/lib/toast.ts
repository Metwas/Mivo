import { createSignal } from "solid-js";

export interface Toast {
       id: number;
       message: string;
       tone: "default" | "accent" | "danger";
}

const [toasts, setToasts] = createSignal<Toast[]>([]);
let counter = 0;

export { toasts };

export function notify(message: string, tone: Toast["tone"] = "default", duration = 2800): void {
       const id = ++counter;
       setToasts((current) => [...current.slice(-2), { id, message, tone }]);
       window.setTimeout(() => dismissToast(id), duration);
}

export function dismissToast(id: number): void {
       setToasts((current) => current.filter((toast) => toast.id !== id));
}
