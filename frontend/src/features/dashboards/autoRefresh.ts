// A board that refreshes itself: the interval lives in the address, so a wall screen that restarts comes back with it.

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import type { DashboardFilter } from '../../api/types';

export const REFRESH_PARAM = 'refresh';
export const REFRESH_MINUTES = [1, 5, 15, 30, 60] as const;

/** A dashboard filter of the same name owns the parameter, and such a board has no interval to choose. */
export function refreshOffered(filters: readonly Pick<DashboardFilter, 'name'>[]): boolean {
  return filters.every((filter) => filter.name !== REFRESH_PARAM);
}

/** Minutes between refreshes; null for none, also for a value that is not one of the choices. */
export function readRefresh(filters: readonly Pick<DashboardFilter, 'name'>[], params: URLSearchParams): number | null {
  if (!refreshOffered(filters)) return null;
  const asked = params.get(REFRESH_PARAM);
  return REFRESH_MINUTES.find((minutes) => String(minutes) === asked) ?? null;
}

export function writeRefresh(params: URLSearchParams, minutes: number | null): URLSearchParams {
  const next = new URLSearchParams(params);
  if (minutes === null) next.delete(REFRESH_PARAM);
  else next.set(REFRESH_PARAM, String(minutes));
  return next;
}

/**
 * The page's address for someone else: without the interval, which is how one screen is set up and not part of what
 * the dashboard shows.
 */
export function withoutRefresh(href: string, filters: readonly Pick<DashboardFilter, 'name'>[]): string {
  const url = new URL(href);
  if (!refreshOffered(filters) || !url.searchParams.has(REFRESH_PARAM)) return href;
  url.search = writeRefresh(url.searchParams, null).toString();
  return url.toString();
}

/** Milliseconds until the next refresh, 0 when its time has passed; null while the page is hidden, which waits. */
export function refreshDelay(last: number, minutes: number, now: number, hidden: boolean): number | null {
  return hidden ? null : Math.max(0, last + minutes * 60_000 - now);
}

/** Does what the board's "تحديث" does, at each interval, with one timer. */
export function useAutoRefresh(minutes: number | null) {
  const client = useQueryClient();
  // Kept while the page is covered on leaving its window, so the time that passed then still counts.
  const last = useRef<{ minutes: number | null; at: number }>({ minutes: null, at: 0 });
  useEffect(() => {
    if (minutes === null) {
      last.current = { minutes, at: 0 };
      return undefined;
    }
    if (last.current.minutes !== minutes) last.current = { minutes, at: Date.now() };
    let timer: number | undefined;
    function arm() {
      window.clearTimeout(timer);
      const delay = refreshDelay(last.current.at, minutes ?? 0, Date.now(), document.hidden);
      if (delay === null) return;
      timer = window.setTimeout(() => {
        last.current.at = Date.now();
        // A return to the window reads stale cards again by itself; those runs are joined, not sent twice.
        void client.invalidateQueries({ queryKey: ['widgets'] }, { cancelRefetch: false });
        arm();
      }, delay);
    }
    arm();
    document.addEventListener('visibilitychange', arm);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', arm);
    };
  }, [client, minutes]);
}
