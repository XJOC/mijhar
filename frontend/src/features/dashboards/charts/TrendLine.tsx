import { useState, type PointerEvent } from 'react';

import type { Better } from '../../../api/types';
import { t } from '../../../i18n';
import { formatFixed } from './format';
import { changeRatio } from './kpi';
import type { KpiSeries } from './kpiSeries';
import { Figure, KpiChange } from './kpiParts';
import { useChartLook } from './theme';
import { markedPair, tipPlacement, trendFrame, trendPath, trendPoints, type TrendFrame, type TrendPoint } from './trend';
import { useSize } from './useSize';

interface DrawingProps {
  series: KpiSeries;
  frame: TrendFrame;
  points: (TrendPoint | null)[];
  /** The index of the marked point; the last one at rest. */
  marked: number;
}

/** The two compared points: the marked one filled, the one before hollow, joined by a dashed rule at the earlier height. */
function Pair({ points, marked }: Pick<DrawingProps, 'points' | 'marked'>) {
  const now = points[marked] ?? null;
  const before = points[marked - 1] ?? null;
  const last = points[points.length - 1] ?? null;
  return (
    <>
      {now !== null && before !== null && <line x1={before.x} x2={now.x} y1={before.y} y2={before.y} className="stroke-prev" strokeDasharray="2 3" />}
      {before !== null && <circle cx={before.x} cy={before.y} r={3.5} className="fill-panel stroke-prev" strokeWidth={1.75} />}
      {last !== null && marked !== points.length - 1 && <circle cx={last.x} cy={last.y} r={3} className="fill-series-1" />}
      {now !== null && <circle cx={now.x} cy={now.y} r={4.5} className="fill-series-1 stroke-panel" strokeWidth={2} />}
    </>
  );
}

/** From 120px tall, faint rules at the highest and lowest values with those values at the left. */
function Rules({ series, frame, points }: Omit<DrawingProps, 'marked'>) {
  const known = points.flatMap((point, index) => (point === null ? [] : [{ point, value: series.points[index]?.value ?? 0 }]));
  const top = known.reduce((best, one) => (one.value > best.value ? one : best), known[0] ?? { point: { x: 0, y: 0 }, value: 0 });
  const bottom = known.reduce((best, one) => (one.value < best.value ? one : best), top);
  return (
    <>
      {[
        { one: top, dy: -5 },
        { one: bottom, dy: 13 },
      ].map(({ one, dy }) => (
        <g key={dy}>
          <line x1={frame.padX} x2={frame.width - frame.padX} y1={one.point.y} y2={one.point.y} className="stroke-grid" />
          <text x={frame.padX} y={one.point.y + dy} className="fill-muted font-mono text-mono-small">
            {formatFixed(one.value, series.decimals)}
          </text>
        </g>
      ))}
    </>
  );
}

function TrendDrawing(props: DrawingProps) {
  const { frame, points, marked } = props;
  return (
    <svg width={frame.width} height={frame.height} aria-hidden="true" className="absolute inset-0 overflow-visible">
      {frame.rules && points.some((point) => point !== null) && <Rules series={props.series} frame={frame} points={points} />}
      <path d={trendPath(points)} fill="none" className="stroke-series-1" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <Pair points={points} marked={marked} />
    </svg>
  );
}

interface TipProps {
  series: KpiSeries;
  better: Better;
  frame: TrendFrame;
  points: (TrendPoint | null)[];
  marked: number;
}

/** Both values and the change, beside the compared pair and never over it. */
function TrendTip({ series, better, frame, points, marked }: TipProps) {
  const { dir } = useChartLook();
  const now = series.points[marked];
  const before = series.points[marked - 1];
  const nowAt = points[marked];
  const beforeAt = points[marked - 1];
  if (now === undefined || before === undefined || nowAt === null || nowAt === undefined || beforeAt === null || beforeAt === undefined) {
    return null;
  }
  const change = changeRatio(now.value, before.value);
  const place = tipPlacement({ x: nowAt.x, previousX: beforeAt.x, high: Math.min(nowAt.y, beforeAt.y) < frame.height / 2 }, frame);
  return (
    <div
      aria-hidden="true"
      style={{ [place.side === 'after' ? 'insetInlineStart' : 'insetInlineEnd']: place.offset, [place.edge]: 0 }}
      className="pointer-events-none absolute z-10 min-w-42 rounded-md border border-seam-strong bg-panel-2 px-2.75 py-2.25 text-label whitespace-nowrap"
    >
      <div dir={dir} className="flex flex-col gap-1">
        <p className="text-muted">{now.shown}</p>
        <p className="flex items-center justify-between gap-4 text-ink">
          <span dir="ltr" className="font-mono text-figure"><Figure cell={now.cell} money={series.money} /></span>
          {change !== null && <KpiChange change={change} better={better} />}
        </p>
        <p className="flex items-center justify-between gap-4 text-muted">
          <span>{t('kpi.versus')} {before.shown}</span>
          <span dir="ltr" className="font-mono text-figure"><Figure cell={before.cell} money={series.money} /></span>
        </p>
      </div>
    </div>
  );
}

interface TrendLineProps {
  series: KpiSeries;
  better: Better;
  /** The sentence for screen readers. */
  label: string;
}

/**
 * The whole series as a 1.75px accent line with no axes, in an LTR box so
 * time runs left to right. The last point and the one before it are marked;
 * hovering moves the pair (charts.md, "KPI over a time series").
 */
export function TrendLine({ series, better, label }: TrendLineProps) {
  const { ref, size } = useSize<HTMLDivElement>();
  const [hovered, setHovered] = useState<number | null>(null);
  const count = series.points.length;
  const frame = size === null ? null : trendFrame(size.width, size.height);
  const points = frame === null ? [] : trendPoints(series.points.map((point) => point.value), frame);
  const marked = hovered ?? count - 1;
  function onMove(event: PointerEvent<HTMLDivElement>) {
    if (frame !== null) {
      setHovered(markedPair(event.clientX - event.currentTarget.getBoundingClientRect().left, frame, count));
    }
  }
  return (
    <div
      ref={ref}
      dir="ltr"
      role="img"
      aria-label={label}
      onPointerMove={onMove}
      onPointerLeave={() => setHovered(null)}
      className="relative min-h-10 min-w-0 flex-1"
    >
      {frame !== null && <TrendDrawing series={series} frame={frame} points={points} marked={marked} />}
      {frame !== null && hovered !== null && <TrendTip series={series} better={better} frame={frame} points={points} marked={marked} />}
    </div>
  );
}
