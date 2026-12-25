import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

import type { Better } from '../../../api/types';
import { FLOATING } from '../../../components/menu';
import { t } from '../../../i18n';
import { BarValue, useOnStage } from './BarList';
import { formatCell } from './format';
import { shortFigure } from './hbar';
import { changeRatio } from './kpi';
import type { KpiSeries } from './kpiSeries';
import { Figure, KpiChange } from './kpiParts';
import { wordWidth } from './plotFace';
import { useChartLook } from './theme';
import { markedPair, peakOf, tipPlacement, trendFrame, trendMass, trendNames, trendPath, trendPoints, type TrendFrame, type TrendPoint } from './trend';
import { useSize } from './useSize';

interface DrawingProps {
  series: KpiSeries;
  frame: TrendFrame;
  points: (TrendPoint | null)[];
  /** The index of the point under the pointer; null at rest. */
  marked: number | null;
}

/** Under the pointer, the point it is on filled and the one before hollow, joined by a dashed rule at the earlier height. */
function Pair({ points, marked }: { points: DrawingProps['points']; marked: number }) {
  const now = points[marked] ?? null;
  const before = points[marked - 1] ?? null;
  return (
    <>
      {now !== null && before !== null && <line x1={before.x} x2={now.x} y1={before.y} y2={before.y} className="stroke-prev" strokeDasharray="2 3" />}
      {before !== null && <circle cx={before.x} cy={before.y} r={3.5} className="fill-panel stroke-prev" strokeWidth={1.75} />}
      {now !== null && <circle cx={now.x} cy={now.y} r={5} className="fill-series-1 stroke-panel" strokeWidth={2} />}
    </>
  );
}

function TrendDrawing({ series, frame, points, marked }: DrawingProps) {
  const { theme } = useChartLook();
  const measure = wordWidth(theme);
  return (
    <svg width={frame.width} height={frame.height} aria-hidden="true" className="absolute inset-0 overflow-visible">
      <path d={trendMass(points, frame.height)} className="fill-series-1/16 in-[[data-lead],[data-figure]]:fill-pale" />
      {/* On the brand's field the body is enough; on a plain card its edge is the series' colour. */}
      <path d={trendPath(points)} fill="none" className="stroke-series-1 in-[[data-lead],[data-figure]]:hidden" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {trendNames(series.points, frame, (name) => measure(name, false)).map(({ name, x }) => (
        // The box is LTR for its time axis; "8 نوفمبر" still reads from its own side.
        <text key={x} direction={theme.dir} x={x} y={frame.height - 14} textAnchor="middle" className="fill-ink-2 text-label-small">
          {name}
        </text>
      ))}
      {marked !== null && <Pair points={points} marked={marked} />}
    </svg>
  );
}

interface TipProps {
  series: KpiSeries;
  better: Better;
  frame: TrendFrame;
  points: (TrendPoint | null)[];
  marked: number;
  plot: RefObject<HTMLElement | null>;
}

