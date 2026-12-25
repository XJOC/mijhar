import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import { t } from '../../i18n';
import { formatClock } from './runTime';

/** The arrival of the oldest answer on show; null while none has arrived. */
function oldestAnswer(client: QueryClient, widgets: readonly number[]): number | null {
  // By what is mounted and not by key: a private card's run is kept under a longer one of its own.
  const shown = client.getQueryCache().findAll({
    type: 'active',
    predicate: ({ queryKey: [kind, id, op], state }) => kind === 'widgets' && op === 'run' && widgets.some((one) => one === id) && state.status === 'success',
  });
  return shown.length === 0 ? null : Math.min(...shown.map(({ state }) => state.dataUpdatedAt));
}

/** When an answer arrived, to the minute. */
export function UpdatedAt({ at }: { at: number }) {
  return (
    <span className="whitespace-nowrap">
      {t('board.updated')}{' '}
      <time dateTime={new Date(at).toISOString()} dir="ltr" className="font-figure">
        {formatClock(at)}
      </time>
    </span>
  );
}

/** When the answers of the cards on show arrived, said once for all of them: each card's menu has its own time. */
export function BoardFreshness({ widgets }: { widgets: readonly number[] }) {
  const client = useQueryClient();
  const subscribe = useCallback((notify: () => void) => client.getQueryCache().subscribe(notify), [client]);
  const oldest = useSyncExternalStore(
    subscribe,
    () => oldestAnswer(client, widgets),
    () => null,
  );
  return oldest === null ? null : <UpdatedAt at={oldest} />;
}
