import { useContext } from 'react';

import type { KpiPeriodOptions, PeriodConfig, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { isDateText } from '../../builder/validateText';
import { parseDateValue } from '../../mail/relativeDates';
import { CardContext, DrillContext, type DrillApi } from '../drillContext';
import { findPeriod } from '../period';
import { ChartProblemView } from './ChartProblemView';
import { UnverifiedPeriod } from './KpiCard';
import { Figure, KpiChange, KpiFigure } from './kpiParts';
import type { KpiPeriods } from './kpiPeriods';
import { computeKpiSeries, type KpiSeries } from './kpiSeries';
import { PeriodComparison } from './PeriodComparison';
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
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-label text-muted">
          <KpiChange change={change} better={better} />
          <span>
            {t('kpi.versus')}{' '}
            <span dir="ltr" className="font-mono text-figure">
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

// ISO civil dates use UTC day indices here, independent of the reader's clock.
function sameEnd(inclusive: string, exclusive: string): boolean {
  return isDateText(inclusive) && isDateText(exclusive) && Date.parse(exclusive) - Date.parse(inclusive) === 86_400_000;
}

function matchesPeriod(visual: VisualConfig, options: KpiPeriodOptions, board: DrillApi | null): boolean {
  const saved = visual.period;
  if (!saved || visual.kpi_mode !== 'series' || visual.click !== 'off') return false;
  if (visual.board_link !== undefined || visual.pivot_levels !== undefined) return false;
  if (visual.money.some((column) => column !== visual.y[0])) return false;
  if (!saved.from?.trim() || !saved.to?.trim() || saved.from === saved.to) return false;
  if (saved.comparison !== options.comparison || saved.time_zone !== options.timeZone) return false;
  if (!options.coverage || options.coverage.start !== saved.coverage_start) return false;
  if (!sameEnd(saved.coverage_end, options.coverage.endExclusive)) return false;
  if (board && !matchesSelection(board, saved, options)) return false;
  if (saved.comparison === 'custom') {
    return !!saved.custom_start && saved.custom_start === options.customStart;
  }
  return saved.custom_start === undefined && options.customStart === undefined;
}

// Only the server resolves relative dates. Fixed dates can also be checked against the active board.
function matchesSelection({ filters, applied }: DrillApi, saved: PeriodConfig, options: KpiPeriodOptions): boolean {
  const pair = findPeriod(filters);
  if (!pair || pair.from.name !== saved.from || pair.to.name !== saved.to) return false;
  const from = applied[saved.from];
  const to = applied[saved.to];
  if (from?.length !== 1 || to?.length !== 1) return false;
  const start = parseDateValue(from);
  const end = parseDateValue(to);
  if (start.kind === 'none' || end.kind === 'none') return false;
  if (start.kind === 'fixed' && start.date !== options.start) return false;
  return end.kind !== 'fixed' || sameEnd(end.date, options.endExclusive);
}

function PeriodCaption({ periods, options }: { periods: KpiPeriods; options: KpiPeriodOptions }) {
  if (!('current' in periods) || periods.current === null) return null;
  const zone = t(options.timeZone === 'UTC' ? 'timeView.utc' : 'timeView.riyadh');
  const end = periods.currentRange.endExclusive;
  // A closed Feb 29 can also shorten an annual comparison without today being in progress.
  const clipped = end < options.endExclusive && !(periods.excluded.includes(end) && sameEnd(end, options.endExclusive));
  return (
    <p className="mb-1 wrap-anywhere text-label text-ink-2">
      {t(`timeView.${options.comparison}`).replace('{zone}', zone)}
      {clipped && <span className="block">{t('timeView.clipped')}</span>}
    </p>
  );
}

function PeriodResult({ result, visual }: Pick<KpiSeriesCardProps, 'result' | 'visual'>) {
  const card = useContext(CardContext);
  const board = useContext(DrillContext);
  const options = result.period;
  if (!options || !matchesPeriod(visual, options, card.id === null ? null : board)) return <UnverifiedPeriod />;
  if (result.columns.length !== 2 || result.rows.some((row) => row.length !== 2)) {
    return <ChartProblemView problem={{ kind: 'kpi_series_columns' }} />;
  }
  const computed = computeKpiSeries(result, visual, options);
  if (!computed.ok) return <ChartProblemView problem={computed.problem} />;
  const { periods, money, decimals } = computed;
  return (
    <>
      <PeriodCaption periods={periods} options={options} />
      <PeriodComparison periods={periods} money={money} decimals={decimals} />
    </>
  );
}

/** Only a series with no period on either side may compare its last two points. */
export function KpiSeriesCard({ result, visual, title, rows }: KpiSeriesCardProps) {
  if (visual.period !== undefined || result.period !== undefined) {
    return <PeriodResult result={result} visual={visual} />;
  }
  const computed = computeKpiSeries(result, visual);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const better = visual.better ?? 'up';
  return <Body series={computed.series} better={better} label={kpiSeriesText(title, computed.series, better)} rows={rows} />;
}
