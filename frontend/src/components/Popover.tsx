import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { MENU } from './menu';
import { enterMenu, moveMenuFocus } from './menuFocus';

interface PopoverProps {
  /** The trigger's content; the trigger itself is drawn here so it carries the ARIA wiring. */
  trigger: ReactNode;
  /** The trigger's accessible name when its content is not text. */
  label?: string;
  triggerClassName: string;
  /** Which inline edge the panel lines up with. */
  align?: 'start' | 'end';
  /** Classes for the wrapper, such as a stacking order that lifts the trigger over a stretched link. */
  className?: string;
  /** On phones the panel is a bottom sheet instead of a dropdown (DESIGN.md, Navigation). */
  sheet?: boolean;
  /** A choice that closes the panel gives focus back to the trigger, as Escape does. */
  returnFocus?: boolean;
  /** The panel is a list of rows: the focus enters it as it opens, and the arrow keys move between them. */
  menu?: boolean;
  children: (close: () => void) => ReactNode;
}

const SHEET_PHONE =
  'max-phone:fixed max-phone:inset-x-0 max-phone:bottom-0 max-phone:top-auto max-phone:mt-0 max-phone:w-auto max-phone:max-w-none max-phone:rounded-b-none max-phone:rounded-t-sheet max-phone:p-2 max-phone:pb-5';

// Its containing block is its button's own small box, which would break every row that is longer than the least width.
const MENU_WIDTH = 'w-max max-w-[min(20rem,calc(100vw-1.75rem))]';

/** Whether the panel is open. Escape closes it and gives the focus back to its button; a press outside only closes it. */
function useOpenPanel(menu: boolean) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  useEffect(() => {
    if (open && menu && panel.current !== null) {
      enterMenu(panel.current);
    }
  }, [open, menu]);

  return { open, setOpen, root, button, panel };
}

/**
 * A button that opens a small panel under it, closed by Escape, by a click
 * outside, or by the panel's own actions.
 */
export function Popover({ trigger, label, triggerClassName, align = 'start', className = '', sheet = false, returnFocus = false, menu = false, children }: PopoverProps) {
  const { open, setOpen, root, button, panel } = useOpenPanel(menu);
  const panelId = useId();

  function close() {
    setOpen(false);
    if (returnFocus) {
      // Found by its panel, not by the ref: the content is handed this function while it renders.
      document.querySelector<HTMLElement>(`[aria-controls="${panelId}"]`)?.focus();
    }
  }

  return (
    // Open, it rises over what stands after it on the page, such as the next tile's own buttons.
    <div ref={root} className={`relative ${className} has-[>[aria-expanded=true]]:z-30`}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && sheet && <div aria-hidden="true" onClick={() => setOpen(false)} className="fixed inset-0 z-30 hidden bg-scrim max-phone:block" />}
      {open && (
        <div
          ref={panel}
          id={panelId}
          tabIndex={menu ? -1 : undefined}
          onKeyDown={menu ? moveMenuFocus : undefined}
          className={`absolute top-full z-30 mt-1 min-w-56 ${MENU} ${menu ? MENU_WIDTH : ''} ${align === 'start' ? 'start-0' : 'end-0'} ${sheet ? SHEET_PHONE : ''}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
