import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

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
  children: (close: () => void) => ReactNode;
}

const SHEET_PHONE =
  'max-phone:fixed max-phone:inset-x-0 max-phone:bottom-0 max-phone:top-auto max-phone:mt-0 max-phone:rounded-b-none max-phone:rounded-t-sheet max-phone:p-2 max-phone:pb-5';

/**
 * A button that opens a small panel under it, closed by Escape, by a click
 * outside, or by the panel's own actions. Flat like every surface: the raised
 * panel and a strong seam, no shadow (DESIGN.md, Elevation).
 */
export function Popover({ trigger, label, triggerClassName, align = 'start', className = '', sheet = false, returnFocus = false, children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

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

  function close() {
    setOpen(false);
    if (returnFocus) {
      // Found by its panel, not by the ref: the content is handed this function while it renders.
      document.querySelector<HTMLElement>(`[aria-controls="${panelId}"]`)?.focus();
    }
  }

  return (
    <div ref={root} className={`relative ${className}`}>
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
      {open && (
        <div
          id={panelId}
          className={`absolute top-full z-30 mt-1 min-w-56 rounded-md border border-seam-strong bg-panel-2 p-1 ${align === 'start' ? 'start-0' : 'end-0'} ${sheet ? SHEET_PHONE : ''}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

/** A row inside a popover panel: the 32px nav item shape. */
export const popoverItemClass =
  'flex h-control w-full items-center gap-2 rounded-sm px-2.5 text-start text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink disabled:opacity-60';
