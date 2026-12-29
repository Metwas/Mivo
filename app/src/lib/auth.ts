import { createSignal } from "solid-js";
import { resetSeries } from "./series";
import {
       ApiError,
       apiFetch,
       apiJson,
       clearStoredToken,
       getStoredToken,
       setStoredToken,
} from "./api";
import { resetCollections } from "./collections";
import { resetLibrary } from "./library";
import { resetMusic } from "./music";
import { closePlayer } from "./player";
import { resetRadio } from "./radio";

export interface AuthUser {
       id: string;
       email: string;
       name: string;
       avatar: string | null;
       createdAt: number;
}

const [user, setUser] = createSignal<AuthUser | null>(null);
const [authReady, setAuthReady] = createSignal(false);
const [authBusy, setAuthBusy] = createSignal(false);

export { user, authReady, authBusy };

export function resetApplicationState(): void {
       closePlayer();
       resetLibrary();
       resetCollections();
       resetSeries();
       resetMusic();
       resetRadio();
}

export async function restoreSession(): Promise<void> {
       if (!getStoredToken()) {
              setUser(null);
              setAuthReady(true);
              return;
       }

       try {
              const data = await apiJson<{ user: AuthUser }>("/api/auth/me");
              setUser(data.user);
       } catch {
              clearStoredToken();
              setUser(null);
       } finally {
              setAuthReady(true);
       }
}

export async function login(email: string, password: string): Promise<void> {
       setAuthBusy(true);
       try {
              const data = await apiJson<{ token: string; user: AuthUser }>("/api/auth/login", {
                     method: "POST",
                     body: JSON.stringify({ email, password }),
              });
              resetApplicationState();
              setStoredToken(data.token);
              setUser(data.user);
       } finally {
              setAuthBusy(false);
       }
}

export async function register(email: string, password: string, name: string): Promise<void> {
       setAuthBusy(true);
       try {
              const data = await apiJson<{ token: string; user: AuthUser }>("/api/auth/register", {
                     method: "POST",
                     body: JSON.stringify({ email, password, name }),
              });
              resetApplicationState();
              setStoredToken(data.token);
              setUser(data.user);
       } finally {
              setAuthBusy(false);
       }
}

export async function updateProfile(input: {
       name?: string;
       avatar?: string | null;
}): Promise<void> {
       const data = await apiJson<{ user: AuthUser }>("/api/profile", {
              method: "PATCH",
              body: JSON.stringify(input),
       });
       setUser(data.user);
}

export async function logout(): Promise<void> {
       try {
              await apiFetch("/api/auth/logout", { method: "POST" });
       } catch {
              // Signing out locally is still useful if the backend is unreachable.
       } finally {
              clearStoredToken();
              resetApplicationState();
              setUser(null);
       }
}

export function authErrorMessage(error: unknown): string {
       if (error instanceof ApiError) return error.message;
       if (error instanceof Error) return error.message;
       return "Something went wrong. Try again.";
}

window.addEventListener("mivo:unauthorized", () => {
       resetApplicationState();
       setUser(null);
});
