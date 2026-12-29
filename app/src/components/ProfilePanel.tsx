import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { logout, updateProfile, user } from "../lib/auth";
import { avatarDataUrl } from "../lib/fileMeta";
import { pickFiles } from "../lib/platform";
import { notify } from "../lib/toast";
import { Icon } from "./Icon";

interface ProfilePanelProps {
  onClose: () => void;
}

export function ProfilePanel(props: ProfilePanelProps) {
  const current = () => user();
  const [name, setName] = createSignal(current()?.name ?? "");
  const [avatar, setAvatar] = createSignal<string | null>(current()?.avatar ?? null);
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [photoBusy, setPhotoBusy] = createSignal(false);

  const initials = () =>
    (name() || current()?.email || "?").trim().slice(0, 1).toUpperCase();

  const changePhoto = async () => {
    if (photoBusy() || busy()) return;
    setError("");
    setPhotoBusy(true);
    try {
      const files = await pickFiles("image");
      if (files.length === 0) return;
      setAvatar(await avatarDataUrl(files[0]));
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : "Could not read that image", "danger");
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy() || photoBusy()) return;
    setError("");
    if (!name().trim()) {
      setError("Enter a display name.");
      return;
    }

    setBusy(true);
    try {
      await updateProfile({ name: name().trim(), avatar: avatar() });
      notify("Profile updated", "accent");
      props.onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update your profile.");
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (busy()) return;
    setBusy(true);
    await logout();
  };

  onMount(() => {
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
        class="modal-card profile-panel"
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-title"
      >
        <header class="modal-head">
          <div>
            <p class="eyebrow">Account</p>
            <h2 id="profile-title" class="modal-title">
              Profile
            </h2>
          </div>
          <button type="button" class="icon-btn" onClick={props.onClose} aria-label="Close" disabled={busy()}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <div class="profile-hero">
          <span class="profile-avatar profile-avatar-lg">
            <Show when={avatar()} fallback={initials()}>
              {(source) => <img src={source()} alt="" />}
            </Show>
          </span>
          <div class="profile-photo-actions">
            <button
              type="button"
              class="btn"
              onClick={() => void changePhoto()}
              disabled={busy() || photoBusy()}
            >
              <Show when={photoBusy()} fallback={<Icon name="upload" size={14} />}>
                <span class="spinner" aria-hidden="true" />
              </Show>
              {avatar() ? "Change photo" : "Add photo"}
            </button>
            <Show when={avatar()}>
              <button
                type="button"
                class="text-btn"
                onClick={() => setAvatar(null)}
                disabled={busy() || photoBusy()}
              >
                Remove
              </button>
            </Show>
          </div>
          <p class="profile-photo-hint">Square images work best. Your photo is saved with your account.</p>
        </div>

        <div class="modal-body">
          <label class="field">
            <span class="field-label">Display name</span>
            <input
              class="text-input"
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
              autocomplete="name"
              maxLength={80}
              placeholder="Display name"
            />
          </label>

          <label class="field">
            <span class="field-label">Email</span>
            <input
              class="text-input"
              value={current()?.email ?? ""}
              readOnly
              aria-readonly="true"
            />
          </label>

          <Show when={error()}>
            <p class="form-error" role="alert">
              {error()}
            </p>
          </Show>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn" onClick={props.onClose} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-accent" disabled={busy() || photoBusy()}>
            <Show when={busy()} fallback={<Icon name="check" size={14} />}>
              <span class="spinner" aria-hidden="true" />
            </Show>
            Save profile
          </button>
        </div>

        <div class="profile-account">
          <div>
            <p class="profile-account-label">Signed in</p>
            <p class="profile-account-email">{current()?.email}</p>
          </div>
          <button
            type="button"
            class="btn profile-signout"
            onClick={() => void signOut()}
            disabled={busy()}
          >
            Sign out
          </button>
        </div>
      </form>
    </div>
  );
}
