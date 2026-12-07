import { useMutation } from '@tanstack/react-query';
import { useId } from 'react';

import type { FilterValues, Widget } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { exportWidgetCsv } from './exportCsv';
import { ExportNotice } from './ExportNotice';
import { spanClass } from './grid';
import { useWidgetRun } from './useWidgetRun';
import { WidgetBody } from './WidgetBody';
import { WidgetHeader } from './WidgetHeader';

interface WidgetCardProps {
  widget: Widget;
  filters: FilterValues;
}

/** One widget: it runs on its own, so a slow or failing widget leaves the others alone. */
export function WidgetCard({ widget, filters }: WidgetCardProps) {
  const run = useWidgetRun(widget.id, filters);
  const exported = useMutation({ mutationFn: () => exportWidgetCsv(widget, filters) });
  const headingId = useId();
  const body = (
    <ErrorBoundary fallback={(reset) => <FailureNotice message={t('widget.render_failed')} onRetry={reset} />}>
      <QueryView query={run} loading={<Skeleton lines={widget.chart_type === 'kpi' ? 2 : 8} />}>
        {(result) => <WidgetBody widget={widget} result={result} />}
      </QueryView>
    </ErrorBoundary>
  );

  return (
    <section
      aria-labelledby={headingId}
      className={`flex min-w-0 flex-col gap-3 rounded border border-border bg-surface-raised p-4 ${spanClass(widget.width)}`}
    >
      <WidgetHeader
        title={widget.title}
        headingId={headingId}
        run={run}
        onExport={() => exported.mutate()}
        exporting={exported.isPending}
      />
      <ExportNotice exported={exported} />
      {widget.chart_type === 'kpi' ? (
        // A KPI beside a chart is stretched to the row's height; the value sits in the middle of it.
        <div className="flex flex-1 flex-col justify-center">{body}</div>
      ) : (
        body
      )}
    </section>
  );
}
