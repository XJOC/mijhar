/*
 * What arrange mode draws over a card: the grip, the resize corner, the state of a selected, held or landing
 * card, and in the blueprint view a drawing of its kind and size in place of its data.
 */
import type { PointerEventHandler } from 'react';

import type { Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { widthLabel } from '../../../i18n/list';
import { cardTypeLabel } from '../../editor/cardLabels';
import { CardSign } from '../CardSign';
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

function Blueprint({ widget, title, box, spaced }: Pick<OverlayProps, 'widget' | 'title' | 'box' | 'spaced'>) {
  const frame = spaced ? 'rounded-sheet' : 'outline-1 outline-seam';
  return (
    <div className={`absolute inset-0 flex flex-col gap-1 overflow-hidden bg-[color-mix(in_oklab,var(--color-panel)_85%,var(--color-bg))] px-3.5 pt-3 pb-3.5 ${frame}`}>
      <span className="truncate ps-5 text-title-card font-semibold">{title}</span>
      {!box.heading && (
        <>
          <span className="ps-5 text-label text-muted">{t(cardTypeLabel(widget))}</span>
          <span className="grid min-h-0 flex-1 place-items-center">
            <CardSign widget={widget} size={36} className="text-muted opacity-60" />
          </span>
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
 * The resize corner, at the trailing end in either reading direction: the card's own edge drawn thick, as on a photo
 * being cropped, so it never lies over a date or a total written near it.
 */
function Corner({ on, spaced, onPointerDown }: { on: boolean; spaced: boolean; onPointerDown: PointerEventHandler<HTMLSpanElement> }) {
  const mark = `after:absolute after:end-0 after:bottom-0 after:size-5 after:border-e-3 after:border-b-3 after:border-current ${spaced ? 'after:rounded-ee-sheet' : ''}`;
  return (
    <span
      data-corner=""
      aria-hidden="true"
      onPointerDown={onPointerDown}
      className={`absolute end-0 bottom-0 size-control cursor-nesw-resize touch-none hover:text-accent-text ltr:cursor-nwse-resize ${on ? 'text-accent-text' : 'text-muted'} ${mark}`}
    />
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
        {!box.heading && <Corner on={chosen} spaced={spaced} onPointerDown={onCorner} />}
      </span>
      {resizing && (
        <span className="pointer-events-none absolute end-8 bottom-2 rounded-xs border border-seam-strong bg-panel-2 px-1.75 text-label-small font-medium text-ink">
          {widthLabel(box.width)} × {box.height}
        </span>
      )}
    </>
  );
}
