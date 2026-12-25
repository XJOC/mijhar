import type { UseQueryResult } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';

import { canRetry, isForbidden, isUnauthenticated } from '../../api/errors';
import type { QueryResult, Widget } from '../../api/types';
import { isDecimalText } from './charts/format';

type Source = Pick<Widget, 'visual_config' | 'shared_metric'>;

export function isPrivateCard(widget: Source) {
  return widget.shared_metric === true || widget.visual_config.period !== undefined;
}

export function accessRefused(run: UseQueryResult<QueryResult>) {
  return run.isError && (isForbidden(run.error) || isUnauthenticated(run.error));
}

/** A period can have a meaningful result even before the first day closes. */
export function hasPeriod(widget: Source, result?: QueryResult | null) {
  return widget.visual_config.period !== undefined || result?.period !== undefined;
}

type Face = Source & Pick<Widget, 'chart_type'>;

type CardState =
  | { kind: 'loading'; result?: never }
  | { kind: 'error'; result?: never }
  | { kind: 'empty' | 'data'; result: QueryResult; stale: boolean };

/**
 * A refresh that failed for a passing reason leaves the last answer worth showing. A refusal does not, and neither
 * does a private card, whose answer must have been checked against the access held now.
 */
export function keptAnswer(widget: Source, run: UseQueryResult<QueryResult>): boolean {
  return run.isRefetchError && canRetry(run.error) && !isPrivateCard(widget) && run.data.period === undefined;
}

/** The body and its timestamps must agree. A failed refetch may still carry the previous data. */
export function cardState(widget: Face, run: UseQueryResult<QueryResult>, keeps = false): CardState {
  const stale = keeps && keptAnswer(widget, run);
  const guarded = isPrivateCard(widget) || run.data?.period !== undefined;
  if (run.isPending || run.isPlaceholderData || (guarded && run.fetchStatus !== 'idle')) return { kind: 'loading' };
  if ((run.isError && !stale) || run.data === undefined || (widget.shared_metric && !matchesMetric(widget, run.data))) return { kind: 'error' };
  const empty = run.data.rows.length === 0 && !hasPeriod(widget, run.data);
  return { kind: empty ? 'empty' : 'data', result: run.data, stale };
}

/** A shared amount is a single published value. Never use the first cell of an impact preview. */
export function matchesMetric(widget: Face, result: QueryResult) {
  const visual = widget.visual_config;
  if (widget.chart_type !== 'kpi' || visual.kpi_mode === 'series' || visual.click !== 'off' || hasPeriod(widget, result)) return false;
  if (visual.board_link || visual.pivot_levels || visual.y.length !== 1 || visual.y[0] !== 'net_sales') return false;
  if (visual.money.length > 1 || visual.money.some(column => column !== 'net_sales')) return false;
  if (result.truncated !== false || result.columns.length !== 1 || result.columns[0] !== 'net_sales') return false;
  if (!result.rows.length) return true;
  const [row] = result.rows;
  return result.rows.length === 1 && row?.length === 1 && typeof row[0] === 'string' && isDecimalText(row[0]);
}

/** A ref inside Suspense runs when what it marks has actually mounted: a comparison's card, or a table's heading. */
export function useRetryFocus() {
  const requested = useRef(false);
  function retry(run: () => void) {
    requested.current = true;
    run();
  }
  const ready = useCallback((element: HTMLElement | null) => {
    if (!element || !requested.current) return;
    requested.current = false;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    (element.querySelector('summary') ?? element).focus();
  }, []);
  return { retry, ready };
}
