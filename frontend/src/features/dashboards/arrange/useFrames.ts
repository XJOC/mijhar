import { useCallback, useRef } from 'react';

const GLIDE: KeyframeAnimationOptions = { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };

/**
 * Run once the board shows a change: cards that were displaced glide from where they were (FLIP on `transform`),
 * and focus goes back to a card the keyboard moved, which loses it when its element is reordered.
 */
export function useFrames(dragged: () => number | null) {
  const places = useRef(new Map<number, { x: number; y: number }>());
  const refocus = useRef<number | null>(null);
  const settled = useCallback(
    (grid: HTMLElement) => {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const next = new Map<number, { x: number; y: number }>();
      grid.querySelectorAll<HTMLElement>('[data-arrange]').forEach((frame) => {
        const id = Number(frame.dataset.arrange);
        const at = { x: frame.offsetLeft, y: frame.offsetTop };
        const was = places.current.get(id);
        next.set(id, at);
        // The footprint of the dragged card snaps; only what it displaces glides.
        if (was !== undefined && !still && id !== dragged() && (was.x !== at.x || was.y !== at.y)) {
          frame.animate([{ transform: `translate(${String(was.x - at.x)}px, ${String(was.y - at.y)}px)` }, { transform: 'none' }], GLIDE);
        }
      });
      places.current = next;
      if (refocus.current !== null) {
        const frame = grid.querySelector<HTMLElement>(`[data-arrange="${String(refocus.current)}"]`);
        frame?.focus({ preventScroll: true });
        frame?.scrollIntoView({ block: 'nearest' });
        refocus.current = null;
      }
    },
    [dragged],
  );
  /** Keeps the keyboard on this card through the next change of the board. */
  const keepFocus = useCallback((id: number) => {
    refocus.current = id;
  }, []);
  return { settled, keepFocus };
}
