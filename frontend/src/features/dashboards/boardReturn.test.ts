import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import { SEARCH_INDEX_KEY } from '../../api/search';
import { accessKey, trackAccess } from '../../api/session';
import type { DashboardFilter, DashboardView, Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { RECENT_KEY } from '../browse/useFavorite';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { boardEntry, boardVisit, matchesOverrides, rememberBoardJump } from './boardReturn';
import { checkVisit, discardVisit, reviewBoard } from './boardReturnAccess';
import { watchBoardLink } from './boardJumpAccess';
import { dashboardQueryKey } from './useDashboard';
import { widgetRunKey } from './useWidgetRun';

const reader: Me = { id: 1, name: '', email: '', role: 'viewer', access_revision: 'a' };
const city: DashboardFilter = { name: 'delivery_city', label: 'City', kind: 'text', multiple: false, allowed_values: [] };
const filters = { delivery_city: ['جدة'] };
const search = '?delivery_city=جدة';
const destination: DashboardView = {
  id: 42, title: 'Destination', description: '', folder_id: 1, filters: [city], widgets: [], tabs: [],
  can_build: false, lock: null, delete_lock: null, filters_locked: false,
};
const jump = {
  sourceId: 41, sourceKey: 'origin', destinationId: 42, cardId: 8,
  column: 'city', value: 'جدة', filters, access: accessKey(reader),
};

function begin() {
  const client = new QueryClient();
  trackAccess(client);
  client.setQueryData(ME_QUERY_KEY, reader);
  const state = rememberBoardJump({ ...jump, client });
  const entry = boardEntry(client, 42, 'next', state);
  if (!entry || entry === 'expired') throw new Error('No linked entry');
  const watch = watchBoardLink(client);
  if (!watch) throw new Error('No access');
  return { client, state, entry, watch };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('only the last jump in this session can use Back, with no data in history state', () => {
  const { client, state, entry, watch } = begin();
  expect(Object.keys(state)).toEqual(['boardJump']);
  expect(JSON.stringify(state)).not.toContain('جدة');
  expect(entry.side).toBe('destination');
  expect(boardEntry(client, 42, 'direct', null)).toBeNull();
  expect(boardEntry(client, 41, 'another', null)).toBeNull();
  expect(boardEntry(client, 41, 'origin', null)).toMatchObject({ side: 'source' });
  expect(boardEntry(client, 43, 'next', state)).toBe('expired');
  const next = rememberBoardJump({ ...jump, client, sourceKey: 'again' });
  expect(boardEntry(client, 42, 'next', state)).toBe('expired');
  client.clear();
  client.setQueryData(ME_QUERY_KEY, reader);
  expect(boardEntry(client, 42, 'next', next)).toBe('expired');
  watch.close();
  client.clear();
});

test('checks explicit fields without erasing defaults or tolerating a silently dropped value', () => {
  const month = { ...city, name: 'month', default_values: ['2026-11'] };
  expect(matchesOverrides([city, month], search, filters)).toBe(true);
  expect(matchesOverrides([city], search + '&tab=2', filters)).toBe(false);
  expect(matchesOverrides([city], search + '&delivery_city=جدة', filters)).toBe(false);
  expect(matchesOverrides([{ ...city, default_values: ['جدة'] }], '', filters)).toBe(false);
  expect(matchesOverrides([month], search, filters)).toBe(false);
  expect(matchesOverrides([{ ...city, allowed_values: ['أبها'] }], search, filters)).toBe(false);
});

test('checks the session and definition before accepting the destination, including later removal', async () => {
  const { client, entry, watch } = begin();
  const get = vi.fn().mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(Response.json(destination))
    .mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', get);
  await expect(checkVisit(client, entry, search, watch, false)).resolves.toEqual({ kind: 'ready', board: destination });
  await expect(checkVisit(client, entry, search, watch, true)).resolves.toEqual({ kind: 'unavailable' });
  expect(get.mock.calls.map(([path]) => path)).toEqual([
    '/api/v1/auth/me', '/api/v1/dashboards/42', '/api/v1/auth/me', '/api/v1/dashboards/42?peek=1',
  ]);
  watch.close();
  client.clear();
});

test('a late reply cannot restore content after access changes and changes back', async () => {
  const { client, entry, watch } = begin();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(reader)).mockImplementationOnce(() => {
    client.setQueryData(ME_QUERY_KEY, { ...reader, access_revision: 'b' });
    client.setQueryData(ME_QUERY_KEY, reader);
    return Response.json(destination);
  }));
  await expect(checkVisit(client, entry, search, watch, false)).resolves.toEqual({ kind: 'cancelled' });
  expect(client.getQueryData(dashboardQueryKey(42))).toBeUndefined();
  watch.close();
  client.clear();
});

