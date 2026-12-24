import { lazy, Suspense, type ReactNode } from 'react';

import type { ChartType, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { hasPeriod, matchesMetric } from './AnalyticCard';
import type { QueryWidget } from './cardKind';
import { ChartSkeleton } from './charts/ChartSkeleton';
import { KpiCard, UnverifiedPeriod } from './charts/KpiCard';
import { ResultChart } from './charts/ResultChart';
import { MarkTable } from './MarkTable';

// Each new type loads when a card of its type shows, so none of them is in the
// first bundle (PROJECT_PLAN 2.17, rule 8). The line and the bar list stay
// with the cards they were built for.
const KpiSeriesCard = lazy(() => import('./charts/KpiSeriesCard').then((module) => ({ default: module.KpiSeriesCard })));
const ProgressCard = lazy(() => import('./charts/ProgressCard').then((module) => ({ default: module.ProgressCard })));
const GaugeCard = lazy(() => import('./charts/GaugeCard').then((module) => ({ default: module.GaugeCard })));
const HBarChart = lazy(() => import('./charts/HBarChart').then((module) => ({ default: module.HBarChart })));
const FunnelChart = lazy(() => import('./charts/FunnelChart').then((module) => ({ default: module.FunnelChart })));
const ComboChart = lazy(() => import('./charts/ComboChart').then((module) => ({ default: module.ComboChart })));

const PivotChart = lazy(() => import('./charts/PivotChart').then((module) => ({ default: module.PivotChart })));
const SankeyChart = lazy(() => import('./charts/SankeyChart').then((module) => ({ default: module.SankeyChart })));
const RegionChart = lazy(() => import('./charts/RegionChart').then((module) => ({ default: module.RegionChart })));
const WaterfallChart = lazy(() => import('./charts/WaterfallChart').then((module) => ({ default: module.WaterfallChart })));

const CHARTS = { combo: ComboChart, gauge: GaugeCard, sankey: SankeyChart, map: RegionChart, waterfall: WaterfallChart };

interface WidgetBodyProps {
  /** What the drawing reads; the editor's preview passes its unsaved card. */
  widget: Pick<QueryWidget, 'title' | 'chart_type' | 'visual_config' | 'width' | 'height' | 'shared_metric'>;
  result: QueryResult;
  /** Marks what takes the focus back once a retry has drawn it. */
  onReady?: (element: HTMLElement | null) => void;
}

/** The new card's code arrives on demand: until it does, the card shows placeholders in its own shape. */
function Loaded({ kind, children }: { kind: ChartType; children: ReactNode }) {
  return <Suspense fallback={<ChartSkeleton kind={kind} />}>{children}</Suspense>;
}

function SharedAmount({ widget, result, onReady }: WidgetBodyProps) {
  if (!matchesMetric(widget, result)) return <p role="alert" className="text-body text-ink-2">{t('cardSafety.metricUnavailable')}</p>;
  const { money } = widget.visual_config;
  return (
    <div ref={onReady} tabIndex={-1} className="flex flex-wrap items-baseline gap-x-2">
      <KpiCard result={result} money={money} />
      {money.length === 0 && <span className="text-control text-ink-2">{t('metricsUi.halala')}</span>}
    </div>
  );
}

function Kpi({ widget, result, onReady }: WidgetBodyProps) {
  const { visual_config: visual, title, height } = widget;
  if (visual.kpi_mode !== 'series') return <KpiCard result={result} money={visual.money} better={visual.better} />;
  const series = <KpiSeriesCard result={result} visual={visual} title={title} rows={height} />;
  return (
    <Loaded kind="kpi">
      {visual.period ? <div ref={onReady} tabIndex={-1} className="min-w-0">{series}</div> : series}
    </Loaded>
  );
}

/**
 * The drawing for the widget's chart type. The card has already handled an empty result. A period result must not
 * reach a table or another chart that would draw the raw days.
 */
export function WidgetBody(props: WidgetBodyProps) {
  const { widget, result } = props;
  const { chart_type: type, visual_config: visual, title, width: cols, height: rows } = widget;
  if (widget.shared_metric) return <SharedAmount {...props} />;
  if (hasPeriod(widget, result) && (type !== 'kpi' || visual.kpi_mode !== 'series' || !visual.period || !result.period)) return <UnverifiedPeriod />;
  switch (type) {
    case 'kpi':
      return <Kpi {...props} />;
    case 'combo':
    case 'gauge':
    case 'sankey':
    case 'map':
    case 'waterfall': {
      const Chart = CHARTS[type];
      return (
        <Loaded kind={type}>
          <Chart result={result} visual={visual} title={title} rows={rows} />
        </Loaded>
      );
    }
    case 'pivot':
      return (
        <Loaded kind={type}>
          <PivotChart result={result} visual={visual} title={title} rows={rows} onReady={props.onReady} />
        </Loaded>
      );
    case 'table':
      return <MarkTable result={result} columns={visual.table_columns} money={visual.money} category={visual.x} />;
    case 'progress':
      return (
        <Loaded kind={type}>
          <ProgressCard result={result} visual={visual} title={title} />
        </Loaded>
      );
    case 'hbar':
      return (
        <Loaded kind={type}>
          <HBarChart result={result} visual={visual} title={title} rows={rows} />
        </Loaded>
      );
    case 'funnel':
      return (
        <Loaded kind={type}>
          <FunnelChart result={result} visual={visual} rows={rows} />
        </Loaded>
      );
    case 'line':
    case 'bar':
    case 'area':
    case 'pie':
      return <ResultChart result={result} visual={visual} type={type} label={title} cols={cols} rows={rows} />;
  }
}
