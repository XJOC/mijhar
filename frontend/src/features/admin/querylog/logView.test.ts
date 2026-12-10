import { expect, test } from 'vitest';

import { apiFilters, hasFilters, NO_FILTERS, readView, writeView } from './logView';

const read = (query: string) => readView(new URLSearchParams(query));

test('an empty address is the card view of the last 7 days', () => {
  const view = read('');
  expect(view).toMatchObject({ tab: 'cards', period: '7d', status: [], source: [], user: null, project: null, card: null, selection: null });
  expect(writeView(view).toString()).toBe('');
  expect(hasFilters(view)).toBe(false);
});

test('a link brings the same view back', () => {
  const query = 'view=runs&period=30d&status=error%2Ctimeout&source=public&user=0&project=2&card=w12&sel=r184&from=w12';
  const view = read(query);
  expect(view.selection).toEqual({ kind: 'run', id: 184, from: 'w12' });
  expect(writeView(view).toString()).toBe(query);
  expect(hasFilters(view)).toBe(true);
});

test('values the server would refuse are dropped', () => {
  const view = read('period=1y&status=bad,ok&source=ftp&user=-1&project=0&card=w0&sel=x:1');
  expect(view).toMatchObject({ period: '7d', status: ['ok'], source: [], user: null, project: null, card: null, selection: null });
});

test('the requests name the card filter "group" and send nothing that is not set', () => {
  expect(apiFilters(read(''))).toEqual({ period: '7d' });
  expect(apiFilters(read('card=deleted:3&status=timeout,ok&user=0'))).toEqual({ period: '7d', status: 'ok,timeout', user: 0, group: 'deleted:3' });
});

test('clearing the filters keeps the tab and the period', () => {
  const view = { ...read('view=runs&period=90d&user=4&card=w1'), ...NO_FILTERS };
  expect(writeView(view).toString()).toBe('view=runs&period=90d');
});
