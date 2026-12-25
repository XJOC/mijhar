import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import { t } from '../../i18n';
import { NAMED_ACTION } from './cardTools';
import { RefreshAction } from './RefreshAction';

/** The arrival of the oldest answer on show, also one a failed refresh left there; null while none has arrived. */
function oldestAnswer(client: QueryClient, widgets: readonly number[]): number | null {
  // By what is mounted and not by key: a private card's run is kept under a longer one of its own.
  const shown = client.getQueryCache().findAll({
    type: 'active',
    predicate: ({ queryKey: [kind, id, op], state }) => kind === 'widgets' && op === 'run' && widgets.some((one) => one === id) && state.data !== undefined,
  });
  return shown.length === 0 ? null : Math.min(...shown.map(({ state }) => state.dataUpdatedAt));
}

export function useOldestAnswer(widgets: readonly number[]): number | null {
  const client = useQueryClient();
  const subscribe = useCallback((notify: () => void) => client.getQueryCache().subscribe(notify), [client]);
  return useSyncExternalStore(
    subscribe,
    () => oldestAnswer(client, widgets),
    () => null,
  );
}

/**
 * The board's "تحديث", with the time of the oldest answer on show, said once for all of its cards: each card's menu has
 * its own. Only the open tab's cards are mounted, so only they refetch; the other tabs' results are marked old and run
 * again when their tab is next opened.
 */
export function BoardRefresh({ widgets, tabbed }: { widgets: readonly number[]; tabbed: boolean }) {
  const client = useQueryClient();
  const oldest = useOldestAnswer(widgets);
  return (
    <RefreshAction
      at={oldest}
      covers={tabbed ? t('tabs.refresh') : t('dashboard.refresh_all')}
      onRefresh={() => void client.invalidateQueries({ queryKey: ['widgets'] })}
      className={NAMED_ACTION}
    />
  );
}
