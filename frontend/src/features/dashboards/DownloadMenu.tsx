import { useEffect, useId, useRef, type KeyboardEvent } from 'react';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { DownloadTool, FormatChoice } from './cardTools';
import { useMenuFollowsButton } from './menuPlacement';

// 36px rows on the raised panel; the extension sits at the end in mono (docs/design/share.md, "Card tools").
const ROW =
  'flex h-9 w-full items-center gap-2.5 rounded-sm px-2.5 text-start text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink focus-visible:bg-panel focus-visible:text-ink disabled:cursor-not-allowed disabled:opacity-60';

/** Moves focus through the rows with the arrow keys, wrapping at both ends. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return;
  }
  event.preventDefault();
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const step = event.key === 'ArrowDown' ? 1 : -1;
  rows[(at + step + rows.length) % rows.length]?.focus();
}

/**
 * The card's download button: one 26px icon button that opens a menu of
 * formats. The menu is a native popover, so the cell's clipping cannot cut it
 * and the browser closes it on Escape and on a click outside.
 */
export function DownloadMenu({ tool }: { tool: DownloadTool }) {
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, menu);

  // Focus enters the menu when it opens, so the arrow keys work at once.
  useEffect(() => {
    const panel = menu.current;
    const onToggle = (event: Event) => {
      if (event instanceof ToggleEvent && event.newState === 'open') {
        panel?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
      }
    };
    panel?.addEventListener('toggle', onToggle);
    return () => panel?.removeEventListener('toggle', onToggle);
  }, []);

  function choose(format: FormatChoice) {
    menu.current?.hidePopover();
    format.onSelect();
  }

  return (
    <>
      {/* The card's 26px icon button, written out because the popover needs a ref to it. */}
      <button
        ref={button}
        type="button"
        aria-label={tool.label}
        title={tool.label}
        aria-haspopup="menu"
        popoverTarget={menuId}
        disabled={tool.disabled}
        className="grid size-6.5 shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Icon name={tool.icon} size={15} />
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="menu"
        aria-label={t('download.menu')}
        onKeyDown={moveFocus}
        className="fixed inset-auto m-0 w-62 rounded-md border border-seam-strong bg-panel-2 p-1"
      >
        <p className="px-2.5 pt-1 pb-1.5 text-label text-muted">{t('download.menu')}</p>
        {tool.formats.map((format) => (
          <button key={format.id} type="button" role="menuitem" data-card-tool={format.id} onClick={() => choose(format)} className={ROW}>
            <Icon name={tool.icon} size={16} />
            <span className="font-medium">{format.name}</span>
            <span dir="ltr" className="ms-auto font-mono text-mono-small text-muted">
              {format.extension}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
