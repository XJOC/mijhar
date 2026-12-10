import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { Button, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { BuilderIcon } from './builderIcons';
import './builder.css';

const PHONE = '(max-width: 760px)';
const GAP_PX = 8;
const EDGE_PX = 12;
const TOP_PX = 64;

/**
 * On desktop the panel opens beside the settings column, level with its pill, so the steps stay readable
 * while it is open; on phones the classes make it a bottom sheet and no position is set.
 */
function place(panel: HTMLElement, anchor: HTMLElement | null): void {
  panel.style.top = '';
  panel.style.insetInlineStart = '';
  if (anchor === null || window.matchMedia(PHONE).matches) {
    return;
  }
  const column = anchor.closest('aside')?.getBoundingClientRect();
  const pill = anchor.getBoundingClientRect();
  const rtl = getComputedStyle(panel).direction === 'rtl';
  if (column !== undefined) {
    const start = rtl ? window.innerWidth - column.left : column.right;
    panel.style.insetInlineStart = `${String(start + GAP_PX)}px`;
  } else {
    panel.style.insetInlineStart = `${String(Math.max(EDGE_PX, rtl ? window.innerWidth - pill.right : pill.left))}px`;
  }
  const room = window.innerHeight - panel.offsetHeight - EDGE_PX;
  panel.style.top = `${String(Math.max(TOP_PX, Math.min(pill.top - 10, room)))}px`;
}

interface PanelProps {
  title: ReactNode;
  /** The pill that opened it: the panel lines up with it and gives focus back to it. */
  anchor: HTMLElement | null;
  onClose: () => void;
  /** A step back to the picker this editor came from. */
  onBack?: () => void;
  /** Enter inside a field confirms. */
  onDone?: () => void;
  children: ReactNode;
}

/** The first thing a person types into or picks, so the panel opens ready for it. */
function firstField(panel: HTMLElement): HTMLElement | null {
  return panel.querySelector<HTMLElement>('input:not([type=radio]):not([type=checkbox]), select, [aria-checked=true], [aria-pressed=true], button[data-first]');
}

/**
 * A popover that holds a picker or an editor (docs/design/builder.md, Pickers and editors): 340px wide on
 * desktop, a bottom sheet with its scrim on phones. Escape and a click outside close it. It is drawn in
 * `body`, outside the card form, so Enter inside it never saves the card.
 */
/** Placement, first focus, Escape and a click outside: everything a panel does besides drawing itself. */
function usePanelBehavior(panel: RefObject<HTMLDivElement | null>, anchor: HTMLElement | null, onClose: () => void): void {
  const closing = useRef(onClose);
  useEffect(() => {
    closing.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const element = panel.current;
    if (element === null) {
      return undefined;
    }
    place(element, anchor);
    firstField(element)?.focus({ preventScroll: true });
    const observer = new ResizeObserver(() => place(element, anchor));
    observer.observe(element);
    return () => {
      observer.disconnect();
      // Closed by "تم" or "إزالة", the focus would be lost with the panel: it goes back to the pill.
      const active = document.activeElement;
      if (anchor?.isConnected === true && (active === document.body || element.contains(active))) {
        anchor.focus({ preventScroll: true });
      }
    };
  }, [panel, anchor]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        closing.current();
        if (anchor?.isConnected === true) {
          anchor.focus();
        }
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && panel.current?.contains(target) !== true && anchor?.contains(target) !== true) {
        closing.current();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [panel, anchor]);
}

export function Panel({ title, anchor, onClose, onBack, onDone, children }: PanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  usePanelBehavior(panel, anchor, onClose);
  const confirmOnEnter = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.defaultPrevented && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      onDone?.();
    }
  };

  return createPortal(
    <>
      <div aria-hidden="true" className="fixed inset-0 z-40 hidden backdrop-brightness-50 max-phone:block" />
      <div
        ref={panel}
        role="dialog"
        aria-labelledby={titleId}
        onKeyDown={confirmOnEnter}
        className="builder-panel fixed z-50 flex max-h-[min(540px,calc(100vh-24px))] w-85 flex-col rounded-md border border-seam-strong bg-panel max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:max-h-[82vh] max-phone:w-auto max-phone:rounded-t-sheet max-phone:rounded-b-none max-phone:border-b-0"
      >
        <div className="flex items-center gap-2 border-b border-seam px-3 py-2.5">
          {onBack !== undefined && (
            <IconButton label={t('builder.back')} onClick={onBack} className="-ms-1.5 size-option">
              <BuilderIcon name="back" className="rtl:rotate-0 ltr:rotate-180" />
            </IconButton>
          )}
          <h3 id={titleId} className="min-w-0 flex-1 text-control font-semibold text-pretty">
            {title}
          </h3>
          <IconButton label={t('builder.close')} onClick={onClose} className="size-option max-phone:size-10">
            <Icon name="close" size={16} />
          </IconButton>
        </div>
        {children}
      </div>
    </>,
    document.body,
  );
}

/** The scrolling middle of a panel. */
export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-auto py-2">{children}</div>;
}

interface FooterProps {
  /** "إزالة": the danger button at inline-start, only for a choice that exists. */
  onRemove?: () => void;
  onDone: () => void;
  doneDisabled?: boolean;
  doneLabel?: string;
}

/** "إزالة" at start and "تم" at end. A panel is its own region, so its "تم" does not compete with the header's save. */
export function PanelFooter({ onRemove, onDone, doneDisabled = false, doneLabel }: FooterProps) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-seam px-3 py-2.5">
      {onRemove === undefined ? <span /> : (
        <Button variant="danger" onClick={onRemove} className="max-phone:h-10">
          {t('builder.remove')}
        </Button>
      )}
      <Button variant="primary" onClick={onDone} disabled={doneDisabled} className="max-phone:h-10">
        {doneLabel ?? t('builder.done')}
      </Button>
    </div>
  );
}
