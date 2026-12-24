import type { QueryResult, VisualConfig } from '../../../api/types';
import { ChartProblemView } from './ChartProblemView';
import { KpiCompare, KpiFigure } from './kpiParts';
import { computeKpiSeries, type KpiSeries } from './kpiSeries';
import { kpiSeriesText } from './readerText';
import { kpiLineMode } from './trend';
import { TrendLine } from './TrendLine';
import { useSize } from './useSize';

interface KpiSeriesCardProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's title, for the sentence screen readers get. */
  title: string;
  /** The card's height in board rows: it decides where the line goes. */
  rows: number;
}

/** The figure, and under it how it stands against the period before. */
function FigureBlock({ series, better }: { series: KpiSeries; better: 'up' | 'down' }) {
  const { last, previous, change } = series;
  return (
    <div className="flex min-w-0 flex-col">
      <KpiFigure cell={last.cell} money={series.money} />
      {previous !== null && change !== null && (
        <KpiCompare change={change} better={better} previous={previous.cell} money={series.money} period={previous.shown} />
      )}
    </div>
  );
}

function Body({ series, better, label, rows }: { series: KpiSeries; better: 'up' | 'down'; label: string; rows: number }) {
  const { ref, size } = useSize<HTMLDivElement>();
  const mode = size === null || series.points.length < 2 ? 'none' : kpiLineMode({ rows, ...size });
  const line = <TrendLine series={series} better={better} label={label} />;
  const figure = <FigureBlock series={series} better={better} />;
  let content = figure;
  // The trend runs to the cell's edges and foot, so it reads as the ground the figure stands on.
  if (mode === 'side') {
    content = (
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(184px,max-content)_minmax(0,1fr)] gap-5">
        {figure}
        <div className="-me-(--cell-x,0px) -mb-(--cell-b,0px) flex min-h-0 flex-col">{line}</div>
      </div>
    );
  } else if (mode === 'compact' || mode === 'below') {
    content = (
      <>
        {figure}
        <div className={`-mx-(--cell-x,0px) -mb-(--cell-b,0px) flex min-h-0 flex-1 flex-col ${mode === 'below' ? 'mt-5' : 'mt-2'}`}>{line}</div>
      </>
    );
  }
  return (
    <div
      ref={ref}
      role={mode === 'none' ? 'group' : undefined}
      aria-label={mode === 'none' ? label : undefined}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      {content}
    </div>
  );
}

/**
 * The KPI over a time series: the last period's figure and its change, with
 * the series drawn as a line when the cell has room (charts.md).
 */
export function KpiSeriesCard({ result, visual, title, rows }: KpiSeriesCardProps) {
  const computed = computeKpiSeries(result, visual);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const better = visual.better ?? 'up';
  return <Body series={computed.series} better={better} label={kpiSeriesText(title, computed.series, better)} rows={rows} />;
}
