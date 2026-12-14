import type { UseQueryResult } from '@tanstack/react-query';

import type { QueryResult } from '../../api/types';
import type { QueryWidget } from './cardKind';
import { drawsBarList } from './charts/barLayout';
import { CardEmpty, CardError, CardRenderFailed, CardSkeleton, type CardActions } from './CardStates';
import { ErrorBoundary } from './ErrorBoundary';
import { WidgetBody } from './WidgetBody';
import { Freshness } from './WidgetHeader';

/** What a cell draws of its card: the board's cards and a public page's cards both have it. */
export type CardFace = Pick<QueryWidget, 'id' | 'title' | 'chart_type' | 'visual_config' | 'width' | 'height'>;

interface CardBodyProps {
  widget: CardFace;
  run: UseQueryResult<QueryResult>;
  actions: CardActions;
  /** False where the page shows when the result arrived, so a bar list does not say it again. */
  stamped?: boolean;
}

/** A run in one of its four states: waiting, refused or failed, empty, or drawn. */
export function CardBody({ widget, run, actions, stamped = true }: CardBodyProps) {
  const kind = widget.chart_type;
  if (run.isPending) {
    return <CardSkeleton kind={kind} bars={drawsBarList(kind, widget.visual_config, undefined)} rows={widget.height} />;
  }
  if (run.isError) {
    return <CardError kind={kind} rows={widget.height} error={run.error} onRetry={() => void run.refetch()} actions={actions} />;
  }
  if (run.data.rows.length === 0) {
    return <CardEmpty truncated={run.data.truncated} kind={kind} rows={widget.height} actions={actions} />;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={reset} />}>
      <WidgetBody widget={widget} result={run.data} stamp={stamped ? <Freshness run={run} /> : undefined} />
    </ErrorBoundary>
  );
}
