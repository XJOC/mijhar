import { useEffect, useId, useRef, type RefObject } from 'react';
import { Link } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { ActionTool, CardTool } from './cardTools';

// Room between the button and the menu, and between the menu and the screen's edge, in pixels.
const GAP = 4;
const EDGE = 8;

// One 44px row per tool; links take the menu's ink rather than the link colour.
const ROW =
  'flex h-11 w-full items-center gap-2.5 rounded-sm px-3 text-start text-control text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Puts the menu under the button with their inline-end edges lined up, or
 * above it when the screen ends first, and keeps it on screen.
 */
function placeMenu(button: HTMLElement, menu: HTMLElement) {
  const anchor = button.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const rtl = getComputedStyle(button).direction === 'rtl';
  const left = rtl ? anchor.left : anchor.right - width;
  const below = anchor.bottom + GAP;
  const top = below + height > window.innerHeight - EDGE ? anchor.top - GAP - height : below;
  menu.style.left = `${String(Math.min(Math.max(left, EDGE), window.innerWidth - width - EDGE))}px`;
  menu.style.top = `${String(Math.max(top, EDGE))}px`;
}

/**
 * Keeps the open menu beside its button while the page scrolls, and returns
 * focus to the button when the menu closes.
 */
function useMenuFollowsButton(button: RefObject<HTMLButtonElement | null>, menu: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const panel = menu.current;
    const trigger = button.current;
    if (panel === null || trigger === null) {
      return undefined;
    }
    const follow = () => placeMenu(trigger, panel);
    const onToggle = (event: Event) => {
      if (!(event instanceof ToggleEvent)) {
        return;
      }
      if (event.newState === 'open') {
        follow();
        window.addEventListener('scroll', follow, { capture: true, passive: true });
        window.addEventListener('resize', follow);
        return;
      }
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
      // A click outside may have put focus somewhere on purpose; only a lost focus comes back.
      const active = document.activeElement;
      if (active === null || active === document.body || panel.contains(active)) {
        trigger.focus();
      }
    };
    panel.addEventListener('toggle', onToggle);
    return () => {
      panel.removeEventListener('toggle', onToggle);
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
    };
  }, [button, menu]);
}

/**
 * The card's actions behind one "⋯" button, for phones and screens without
 * hover (DESIGN.md, Header). The menu is a native popover: it sits in the top
 * layer, so the cell's clipping cannot cut it, and the browser closes it on
 * Escape and on a click outside. Focus goes back to the button when it closes.
 */
export function CardMenu({ tools }: { tools: CardTool[] }) {
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, menu);

  // A card with no action left, such as one the viewer may not read, gets no button.
  if (tools.length === 0) {
    return null;
  }

  function choose(tool: ActionTool) {
    menu.current?.hidePopover();
    button.current?.focus();
    tool.onSelect();
  }

  return (
    <>
      {/* 26px drawn, 40px to touch: the extra 7px each side is an invisible layer. */}
      <button
        ref={button}
        type="button"
        aria-label={t('widget.menu')}
        title={t('widget.menu')}
        popoverTarget={menuId}
        className="relative grid size-6.5 shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard after:absolute after:-inset-1.75 hover:bg-panel-2 hover:text-ink"
      >
        <Icon name="more" size={15} />
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        className="fixed inset-auto m-0 min-w-48 rounded-md border border-seam-strong bg-panel-2 p-1 text-ink-2"
      >
        {tools.map((tool) =>
          tool.id === 'edit' ? (
            <Link key={tool.id} to={tool.to} data-card-tool={tool.id} className={ROW}>
              <Icon name={tool.icon} size={15} />
              <span>{tool.label}</span>
            </Link>
          ) : (
            <button
              key={tool.id}
              type="button"
              data-card-tool={tool.id}
              disabled={tool.disabled}
              onClick={() => choose(tool)}
              className={ROW}
            >
              <Icon name={tool.icon} size={15} className={tool.spinning ? 'animate-spin' : ''} />
              <span>{tool.label}</span>
            </button>
          ),
        )}
      </div>
    </>
  );
}