/** Both values and the change, beside the compared pair and never over it. It stands in the top layer, where a small card cannot cut it. */
function TrendTip({ series, better, frame, points, marked, plot }: TipProps) {
  const { dir } = useChartLook().theme;
  const tip = useRef<HTMLDivElement>(null);
  const now = series.points[marked];
  const before = series.points[marked - 1];
  const nowAt = points[marked] ?? null;
  const beforeAt = points[marked - 1] ?? null;
  useLayoutEffect(() => {
    const element = tip.current;
    if (element === null || plot.current === null || nowAt === null || beforeAt === null) {
      return;
    }
    if (!element.matches(':popover-open')) {
      element.showPopover();
    }
    const pair = { x: nowAt.x, previousX: beforeAt.x, high: Math.min(nowAt.y, beforeAt.y) < frame.height / 2 };
    const place = tipPlacement(pair, plot.current.getBoundingClientRect(), element.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
    element.style.left = `${String(place.left)}px`;
    element.style.top = `${String(place.top)}px`;
  });
  if (now === undefined || before === undefined || nowAt === null || beforeAt === null) {
    return null;
  }
  const change = changeRatio(now.value, before.value);
  return (
    <div
      ref={tip}
      popover="manual"
      aria-hidden="true"
      className={`pointer-events-none fixed inset-auto m-0 min-w-42 ${FLOATING} px-2.75 py-2.25 text-label whitespace-nowrap`}
    >
      <div dir={dir} className="flex flex-col gap-1">
        <p className="text-muted">{now.shown}</p>
        <p className="flex items-center justify-between gap-4 text-ink">
          <span dir="ltr" className="font-figure text-figure font-semibold"><Figure cell={now.cell} money={series.money} /></span>
          {change !== null && <KpiChange change={change} better={better} />}
        </p>
        <p className="flex items-center justify-between gap-4 text-muted">
          <span>{t('kpi.versus')} {before.shown}</span>
          <span dir="ltr" className="font-figure text-figure"><Figure cell={before.cell} money={series.money} /></span>
        </p>
      </div>
    </div>
  );
}

/** Which period was the highest and how much, above its point. It slides along its own width, so it never leaves the plot. */
function PeakTag({ series, frame, points, peak }: { series: KpiSeries; frame: TrendFrame; points: (TrendPoint | null)[]; peak: number }) {
  const { dir } = useChartLook().theme;
  const highest = series.points[peak];
  const at = points[peak];
  if (highest === undefined || at === undefined || at === null) {
    return null;
  }
  const share = at.x / frame.width;
  return (
    <>
      <span
        aria-hidden="true"
        style={{ insetInlineStart: at.x, top: at.y }}
        className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-panel bg-series-1"
      />
      <div
        aria-hidden="true"
        style={{ insetInlineStart: `calc(0.75rem + ${share.toFixed(4)} * (100% - 1.5rem))`, bottom: frame.height - at.y + 12, transform: `translateX(${(-100 * share).toFixed(2)}%)` }}
        className="pointer-events-none absolute rounded-md bg-ink px-3 py-1.5 text-label whitespace-nowrap text-panel"
      >
        <p dir={dir}>
          {t('kpi.highest').replace('{period}', highest.shown)}{' '}
          <span dir="ltr" className="inline-block font-figure font-semibold">
            <BarValue text={shortFigure(formatCell(highest.cell), highest.value, highest.value ?? 0)} money={series.money} />
          </span>
        </p>
      </div>
    </>
  );
}

/**
 * The marked point: the one under the pointer. A finger is over nothing once it lifts, so what it pressed stays marked
 * until it presses elsewhere; one that scrolls the page marks nothing. A scroll takes the plot from under the mark's words.
 */
function useMarked(plot: RefObject<HTMLElement | null>, pointAt: (x: number) => number | null) {
  const [marked, setMarked] = useState<number | null>(null);
  const shown = marked !== null;
  useEffect(() => {
    if (!shown) {
      return undefined;
    }
    const clear = () => setMarked(null);
    const onPress = (event: Event) => {
      if (event.target instanceof Node && plot.current?.contains(event.target) !== true) {
        clear();
      }
    };
    document.addEventListener('pointerdown', onPress);
    window.addEventListener('scroll', clear, true);
    return () => {
      document.removeEventListener('pointerdown', onPress);
      window.removeEventListener('scroll', clear, true);
    };
  }, [plot, shown]);
  const mark = (event: PointerEvent<HTMLElement>) => setMarked(pointAt(event.clientX - event.currentTarget.getBoundingClientRect().left));
  const handlers = {
    onPointerMove: (event: PointerEvent<HTMLElement>) => event.pointerType !== 'touch' && mark(event),
    onPointerUp: mark,
    onPointerLeave: (event: PointerEvent<HTMLElement>) => event.pointerType !== 'touch' && setMarked(null),
  };
  return { marked, handlers };
}

interface TrendLineProps {
  series: KpiSeries;
  better: Better;
  /** The sentence for screen readers. */
  label: string;
}

/**
 * The whole series as a body with no axes, in an LTR box so time runs left to
 * right. It is context for the figure, so on a board it carries no marks at rest, and on
 * the answer stage only its highest point is named; hovering, or a finger's press, marks a point and the one
 * before it (charts.md, "KPI over a time series").
 */
export function TrendLine({ series, better, label }: TrendLineProps) {
  const { ref, size } = useSize<HTMLDivElement>();
  const onStage = useOnStage(ref);
  const count = series.points.length;
  const values = series.points.map((point) => point.value);
  const peak = peakOf(values);
  const frame = size === null ? null : trendFrame(size.width, size.height, onStage && peak !== null);
  const points = frame === null ? [] : trendPoints(values, frame);
  const { marked, handlers } = useMarked(ref, (x) => (frame === null ? null : markedPair(x, frame, count)));
  return (
    <div
      ref={ref}
      dir="ltr"
      role="img"
      aria-label={label}
      {...handlers}
      className="relative min-h-6 min-w-0 flex-1"
    >
      {frame !== null && <TrendDrawing series={series} frame={frame} points={points} marked={marked} />}
      {frame?.tagged === true && peak !== null && marked === null && <PeakTag series={series} frame={frame} points={points} peak={peak} />}
      {frame !== null && marked !== null && <TrendTip series={series} better={better} frame={frame} points={points} marked={marked} plot={ref} />}
    </div>
  );
}
