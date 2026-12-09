import { expect, test } from 'vitest';

import { pageLayout } from './pageLayout';

test('the card editors are bare and go edge to edge', () => {
  expect(pageLayout('/cards/7/edit')).toEqual({ section: 'dashboards', kind: 'bare', fullBleed: true });
  expect(pageLayout('/dashboards/3/cards/new')).toEqual({ section: 'dashboards', kind: 'bare', fullBleed: true });
  expect(pageLayout('/editor/new')).toEqual({ section: 'data', kind: 'bare', fullBleed: true });
});

test('the dashboard keeps its column and stays edge to edge', () => {
  expect(pageLayout('/dashboards/3')).toEqual({ section: 'dashboards', kind: 'work', fullBleed: true });
});

test('the dashboard editor and its rows keep the column and the padding', () => {
  expect(pageLayout('/dashboards/3/edit')).toEqual({ section: 'dashboards', kind: 'work', fullBleed: false });
  expect(pageLayout('/dashboards/3/rows')).toEqual({ section: 'dashboards', kind: 'work', fullBleed: false });
});

test('map pages have no column', () => {
  for (const path of ['/', '/dashboards', '/projects/2', '/folders/4', '/data', '/data/2']) {
    expect(pageLayout(path).kind).toBe('map');
  }
});

test('the table and every settings page are work pages of their section', () => {
  expect(pageLayout('/data/2/orders')).toEqual({ section: 'data', kind: 'work', fullBleed: false });
  expect(pageLayout('/settings/people')).toEqual({ section: 'settings', kind: 'work', fullBleed: false });
  expect(pageLayout('/settings/databases/3')).toEqual({ section: 'settings', kind: 'work', fullBleed: false });
});

test('a page no section owns is a map page without a current section', () => {
  expect(pageLayout('/nowhere')).toEqual({ section: null, kind: 'map', fullBleed: false });
});
