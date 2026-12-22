import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { COMPARE_TEXT, Figure, KpiChange, KpiFigure } from './kpiParts';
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

/** The figure, and under it the change against the period before and that period's own figure. */
function FigureBlock({ series, better }: { series: KpiSeries; better: 'up' | 'down' }) {
  const { last, previous, change } = series;
  return (
    <div className="flex min-w-0 flex-col">
      <KpiFigure cell={last.cell} money={series.money} />
      {previous !== null && change !== null && (
        <p className={`mt-1.5 flex flex-wrap items-center [justify-content:var(--figure-align,flex-start)] gap-x-2.5 gap-y-0.5 text-muted ${COMPARE_TEXT}`}>
          <KpiChange change={change} better={better} />
          <span>
            {t('kpi.versus')}{' '}
            <span dir="ltr" className="font-mono">
              <Figure cell={previous.cell} money={series.money} />
            </span>{' '}
            {t('kpi.in')} {previous.shown}
          </span>
        </p>
      )}
    </div>
  );
}

function Ends({ series }: { series: KpiSeries }) {
  return (
    <div dir="ltr" className="mt-1 flex shrink-0 justify-between text-label-small text-muted">
      <span>{series.points[0]?.shown}</span>
      <span>{series.last.shown}</span>
    </div>
  );
}

function Body({ series, better, label, rows }: { series: KpiSeries; better: 'up' | 'down'; label: string; rows: number }) {
  const { ref, size } = useSize<HTMLDivElement>();
  const mode = size === null || series.points.length < 2 ? 'none' : kpiLineMode({ rows, ...size });
  const line = <TrendLine series={series} better={better} label={label} />;
  const figure = <FigureBlock series={series} better={better} />;
  let content = figure;
  if (mode === 'side') {
    content = (
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(184px,max-content)_minmax(0,1fr)] gap-5">
        {figure}
        <div className="flex min-h-0 flex-col">{line}</div>
      </div>
    );
  } else if (mode === 'compact' || mode === 'below') {
    content = (
      <>
        {figure}
        <div className="mt-2.5 flex min-h-0 flex-1 flex-col">{line}</div>
        {mode === 'below' && <Ends series={series} />}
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
