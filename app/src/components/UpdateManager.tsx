import { Match, onCleanup, onMount, Show, Switch } from "solid-js";
import { formatBytes } from "../lib/format";
import {
       cancelUpdate,
       checkForUpdateOnLaunch,
       dismissUpdate,
       downloadUpdate,
       restarting,
       restartToUpdate,
       updateStatus,
       type UpdateStatus,
} from "../lib/update";
import { Icon } from "./Icon";

function run(action: () => Promise<unknown>): void {
       void action().catch((error) => console.error("Update request failed", error));
}

function UpdatePrompt(props: { status: UpdateStatus }) {
       let updateRef: HTMLButtonElement | undefined;

       onMount(() => {
              updateRef?.focus();
              const onKeyDown = (event: KeyboardEvent) => {
                     if (event.key === "Escape") run(dismissUpdate);
              };
              window.addEventListener("keydown", onKeyDown);
              onCleanup(() => window.removeEventListener("keydown", onKeyDown));
       });

       return (
              <div class="modal-backdrop">
                     <div class="confirm" role="dialog" aria-modal="true" aria-labelledby="update-title">
                            <div class="confirm-icon update-icon">
                                   <Icon name="download" size={18} />
                            </div>
                            <h2 id="update-title" class="confirm-title">
                                   Update available
                            </h2>
                            <p class="confirm-text">
                                   Mivo {props.status.latest} is out. You have {props.status.current}. The download is{" "}
                                   {formatBytes(props.status.size)}, and you can keep using Mivo while it runs.
                            </p>
                            <div class="confirm-actions">
                                   <button type="button" class="btn" onClick={() => run(dismissUpdate)}>
                                          Not now
                                   </button>
                                   <button
                                          type="button"
                                          class="btn btn-accent"
                                          onClick={() => run(downloadUpdate)}
                                          ref={(element) => (updateRef = element)}
                                   >
                                          Update
                                   </button>
                            </div>
                     </div>
              </div>
       );
}

function UpdateBar(props: { status: UpdateStatus }) {
       const percent = () =>
              props.status.size > 0 ? Math.floor((props.status.received / props.status.size) * 100) : 0;

       // The app shell gives up this much height, so the bar never covers the music player.
       onMount(() => document.documentElement.classList.add("has-update-bar"));
       onCleanup(() => document.documentElement.classList.remove("has-update-bar"));

       return (
              <div class="update-bar" role="region" aria-label="App update">
                     <div
                            class="update-track"
                            classList={{ busy: restarting() }}
                            role="progressbar"
                            aria-label="Update progress"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={percent()}
                     >
                            <span class="update-fill" style={{ transform: `scaleX(${percent() / 100})` }} />
                     </div>
                     <Switch>
                            <Match when={restarting()}>
                                   <span class="update-label">Restarting Mivo…</span>
                            </Match>
                            <Match when={props.status.phase === "downloading"}>
                                   <span class="update-label">Downloading Mivo {props.status.latest}</span>
                                   <span class="update-detail">
                                          {formatBytes(props.status.received)} of {formatBytes(props.status.size)}
                                   </span>
                                   <span class="update-percent">{percent()}%</span>
                                   <button type="button" class="update-action" onClick={() => run(cancelUpdate)}>
                                          Cancel
                                   </button>
                            </Match>
                            <Match when={props.status.phase === "ready"}>
                                   <span class="update-label" role="status">
                                          Mivo {props.status.latest} is ready
                                   </span>
                                   <span class="update-detail">Restart now, or it installs when you close Mivo</span>
                                   <button type="button" class="update-action" onClick={() => run(dismissUpdate)}>
                                          Later
                                   </button>
                                   <button type="button" class="update-action primary" onClick={restartToUpdate}>
                                          Restart
                                   </button>
                            </Match>
                            <Match when={props.status.error}>
                                   <span class="update-label update-error" role="alert">
                                          {props.status.error}
                                   </span>
                                   <span class="update-detail" />
                                   <button type="button" class="update-action" onClick={() => run(dismissUpdate)}>
                                          Dismiss
                                   </button>
                                   <Show when={props.status.latest}>
                                          <button type="button" class="update-action primary" onClick={() => run(downloadUpdate)}>
                                                 Try again
                                          </button>
                                   </Show>
                            </Match>
                     </Switch>
              </div>
       );
}

/** Mounted once at the root, so updates are offered on the sign-in screen too. */
export function UpdateManager() {
       onMount(() => void checkForUpdateOnLaunch());

       const visible = () => {
              const status = updateStatus();
              return status?.supported && !status.dismissed ? status : null;
       };
       const prompt = () => {
              const status = visible();
              return status?.phase === "available" && !status.error ? status : null;
       };
       const bar = () => {
              const status = visible();
              return status && (status.error || status.phase === "downloading" || status.phase === "ready")
                     ? status
                     : null;
       };

       return (
              <>
                     <Show when={prompt()}>{(status) => <UpdatePrompt status={status()} />}</Show>
                     <Show when={bar()}>{(status) => <UpdateBar status={status()} />}</Show>
              </>
       );
}
