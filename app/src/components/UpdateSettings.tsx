import { createSignal, Match, Show, Switch } from "solid-js";
import { checkForUpdate, downloadUpdate, restartToUpdate, updateStatus } from "../lib/update";
import { Icon } from "./Icon";

/** Settings row to look for an update by hand, or to pick one up after choosing "Not now". */
export function UpdateSettings() {
       const [checking, setChecking] = createSignal(false);
       const [result, setResult] = createSignal("");

       const run = async (action: () => Promise<{ phase: string }>) => {
              setChecking(true);
              setResult("");
              try {
                     const status = await action();
                     if (status.phase === "idle") setResult("You're up to date.");
              } catch (error) {
                     setResult(error instanceof Error ? error.message : "Could not check for updates");
              } finally {
                     setChecking(false);
              }
       };

       const hint = () => {
              const status = updateStatus();
              if (status?.phase === "downloading") return `Downloading ${status.latest}…`;
              if (status?.phase === "ready") return `${status.latest} is ready to install.`;
              if (status?.phase === "available") return `${status.latest} is available.`;
              return result() || "Mivo looks for updates each time it starts.";
       };

       return (
              <Show when={updateStatus()?.supported}>
                     <div class="secure-row update-row">
                            <span class="secure-icon">
                                   <Icon name="refresh" size={16} />
                            </span>
                            <div class="secure-copy">
                                   <span class="secure-title">Mivo {updateStatus()?.current}</span>
                                   <span class="secure-hint" aria-live="polite">
                                          {hint()}
                                   </span>
                            </div>
                            <Switch
                                   fallback={
                                          <button
                                                 type="button"
                                                 class="btn"
                                                 disabled={checking()}
                                                 onClick={() => void run(checkForUpdate)}
                                          >
                                                 {checking() ? "Checking…" : "Check for updates"}
                                          </button>
                                   }
                            >
                                   <Match when={updateStatus()?.phase === "downloading"}>{null}</Match>
                                   <Match when={updateStatus()?.phase === "ready"}>
                                          <button type="button" class="btn" onClick={restartToUpdate}>
                                                 Restart
                                          </button>
                                   </Match>
                                   <Match when={updateStatus()?.latest}>
                                          <button type="button" class="btn" onClick={() => void run(downloadUpdate)}>
                                                 Update
                                          </button>
                                   </Match>
                            </Switch>
                     </div>
              </Show>
       );
}