test('denial drops both boards and their results, prior names and the obsolete link', () => {
  const { client, entry, watch } = begin();
  const keys = [WORKSPACE_TREE_KEY, RECENT_KEY, SEARCH_INDEX_KEY];
  for (const key of keys) client.setQueryData(key, ['previous title']);
  for (const id of [41, 42]) {
    client.setQueryData(dashboardQueryKey(id), { widgets: [{ id }] });
    client.setQueryData(widgetRunKey(id, {}), { rows: [[900]] });
  }
  discardVisit(client, entry.jump);
  for (const key of keys) expect(client.getQueryData(key)).toBeUndefined();
  for (const id of [41, 42]) {
    expect(client.getQueryData(dashboardQueryKey(id))).toBeUndefined();
    expect(client.getQueryData(widgetRunKey(id, {}))).toBeUndefined();
  }
  expect(entry.jump.rejected).toBe(true);
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(reader);
  watch.close();
  client.clear();
});

test('Back checks the source independently, including when it too has been removed', async () => {
  const { client, entry, watch } = begin();
  discardVisit(client, entry.jump);
  const back = boardEntry(client, 41, 'origin', null);
  if (!back || back === 'expired') throw new Error('Missing source');
  const link = { dashboard_id: 42, column: 'city', target: 'delivery_city', filters: [] };
  const source = {
    ...destination, id: 41, title: 'Source', filters: [{ ...city, name: 'city' }],
    widgets: [{ id: 8, visual_config: { x: 'city', board_link: link } }],
  };
  const get = vi.fn().mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(Response.json(source))
    .mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', get);
  const address = '?tab=2&city=جدة&channel=web';
  const result = await checkVisit(client, back, address, watch, false);
  expect(result).toMatchObject({ kind: 'ready', board: { id: 41, filters: source.filters } });
  expect(JSON.stringify(result)).not.toContain('board_link');
  expect(back.jump.mark).toBeNull();
  await expect(checkVisit(client, back, address, watch, false)).resolves.toEqual({ kind: 'unavailable' });
  expect(get.mock.calls.map(([path]) => path)).toEqual([
    '/api/v1/auth/me', '/api/v1/dashboards/41', '/api/v1/auth/me', '/api/v1/dashboards/41',
  ]);
  watch.close();
  client.clear();
});

test('revision change revokes the trip even if the new session has access to the same board', async () => {
  const { client, entry, watch } = begin();
  const get = vi.fn().mockResolvedValueOnce(Response.json({ ...reader, access_revision: 'b' }));
  vi.stubGlobal('fetch', get);
  client.setQueryData(widgetRunKey(8, {}), { rows: [[900]] });
  await expect(checkVisit(client, entry, search, watch, false)).resolves.toEqual({ kind: 'cancelled' });
  expect(watch.signal.aborted).toBe(true);
  expect(get).toHaveBeenCalledOnce();
  expect(entry.jump).toMatchObject({ rejected: true, mark: null, filters: {} });
  expect(client.getQueryData(widgetRunKey(8, {}))).toBeUndefined();
  watch.close();
  client.clear();
});

test('a transient check failure can retry but a newly invalid filter never reaches the screen', async () => {
  const { client, entry, watch } = begin();
  const get = vi.fn().mockRejectedValueOnce(new Error('private title'))
    .mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(Response.json({ ...destination, filters: [] }));
  vi.stubGlobal('fetch', get);
  await expect(checkVisit(client, entry, search, watch, false)).resolves.toEqual({ kind: 'failed' });
  await expect(checkVisit(client, entry, search, watch, false)).resolves.toEqual({ kind: 'unavailable' });
  expect(client.getQueryData(dashboardQueryKey(42))).toBeUndefined();
  watch.close();
  client.clear();
});

test('the mounted destination stays covered until fresh, then disappears on a denied periodic peek', async () => {
  vi.useFakeTimers();
  const { client, entry, watch } = begin();
  watch.close();
  const stale = widgetRunKey(5, filters);
  client.setQueryData(stale, { rows: [['old value']] });
  const board = { ...destination, widgets: [{ id: 5 }] };
  const get = vi.fn().mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(Response.json(board))
    .mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', get);
  const update = vi.fn();
  const leave = vi.fn();
  const stop = reviewBoard(client, { entry, key: 'next', search }, update, leave);
  expect(update).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenLastCalledWith('ready');
  expect(client.getQueryData(stale)).toBeUndefined();
  expect(client.getQueryData(dashboardQueryKey(42))).toEqual(board);
  client.setQueryData(stale, { rows: [[810]] });
  await vi.advanceTimersByTimeAsync(5000);
  expect(update).toHaveBeenLastCalledWith('checking');
  expect(client.getQueryData(dashboardQueryKey(42))).toBeUndefined();
  expect(client.getQueryData(stale)).toBeUndefined();
  expect(leave).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(5000);
  expect(get).toHaveBeenCalledTimes(4);
  stop?.();
  client.clear();
});

