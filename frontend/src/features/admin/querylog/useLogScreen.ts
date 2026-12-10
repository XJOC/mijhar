import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { logKeys, type LogPageParams } from '../../../api/queryLog';
import { splitGroups, type CardSort } from './cardsOrder';
import { apiFilters, hasFilters, type LogView } from './logView';
import { runCounts } from './screenModel';
import { useLogGroups, useLogRuns } from './useLogData';
import { PAGE_SIZE, type Paging } from './usePaging';

export type Phase = 'loading' | 'error' | 'fresh' | 'none' | 'data';

function pageParams(view: LogView, paging: Paging): LogPageParams {
  const params: LogPageParams = { ...apiFilters(view), limit: PAGE_SIZE };
  if (paging.byDuration) {
    params.sort = 'duration';
  }
  if (paging.cursor !== undefined) {
    params.cursor = paging.cursor;
  }
  return params;
}

/** Whether a log with nothing in sight has never held a run at all, which asks one more small question. */
function useNeverRan(ask: boolean): boolean | undefined {
  const probe = useLogRuns({ period: '90d', limit: 1 }, ask);
  if (!ask || probe.isError) {
    return false;
  }
  return probe.data === undefined ? undefined : probe.data.total === 0;
}

/** The two lists, each read only while its tab is open (the counts of the menus also while a menu is). */
export function useLogScreen(view: LogView, paging: Paging, sort: CardSort | null, menuOpen: boolean) {
  const onCards = view.tab === 'cards';
  const groups = useLogGroups(apiFilters(view), onCards || menuOpen);
  const runs = useLogRuns(pageParams(view, paging), !onCards);
  const main = onCards ? groups : runs;
  // The groups of the filters before are kept for the menus only.
  const current = groups.isPlaceholderData ? undefined : groups.data;
  const split = splitGroups(current?.groups ?? [], sort);
  const kept = split.attention.length + split.others.length;
  const waiting = main.isPending || (onCards && groups.isPlaceholderData);
  const empty = !waiting && !main.isError && (onCards ? kept === 0 : runs.data?.total === 0);
  const neverRan = useNeverRan(empty && !hasFilters(view));
  const phase: Phase = main.isError ? 'error' : waiting ? 'loading' : !empty ? 'data' : neverRan === undefined ? 'loading' : neverRan ? 'fresh' : 'none';
  const counts = current === undefined ? null : runCounts(current.facets, view.status);
  return {
    phase,
    ...split,
    received: current?.groups.length ?? 0,
    /** Every group the server last sent, for the menus and the names. */
    groups: groups.data,
    page: runs.data,
    cardCount: current === undefined ? null : kept,
    // The run list's own total where it is read, so the tab and the pager cannot disagree.
    runCount: (onCards ? undefined : runs.data?.total) ?? counts?.runs ?? null,
    failedCount: counts?.failed ?? null,
    error: main.error,
    retry: () => void main.refetch(),
    /** When what is on screen was read: "اليوم" and "قبل 5 دقائق" are told from then. */
    updatedAt: main.dataUpdatedAt,
  };
}

export type LogScreen = ReturnType<typeof useLogScreen>;

/** Reads everything on screen again; the list shows its skeleton meanwhile. */
export function useRefresh() {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    void client.invalidateQueries({ queryKey: logKeys.all }).finally(() => setBusy(false));
  };
  return { busy, run };
}
