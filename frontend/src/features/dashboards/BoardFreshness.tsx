import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import type { FilterValues } from '../../api/types';
import { t } from '../../i18n';
import { formatClock } from './runTime';
import { widgetRunKey } from './useWidgetRun';

interface BoardFreshnessProps {
  /** The cards on show that run a query. */
  widgets: readonly number[];
  filters: FilterValues;
}

/** The arrival of the oldest answer on show; null while none has arrived. */
function oldestAnswer(client: QueryClient, widgets: readonly number[], filters: FilterValues): number | null {
  const times = widgets.map((id) => client.getQueryState(widgetRunKey(id, filters))?.dataUpdatedAt ?? 0).filter((time) => time > 0);
  return times.length === 0 ? null : Math.min(...times);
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

/** When the board's answers arrived, said once for all of them: each card's menu has its own time. */
export function BoardFreshness({ widgets, filters }: BoardFreshnessProps) {
  const client = useQueryClient();
  const subscribe = useCallback((notify: () => void) => client.getQueryCache().subscribe(notify), [client]);
  const oldest = useSyncExternalStore(
    subscribe,
    () => oldestAnswer(client, widgets, filters),
    () => null,
  );
  return oldest === null ? null : <UpdatedAt at={oldest} />;
}
