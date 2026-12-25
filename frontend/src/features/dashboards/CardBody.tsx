import type { UseQueryResult } from '@tanstack/react-query';

import type { QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { accessRefused, cardState, isPrivateCard, useRetryFocus } from './AnalyticCard';
import type { QueryWidget } from './cardKind';
import { drawsBarList } from './charts/barLayout';
import { CardEmpty, CardError, CardRenderFailed, CardSkeleton, CardStale, type CardActions } from './CardStates';
import { ErrorBoundary } from './ErrorBoundary';
import { WidgetBody } from './WidgetBody';

/** What a cell draws of its card: the board's cards and a public page's cards both have it. */
export type CardFace = Pick<QueryWidget, 'id' | 'title' | 'chart_type' | 'visual_config' | 'width' | 'height' | 'shared_metric'>;

interface CardBodyProps {
  widget: CardFace;
  run: UseQueryResult<QueryResult>;
  actions: CardActions;
}

/** A run in one of its four states: waiting, refused or failed, empty, or drawn. */
export function CardBody({ widget, run, actions }: CardBodyProps) {
  const kind = widget.chart_type;
  const focus = useRetryFocus();
  const state = cardState(widget, run, actions.keepsStale);
  if (state.kind === 'loading') {
    return <CardSkeleton kind={kind} bars={drawsBarList(kind, widget.visual_config, undefined)} rows={widget.height} />;
  }
  const safe = widget.shared_metric
    ? { onClearFilters: actions.onClearFilters, describeError: () => t('cardSafety.metricUnavailable') }
    : actions;
  if (state.kind === 'error') {
    const refused = isPrivateCard(widget) && accessRefused(run);
    return (
      <CardError kind={kind} rows={widget.height} error={run.error} onRetry={() => focus.retry(() => void run.refetch())}
        actions={refused ? { describeError: safe.describeError } : safe} />
    );
  }
  const note = state.stale && (
    // A table reaches the cell's edges; its note keeps the text's margin.
    <div className={kind === 'table' ? 'px-(--cell-x)' : ''}>
      <CardStale at={run.dataUpdatedAt} />
    </div>
  );
  if (state.kind === 'empty') {
    return (
      <>
        {note}
        <CardEmpty truncated={state.result.truncated} kind={kind} rows={widget.height} actions={safe} />
      </>
    );
  }
  return (
    <>
      {note}
      <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={() => focus.retry(reset)} />}>
        <WidgetBody widget={widget} result={state.result} onReady={focus.ready} />
      </ErrorBoundary>
    </>
  );
}
