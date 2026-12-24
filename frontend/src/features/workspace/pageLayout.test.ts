import { expect, test } from 'vitest';

import { joinsSheet, pageLayout } from './pageLayout';

test('the card editors are bare and go edge to edge', () => {
  for (const path of ['/cards/7/edit', '/dashboards/3/cards/new', '/editor/new', '/dashboards/3/arrange']) {
    expect(pageLayout(path)).toEqual({ bare: true, fullBleed: true });
  }
});

test('the dashboard keeps the sidebar and stays edge to edge', () => {
  expect(pageLayout('/dashboards/3')).toEqual({ bare: false, fullBleed: true });
});

test('the query log runs to the edges beside the sidebar', () => {
  expect(pageLayout('/settings/query-log')).toEqual({ bare: false, fullBleed: true });
});

test('every other page keeps the sidebar and the padding', () => {
  for (const path of ['/', '/projects/2', '/folders/4', '/data/2', '/data/2/orders', '/dashboards/3/edit', '/dashboards/3/rows', '/settings/people', '/nowhere']) {
    expect(pageLayout(path)).toEqual({ bare: false, fullBleed: false });
  }
});

test('joined cards make one sheet of every page but the settings', () => {
  for (const path of ['/', '/folders/4', '/questions/7', '/data/2/orders', '/trash']) {
    expect(joinsSheet(path)).toBe(true);
  }
  expect(joinsSheet('/settings/people')).toBe(false);
});
