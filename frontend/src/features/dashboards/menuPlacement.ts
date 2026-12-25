import { useEffect, type RefObject } from 'react';

import { enterMenu } from '../../components/menuFocus';
import { PHONE } from '../../components/useIsPhone';

// Room between the button and the menu, and between the menu and the screen's edge, in pixels.
const GAP = 4;
const EDGE = 8;

/**
 * Puts the menu under the button with their inline-end edges lined up, or
 * above it when the screen ends first, and keeps it on screen.
 */
export function placeMenu(button: HTMLElement, menu: HTMLElement) {
  const anchor = button.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const rtl = getComputedStyle(button).direction === 'rtl';
  const left = rtl ? anchor.left : anchor.right - width;
  const below = anchor.bottom + GAP;
  const top = below + height > window.innerHeight - EDGE ? anchor.top - GAP - height : below;
  menu.style.left = `${String(Math.min(Math.max(left, EDGE), window.innerWidth - width - EDGE))}px`;
  menu.style.top = `${String(Math.max(top, EDGE))}px`;
}

/** The click of the press that just began goes nowhere. A press that turns into a scroll has none, and the next press is its own. */
export function holdClick() {
  const hold = new AbortController();
  const { signal } = hold;
  const drop = () => hold.abort();
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    drop();
  };
  window.addEventListener('click', stop, { capture: true, signal });
  window.addEventListener('pointercancel', drop, { signal });
  window.addEventListener('pointerdown', drop, { capture: true, signal });
}

/**
 * Keeps the open menu beside its button while the page scrolls. Focus enters
 * the menu as it opens and returns to the button when it closes. On a phone the
 * page behind it is dimmed, and a press there closes the menu and nothing more:
 * the browser alone would also press what lies under the finger.
 */
export function useMenuFollowsButton(button: RefObject<HTMLButtonElement | null>, menu: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const panel = menu.current;
    const trigger = button.current;
    if (panel === null || trigger === null) {
      return undefined;
    }
    const follow = () => placeMenu(trigger, panel);
    const onPress = ({ target }: PointerEvent) => {
      if (target instanceof Node && !panel.contains(target) && !trigger.contains(target) && window.matchMedia(PHONE).matches) {
        holdClick();
      }
    };
    const leave = () => {
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
      document.removeEventListener('pointerdown', onPress);
    };
    const onToggle = (event: Event) => {
      if (!(event instanceof ToggleEvent)) {
        return;
      }
      if (event.newState === 'open') {
        follow();
        enterMenu(panel);
        window.addEventListener('scroll', follow, { capture: true, passive: true });
        window.addEventListener('resize', follow);
        document.addEventListener('pointerdown', onPress);
        return;
      }
      leave();
      // A click outside may have put focus somewhere on purpose; only a lost focus comes back.
      const active = document.activeElement;
      if (active === null || active === document.body || panel.contains(active)) {
        trigger.focus();
      }
    };
    panel.addEventListener('toggle', onToggle);
    return () => {
      panel.removeEventListener('toggle', onToggle);
      leave();
    };
  }, [button, menu]);
}

