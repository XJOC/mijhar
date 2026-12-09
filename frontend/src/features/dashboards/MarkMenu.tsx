import { useEffect, useLayoutEffect, useRef } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { fill, isChosen } from './drill';
import type { PickRequest } from './drillContext';
import type { FilterValues } from '../../api/types';

// Pixels: the menu's width cap, its gap under the pointer, and its room from the screen's edge.
const WIDTH = 300;
const GAP = 12;
const EDGE = 8;
// A tap sends a click after the menu opened under the finger; that click is not a choice.
const GHOST_CLICK_MS = 350;

interface MarkMenuProps {
  request: PickRequest;
  applied: FilterValues;
  onChoose: () => void;
  onClose: () => void;
}

/** Centred on the pointer, 12px below it, flipped above when the screen ends first. */
function place(menu: HTMLElement, x: number, y: number) {
  const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE);
  const { height } = menu.getBoundingClientRect();
  const below = y + GAP;
  const top = below + height > window.innerHeight - EDGE ? y - GAP - height : below;
  menu.style.width = `${String(width)}px`;
  menu.style.left = `${String(Math.min(Math.max(x - width / 2, EDGE), window.innerWidth - width - EDGE))}px`;
  menu.style.top = `${String(Math.max(top, EDGE))}px`;
}

/** Closes on a press outside, on scrolling and on Tab; Esc is the menu's own key. */
function useClosers(menu: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || menu.current?.contains(event.target) !== true) {
        onClose();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', onClose, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', onClose, { capture: true });
    };
  }, [menu, onClose]);
}

/**
 * What a tap on a mark offers, as one item (a tap has no hover to preview the
 * action, so the menu is the preview). Its first line is the value and the
 * card's figure for it.
 */
export function MarkMenu({ request, applied, onChoose, onClose }: MarkMenuProps) {
  const { target, point, figure, returnTo } = request;
  const menu = useRef<HTMLDivElement>(null);
  const item = useRef<HTMLButtonElement>(null);
  const openedAt = useRef(0);
  const chosen = isChosen(target, applied);
  useClosers(menu, onClose);
  useLayoutEffect(() => {
    openedAt.current = performance.now();
    if (menu.current !== null) {
      place(menu.current, point.x, point.y);
    }
    item.current?.focus();
  }, [point]);
  const values = { value: target.value, filter: target.filter.label };

  return (
    <div
      ref={menu}
      role="menu"
      aria-label={fill(t('drill.menu_label'), values)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault();
          onClose();
          returnTo?.focus();
        }
      }}
      className="fixed z-50 flex flex-col rounded-md border border-seam-strong bg-panel-2 p-1 text-ink-2"
    >
      <p className="flex items-baseline justify-between gap-3 border-b border-seam px-3 pt-1.5 pb-2 text-control">
        <span className="min-w-0 truncate font-semibold text-ink">{target.value}</span>
        {figure !== null && (
          <span dir="ltr" className="font-mono text-figure text-muted">
            {figure}
          </span>
        )}
      </p>
      <button
        ref={item}
        type="button"
        role="menuitem"
        onClick={() => {
          if (performance.now() - openedAt.current >= GHOST_CLICK_MS) {
            onChoose();
          }
        }}
        className="mt-1 flex min-h-14 w-full items-center gap-2.5 rounded-sm px-3 text-start text-control transition-colors duration-150 ease-standard hover:bg-panel focus-visible:bg-panel"
      >
        <Icon name={chosen ? 'close' : 'check'} size={15} className="shrink-0 text-accent-text" />
        <span className="flex min-w-0 flex-col">
          <span className="text-ink">{fill(t(chosen ? 'drill.menu_remove' : 'drill.menu_filter'), values)}</span>
          <span className="text-label-small text-muted">{fill(t(chosen ? 'drill.menu_remove_hint' : 'drill.menu_filter_hint'), values)}</span>
        </span>
      </button>
    </div>
  );
}
