import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { Button, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { t } from '../../i18n';
import { BuilderIcon } from './builderIcons';
import './builder.css';

const PHONE = '(max-width: 760px)';
const GAP_PX = 8;
const EDGE_PX = 12;
const MIN_ROOM = 320;
const LIST_ROOM = 420;

type AnchorBox = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Choose a side independently of result height, so filtering never flips the picker. */
export function panelPosition(pill: AnchorBox, rtl: boolean, width: number, height: number, panelWidth: number) {
  const below = height - pill.bottom - GAP_PX - EDGE_PX;
  const above = pill.top - GAP_PX - EDGE_PX;
  if (pill.bottom <= 0 || pill.top >= height) return null;
  const first = rtl ? width - pill.right : pill.left;
  const beside = (side: 'after' | 'before', start: number) => ({ start, side, tip: (pill.top + pill.bottom - height) / 2, room: height - 2 * EDGE_PX });
  // Over what follows the pill, and not over the steps above it.
  const after = (rtl ? width - pill.left : pill.right) + GAP_PX;
  if (below < LIST_ROOM && after + panelWidth <= width - EDGE_PX) return beside('after', after);
  if (Math.max(above, below) < LIST_ROOM) {
    const before = first - GAP_PX - panelWidth;
    if (before >= EDGE_PX) return beside('before', before);
    if (Math.max(above, below) < MIN_ROOM) return null;
  }
  const up = below < Math.min(LIST_ROOM, above);
  const start = Math.max(EDGE_PX, Math.min(first, width - panelWidth - EDGE_PX));
  const center = first + (pill.right - pill.left) / 2;
  const tip = Math.max(16, Math.min(center - start, panelWidth - 16));
  return { start, tip, side: up ? 'above' : 'below', room: up ? above : below };
}

function place(panel: HTMLElement, anchor: HTMLElement | null): void {
  const position = anchor?.isConnected && !window.matchMedia(PHONE).matches
    ? panelPosition(anchor.getBoundingClientRect(), getComputedStyle(panel).direction === 'rtl',
      document.documentElement.clientWidth, window.innerHeight, panel.offsetWidth)
    : null;
  if (!position) {
    delete panel.dataset.side;
    return;
  }
  panel.dataset.side = position.side;
  panel.style.setProperty('--panel-start', `${String(position.start)}px`);
  panel.style.setProperty('--panel-tip', `${String(position.tip)}px`);
  panel.style.setProperty('--panel-room', `${String(position.room)}px`);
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
  const field = panel.querySelector<HTMLElement>('input:not([type=radio]):not([type=checkbox]), select, [aria-checked=true], [aria-pressed=true], [data-first]');
  const option = panel.querySelector<HTMLElement>('[data-option]');
  // On a phone a search would bring up the keyboard over the very list it searches, here or still on its way.
  const covers = field?.dataset.search !== undefined && window.matchMedia(PHONE).matches;
  return covers ? option : (field ?? option);
}

function watchPosition(element: HTMLElement, anchor: HTMLElement | null) {
  const update = () => place(element, anchor);
  const size = () => {
    element.style.removeProperty('--picker-height');
    update();
    // Keep the search box under the pointer when filtering down to one or zero results.
    if (element.querySelector(':scope > label > input')) {
      element.style.setProperty('--picker-height', `${String(element.offsetHeight)}px`);
    }
  };
  size();
  const onScroll = (event: Event) => {
    if (!(event.target instanceof Node && element.contains(event.target))) update();
  };
  const observer = new ResizeObserver(update);
  observer.observe(element);
  if (anchor) observer.observe(anchor);
  window.addEventListener('resize', size);
  document.addEventListener('scroll', onScroll, true);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', size);
    document.removeEventListener('scroll', onScroll, true);
  };
}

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
    const stop = watchPosition(element, anchor);
    firstField(element)?.focus({ preventScroll: true });
    return () => {
      stop();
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

/** The panel sits at the end of the page, so a Tab past its last control would leave the question for the browser. */
function keepTabInside(panel: HTMLElement, event: KeyboardEvent): void {
  const stops = Array.from(panel.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]'))
    .filter((item) => !item.matches(':disabled') && item.tabIndex >= 0 && item.getClientRects().length > 0);
  const [first] = stops;
  const last = stops.at(-1);
  if (first === undefined || last === undefined) return;
  if (event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

export function Panel({ title, anchor, onClose, onBack, onDone, children }: PanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  usePanelBehavior(panel, anchor, onClose);
  const onPanelKey = (event: KeyboardEvent) => {
    if (event.key === 'Tab' && panel.current !== null) keepTabInside(panel.current, event);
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
        onKeyDown={onPanelKey}
        className={`builder-panel fixed z-50 flex w-96 sheet:w-102 flex-col ${FLOATING} max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:max-h-[82dvh] max-phone:w-auto max-phone:rounded-t-sheet max-phone:rounded-b-none max-phone:border-b-0`}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-seam px-3 py-2.5">
          {onBack !== undefined && (
            <IconButton label={t('builder.back')} onClick={onBack} className="-ms-1.5 size-option">
              <BuilderIcon name="back" className="rtl:rotate-0 ltr:rotate-180" />
            </IconButton>
          )}
          <h3 id={titleId} className="min-w-0 flex-1 text-control font-semibold text-pretty wrap-anywhere">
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
  return <div className="grid min-h-0 grow grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-1 overflow-y-auto overscroll-contain py-2">{children}</div>;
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
    <div className="flex shrink-0 items-center justify-between gap-2 border-t border-seam px-3 py-2.5">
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
