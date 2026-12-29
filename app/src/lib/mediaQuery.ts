import { createSignal, onCleanup, onMount } from "solid-js";

/** Reactive `matchMedia` helper for responsive layout decisions in JSX. */
export function createMediaQuery(query: string) {
       const [matches, setMatches] = createSignal(
              typeof window !== "undefined" && window.matchMedia(query).matches,
       );

       onMount(() => {
              const media = window.matchMedia(query);
              const update = () => setMatches(media.matches);
              update();
              media.addEventListener("change", update);
              onCleanup(() => media.removeEventListener("change", update));
       });

       return matches;
}