test('Back during the pending definition aborts the request and ignores a later successful response', async () => {
  vi.useFakeTimers();
  const { client, entry, watch } = begin();
  watch.close();
  const get = vi.fn().mockResolvedValueOnce(Response.json(reader)).mockImplementationOnce(() =>
    new Promise<Response>((resolve) => setTimeout(() => resolve(Response.json(destination)), 100)));
  vi.stubGlobal('fetch', get);
  const update = vi.fn();
  const leave = vi.fn();
  const stop = reviewBoard(client, { entry, key: 'next', search }, update, leave);
  await vi.advanceTimersByTimeAsync(0);
  expect(get).toHaveBeenCalledTimes(2);
  stop?.();
  expect(get.mock.calls[1]?.[1].signal.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(6000);
  expect(update).not.toHaveBeenCalled();
  expect(leave).not.toHaveBeenCalled();
  expect(client.getQueryData(dashboardQueryKey(42))).toBeUndefined();
  client.clear();
});

test('address normalization may add defaults but must not erase a transferred child and broaden the result', () => {
  const { client, state, watch } = begin();
  const opened = boardVisit(client, 42, { key: 'next', state, search }, false);
  const normalized = boardVisit(client, 42, { key: 'normalized', state: null, search: search + '&region=west' }, true, opened);
  expect(normalized.arrival).toMatchObject({ key: 'normalized', search });
  const removed = boardVisit(client, 42, { key: 'lost', state: { linkedRemoved: true }, search: '?region=west' }, true, normalized);
  if (!removed.arrival || removed.arrival === 'expired') throw new Error('Missing guard');
  expect(matchesOverrides([city], removed.arrival.search, filters)).toBe(false);
  // A manual tab change pushes an entry, so it must not present a one-step return to the source.
  const tab = boardVisit(client, 42, { key: 'tab', state: null, search: search + '&tab=3' }, false, opened);
  expect(tab.arrival).toBe(opened.arrival);
  expect(tab.key).not.toBe(opened.key);
  watch.close();
  client.clear();
});

test('Back before the next poll retires an absent link and its old names without blocking the source', async () => {
  const { client, watch } = begin();
  const back = boardEntry(client, 41, 'origin', null);
  if (!back || back === 'expired') throw new Error('Missing source');
  client.setQueryData(WORKSPACE_TREE_KEY, ['old title']);
  const source = { ...destination, id: 41, title: 'Source', filters: [] };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(Response.json(source)));
  const result = await checkVisit(client, back, '?tab=2', watch, false);
  expect(result).toEqual({ kind: 'ready', board: source });
  expect(back.jump.rejected).toBe(true);
  expect(client.getQueryData(WORKSPACE_TREE_KEY)).toBeUndefined();
  watch.close();
  client.clear();
});

test('an unchanged link restores the raw mark on the authorized source and does not poll it', async () => {
  vi.useFakeTimers();
  const { client, watch } = begin();
  watch.close();
  const entry = boardEntry(client, 41, 'origin', null);
  if (!entry || entry === 'expired') throw new Error('Missing source');
  const link = { dashboard_id: 42, column: 'city', target: 'delivery_city', filters: [] };
  const source = {
    ...destination, id: 41, title: 'Source', filters: [],
    widgets: [{ id: 8, tab_id: 2, visual_config: { x: 'city', board_link: link } }],
  };
  const get = vi.fn().mockResolvedValueOnce(Response.json(reader)).mockResolvedValueOnce(Response.json(source));
  vi.stubGlobal('fetch', get);
  const update = vi.fn();
  const stop = reviewBoard(client, { entry, key: 'origin', search: '?tab=2' }, update, vi.fn());
  await vi.advanceTimersByTimeAsync(10000);
  expect(update).toHaveBeenLastCalledWith('ready');
  expect(entry.jump.mark).toEqual({ cardId: 8, column: 'city', value: 'جدة' });
  expect(client.getQueryData(dashboardQueryKey(41))).toEqual(source);
  expect(get).toHaveBeenCalledTimes(2);
  stop?.();
  client.clear();
});
