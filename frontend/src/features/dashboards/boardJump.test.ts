import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter } from 'react-router';
import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { openBoardLink } from '../../api/boardLink';
import { ApiError } from '../../api/client';
import { SEARCH_INDEX_KEY } from '../../api/search';
import { accessDenied } from '../../api/session';
import type { BoardLink, DashboardFilter } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { boardJumpPath, boardPreview, linksFor } from './boardJump';
import { linkFailure, watchBoardLink } from './boardJumpAccess';
import { boardEntry } from './boardReturn';
import { readFilterValues } from './filters';
import { followBoardLink } from './useBoardLink';
import { dashboardQueryKey, peekDashboard, peekQueryKey } from './useDashboard';
import { widgetRunKey } from './useWidgetRun';

const month: DashboardFilter = { name: 'order_month', label: 'شهر الطلب', kind: 'text', multiple: false, allowed_values: [] };
const filters = [month, { ...month, name: 'channel' }];
const address = new URLSearchParams('tab=2&order_month=2026-11&channel=web');
const applied = readFilterValues(filters, address);
const mark = { column: 'city', value: 'جدة' };
const link: BoardLink = {
  dashboard_id: 42, column: 'city', target: 'delivery_city',
  filters: [{ source: 'order_month', target: 'purchase_month' }],
};
const destination = {
  id: 42, title: 'متابعة الشحن',
  filters: [
    { ...month, name: 'purchase_month', label: 'شهر الشراء', default_values: ['2026-10'] },
    { ...month, name: 'delivery_city', label: 'مدينة التسليم', default_values: ['الرياض'] },
  ],
};
const reply = { dashboard_id: 42, filters: { delivery_city: ['جدة'], purchase_month: ['2026-11'] } };
const visual = { x: 'city', y: ['n'], money: [], board_link: link };

