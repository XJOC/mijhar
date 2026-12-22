import { useEffect, useId, useRef } from 'react';

import { buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import type { DownloadTool, FormatChoice } from './cardTools';
import { useMenuFollowsButton } from './menuPlacement';

// 36px rows on the raised panel; the extension sits at the end in mono (docs/design/share.md, "Card tools").
const ROW =
  'flex h-field w-full items-center gap-2.5 rounded-sm px-2.5 text-start text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink focus-visible:bg-panel focus-visible:text-ink disabled:cursor-not-allowed disabled:opacity-60';

function FormatRows({ tool, page, onChoose }: { tool: DownloadTool; page: boolean; onChoose: (format: FormatChoice) => void }) {
  return tool.formats.map((format) => (
    <button key={format.id} type="button" role="menuitem" data-card-tool={format.id} onClick={() => onChoose(format)} className={page ? `${ROW} max-phone:h-11` : ROW}>
      <Icon name={tool.icon} size={18} />
      <span className="font-medium">{format.name}</span>
      <span dir="ltr" className="ms-auto font-mono text-mono-small text-muted">
        {format.extension}
      </span>
    </button>
  ));
}

interface DownloadMenuProps {
  tool: DownloadTool;
  /** On a page of its own, a question's or the editor's, the button is a full one with its word. */
  page?: boolean;
}

/**
 * The download button: a card's 26px icon button, or a page's full one, that
 * opens a menu of formats. The menu is a native popover, so the cell's
 * clipping cannot cut it and the browser closes it on Escape and on a click
 * outside.
 */
export function DownloadMenu({ tool, page = false }: DownloadMenuProps) {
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
      {/* Written out, not `IconButton`, because the popover needs a ref to it. */}
      <button
        ref={button}
        type="button"
        aria-label={tool.label}
        title={tool.label}
        aria-haspopup="menu"
        popoverTarget={menuId}
        disabled={tool.disabled}
        className={
          page
            ? `${buttonClass()} max-phone:h-11`
            : 'grid size-tool shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60'
        }
      >
        <Icon name={tool.icon} size={page ? 18 : 16} />
        {page && (
          <>
            {t('result.download')}
            <Icon name="chevronDown" size={16} />
          </>
        )}
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="menu"
        aria-label={t(page ? 'result.download_menu' : 'download.menu')}
        onKeyDown={moveMenuFocus}
        className="fixed inset-auto m-0 w-62 rounded-md border border-seam-strong bg-panel-2 p-1"
      >
        <p className="px-2.5 pt-1 pb-1.5 text-label text-muted">{t(page ? 'result.download_note' : 'download.menu')}</p>
        <FormatRows tool={tool} page={page} onChoose={choose} />
      </div>
    </>
  );
}
