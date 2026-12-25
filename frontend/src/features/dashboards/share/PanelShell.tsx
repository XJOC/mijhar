import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

import { Icon } from '../../../components/icons';
import { FLOATING } from '../../../components/menu';
import { t } from '../../../i18n';

// A popover under the button above 760px; a bottom sheet over a scrim below it (docs/design/share.md, "Panels and sheets").
// The share panel is 440px wide where the export panel is 380px.
const PANEL = `absolute end-0 top-full z-30 mt-1.5 flex w-110 flex-col gap-3.5 ${FLOATING} p-4 pt-3 outline-none max-phone:fixed max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:z-50 max-phone:mt-0 max-phone:max-h-[86vh] max-phone:w-auto max-phone:overflow-auto max-phone:rounded-t-sheet max-phone:rounded-b-none`;

interface DismissOptions {
  close: () => void;
  /** A click outside closes the panel; false while the link is on screen, which is shown once. */
  outside: boolean;
}

/** Closes on Escape, giving focus back to the button, and on a click outside the panel. */
export function useDismiss(open: boolean, { close, outside }: DismissOptions, root: RefObject<HTMLElement | null>, button: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        button.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (outside && event.target instanceof Node && root.current?.contains(event.target) !== true) {
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close, outside, root, button]);
}

interface PanelShellProps {
  id: string;
  title: string;
  /** The dashboard's name, under the title. */
  subtitle: string;
  /** Changes when the body changes, so focus goes to the new body's first harmless control. */
  bodyKey: string;
  onClose: () => void;
  children: ReactNode;
}

/** The container: head, then one body at a time. Focus starts on the body's `data-autofocus`, never on a destructive button. */
export function PanelShell({ id, title, subtitle, bodyKey, onClose, children }: PanelShellProps) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]');
    (first ?? panel.current)?.focus();
  }, [bodyKey]);

  return (
    <>
      <div aria-hidden="true" className="hidden max-phone:fixed max-phone:inset-0 max-phone:z-40 max-phone:block max-phone:backdrop-brightness-50" />
      <div ref={panel} id={id} role="dialog" aria-label={title} tabIndex={-1} className={PANEL}>
        <div className="mx-auto hidden h-1 w-9 rounded-full bg-seam-strong max-phone:block" aria-hidden="true" />
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-title font-semibold">{title}</h2>
            <p className="truncate text-label text-muted">{subtitle}</p>
          </div>
          <button type="button" aria-label={t('share.close')} onClick={onClose} className="hidden size-control shrink-0 place-items-center rounded-sm text-ink-2 hover:bg-nav-hover max-phone:grid">
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </>
  );
}
