import { Show } from "solid-js";
import { user } from "../lib/auth";
import type { LibraryFilter } from "../lib/types";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Logo";

interface SidebarCounts {
  all: number;
  photos: number;
  videos: number;
  favorites: number;
}

interface SidebarProps {
  filter: LibraryFilter;
  collectionsActive: boolean;
  counts: SidebarCounts;
  collectionCount: number;
  trackCount: number;
  musicActive: boolean;
  calendarActive: boolean;
  radioCount: number;
  radioActive: boolean;
  collapsed: boolean;
  open: boolean;
  onFilter: (filter: LibraryFilter) => void;
  onCollections: () => void;
  onMusic: () => void;
  onCalendar: () => void;
  onRadio: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

interface NavItemProps {
  active: boolean;
  icon: IconName;
  label: string;
  count?: number;
  onClick: () => void;
}

function NavItem(props: NavItemProps) {
  return (
    <button
      type="button"
      class="nav-item"
      classList={{ active: props.active }}
      onClick={props.onClick}
      aria-current={props.active ? "page" : undefined}
      aria-label={props.label}
      title={props.label}
    >
      <Icon name={props.icon} size={16} />
      <span class="nav-text">{props.label}</span>
      <Show when={props.count !== undefined}>
        <span class="nav-count">{props.count}</span>
      </Show>
    </button>
  );
}

export function Sidebar(props: SidebarProps) {
  const isFilter = (type: LibraryFilter["type"]) =>
    !props.collectionsActive &&
    !props.musicActive &&
    !props.calendarActive &&
    !props.radioActive &&
    props.filter.type === type;

  const select = (filter: LibraryFilter) => {
    props.onFilter(filter);
    props.onClose();
  };

  return (
    <aside class="sidebar" classList={{ open: props.open, collapsed: props.collapsed }}>
      <div class="sidebar-head">
        <Logo />
        <button type="button" class="icon-btn sidebar-close" onClick={props.onClose} aria-label="Close menu">
          <Icon name="close" size={18} />
        </button>
      </div>

      <nav class="sidebar-nav" aria-label="Library">
        <p class="nav-label">Library</p>
        <NavItem
          active={isFilter("all")}
          icon="stack"
          label="All media"
          count={props.counts.all}
          onClick={() => select({ type: "all" })}
        />
        <NavItem
          active={isFilter("photos")}
          icon="photo"
          label="Photographs"
          count={props.counts.photos}
          onClick={() => select({ type: "photos" })}
        />
        <NavItem
          active={isFilter("videos")}
          icon="video"
          label="Videos"
          count={props.counts.videos}
          onClick={() => select({ type: "videos" })}
        />
        <NavItem
          active={isFilter("favorites")}
          icon="heart"
          label="Favorites"
          count={props.counts.favorites}
          onClick={() => select({ type: "favorites" })}
        />

        <p class="nav-label nav-label-spaced">Audio</p>
        <NavItem
          active={props.musicActive}
          icon="music"
          label="Music"
          count={props.trackCount}
          onClick={() => {
            props.onMusic();
            props.onClose();
          }}
        />
        <NavItem
          active={props.radioActive}
          icon="radio"
          label="Internet radio"
          count={props.radioCount}
          onClick={() => {
            props.onRadio();
            props.onClose();
          }}
        />

        <p class="nav-label nav-label-spaced">Organize</p>
        <NavItem
          active={props.collectionsActive}
          icon="folder"
          label="Collections"
          count={props.collectionCount}
          onClick={() => {
            props.onCollections();
            props.onClose();
          }}
        />
        <NavItem
          active={props.calendarActive}
          icon="calendar"
          label="Calendar"
          onClick={() => {
            props.onCalendar();
            props.onClose();
          }}
        />
      </nav>

      <div class="sidebar-tools">
        <button
          type="button"
          class="profile-btn"
          onClick={() => {
            props.onOpenProfile();
            props.onClose();
          }}
          aria-label="Profile"
          title="Profile"
        >
          <Show
            when={user()?.avatar}
            fallback={
              <span class="profile-initial">
                {(user()?.name || user()?.email || "?").trim().slice(0, 1).toUpperCase()}
              </span>
            }
          >
            {(avatar) => <img src={avatar()} alt="" />}
          </Show>
        </button>
        <button
          type="button"
          class="settings-btn"
          id="settings-button"
          onClick={() => {
            props.onOpenSettings();
            props.onClose();
          }}
          aria-label="Settings"
          title="Settings"
        >
          <Icon name="settings" size={18} />
        </button>
      </div>
    </aside>
  );
}
