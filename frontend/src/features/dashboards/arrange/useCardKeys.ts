/* The keyboard: Space or Enter picks a card up and drops it, arrows move and size it, Esc puts it back. */
import { useEffect, useRef, type KeyboardEvent } from 'react';

import { keyPatch } from './geometry';
import type { Speaker } from './useSpeaker';

function arrow(speaker: Speaker, id: number, event: KeyboardEvent<HTMLElement>): boolean {
  const box = speaker.latest().boxes.find((item) => item.id === id);
  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
  const patch = box === undefined ? null : keyPatch(event.key, event.shiftKey, box, rtl);
  if (patch === null) {
    return false;
  }
  event.preventDefault();
  if (patch === 'wide') {
    speaker.tell('arrange.announce_wide');
  } else if (box?.heading === true && event.shiftKey) {
    speaker.tell('arrange.announce_heading');
  } else {
    speaker.act({ type: 'try', patch });
    speaker.say(id);
    return true;
  }
  return false;
}

function pickOrDrop(speaker: Speaker, id: number): void {
  if (speaker.latest().held?.id === id) {
    speaker.act({ type: 'drop' });
    speaker.say(id, 'arrange.announce_dropped');
  } else {
    speaker.act({ type: 'hold', id, how: 'keys' });
    speaker.say(id, 'arrange.announce_picked');
  }
}

/** ⌘Z or Ctrl Z, by the key's position, which an Arabic keyboard layout does not move. */
function useUndoKey(undo: () => void): void {
  const run = useRef(undo);
  useEffect(() => {
    run.current = undo;
  });
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.code === 'KeyZ') {
        event.preventDefault();
        run.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function useCardKeys(speaker: Speaker, keepFocus: (id: number) => void, locked: boolean) {
  useUndoKey(speaker.undo);
  return (id: number, event: KeyboardEvent<HTMLDivElement>) => {
    if (locked) {
      return;
    }
    const held = speaker.latest().held;
    const carried = held?.how === 'keys' && held.id === id;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      pickOrDrop(speaker, id);
    } else if (event.key === 'Escape' && carried) {
      speaker.act({ type: 'abandon' });
      speaker.tell('arrange.announce_returned');
    } else if (event.key === 'Tab' && carried) {
      // Focus is leaving, so the card lands where it is; the browser moves on.
      speaker.act({ type: 'drop' });
      return;
    } else if (!carried || !arrow(speaker, id, event)) {
      return;
    }
    keepFocus(id);
  };
}
