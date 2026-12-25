import { useEffect, useId, useRef, type RefObject } from 'react';

import { buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { MENU, MENU_ROW } from '../../components/menu';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import type { DownloadTool, FormatChoice } from './cardTools';
import { useMenuFollowsButton } from './menuPlacement';

/** The extension sits at a format's end (docs/design/share.md, "Card tools"). */
function FormatRows({ tool, onChoose }: { tool: DownloadTool; onChoose: (format: FormatChoice) => void }) {
  return tool.formats.map((format) => (
    <button key={format.id} type="button" role="menuitem" data-card-tool={format.id} onClick={() => onChoose(format)} className={MENU_ROW}>
      <Icon name={tool.icon} />
      <span>{format.name}</span>
      <span dir="ltr" className="ms-auto font-mono text-mono-small text-muted">
        {format.extension}
      </span>
    </button>
  ));
}

/** Focus enters the menu when it opens, so the arrow keys work at once. */
function useFocusOnOpen(menu: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const panel = menu.current;
    const onToggle = (event: Event) => {
      if (event instanceof ToggleEvent && event.newState === 'open') {
        panel?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
      }
    };
    panel?.addEventListener('toggle', onToggle);
    return () => panel?.removeEventListener('toggle', onToggle);
  }, [menu]);
}

interface DownloadMenuProps {
  tool: DownloadTool;
  /** On a page of its own, a question's or the editor's, the button is a full one with its word. */
  page?: boolean;
  /** Replaces the full button's look, where it stands among other named actions. */
  className?: string | undefined;
  /** A file is being prepared: the button does nothing but keeps the focus, which `disabled` would drop. */
  busy?: boolean;
  /** For the page to give the focus back when the receipt's own button leaves. */
  buttonRef?: RefObject<HTMLButtonElement | null>;
}

/**
 * The download button: a card's 26px icon button, or a page's full one, that
 * opens a menu of formats. The menu is a native popover, so the cell's
 * clipping cannot cut it and the browser closes it on Escape and on a click
 * outside.
 */
export function DownloadMenu({ tool, page = false, className, busy = false, buttonRef }: DownloadMenuProps) {
  const menuId = useId();
  const ownRef = useRef<HTMLButtonElement>(null);
  const button = buttonRef ?? ownRef;
  const menu = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, menu);
  useFocusOnOpen(menu);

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
        popoverTarget={busy ? undefined : menuId}
        disabled={tool.disabled}
        aria-disabled={busy || undefined}
        className={
          page
            ? (className ?? `${buttonClass()} aria-disabled:cursor-not-allowed aria-disabled:opacity-60 max-phone:h-11`)
            : 'grid size-tool shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60'
        }
      >
        <Icon name={tool.icon} size={page ? 18 : 16} />
        {page && (
          <>
            {t('result.download')}
            <Icon name="chevronDown" size={16} className="max-phone:hidden" />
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
        className={`fixed inset-auto m-0 w-62 ${MENU}`}
      >
        <p className="px-3 pt-1 pb-1.5 text-label text-muted">{t(page ? 'result.download_note' : 'download.menu')}</p>
        <FormatRows tool={tool} onChoose={choose} />
      </div>
    </>
  );
}
