/*
 * What arrange mode draws over a card: the grip, the resize corner, the state of a selected, held or landing
 * card, and in the blueprint view a drawing of its kind and size in place of its data.
 */
import type { PointerEventHandler } from 'react';

import type { Widget } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { widthLabel } from '../../../i18n/list';
import { cardGlyph, cardTypeLabel } from '../../editor/cardLabels';
import type { Box } from './placement';

export type CardState = 'idle' | 'selected' | 'picked' | 'landing';

export interface OverlayProps {
  widget: Widget;
  title: string;
  box: Box;
  state: CardState;
  resizing: boolean;
  spaced: boolean;
  /** The blueprint view. */
  plan: boolean;
  /** The card stands on the brand's colour. */
  lead: boolean;
  onCorner: PointerEventHandler<HTMLSpanElement>;
}

const WASH: Record<CardState, string> = {
  idle: '',
  selected: 'inset-ring inset-ring-accent',
  picked: 'bg-accent/7 inset-ring-2 inset-ring-accent',
  landing: 'bg-accent/12 inset-ring inset-ring-accent',
};

// One drawing per kind of card, in the quiet seam: lines, bars, rows, a figure, a ring.
const SILHOUETTE: Record<string, string> = {
  line: 'M0 32 18 26 34 29 52 18 70 22 88 12 104 15 120 6',
  bars: 'M120 6H30M120 17H58M120 28H84',
  table: 'M0 6H120M0 16H120M0 26H120M0 36H120',
  kpi: 'M120 14H62',
};

function Silhouette({ widget }: { widget: Widget }) {
  const glyph = cardGlyph(widget);
  const path = SILHOUETTE[glyph];
  if (path === undefined) {
    return <span className="flex-1" />;
  }
  const blocks = glyph === 'bars' || glyph === 'kpi';
  return (
    <span className="min-h-0 flex-1 text-seam-strong">
      {/* Bars and the figure hang from the inline start; time in a line chart runs left to right in either direction. */}
      <svg viewBox="0 0 120 40" preserveAspectRatio={glyph === 'kpi' ? 'xMaxYMid meet' : 'none'} aria-hidden="true" className={`block size-full ${blocks ? 'ltr:-scale-x-100' : ''}`}>
        {/* Lines and rules keep their weight however large the card is; the blocks of bars scale with it. */}
        <path d={path} fill="none" stroke="currentColor" {...(blocks ? { strokeWidth: 6 } : { strokeWidth: 2, vectorEffect: 'non-scaling-stroke' })} />
      </svg>
    </span>
  );
}

function Blueprint({ widget, title, box, spaced }: Pick<OverlayProps, 'widget' | 'title' | 'box' | 'spaced'>) {
  const frame = spaced ? 'rounded-sheet' : 'outline-1 outline-seam';
  return (
    <div className={`absolute inset-0 flex flex-col gap-1 overflow-hidden bg-[color-mix(in_oklab,var(--color-panel)_85%,var(--color-bg))] px-3.5 pt-3 pb-3.5 ${frame}`}>
      <span className="truncate ps-5 text-title-card font-semibold">{title}</span>
      {!box.heading && (
        <>
          <span className="flex items-center gap-1.5 text-label text-muted">
            <Icon name={cardGlyph(widget)} size={16} />
            {t(cardTypeLabel(widget))}
          </span>
          <Silhouette widget={widget} />
          <span className="self-start text-label font-medium text-ink-2">
            {widthLabel(box.width)} × {box.height}
          </span>
        </>
      )}
    </div>
  );
}

function Grip({ on }: { on: boolean }) {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" className={`pointer-events-none absolute start-2.5 top-3.5 fill-current ${on ? 'text-accent-text' : 'text-muted'}`}>
      {[3, 8, 13].map((y) => [2.5, 7.5].map((x) => <circle key={`${String(x)}-${String(y)}`} cx={x} cy={y} r="1.4" />))}
    </svg>
  );
}

/**
 * The resize grip, at the trailing corner in either reading direction. It stands on the card's own ground, so it never
 * lies across a date or a total under it.
 */
function Corner({ on, spaced, plan, onPointerDown }: { on: boolean; spaced: boolean; plan: boolean; onPointerDown: PointerEventHandler<HTMLSpanElement> }) {
  return (
    <span
      data-corner=""
      aria-hidden="true"
      onPointerDown={onPointerDown}
      className={`group absolute end-0 bottom-0 grid size-control cursor-nesw-resize touch-none place-items-end hover:text-accent-text ltr:cursor-nwse-resize ${on ? 'text-accent-text' : 'text-muted'}`}
    >
      <span className={`grid size-tool place-items-center rounded-ss-md group-hover:bg-panel-2 ${plan ? '' : 'bg-panel'} ${spaced ? 'rounded-ee-sheet' : ''}`}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="ltr:-scale-x-100">
          <path d="M2 3v9h9M6 3v5h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </span>
  );
}

export function CardOverlay({ widget, title, box, state, resizing, spaced, plan, lead, onCorner }: OverlayProps) {
  const chosen = state === 'selected';
  const ring = spaced && chosen ? 'border border-accent' : WASH[state];
  return (
    <>
      {plan && <Blueprint widget={widget} title={title} box={box} spaced={spaced} />}
      <span aria-hidden="true" className={`pointer-events-none absolute inset-0 ${spaced ? 'rounded-sheet' : ''} ${ring}`} />
      <span className={lead && !plan ? 'on-field' : undefined}>
        <Grip on={chosen} />
        {!box.heading && <Corner on={chosen} spaced={spaced} plan={plan} onPointerDown={onCorner} />}
      </span>
      {resizing && (
        <span className="pointer-events-none absolute end-8 bottom-2 rounded-xs border border-seam-strong bg-panel-2 px-1.75 text-label-small font-medium text-ink">
          {widthLabel(box.width)} × {box.height}
        </span>
      )}
    </>
  );
}
