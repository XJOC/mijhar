import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { Tab } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { shiftIndex } from './tabInput';

const ITEM =
  'flex min-h-10 w-full items-center rounded-sm px-2.5 py-1.5 text-start text-control leading-[1.45] text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink';

interface TabMenuButtonProps {
  tab: Tab;
  /** The tab is the open one, so its button always shows; the others show it on hover or focus. */
  shown: boolean;
  open: boolean;
  /** Receives the button, so the menu can line up under it. */
  onToggle: (button: HTMLElement) => void;
}

/** The "⋯" at the end of a tab. */
export function TabMenuButton({ tab, shown, open, onToggle }: TabMenuButtonProps) {
  return (
    <button
      type="button"
      aria-label={t('tabs.more').replace('{name}', tab.name)}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={(event) => onToggle(event.currentTarget)}
      className={`grid size-tool place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-expanded:visible ${shown ? '' : 'invisible group-focus-within:visible group-hover:visible'}`}
    >
      <Icon name="more" size={16} />
    </button>
  );
}

interface TabMenuPanelProps {
  tab: Tab;
  tabs: readonly Tab[];
  /** Distance from the strip's inline start to the menu's. */
  offset: number;
  onClose: () => void;
  onRename: () => void;
  onMove: (index: number) => void;
  onDelete: () => void;
}

/**
 * Rename, move one place before or after (each only where there is a tab to pass), delete. It hangs from the strip,
 * not from the tab, because the strip scrolls and would clip it.
 */
export function TabMenuPanel({ tab, tabs, offset, onClose, onRename, onMove, onDelete }: TabMenuPanelProps) {
  const menu = useRef<HTMLDivElement>(null);
  const index = tabs.findIndex((item) => item.id === tab.id);
  const before = shiftIndex(tabs, tab.id, -1);
  const after = shiftIndex(tabs, tab.id, 1);

  useEffect(() => {
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    const onPointer = (event: PointerEvent) =>
      event.target instanceof Node && menu.current?.contains(event.target) !== true && onClose();
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [onClose]);

  function choose(action: () => void) {
    onClose();
    action();
  }

  return (
    <div
      ref={menu}
      role="menu"
      aria-label={t('tabs.menu')}
      style={{ insetInlineStart: offset }}
      className="absolute top-full z-20 mt-1.5 w-60 rounded-md border border-seam-strong bg-panel-2 p-1"
    >
      <button type="button" role="menuitem" className={ITEM} onClick={() => choose(onRename)}>
        {t('tabs.rename')}
      </button>
      {before !== null && (
        <button type="button" role="menuitem" className={ITEM} onClick={() => choose(() => onMove(before))}>
          {t('tabs.move_before').replace('{name}', tabs[index - 1]?.name ?? '')}
        </button>
      )}
      {after !== null && (
        <button type="button" role="menuitem" className={ITEM} onClick={() => choose(() => onMove(after))}>
          {t('tabs.move_after').replace('{name}', tabs[index + 1]?.name ?? '')}
        </button>
      )}
      <div role="separator" className="mx-1.5 my-1 h-px bg-seam" />
      <button type="button" role="menuitem" className={`${ITEM} text-down`} onClick={() => choose(onDelete)}>
        {t('tabs.delete')}
      </button>
    </div>
  );
}

/** Which tab's menu is open, and where it hangs: under the tab's button, measured from the strip's inline start in either direction. */
export function useTabMenu(bar: RefObject<HTMLElement | null>) {
  const [menu, setMenu] = useState<{ tabId: number; offset: number } | null>(null);
  const close = useCallback(() => setMenu(null), []);
  function toggle(tab: Tab, button: HTMLElement) {
    const strip = bar.current;
    if (strip === null || menu?.tabId === tab.id) {
      setMenu(null);
      return;
    }
    const edge = strip.getBoundingClientRect();
    const own = button.getBoundingClientRect();
    const rtl = getComputedStyle(strip).direction === 'rtl';
    setMenu({ tabId: tab.id, offset: Math.max(0, rtl ? edge.right - own.right : own.left - edge.left) });
  }
  return { menu, close, toggle };
}
