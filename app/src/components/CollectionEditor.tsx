import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { COLLECTION_COLORS, type Collection } from "../lib/collections";
import { Icon } from "./Icon";

export interface CollectionEditorValue {
       name: string;
       color: string;
       secure: boolean;
       passcode?: string;
}

interface CollectionEditorProps {
       collection?: Collection;
       collections: Collection[];
       onClose: () => void;
       onSave: (value: CollectionEditorValue) => Promise<void>;
}

export function CollectionEditor(props: CollectionEditorProps) {
       let nameInput: HTMLInputElement | undefined;

       const [name, setName] = createSignal(props.collection?.name ?? "");
       const [color, setColor] = createSignal(props.collection?.color ?? COLLECTION_COLORS[0]);
       const [secure, setSecure] = createSignal(props.collection?.secure ?? false);
       const [passcode, setPasscode] = createSignal("");
       const [confirm, setConfirm] = createSignal("");
       const [error, setError] = createSignal("");
       const [busy, setBusy] = createSignal(false);

       const editing = () => Boolean(props.collection);
       const alreadySecure = () => Boolean(props.collection?.secure);
       const nameRequired = () => secure() && !alreadySecure() && passcode().length === 0;

       const toggleSecure = () => {
              setError("");
              setSecure((value) => {
                     const next = !value;
                     if (!next) {
                            setPasscode("");
                            setConfirm("");
                     }
                     return next;
              });
       };

       const submit = async (event: SubmitEvent) => {
              event.preventDefault();
              if (busy()) return;
              setError("");

              const trimmed = name().trim();
              if (!trimmed) {
                     setError("Give this collection a name.");
                     return;
              }

              const duplicate = props.collections.some(
                     (collection) =>
                            collection.id !== props.collection?.id &&
                            collection.name.toLowerCase() === trimmed.toLowerCase(),
              );
              if (duplicate) {
                     setError("A collection with that name already exists.");
                     return;
              }

              const needsNewPasscode = secure() && (!alreadySecure() || passcode().length > 0);
              if (needsNewPasscode) {
                     if (passcode().length < 4) {
                            setError("Use at least 4 characters for the passcode.");
                            return;
                     }
                     if (passcode() !== confirm()) {
                            setError("The passcodes don't match.");
                            return;
                     }
              }

              setBusy(true);
              try {
                     await props.onSave({
                            name: trimmed,
                            color: color(),
                            secure: secure(),
                            passcode: needsNewPasscode ? passcode() : undefined,
                     });
              } catch (caught) {
                     setError(caught instanceof Error ? caught.message : "Could not save this collection.");
                     setBusy(false);
              }
       };

       onMount(() => {
              nameInput?.focus();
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
                            class="modal-card collection-editor"
                            onSubmit={submit}
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="collection-editor-title"
                     >
                            <header class="modal-head">
                                   <div>
                                          <p class="eyebrow">{editing() ? "Edit collection" : "New collection"}</p>
                                          <h2 id="collection-editor-title" class="modal-title">
                                                 {editing() ? props.collection?.name : "Create a collection"}
                                          </h2>
                                   </div>
                                   <button
                                          type="button"
                                          class="icon-btn"
                                          onClick={props.onClose}
                                          aria-label="Close"
                                          disabled={busy()}
                                   >
                                          <Icon name="close" size={17} />
                                   </button>
                            </header>

                            <div class="modal-body">
                                   <label class="field">
                                          <span class="field-label">Name</span>
                                          <input
                                                 ref={(element) => (nameInput = element)}
                                                 class="text-input"
                                                 value={name()}
                                                 onInput={(event) => setName(event.currentTarget.value)}
                                                 placeholder="e.g. Summer archive"
                                                 maxLength={48}
                                                 autocomplete="off"
                                          />
                                   </label>

                                   <div class="field">
                                          <span class="field-label">Color</span>
                                          <div class="color-row" role="group" aria-label="Collection color">
                                                 <For each={COLLECTION_COLORS}>
                                                        {(swatch) => (
                                                               <button
                                                                      type="button"
                                                                      class="color-swatch"
                                                                      classList={{ selected: color() === swatch }}
                                                                      style={{ background: swatch }}
                                                                      onClick={() => setColor(swatch)}
                                                                      aria-label={`Use color ${swatch}`}
                                                                      aria-pressed={color() === swatch}
                                                               >
                                                                      <Show when={color() === swatch}>
                                                                             <Icon name="check" size={12} strokeWidth={2.8} />
                                                                      </Show>
                                                               </button>
                                                        )}
                                                 </For>
                                          </div>
                                   </div>

                                   <div class="secure-field">
                                          <div class="secure-row">
                                                 <span class="secure-icon" classList={{ active: secure() }}>
                                                        <Icon name={secure() ? "lock" : "unlock"} size={16} />
                                                 </span>
                                                 <div class="secure-copy">
                                                        <span class="secure-title">Passcode lock</span>
                                                        <span class="secure-hint">
                                                               Hide this collection behind a passcode. Items are omitted from general views
                                                               while locked.
                                                        </span>
                                                 </div>
                                                 <button
                                                        type="button"
                                                        class="switch"
                                                        classList={{ active: secure() }}
                                                        role="switch"
                                                        aria-checked={secure()}
                                                        onClick={toggleSecure}
                                                        aria-label="Require a passcode"
                                                 >
                                                        <span class="switch-thumb" />
                                                 </button>
                                          </div>

                                          <Show when={secure()}>
                                                 <div class="passcode-fields">
                                                        <label class="field">
                                                               <span class="field-label">
                                                                      {alreadySecure() ? "New passcode (optional)" : "Passcode"}
                                                               </span>
                                                               <input
                                                                      type="password"
                                                                      class="text-input"
                                                                      value={passcode()}
                                                                      onInput={(event) => setPasscode(event.currentTarget.value)}
                                                                      placeholder={alreadySecure() ? "Leave blank to keep current" : "At least 4 characters"}
                                                                      autocomplete="new-password"
                                                                      maxLength={64}
                                                               />
                                                        </label>
                                                        <Show when={!alreadySecure() || passcode().length > 0}>
                                                               <label class="field">
                                                                      <span class="field-label">Confirm passcode</span>
                                                                      <input
                                                                             type="password"
                                                                             class="text-input"
                                                                             value={confirm()}
                                                                             onInput={(event) => setConfirm(event.currentTarget.value)}
                                                                             placeholder="Repeat passcode"
                                                                             autocomplete="new-password"
                                                                             maxLength={64}
                                                                      />
                                                               </label>
                                                        </Show>
                                                        <p class="field-note">
                                                               <Icon name="info" size={12} />
                                                               This is a local lock, not file encryption. Collections lock again after a
                                                               reload.
                                                        </p>
                                                 </div>
                                          </Show>
                                   </div>

                                   <Show when={error()}>
                                          <p class="form-error" role="alert">
                                                 {error()}
                                          </p>
                                   </Show>
                            </div>

                            <footer class="modal-actions">
                                   <button type="button" class="btn" onClick={props.onClose} disabled={busy()}>
                                          Cancel
                                   </button>
                                   <button type="submit" class="btn btn-accent" disabled={busy() || nameRequired()}>
                                          <Show when={busy()} fallback={<Icon name="check" size={14} />}>
                                                 <span class="spinner" aria-hidden="true" />
                                          </Show>
                                          {editing() ? "Save changes" : "Create collection"}
                                   </button>
                            </footer>
                     </form>
              </div>
       );
}
