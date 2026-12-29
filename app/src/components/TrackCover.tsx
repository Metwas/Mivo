import type { Track } from "../lib/types";
import { Icon } from "./Icon";

interface TrackCoverProps {
  track: Track;
  size?: number;
  class?: string;
}

export function TrackCover(props: TrackCoverProps) {
  const size = () => props.size ?? 40;

  return (
    <span
      class={`track-cover ${props.class ?? ""}`}
      style={{
        width: `${size()}px`,
        height: `${size()}px`,
        "--track-color": props.track.color,
      }}
      aria-hidden="true"
    >
      <span class="track-cover-ring" />
      <Icon
        name={props.track.live ? "radio" : "music"}
        size={Math.max(13, Math.round(size() * 0.34))}
      />
    </span>
  );
}
