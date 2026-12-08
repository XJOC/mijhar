import type { ReactNode } from 'react';

import type { QueryResult, Widget } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { KpiCard } from './charts/KpiCard';
import { ResultChart } from './charts/ResultChart';

interface WidgetBodyProps {
  /** What the drawing reads; the editor's preview passes its unsaved card. */
  widget: Pick<Widget, 'title' | 'chart_type' | 'visual_config' | 'height'>;
  result: QueryResult;
  /** When the result arrived, for a bar list's footer. */
  stamp?: ReactNode;
}

/** The drawing for the widget's chart type. The card has already handled an empty result. */
export function WidgetBody({ widget, result, stamp }: WidgetBodyProps) {
  switch (widget.chart_type) {
    case 'kpi':
      return <KpiCard result={result} money={widget.visual_config.money} />;
    case 'table':
      return <DataTable result={result} money={widget.visual_config.money} variant="card" />;
    case 'line':
    case 'bar':
    case 'area':
    case 'pie':
      return (
        <ResultChart
          result={result}
          visual={widget.visual_config}
          type={widget.chart_type}
          label={widget.title}
          rows={widget.height}
          stamp={stamp}
        />
      );
    default:
      return null;
  }
}
