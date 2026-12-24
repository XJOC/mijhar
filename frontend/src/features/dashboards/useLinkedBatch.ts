import { hashKey, useQueryClient, type QueryFilters } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';

import { ApiError } from '../../api/client';
import type { DashboardView, FilterValues } from '../../api/types';
import type { LinkedResult } from './linkedFilters';
import type { FilterValuesQuery } from './useFilterValues';

type Proof = { parent: FilterValuesQuery; child: FilterValuesQuery; result: LinkedResult; denied: boolean };

export function lostProof(error: unknown) {
  return error instanceof ApiError && error.status === 409 && error.code === 'conflict';
}

// Card keys predate linked filters. Never reuse a result from a previous definition or visit.
function useFreshCards(dashboard: DashboardView, denied: boolean) {
  const client = useQueryClient();
  const ids = useMemo(() => new Set(dashboard.widgets.map((widget) => widget.id)), [dashboard.widgets]);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const cards: QueryFilters = {
      predicate: ({ queryKey: [kind, id, op] }) => kind === 'widgets' && typeof id === 'number' && ids.has(id) && op === 'run',
    };
    let active = true;
    void client.cancelQueries(cards).then(() => {
      if (!active) return;
      client.removeQueries(cards);
      if (!denied) setReady(true);
    });
    return () => {
      active = false;
      client.removeQueries(cards);
    };
  }, [client, ids, denied]);
  return { ids, ready };
}

type Renewal = { entry: string; phase: 'refresh' | 'replayed' | 'manual'; child: boolean };

function useRenewal(entry: string, { parent, child }: Proof) {
  const [renewal, setRenewal] = useState<Renewal | null>(null);
  const reload = renewal?.child ? child.refetch : parent.refetch;
  if (renewal && renewal.entry !== entry) setRenewal(null);

  useEffect(() => {
    if (renewal?.phase !== 'refresh' || renewal.entry !== entry) return;
    // Commit the blocked render before refetching. Even a synchronous reply must remount failed cards.
    let current = true;
    void reload({ cancelRefetch: false }).then(() => {
      if (current) setRenewal({ ...renewal, phase: 'replayed' });
    });
    return () => { current = false; };
  }, [entry, renewal, reload]);
  return { renewal, setRenewal };
}

export function useLinkedBatch(dashboard: DashboardView, entry: string, values: FilterValues | null, proof: Proof) {
  const client = useQueryClient();
  const { ready, ids } = useFreshCards(dashboard, proof.denied);
  const { renewal, setRenewal } = useRenewal(entry, proof);
  const failed = renewal?.phase === 'manual';
  const blocked = !ready || failed || renewal?.phase === 'refresh';
  const child = Boolean(proof.result.child);
  const signature = values && proof.result.parent && hashKey([values]);

  useLayoutEffect(() => {
    if (blocked || !signature) return;
    let renewing = false;
    return client.getQueryCache().subscribe((event) => {
      if (renewing || event.type !== 'updated' || event.action.type !== 'error' || !lostProof(event.action.error)) return;
      const [kind, id, op, filters] = event.query.queryKey;
      if (kind !== 'widgets' || op !== 'run' || typeof id !== 'number' || !ids.has(id) || hashKey([filters]) !== signature) return;
      renewing = true;
      setRenewal({ entry, phase: renewal ? 'manual' : 'refresh', child });
    });
  }, [client, entry, ids, blocked, signature, child, renewal, setRenewal]);

  const retry = () => setRenewal({ entry, phase: 'refresh', child });
  return { blocked, failed, retry, checking: renewal?.phase === 'refresh' };
}
