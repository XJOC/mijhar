import { lazy, Suspense, type ReactNode } from 'react';

import type { ChartType, QueryResult } from '../../api/types';
import type { QueryWidget } from './cardKind';
import { ChartSkeleton } from './charts/ChartSkeleton';
import { KpiCard } from './charts/KpiCard';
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

const CHARTS = { combo: ComboChart, gauge: GaugeCard, pivot: PivotChart, sankey: SankeyChart, map: RegionChart, waterfall: WaterfallChart };

interface WidgetBodyProps {
  /** What the drawing reads; the editor's preview passes its unsaved card. */
  widget: Pick<QueryWidget, 'title' | 'chart_type' | 'visual_config' | 'width' | 'height'>;
  result: QueryResult;
  /** When the result arrived, for a bar list's footer. */
  stamp?: ReactNode;
}

/** The new card's code arrives on demand: until it does, the card shows placeholders in its own shape. */
function Loaded({ kind, children }: { kind: ChartType; children: ReactNode }) {
  return <Suspense fallback={<ChartSkeleton kind={kind} />}>{children}</Suspense>;
}

/** The drawing for the widget's chart type. The card has already handled an empty result. */
export function WidgetBody({ widget, result, stamp }: WidgetBodyProps) {
  const { chart_type: type, visual_config: visual, title, width: cols, height: rows } = widget;
  switch (type) {
    case 'kpi':
      return visual.kpi_mode === 'series' ? (
        <Loaded kind={type}>
          <KpiSeriesCard result={result} visual={visual} title={title} rows={rows} />
        </Loaded>
      ) : (
        <KpiCard result={result} money={visual.money} better={visual.better} />
      );
    case 'combo':
    case 'gauge':
    case 'pivot':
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
          <HBarChart result={result} visual={visual} title={title} rows={rows} stamp={stamp} />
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
      return <ResultChart result={result} visual={visual} type={type} label={title} cols={cols} rows={rows} stamp={stamp} />;
  }
}
