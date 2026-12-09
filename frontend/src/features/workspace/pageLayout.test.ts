import { expect, test } from 'vitest';

import { pageLayout } from './pageLayout';

test('the card editor routes drop the tree and go edge to edge', () => {
  expect(pageLayout('/admin/widgets/7')).toEqual({ treeless: true, fullBleed: true });
  expect(pageLayout('/admin/dashboards/3/widgets/new')).toEqual({ treeless: true, fullBleed: true });
  expect(pageLayout('/editor/new')).toEqual({ treeless: true, fullBleed: true });
});

test('the dashboard keeps its tree and stays edge to edge', () => {
  expect(pageLayout('/dashboards/3')).toEqual({ treeless: false, fullBleed: true });
});

test('the dashboard editor and other pages keep the tree and the padding', () => {
  expect(pageLayout('/admin/dashboards/3')).toEqual({ treeless: false, fullBleed: false });
  expect(pageLayout('/admin/dashboards')).toEqual({ treeless: false, fullBleed: false });
  expect(pageLayout('/projects/2/tables')).toEqual({ treeless: false, fullBleed: false });
  expect(pageLayout('/')).toEqual({ treeless: false, fullBleed: false });
});
