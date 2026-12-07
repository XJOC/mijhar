import { useId } from 'react';

import type { FilterValues, Widget } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { spanClass } from './grid';
import { useWidgetRun } from './useWidgetRun';
import { WidgetBody } from './WidgetBody';

interface WidgetCardProps {
  widget: Widget;
  filters: FilterValues;
}

/** One widget: it runs on its own, so a slow or failing widget leaves the others alone. */
export function WidgetCard({ widget, filters }: WidgetCardProps) {
  const run = useWidgetRun(widget.id, filters);
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className={`flex min-w-0 flex-col gap-3 rounded border border-border bg-surface-raised p-4 ${spanClass(widget.width)}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="font-semibold">
          {widget.title}
        </h2>
      </header>
      <ErrorBoundary fallback={(reset) => <FailureNotice message={t('widget.render_failed')} onRetry={reset} />}>
        <QueryView query={run} loading={<Skeleton lines={widget.chart_type === 'kpi' ? 2 : 8} />}>
          {(result) => <WidgetBody widget={widget} result={result} />}
        </QueryView>
      </ErrorBoundary>
    </section>
  );
}
