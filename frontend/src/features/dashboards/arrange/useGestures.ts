/* The pointer: drag a card or a map block, drag a corner, or click and then click a free cell. */
import { useEffect, useRef, type PointerEvent } from 'react';

import { startGesture, type Gesture, type GestureTarget } from './gesture';
import type { Session } from './session';
import { placeWords } from './words';
import type { Speaker } from './useSpeaker';

// Phones arrange without drag (DESIGN.md, Arrange mode).
const PHONE = '(max-width: 760px)';

export function useGestures(speaker: Speaker, session: Session, locked: boolean) {
  const gesture = useRef<Gesture | null>(null);

  function press(target: Omit<GestureTarget, 'box'> & { id: number }, event: PointerEvent, clicked: () => void) {
    const box = speaker.latest().boxes.find((item) => item.id === target.id);
    if (locked || event.button !== 0 || box === undefined || window.matchMedia(PHONE).matches) {
      return;
    }
    gesture.current?.cancel();
    gesture.current = startGesture({ ...target, box }, event, {
      act: speaker.act,
      clicked,
      landed: () => speaker.say(target.id, 'arrange.announce_dropped'),
      abandoned: () => speaker.tell('arrange.announce_cancelled'),
    });
  }

  // The ghost names where the card would land.
  useEffect(() => {
    const held = session.held;
    const box = session.boxes.find((item) => item.id === held?.id);
    if (held?.how === 'drag' && box !== undefined) {
      gesture.current?.ghost()?.label(placeWords(box));
    }
  }, [session]);
  // Leaving the page in the middle of a drag takes the ghost and the listeners with it.
  useEffect(() => () => gesture.current?.cancel(), []);

  return {
    pressCard: (id: number, event: PointerEvent<HTMLDivElement>) => {
      const element = event.currentTarget;
      const grid = element.closest<HTMLElement>('[data-board]');
      if (grid !== null) {
        press({ id, element, grid, kind: 'move', onMap: false }, event, () => {
          speaker.choose(id);
          element.focus({ preventScroll: true });
        });
      }
    },
    pressCorner: (id: number, event: PointerEvent<HTMLSpanElement>) => {
      // The card under the corner must not start a drag of its own.
      event.stopPropagation();
      const element = event.currentTarget.closest<HTMLElement>('[data-arrange]');
      const grid = element?.closest<HTMLElement>('[data-board]') ?? null;
      if (element !== null && grid !== null) {
        press({ id, element, grid, kind: 'size', onMap: false }, event, () => speaker.choose(id));
      }
    },
    pressBlock: (id: number, event: PointerEvent<HTMLButtonElement>) => {
      const element = event.currentTarget;
      const grid = element.closest<HTMLElement>('[data-map]');
      if (grid !== null) {
        // The block's own click selects it, for the pointer and the keyboard alike.
        press({ id, element, grid, kind: 'move', onMap: true }, event, () => undefined);
      }
    },
  };
}
