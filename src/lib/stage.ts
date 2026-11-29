// Shared state between the DOM (scroll, hover) and the 3D world.
// Lives on window so Astro scripts and the React island see one instance.

export const STATIONS = ["Reading corner", "Work table", "Shelf", "Stairs", "Gallery", "Window"] as const;

// Camera keyframes map to page sections in order; each keyframe sits at a station.
export const KEY_STATION = [0, 1, 2, 3, 3, 4, 5, 5];

export type Stage = {
  key: number; // continuous keyframe position, 0..KEY_STATION.length - 1
  hoverNode: number; // career node lit by hovering a job, -1 for none
  pointer: { x: number; y: number }; // -1..1
  reduced: boolean;
  focus: { p: [number, number, number]; l: [number, number, number] } | null; // camera override (the TV)
};

declare global {
  interface Window {
    __stage?: Stage;
  }
}

export function stage(): Stage {
  if (!window.__stage) {
    window.__stage = {
      key: 0,
      hoverNode: -1,
      pointer: { x: 0, y: 0 },
      reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      focus: null,
    };
  }
  return window.__stage;
}

export const stationOf = (key: number) => KEY_STATION[Math.max(0, Math.min(KEY_STATION.length - 1, Math.round(key)))];
