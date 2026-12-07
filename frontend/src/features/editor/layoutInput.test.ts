import { expect, test } from 'vitest';

import type { Dashboard } from '../../api/types';
import { toLayout, toLayoutUpdate } from './layoutInput';

test('only the two layouts are read from a select', () => {
  expect(toLayout('seamed')).toBe('seamed');
  expect(toLayout('spaced')).toBe('spaced');
  expect(toLayout('grid')).toBeUndefined();
});

test('the layout changes and the rest of the dashboard goes back as saved', () => {
  const filters = [{ name: 'city', label: 'المدينة', kind: 'text' as const, multiple: false, allowed_values: [] }];
  const dashboard: Dashboard = { id: 1, folder_id: 2, title: 'Sales', description: 'Daily', layout: 'seamed', filters };
  expect(toLayoutUpdate(dashboard, 'spaced')).toEqual({ title: 'Sales', description: 'Daily', layout: 'spaced', filters });
});
