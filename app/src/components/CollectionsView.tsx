import { createMemo, For, Show } from "solid-js";
import { isCollectionLocked, type Collection } from "../lib/collections";
import { formatBytes, plural } from "../lib/format";
import type { MediaItem } from "../lib/types";
import { ContentToolbar } from "./ContentToolbar";
import { Icon } from "./Icon";

interface CollectionsViewProps {
       collections: Collection[];
       items: MediaItem[];
       query: string;
       onOpen: (collection: Collection) => void;
       onCreate: () => void;
       onEdit: (collection: Collection) => void;
       onDelete: (collection: Collection) => void;
       onLockToggle: (collection: Collection) => void;
}

function previewSource(item: MediaItem): string | undefined {
       return item.thumbnail ?? (item.kind === "video" ? item.poster : item.src);
}

export function CollectionsView(props: CollectionsViewProps) {
       const counts = createMemo(() => {
              const map = new Map<string, { count: number; bytes: number; preview: MediaItem[] }>();
              for (const collection of props.collections) {
                     map.set(collection.id, { count: 0, bytes: 0, preview: [] });
              }
              for (const item of props.items) {
                     if (!item.collectionId) continue;
                     const entry = map.get(item.collectionId);
                     if (!entry) continue;
                     entry.count += 1;
                     entry.bytes += item.bytes;
                     if (entry.preview.length < 4) entry.preview.push(item);
              }
              return map;
       });

       const visible = createMemo(() => {
              const search = props.query.trim().toLowerCase();
              if (!search) return props.collections;
              return props.collections.filter((collection) => collection.name.toLowerCase().includes(search));
       });

       const totalItems = createMemo(() =>
              visible().reduce((sum, collection) => sum + (counts().get(collection.id)?.count ?? 0), 0),
       );
       const secureCount = createMemo(() => visible().filter((collection) => collection.secure).length);
       const searching = () => props.query.trim().length > 0;

       return (
              <>
                     <ContentToolbar
                            heading={
                                   <div class="content-heading">
                                          <h1>Collections</h1>
                                          <p class="content-meta">
                                                 <span>
                                                        {searching()
                                                               ? `${visible().length} of ${plural(props.collections.length, "collection")}`
                                                               : plural(props.collections.length, "collection")}
                                                 </span>
                                                 <span class="meta-dot">·</span>
                                                 <span>{plural(totalItems(), "item")}</span>
                                                 <Show when={secureCount() > 0}>
                                                        <span class="meta-dot">·</span>
                                                        <span>{secureCount()} secured</span>
                                                 </Show>
                                          </p>
                                   </div>
                            }
                            trailing={
                                   <div class="content-actions">
                                          <button type="button" class="btn btn-accent" onClick={props.onCreate}>
                                                 <Icon name="plus" size={15} />
                                                 New collection
                                          </button>
                                   </div>
                            }
                     />

                     <Show
                            when={visible().length > 0}
                            fallback={
                                   <div class="empty-state collections-empty">
                                          <div class="empty-mark">
                                                 <Icon name="search" size={26} />
                                          </div>
                                          <h2>No collections found</h2>
                                          <p>There is nothing matching “{props.query.trim()}”.</p>
                                   </div>
                            }
                     >
                            <div class="collection-grid">
                                   <For each={visible()}>
                                          {(collection) => {
                                                 const stats = () => counts().get(collection.id) ?? { count: 0, bytes: 0, preview: [] };
                                                 const locked = () => isCollectionLocked(collection);
                                                 const cover = () => stats().preview;
                                                 const canPreview = () => !locked();
                                                 return (
                                                        <article
                                                               class="collection-card"
                                                               classList={{ locked: locked(), secure: collection.secure }}
                                                               style={{ "--collection-color": collection.color }}
                                                        >
                                                               <button
                                                                      type="button"
                                                                      class="collection-open"
                                                                      onClick={() => props.onOpen(collection)}
                                                                      aria-label={locked() ? `Unlock ${collection.name}` : `Open ${collection.name}`}
                                                               >
                                                                      <div class="collection-cover">
                                                                             <Show
                                                                                    when={canPreview()}
                                                                                    fallback={
                                                                                           <div class="collection-locked-cover">
                                                                                                  <span class="collection-lock-halo">
                                                                                                         <Icon name="lock" size={22} />
                                                                                                  </span>
                                                                                                  <span>Passcode required</span>
                                                                                           </div>
                                                                                    }
                                                                             >
                                                                                    <Show
                                                                                           when={cover().length > 0}
                                                                                           fallback={
                                                                                                  <div class="collection-blank-cover">
                                                                                                         <span class="collection-blank-mark">
                                                                                                                <Icon name="folder" size={24} />
                                                                                                         </span>
                                                                                                         <span>Empty collection</span>
                                                                                                  </div>
                                                                                           }
                                                                                    >
                                                                                           <div
                                                                                                  class="collection-collage"
                                                                                                  classList={{
                                                                                                         "single-cover": cover().length === 1,
                                                                                                         "double-cover": cover().length === 2,
                                                                                                         "triple-cover": cover().length === 3,
                                                                                                  }}
                                                                                           >
                                                                                                  <For each={cover()}>
                                                                                                         {(item) => (
                                                                                                                <Show when={previewSource(item)}>
                                                                                                                       {(src) => <img src={src()} alt="" loading="lazy" draggable={false} />}
                                                                                                                </Show>
                                                                                                         )}
                                                                                                  </For>
                                                                                           </div>
                                                                                    </Show>
                                                                                    <span class="collection-count-chip">
                                                                                           {plural(stats().count, "item")}
                                                                                    </span>
                                                                                    <Show when={collection.secure}>
                                                                                           <span class="collection-unlocked-chip">
                                                                                                  <Icon name="unlock" size={10} />
                                                                                                  Unlocked
                                                                                           </span>
                                                                                    </Show>
                                                                             </Show>
                                                                      </div>
                                                                      <div class="collection-info">
                                                                             <span class="collection-color-dot" />
                                                                             <span class="collection-name">{collection.name}</span>
                                                                             <Show when={collection.secure}>
                                                                                    <span class="collection-secure-icon">
                                                                                           <Icon name={locked() ? "lock" : "unlock"} size={12} />
                                                                                    </span>
                                                                             </Show>
                                                                      </div>
                                                                      <p class="collection-meta">
                                                                             <Show
                                                                                    when={!locked()}
                                                                                    fallback={<>Protected collection</>}
                                                                             >
                                                                                    {plural(stats().count, "item")}
                                                                                    <span class="meta-dot">·</span>
                                                                                    {formatBytes(stats().bytes)}
                                                                             </Show>
                                                                      </p>
                                                               </button>

                                                               <Show when={!locked()}>
                                                                      <div class="collection-card-actions">
                                                                             <button
                                                                                    type="button"
                                                                                    class="collection-action"
                                                                                    onClick={() => props.onEdit(collection)}
                                                                                    title={`Edit ${collection.name}`}
                                                                                    aria-label={`Edit ${collection.name}`}
                                                                             >
                                                                                    <Icon name="pencil" size={14} />
                                                                             </button>
                                                                             <Show when={collection.secure}>
                                                                                    <button
                                                                                           type="button"
                                                                                           class="collection-action"
                                                                                           onClick={() => props.onLockToggle(collection)}
                                                                                           title="Lock now"
                                                                                           aria-label={`Lock ${collection.name}`}
                                                                                    >
                                                                                           <Icon name="lock" size={14} />
                                                                                    </button>
                                                                             </Show>
                                                                             <Show when={!collection.system}>
                                                                                    <button
                                                                                           type="button"
                                                                                           class="collection-action collection-action-danger"
                                                                                           onClick={() => props.onDelete(collection)}
                                                                                           title={`Delete ${collection.name}`}
                                                                                           aria-label={`Delete ${collection.name}`}
                                                                                    >
                                                                                           <Icon name="trash" size={14} />
                                                                                    </button>
                                                                             </Show>
                                                                      </div>
                                                               </Show>
                                                        </article>
                                                 );
                                          }}
                                   </For>

                                   <button type="button" class="collection-card collection-new" onClick={props.onCreate}>
                                          <span class="collection-new-mark">
                                                 <Icon name="plus" size={20} />
                                          </span>
                                          <span class="collection-new-title">New collection</span>
                                          <span class="collection-new-hint">Group media your way</span>
                                   </button>
                            </div>
                     </Show>
              </>
       );
}
