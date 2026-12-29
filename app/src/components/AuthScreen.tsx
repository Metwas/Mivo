import { authBusy, authErrorMessage, login, register } from "../lib/auth";
import { getApiBaseNow } from "../lib/api";
import { AuroraBackground } from "./AuroraBackground";
import { createSignal, Show } from "solid-js";
import { isDesktopWindow } from "../lib/desktopWindow";
import { bigScreenOpen, exitBigScreen } from "../lib/bigscreen";
import { LogoMark } from "./Logo";
import { Icon } from "./Icon";
import { openServerDialog } from "./ServerDialog";

export function AuthScreen() {
       const [mode, setMode] = createSignal<"login" | "register">("login");
       const [email, setEmail] = createSignal("");
       const [password, setPassword] = createSignal("");
       const [name, setName] = createSignal("");
       const [error, setError] = createSignal("");
       const submit = async (event: SubmitEvent) => {
              event.preventDefault();
              setError("");

              if (!email().trim()) {
                     setError("Enter your email address.");
                     return;
              }

              if (password().length < 4) {
                     setError("Passwords need at least 4 characters.");
                     return;
              }

              try {
                     if (mode() === "login") {
                            await login(email().trim(), password());
                     } else {
                            await register(email().trim(), password(), name().trim());
                     }
              } catch (caught) {
                     setError(authErrorMessage(caught));
              }
       };

       return (
              <div class="auth-screen" classList={{ "auth-tv": bigScreenOpen() }}>
                     <AuroraBackground />
                     {/* In big screen (after signing out there, or launched for it) the sign-in stays full screen. */}
                     <Show when={bigScreenOpen()}>
                            <button type="button" class="auth-tv-exit" onClick={exitBigScreen}>
                                   <Icon name="tv" size={18} />
                                   Exit big screen
                            </button>
                     </Show>
                     <section class="auth-panel">
                            <div class="auth-card">
                                   <div class="auth-brand">
                                          <LogoMark size={46} />
                                          <div>
                                                 <p class="auth-wordmark">
                                                        mivo<span>.</span>
                                                 </p>
                                          </div>
                                   </div>
                                   <br />
                                   <div class="auth-tabs" role="tablist" aria-label="Account">
                                          <button
                                                 type="button"
                                                 class="auth-tab"
                                                 classList={{ active: mode() === "login" }}
                                                 onClick={() => {
                                                        setMode("login");
                                                        setError("");
                                                 }}
                                                 role="tab"
                                                 aria-selected={mode() === "login"}
                                          >
                                                 Sign in
                                          </button>
                                          <button
                                                 type="button"
                                                 class="auth-tab"
                                                 classList={{ active: mode() === "register" }}
                                                 onClick={() => {
                                                        setMode("register");
                                                        setError("");
                                                 }}
                                                 role="tab"
                                                 aria-selected={mode() === "register"}
                                          >
                                                 Create account
                                          </button>
                                   </div>

                                   <div class="auth-heading">
                                          <p class="eyebrow">{mode() === "login" ? "Welcome back" : "New workspace"}</p>
                                          <h2>{mode() === "login" ? "Sign in to your library" : "Create your account"}</h2>
                                   </div>

                                   <form class="auth-form" onSubmit={submit}>
                                          <Show when={mode() === "register"}>
                                                 <label class="field">
                                                        <span class="field-label">Name</span>
                                                        <input
                                                               type="text"
                                                               class="text-input"
                                                               value={name()}
                                                               onInput={(event) => setName(event.currentTarget.value)}
                                                               placeholder="Your name"
                                                               autocomplete="name"
                                                               maxLength={80}
                                                        />
                                                 </label>
                                          </Show>

                                          <label class="field">
                                                 <span class="field-label">Email</span>
                                                 <input
                                                        type="email"
                                                        class="text-input"
                                                        value={email()}
                                                        onInput={(event) => setEmail(event.currentTarget.value)}
                                                        placeholder="you@example.com"
                                                        autocomplete="email"
                                                        required
                                                 />
                                          </label>

                                          <label class="field">
                                                 <span class="field-label">Password</span>
                                                 <input
                                                        type="password"
                                                        class="text-input"
                                                        value={password()}
                                                        onInput={(event) => setPassword(event.currentTarget.value)}
                                                        placeholder={mode() === "register" ? "At least 8 characters" : "Your password"}
                                                        autocomplete={mode() === "register" ? "new-password" : "current-password"}
                                                        required
                                                        minLength={8}
                                                 />
                                          </label>

                                          <Show when={error()}>
                                                 <p class="form-error" role="alert">
                                                        {error()}
                                                 </p>
                                          </Show>

                                          <button type="submit" class="btn btn-accent auth-submit" disabled={authBusy()}>
                                                 <Show when={authBusy()} fallback={<Icon name="arrowUpRight" size={15} />}>
                                                        <span class="spinner" aria-hidden="true" />
                                                 </Show>
                                                 {mode() === "login" ? "Sign in" : "Create account"}
                                          </button>
                                   </form>
                            </div>
                            {/* The desktop app opens this from the settings icon in its title bar. */}
                            <Show when={!isDesktopWindow()}>
                                   <button type="button" class="auth-server-link" onClick={openServerDialog}>
                                          <Icon name="settings" size={13} />
                                          <span>Server</span>
                                          <span class="auth-server-value">{getApiBaseNow() || "this origin"}</span>
                                   </button>
                            </Show>
                     </section>

              </div>
       );
}
