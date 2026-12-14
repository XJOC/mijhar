import type { QueryClient } from '@tanstack/react-query';

import { errorMessage, isForbidden } from '../../../api/errors';
import type { FilterValues, QueryResult, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { widgetRunKey, widgetRunQuery } from '../../dashboards/useWidgetRun';
import type { CardRun } from './cards';

// The server limits how many cards run at once, like any dashboard; a few in
// flight keep a 12-card export quick without queueing behind that limit.
const IN_FLIGHT = 4;

function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

/**
 * The card's result: from the cache when the board already has it, otherwise
 * run through the same query, so what an export runs is cached for the board.
 * Cancelling stops the wait at once, and the request itself when no card on
 * the page is watching it.
 */
async function runCard(client: QueryClient, widget: Widget, filters: FilterValues, signal: AbortSignal): Promise<CardRun> {
  const key = widgetRunKey(widget.id, filters);
  // A refetch keeps the previous rows even if the new request fails.
  const cached = client.getQueryState<QueryResult>(key);
  if (cached?.status === 'success' && cached.fetchStatus === 'idle' && !cached.isInvalidated && cached.data !== undefined) {
    return { status: 'ok', result: cached.data, ranAt: cached.dataUpdatedAt };
  }
  try {
    const result = await Promise.race([client.fetchQuery({ ...widgetRunQuery(widget.id, filters), staleTime: 0 }), aborted(signal)]);
    return { status: 'ok', result, ranAt: client.getQueryState(key)?.dataUpdatedAt ?? Date.now() };
  } catch (error) {
    if (signal.aborted) {
      if (client.getQueryCache().find({ queryKey: key })?.getObserversCount() === 0) {
        void client.cancelQueries({ queryKey: key, exact: true });
      }
      throw error;
    }
    return { status: 'failed', cause: isForbidden(error) ? t('widget.forbidden') : errorMessage(error) };
  }
}

/**
 * Runs each card that has no result yet, a few at a time, and says how many
 * are done after each. Cards already in the cache count at once.
 */
export async function runCards(
  client: QueryClient,
  widgets: readonly Widget[],
  filters: FilterValues,
  signal: AbortSignal,
  onProgress: (done: number) => void,
): Promise<Map<number, CardRun>> {
  const runs = new Map<number, CardRun>();
  const queue = [...widgets];
  const worker = async () => {
    for (let widget = queue.shift(); widget !== undefined; widget = queue.shift()) {
      signal.throwIfAborted();
      runs.set(widget.id, await runCard(client, widget, filters, signal));
      onProgress(runs.size);
    }
  };
  await Promise.all(Array.from({ length: Math.min(IN_FLIGHT, queue.length) }, worker));
  return runs;
}
