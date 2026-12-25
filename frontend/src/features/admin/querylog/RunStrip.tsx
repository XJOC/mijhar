import { useEffect, useState, type MouseEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';

import type { RunTick } from '../../../api/queryLog';
import { FLOATING } from '../../../components/menu';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { runStamp } from './logTime';
import { FAILED, seconds, STATUS_TONE, statusWord, stripAlt, type Tone } from './logWords';
import { Dot, Figures } from './marks';
import { columnOf, editColumn, indexAt, LARGE, SMALL, STRIP, tickHeight } from './stripGeometry';

interface RunStripProps {
  strip: readonly RunTick[];
  /** The database's time limit, which a full-height tick reaches. */
  limit: number;
  size: 'small' | 'large';
  now: Date;
  onPick: (runId: number) => void;
  /** The run the inspector shows. */
  ringed?: number;
  /** When the card was last edited, drawn between the runs around it. */
  editedAt?: string | null;
}

const FILL: Record<Tone, string> = { quiet: 'fill-prev', warn: 'fill-warn', down: 'fill-down' };

const BOX = { small: 'block h-6 w-40 @max-[760px]:w-28 @max-[640px]:h-5.5 @max-[640px]:w-35', large: 'block h-16 w-full' } as const;

interface Hover {
  index: number;
  /** The middle of the tick, and the strip's top and bottom, in the window. */
  x: number;
  top: number;
  bottom: number;
}

function Tip({ tick, at, now }: { tick: RunTick; at: Hover; now: Date }) {
  const [, createdAt, status, durationMs] = tick;
  const below = at.top < 84;
  // Kept off the window's edges by half its own width.
  const left = Math.min(Math.max(at.x, 104), window.innerWidth - 104);
  return createPortal(
    <div
      role="tooltip"
      style={{ left, top: below ? at.bottom + 8 : at.top - 8 }}
      className={`pointer-events-none fixed z-50 min-w-48 -translate-x-1/2 ${FLOATING} px-2.75 py-2.25 text-label ${below ? '' : '-translate-y-full'}`}
    >
      <div className="mb-1 text-muted">
        <Figures text={runStamp(createdAt, now)} small />
      </div>
      <div className="flex justify-between gap-4 whitespace-nowrap">
        <Dot tone={STATUS_TONE[status]}>{statusWord(status)}</Dot>
        <span>
          <Figures text={fill(t('querylog.seconds'), { time: seconds(durationMs) })} small />
        </span>
      </div>
    </div>,
    document.body,
  );
}

/** The tick under the pointer: it turns ink and shows its tooltip, until the pointer leaves or the page scrolls. */
function useTickHover(count: number) {
  const [hover, setHover] = useState<Hover | null>(null);
  const shown = hover !== null;
  useEffect(() => {
    if (!shown) {
      return undefined;
    }
    const hide = () => setHover(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [shown]);
  const under = (event: MouseEvent<SVGSVGElement>): Hover | null => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = indexAt((event.clientX - box.left) / box.width, count);
    return index === null ? null : { index, x: box.left + ((columnOf(index, count) + 0.5) / STRIP) * box.width, top: box.top, bottom: box.bottom };
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'mouse') {
      setHover(under(event));
    }
  };
  return { hover, under, move, leave: () => setHover(null) };
}

/** A card's last 40 runs, oldest at the left (DESIGN.md, The Run Strip Rule). The words beside it say the same. */
export function RunStrip({ strip, limit, size, now, onPick, ringed, editedAt = null }: RunStripProps) {
  const measure = size === 'small' ? SMALL : LARGE;
  const { column, bar, height } = measure;
  const width = STRIP * column;
  const { hover, under, move, leave } = useTickHover(strip.length);
  const edit = editColumn(strip, editedAt);
  const ring = strip.findIndex(([id]) => id === ringed);
  const pick = (event: MouseEvent<SVGSVGElement>) => {
    const tick = under(event);
    const id = tick === null ? undefined : strip[tick.index]?.[0];
    if (id !== undefined) {
      // The row under the strip would select its card instead.
      event.stopPropagation();
      onPick(id);
    }
  };
  const hovered = hover === null ? undefined : strip[hover.index];
  const failed = strip.filter(([, , status]) => FAILED.has(status)).length;
  return (
    <span dir="ltr" className="block">
      <svg viewBox={`0 0 ${String(width)} ${String(height)}`} preserveAspectRatio="none" aria-hidden="true" className={`cursor-pointer overflow-visible ${BOX[size]}`} onPointerMove={move} onPointerLeave={leave} onClick={pick}>
        {/* The whole box takes the pointer, between the ticks too. */}
        <rect width={width} height={height} className="fill-transparent" />
        <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} vectorEffect="non-scaling-stroke" className="stroke-seam" />
        <line x1={0} x2={width} y1={height / 2} y2={height / 2} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" className="stroke-seam-strong" />
        {strip.map(([id, , status, durationMs], index) => {
          const tall = tickHeight(FAILED.has(status), durationMs, limit, measure);
          return <rect key={id} x={columnOf(index, strip.length) * column + (column - bar) / 2} y={height - tall} width={bar} height={tall} className={hover?.index === index ? 'fill-ink' : FILL[STATUS_TONE[status]]} />;
        })}
        {edit !== null && <line x1={edit * column} x2={edit * column} y1={0} y2={height} strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="stroke-ink-2" />}
        {ring >= 0 && <rect x={columnOf(ring, strip.length) * column + 0.5} y={0.5} width={column - 1} height={height - 1} strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="fill-none stroke-accent" />}
      </svg>
      <span className="sr-only">{stripAlt(strip.length, failed)}</span>
      {hover !== null && hovered !== undefined && <Tip tick={hovered} at={hover} now={now} />}
    </span>
  );
}
