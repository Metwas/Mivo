import { Show, type JSX } from "solid-js";
import { Icon } from "./Icon";
import { SearchField } from "./SearchField";

interface TopbarProps {
       query: string;
       onQuery: (value: string) => void;
       onFiles: (files: File[]) => void;
       onMenu: () => void;
       adding: boolean;
       sidebarCollapsed: boolean;
       onToggleSidebar: () => void;
       searchPlaceholder: string;
       importLabel: string;
       accept: string;
       showUpload?: boolean;
       showSearch?: boolean;
       actions?: JSX.Element;
}

export function Topbar(props: TopbarProps) {
       const chooseFiles = (event: Event & { currentTarget: HTMLInputElement }) => {
              const input = event.currentTarget;
              const files = Array.from(input.files ?? []);
              // Allow selecting the same file again on a later import.
              input.value = "";
              if (files.length > 0) props.onFiles(files);
       };

       return (
              <header class="topbar">
                     <div class="topbar-main">
                            <button type="button" class="icon-btn menu-btn" onClick={props.onMenu} aria-label="Open menu">
                                   <Icon name="menu" size={18} />
                            </button>

                            <button
                                   type="button"
                                   class="icon-btn panel-toggle"
                                   onClick={props.onToggleSidebar}
                                   aria-label={props.sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                                   title={props.sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                            >
                                   <Icon name={props.sidebarCollapsed ? "panelOpen" : "panelClose"} size={17} />
                            </button>

                            <Show when={props.showSearch !== false}>
                                   <SearchField
                                          id="library-search"
                                          query={props.query}
                                          onQuery={props.onQuery}
                                          placeholder={props.searchPlaceholder}
                                          ariaLabel="Search your library"
                                   />
                            </Show>
                     </div>

                     <div class="topbar-actions">
                            <Show when={props.actions}>{props.actions}</Show>
                            <Show when={props.showUpload !== false}>
                                   <label
                                          class="btn btn-accent import-btn import-control"
                                          classList={{ "is-busy": props.adding }}
                                          title={props.adding ? "Importing" : props.importLabel}
                                   >
                                          <input
                                                 type="file"
                                                 class="import-file-input"
                                                 multiple
                                                 accept={props.accept}
                                                 onChange={chooseFiles}
                                                 disabled={props.adding}
                                                 aria-label={props.adding ? "Importing" : props.importLabel}
                                                 aria-busy={props.adding}
                                          />
                                          <Show when={props.adding} fallback={<Icon name="upload" size={15} />}>
                                                 <span class="spinner" aria-hidden="true" />
                                          </Show>
                                          <span class="btn-label">{props.adding ? "Importing" : props.importLabel}</span>
                                   </label>
                            </Show>
                     </div>
              </header>
       );
}