describe('board jumps', () => {
  it('excludes the current board, invalid IDs, disabled clicks and free paths', () => {
    const widgets = [
      { id: 5, visual_config: visual },
      { id: 6, visual_config: { ...visual, click: 'off' as const } },
      { id: 7, visual_config: { ...visual, board_link: { ...link, dashboard_id: 41 } } },
      { id: 8, visual_config: { ...visual, board_link: { ...link, dashboard_id: -1 } } },
      { id: 9, visual_config: { ...visual, board_link: { ...link, path: '/outside' } } },
      { id: 10, visual_config: { ...visual, x: 'channel' } },
    ];
    expect([...linksFor(41, widgets)]).toEqual([[5, link]]);
  });

  it('uses the mark and applied month only, leaving the exact source entry untouched', () => {
    const preview = boardPreview(link, mark, applied, filters, destination);
    assert.isNotNull(preview);
    expect(preview.values).toEqual(reply.filters);
    const path = boardJumpPath(preview, reply);
    assert.isNotNull(path);
    expect(decodeURIComponent(path)).toBe('/dashboards/42?delivery_city=جدة&purchase_month=2026-11');
    expect(address.toString()).toBe('tab=2&order_month=2026-11&channel=web');
    expect(applied).toEqual({ order_month: ['2026-11'], channel: ['web'] });
  });

  it('leaves unmapped defaults out of the address instead of clearing them', () => {
    const preview = boardPreview({ ...link, filters: [] }, mark, applied, filters, destination);
    assert.isNotNull(preview);
    const path = boardJumpPath(preview, { dashboard_id: 42, filters: { delivery_city: ['جدة'] } });
    assert.isNotNull(path);
    expect(decodeURIComponent(path)).toBe('/dashboards/42?delivery_city=جدة');
    expect(readFilterValues(destination.filters, new URLSearchParams(path.split('?')[1]))).toEqual({
      delivery_city: ['جدة'], purchase_month: ['2026-10'],
    });
  });

  it('refuses changed destinations, partial, extra or changed overrides and invalid previews', () => {
    const preview = boardPreview(link, mark, applied, filters, destination);
    assert.isNotNull(preview);
    expect(boardPreview(link, mark, applied, filters, { ...destination, id: 43 })).toBeNull();
    expect(boardPreview(link, mark, {}, filters, destination)).toBeNull();
    expect(boardJumpPath(preview, { ...reply, dashboard_id: 43 })).toBeNull();
    expect(boardJumpPath(preview, { ...reply, filters: { delivery_city: ['جدة'] } })).toBeNull();
    expect(boardJumpPath(preview, { ...reply, filters: { ...reply.filters, channel: ['web'] } })).toBeNull();
    expect(boardJumpPath(preview, { ...reply, filters: { ...reply.filters, delivery_city: ['الرياض'] } })).toBeNull();
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

it('posts the raw category and applied values to the widget with the cancellation signal', async () => {
  const send = vi.fn(async () => Response.json(reply));
  vi.stubGlobal('fetch', send);
  const { signal } = new AbortController();
  const body = { ...mark, filters: applied };
  await expect(openBoardLink(5, body, signal)).resolves.toEqual(reply);
  expect(send).toHaveBeenCalledExactlyOnceWith('/api/v1/widgets/5/board-link', expect.objectContaining({
    method: 'POST', signal, body: JSON.stringify(body),
  }));
});

it('cancels stale requests even when an access revision changes and returns to the old key', () => {
  const client = new QueryClient();
  const session = { id: 1, access_revision: 'a' };
  client.setQueryData(ME_QUERY_KEY, session);
  const pending = watchBoardLink(client);
  assert.isNotNull(pending);
  expect(pending.signal.aborted).toBe(false);
  client.setQueryData(ME_QUERY_KEY, { ...session, access_revision: 'b' });
  client.setQueryData(ME_QUERY_KEY, session);
  expect(pending.signal.aborted).toBe(true);
  pending.close();
  const next = watchBoardLink(client);
  assert.isNotNull(next);
  next.close();
  expect(next.signal.aborted).toBe(true);
  client.clear();
  expect(watchBoardLink(client)).toBeNull();
});

it('uses a fresh peek and forgets a denied destination while preserving local results', async () => {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, access_revision: 'a' });
  const pending = watchBoardLink(client);
  assert.isNotNull(pending);
  const source = widgetRunKey(5, applied);
  const remote = widgetRunKey(7, reply.filters);
  client.setQueryData(source, { rows: [['جدة', 900]] });
  client.setQueryData(remote, { rows: [[810]] });
  client.setQueryData(dashboardQueryKey(42), { ...destination, widgets: [{ id: 7 }] });
  client.setQueryData(peekQueryKey(42), destination);
  client.setQueryData(WORKSPACE_TREE_KEY, ['old title']);
  client.setQueryData(SEARCH_INDEX_KEY, ['old title']);
  const get = vi.fn(async () => new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', get);
  const denied = await peekDashboard(42, pending.signal).catch((error: unknown) => error);
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/v1/dashboards/42?peek=1', expect.objectContaining({ signal: pending.signal }));
  expect(linkFailure(client, pending.access, 42, denied, true)).toBe('unavailable');
  expect(client.getQueryData(peekQueryKey(42))).toBeUndefined();
  expect(client.getQueryData(dashboardQueryKey(42))).toBeUndefined();
  expect(client.getQueryData(remote)).toBeUndefined();
  expect(client.getQueryData(WORKSPACE_TREE_KEY)).toBeUndefined();
  expect(client.getQueryData(SEARCH_INDEX_KEY)).toBeUndefined();
  expect(client.getQueryData(source)).toEqual({ rows: [['جدة', 900]] });
  expect(accessDenied()).toBe(false);
  expect(linkFailure(client, pending.access, 42, new ApiError(404, null), false)).toBe('unavailable');
  expect(linkFailure(client, pending.access, 42, new ApiError(422, null), false)).toBe('invalid');
  expect(linkFailure(client, pending.access, 42, new ApiError(503, null), true)).toBe('failed');
  pending.close();
  client.clear();
});

function journey() {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, access_revision: 'a' });
  const router = createMemoryRouter([{ path: '/dashboards/:id' }], {
    initialEntries: [`/dashboards/41?${address.toString()}`],
  });
  const before = router.state.location;
  const watch = watchBoardLink(client);
  const preview = boardPreview(link, mark, applied, filters, destination);
  assert.isNotNull(watch);
  assert.isNotNull(preview);
  const request = { target: { ...mark, link, filter: null, rows: false }, cardId: 5 };
  const source = { request, applied, dashboardId: 41 };
  const follow = () => followBoardLink({ client, watch, preview, source, sourceKey: before.key }, router.navigate);
  const close = () => {
    watch.close();
    router.dispose();
    client.clear();
  };
  return { client, router, before, follow, close };
}

it('adds one app entry and restores the exact source tab, filters and raw mark on Back', async () => {
  const { client, router, before, follow, close } = journey();
  const post = vi.fn(async () => Response.json(reply));
  vi.stubGlobal('fetch', post);
  await follow();
  expect(post).toHaveBeenCalledExactlyOnceWith('/api/v1/widgets/5/board-link', expect.objectContaining({
    body: JSON.stringify({ ...mark, filters: applied }),
  }));
  const location = router.state.location;
  expect(location.pathname).toBe('/dashboards/42');
  expect(decodeURIComponent(location.search)).toBe('?delivery_city=جدة&purchase_month=2026-11');
  expect(Object.keys(location.state)).toEqual(['boardJump']);
  await router.navigate(-1);
  expect(router.state.location).toEqual(before);
  expect(boardEntry(client, 41, before.key, before.state)).toMatchObject({
    side: 'source', jump: { mark: { cardId: 5, ...mark } },
  });
  close();
});

it('never navigates on a mismatched reply or a late response after a session change', async () => {
  const { client, router, before, follow, close } = journey();
  const post = vi.fn().mockResolvedValueOnce(Response.json({ ...reply, dashboard_id: 44 }))
    .mockImplementationOnce(() => {
      client.setQueryData(ME_QUERY_KEY, { id: 1, access_revision: 'b' });
      return Response.json(reply);
    });
  vi.stubGlobal('fetch', post);
  await follow();
  await follow();
  expect(router.state.location).toEqual(before);
  expect(boardEntry(client, 41, before.key, before.state)).toBeNull();
  close();
});
