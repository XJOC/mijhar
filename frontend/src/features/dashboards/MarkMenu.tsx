import { useEffect, useLayoutEffect, useRef } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { BoardLinkAction, type BoardLinkState } from './BoardLinkAction';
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
  board?: BoardLinkState;
  onChoose: (action: DrillAction) => void;
  onClose: () => void;
}

/** Centred on the pointer, 12px below it, flipped above when the screen ends first. */
function place(menu: HTMLElement, x: number, y: number) {
  const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE);
  menu.style.width = `${String(width)}px`;
  menu.style.maxHeight = `${String(window.innerHeight - 2 * EDGE)}px`;
  const { height } = menu.getBoundingClientRect();
  const below = y + GAP;
  const top = below + height > window.innerHeight - EDGE ? y - GAP - height : below;
  menu.style.left = `${String(Math.min(Math.max(x - width / 2, EDGE), window.innerWidth - width - EDGE))}px`;
  menu.style.top = `${String(Math.min(Math.max(top, EDGE), window.innerHeight - height - EDGE))}px`;
}

/** Closes on a press outside, on scrolling and on Tab; Esc is the menu's own key. */
function useClosers(menu: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  useEffect(() => {
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || menu.current?.contains(event.target) !== true) {
        onClose();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', outside, { capture: true, passive: true });
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', outside, { capture: true });
      window.removeEventListener('blur', onClose);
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
      className="flex min-h-13 w-full shrink-0 items-center gap-2.5 rounded-sm px-3 py-1 text-start text-body wrap-anywhere transition-colors duration-150 ease-standard hover:bg-panel focus-visible:bg-panel [@media(pointer:coarse)]:min-h-14"
    >
      <Icon name={icon} size={16} className="shrink-0 text-accent-text" />
      <span className="flex min-w-0 flex-col">
        <span className="text-ink">{label}</span>
        <span className="text-control text-muted">{hint}</span>
      </span>
    </button>
  );
}

function menuKey(event: React.KeyboardEvent<HTMLElement>, dismiss: () => void) {
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    dismiss();
    return;
  }
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const at = items.findIndex((item) => item === document.activeElement);
  const next = stepIndex(event.key, Math.max(at, 0), items.length, 'y');
  if (next !== null) {
    event.preventDefault();
    items[next]?.focus();
  }
}

function useMenuPosition({ point }: PickRequest, board: BoardLinkState | undefined, onClose: () => void) {
  const menu = useRef<HTMLDivElement>(null);
  const openedAt = useRef(0);
  useClosers(menu, onClose);
  useLayoutEffect(() => {
    openedAt.current = performance.now();
  }, [point]);
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    const position = () => place(element, point.x, point.y);
    position();
    if (element === document.activeElement || !element.contains(document.activeElement)) {
      const first = element.querySelector<HTMLElement>('[role="menuitem"]');
      (first ?? element).focus({ preventScroll: true });
    }
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [point, board]);
  return { menu, openedAt };
}

export function MarkMenu({ request, applied, board, onChoose, onClose }: MarkMenuProps) {
  const { target, point, figure, returnTo } = request;
  const { menu, openedAt } = useMenuPosition(request, board, onClose);
  const chosen = isChosen(target, applied);
  const values = { value: target.value, filter: target.filter?.label ?? '' };
  function dismiss() {
    onClose();
    returnTo?.focus();
  }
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
      tabIndex={-1}
      aria-label={fill(t('drill.menu_label'), values)}
      onKeyDown={(event) => menuKey(event, dismiss)}
      className="fixed z-50 overflow-y-auto overscroll-contain rounded-md border border-seam-strong bg-panel-2 p-1 text-ink-2 wrap-anywhere"
    >
      <p className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 border-b border-seam px-3 pt-1.5 pb-2 text-body">
        <bdi className="min-w-0 font-semibold text-ink">{target.value}</bdi>
        {figure !== null && (
          <span dir="ltr" className="font-figure text-figure text-muted">
            {figure}
          </span>
        )}
      </p>
      {actionsOf(target).map((action) =>
        action === 'board' ? (
          <BoardLinkAction key={action} board={board ?? { kind: 'loading' }} choose={choose(action)} />
        ) : action === 'filter' ? (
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
      {!target.filter && !target.rows && (board?.kind === 'invalid' || board?.kind === 'unavailable') && (
        <button type="button" role="menuitem" onClick={dismiss} className="min-h-11 w-full rounded-sm px-3 text-start text-control hover:bg-panel focus-visible:bg-panel">
          {t('action.close')}
        </button>
      )}
    </div>
  );
}
