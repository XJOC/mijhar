import { useEffect, useLayoutEffect, useRef } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { actionsOf, fill, isChosen, stepIndex, type DrillAction } from './drill';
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
  onChoose: (action: DrillAction) => void;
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

interface ItemProps {
  icon: 'check' | 'close' | 'table';
  label: string;
  hint: string;
  onChoose: () => void;
}

/** One action: an icon, its label, and a muted line that says where it lands. */
function Item({ icon, label, hint, onChoose }: ItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onChoose}
      className="flex min-h-13 w-full items-center gap-2.5 rounded-sm px-3 text-start text-control transition-colors duration-150 ease-standard hover:bg-panel focus-visible:bg-panel [@media(pointer:coarse)]:min-h-14"
    >
      <Icon name={icon} size={16} className="shrink-0 text-accent-text" />
      <span className="flex min-w-0 flex-col">
        <span className="text-ink">{label}</span>
        <span className="text-label-small text-muted">{hint}</span>
      </span>
    </button>
  );
}

/** Up, Down, Home and End move between the items; the others are left to the menu. */
function moveItem(event: React.KeyboardEvent<HTMLElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const at = items.findIndex((item) => item === document.activeElement);
  const next = stepIndex(event.key, Math.max(at, 0), items.length, 'y');
  if (next !== null) {
    event.preventDefault();
    items[next]?.focus();
  }
}

/**
 * What a click on a mark offers when it offers a choice: filter the dashboard,
 * show the rows, or both (and on touch, even one, because a tap has no hover
 * to preview the action, so the menu is the preview). Its first line is the
 * value and the card's figure for it.
 */
export function MarkMenu({ request, applied, onChoose, onClose }: MarkMenuProps) {
  const { target, point, figure, returnTo } = request;
  const menu = useRef<HTMLDivElement>(null);
  const openedAt = useRef(0);
  const chosen = isChosen(target, applied);
  useClosers(menu, onClose);
  useLayoutEffect(() => {
    openedAt.current = performance.now();
    if (menu.current !== null) {
      place(menu.current, point.x, point.y);
    }
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [point]);
  const values = { value: target.value, filter: target.filter?.label ?? '' };
  const choose = (action: DrillAction) => () => {
    // Only a menu opened by touch has a click on the way; a mouse or keyboard open has no such delay.
    if (!point.touch || performance.now() - openedAt.current >= GHOST_CLICK_MS) {
      onChoose(action);
    }
  };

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
        } else {
          moveItem(event);
        }
      }}
      className="fixed z-50 flex flex-col rounded-md border border-seam-strong bg-panel-2 p-1 text-ink-2"
    >
      <p className="mb-1 flex items-baseline justify-between gap-3 border-b border-seam px-3 pt-1.5 pb-2 text-control">
        <span className="min-w-0 truncate font-semibold text-ink">{target.value}</span>
        {figure !== null && (
          <span dir="ltr" className="font-figure text-figure text-muted">
            {figure}
          </span>
        )}
      </p>
      {actionsOf(target).map((action) =>
        action === 'filter' ? (
          <Item
            key={action}
            icon={chosen ? 'close' : 'check'}
            label={fill(t(chosen ? 'drill.menu_remove' : 'drill.menu_filter'), values)}
            hint={fill(t(chosen ? 'drill.menu_remove_hint' : 'drill.menu_filter_hint'), values)}
            onChoose={choose(action)}
          />
        ) : (
          <Item key={action} icon="table" label={t('drill.menu_rows')} hint={fill(t('drill.menu_rows_hint'), values)} onChoose={choose(action)} />
        ),
      )}
    </div>
  );
}
