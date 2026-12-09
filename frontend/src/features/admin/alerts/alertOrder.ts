import type { Alert } from '../../../api/types';
import { displayState, type DisplayState } from '../../mail/alertState';

export type ListFilter = 'all' | 'met' | 'failed' | 'paused';

// The loudest first: a failed check means nobody knows the number, so it leads (The Failed-Check-Is-Loud Rule).
const RANK: Record<DisplayState, number> = { failed: 0, met: 1, ok: 2, new: 3, checking: 3, paused: 4 };

/** How near the number is to crossing its limit, 1 being at it. A missing number, and "rows appear", have no nearness. */
export function closeness(alert: Pick<Alert, 'op' | 'limit' | 'last_value'>): number {
  if (alert.op === 'rows' || alert.limit === null || alert.last_value === null) {
    return -Infinity;
  }
  const value = Number(alert.last_value);
  const limit = Number(alert.limit);
  if (!Number.isFinite(value) || !Number.isFinite(limit) || limit === 0) {
    return -Infinity;
  }
  return alert.op === 'gt' ? value / limit : value === 0 ? Infinity : limit / value;
}

/** By state, then by closeness to the limit (the one most nearly crossing first), then by name. */
export function sortAlerts(alerts: readonly Alert[]): Alert[] {
  return [...alerts].sort(
    (a, b) =>
      RANK[displayState(a)] - RANK[displayState(b)] ||
      // Written as a comparison because two -Infinity values subtract to NaN.
      (closeness(a) === closeness(b) ? 0 : closeness(a) < closeness(b) ? 1 : -1) ||
      a.name.localeCompare(b.name),
  );
}

function matches(alert: Alert, filter: ListFilter): boolean {
  const state = displayState(alert);
  switch (filter) {
    case 'all':
      return true;
    case 'paused':
      return state === 'paused';
    case 'met':
    case 'failed':
      return state === filter;
  }
}

export function filterAlerts(alerts: readonly Alert[], filter: ListFilter): Alert[] {
  return alerts.filter((alert) => matches(alert, filter));
}

export function alertCounts(alerts: readonly Alert[]): Record<ListFilter, number> {
  const count = (filter: ListFilter) => filterAlerts(alerts, filter).length;
  return { all: alerts.length, met: count('met'), failed: count('failed'), paused: count('paused') };
}

function decimals(text: string): number {
  return text.split('.')[1]?.length ?? 0;
}

/** The gap between the number and its limit as text without a sign: the screens say "فوق" or "تحت" in words. */
export function distance(value: string, limit: string): string | null {
  const a = Number(value);
  const b = Number(limit);
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return null;
  }
  return String(Number(Math.abs(a - b).toFixed(Math.max(decimals(value), decimals(limit)))));
}
