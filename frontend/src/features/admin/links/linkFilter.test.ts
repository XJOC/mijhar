import { expect, test } from 'vitest';

import type { PublicLink } from '../../../api/types';
import { linkSummary, readFilter, visibleLinks } from './linkFilter';

const NOW = Date.UTC(2026, 11, 31, 12, 0, 0);

function link(id: number, dashboard: number, opened: string | null, created = '2026-12-20 00:00:00'): PublicLink {
  return { id, dashboard_id: dashboard, dashboard_title: `d${String(dashboard)}`, folder_name: 'f', project_name: 'p', filters: {}, created_by_name: 'n', created_at: created, last_opened_at: opened };
}

const links = [
  link(1, 1, '2026-12-30 00:00:00'),
  link(2, 1, '2026-10-01 00:00:00'),
  link(3, 2, null, '2026-09-01 00:00:00'),
  link(4, 3, null),
];

test('the address holds the filter, and anything but "stale" reads as all', () => {
  expect(readFilter('stale')).toBe('stale');
  expect(readFilter(null)).toBe('all');
  expect(readFilter('x')).toBe('all');
});

test('the stale filter keeps links last opened 30 days ago or more, or never opened and as old', () => {
  expect(visibleLinks(links, 'all', NOW).map((one) => one.id)).toEqual([1, 2, 3, 4]);
  expect(visibleLinks(links, 'stale', NOW).map((one) => one.id)).toEqual([2, 3]);
});

test('the summary counts all links, the stale ones and the dashboards they open', () => {
  expect(linkSummary(links, NOW)).toEqual({ all: 4, stale: 2, dashboards: 3 });
  expect(linkSummary([], NOW)).toEqual({ all: 0, stale: 0, dashboards: 0 });
});
