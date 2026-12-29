import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { plural } from "../lib/format";
import type { TrackMetadataPatch } from "../lib/music";
import type { Track } from "../lib/types";
import { Icon } from "./Icon";

interface TrackEditorProps {
  tracks: Track[];
  onClose: () => void;
  onSave: (patch: TrackMetadataPatch) => Promise<void>;
}

export function TrackEditor(props: TrackEditorProps) {
  const single = () => props.tracks.length === 1;
  const first = () => props.tracks[0];

  let titleInput: HTMLInputElement | undefined;
  const [title, setTitle] = createSignal(single() ? first()?.title ?? "" : "");
  const [artist, setArtist] = createSignal(single() ? first()?.artist ?? "" : "");
  const [album, setAlbum] = createSignal(single() ? first()?.album ?? "" : "");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    setError("");

    if (single()) {
      if (!title().trim()) {
        setError("Give this track a title.");
        return;
      }
      if (!artist().trim()) {
        setError("Add an artist name.");
        return;
      }
      if (!album().trim()) {
        setError("Add an album name.");
        return;
      }
    } else if (!artist().trim() && !album().trim()) {
      setError("Enter an artist or album to update the selected tracks.");
      return;
    }

    const patch: TrackMetadataPatch = {};
    if (single()) {
      patch.title = title().trim();
      patch.artist = artist().trim();
      patch.album = album().trim();
    } else {
      if (artist().trim()) patch.artist = artist().trim();
      if (album().trim()) patch.album = album().trim();
    }

    setBusy(true);
    try {
      await props.onSave(patch);
      props.onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update these tracks.");
      setBusy(false);
    }
  };

  onMount(() => {
    titleInput?.focus();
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
        class="modal-card track-editor"
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-labelledby="track-editor-title"
      >
        <header class="modal-head">
          <div class="modal-heading">
            <span class="modal-mark">
              <Icon name="music" size={17} />
            </span>
            <div>
              <p class="eyebrow">Music library</p>
              <h2 id="track-editor-title" class="modal-title">
                {single() ? "Edit track" : `Edit ${plural(props.tracks.length, "track")}`}
              </h2>
            </div>
          </div>
          <button type="button" class="icon-btn" onClick={props.onClose} aria-label="Close" disabled={busy()}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <p class="modal-copy">
          {single()
            ? "Update the details for this track."
            : "Set an artist, album, or both for the selected tracks. Leave a field blank to keep the existing value."}
        </p>

        <div class="modal-body">
          <Show when={single()}>
            <label class="field">
              <span class="field-label">Title</span>
              <input
                ref={(element) => (titleInput = element)}
                class="text-input"
                value={title()}
                onInput={(event) => setTitle(event.currentTarget.value)}
                placeholder="Track title"
                autocomplete="off"
                maxLength={160}
              />
            </label>
          </Show>

          <label class="field">
            <span class="field-label">Artist</span>
            <input
              ref={(element) => {
                if (!single()) titleInput = element;
              }}
              class="text-input"
              value={artist()}
              onInput={(event) => setArtist(event.currentTarget.value)}
              placeholder={single() ? "Artist" : "Leave blank to keep artist"}
              autocomplete="off"
              maxLength={120}
            />
          </label>

          <label class="field">
            <span class="field-label">Album</span>
            <input
              class="text-input"
              value={album()}
              onInput={(event) => setAlbum(event.currentTarget.value)}
              placeholder={single() ? "Album" : "Leave blank to keep album"}
              autocomplete="off"
              maxLength={120}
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
          <button type="submit" class="btn btn-accent" disabled={busy()}>
            <Show when={busy()} fallback={<Icon name="check" size={14} />}>
              <span class="spinner" aria-hidden="true" />
            </Show>
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
