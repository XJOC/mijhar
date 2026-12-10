import { expect, test } from 'vitest';

import type { DashboardView, Widget, WorkspaceFolder, WorkspaceTree } from '../../../api/types';
import { dashboardsOf, indexCards } from './cardIndex';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

const folder = (id: number, name: string, folders: WorkspaceFolder[], dashboards: Array<[number, string]> = []): WorkspaceFolder => ({
  id,
  name,
  path_only: false,
  folders,
  dashboards: dashboards.map(([dashboardId, title]) => ({ id: dashboardId, title, ...SHOWN })),
});

const TREE: WorkspaceTree = {
  projects: [
    folder(1, 'المتجر', [folder(10, 'المبيعات', [], [[100, 'الطلبات اليومية']]), folder(11, 'الموردون', [])]),
    folder(2, 'المخزن', [folder(20, 'العمليات', [folder(21, 'الشحن البحري', [], [[200, 'الشحن']])])]),
  ],
  databases: [],
};

function widget(id: number, partial: Partial<Widget> = {}): Widget {
  return { id, dashboard_id: 100, tab_id: null, title: `card ${String(id)}`, chart_type: 'kpi', body: null, visual_config: { x: null, y: [], money: [] }, position: 0, width: 1, height: 1, col: null, row: null, project_id: 1, ...partial };
}

function view(id: number, widgets: Widget[]): DashboardView {
  return { id, folder_id: 10, title: 'x', description: '', filters: [], tabs: [], widgets, can_build: true, lock: null, delete_lock: null, filters_locked: false };
}

test('every dashboard of the tree is listed with the folders it sits in', () => {
  expect(dashboardsOf(TREE).map((place) => [place.dashboard.id, place.path.map((item) => item.name)])).toEqual([
    [100, ['المتجر', 'المبيعات']],
    [200, ['المخزن', 'العمليات', 'الشحن البحري']],
  ]);
});

test('a card is found by its id with its dashboard, its folders and its own database', () => {
  const [shop, stock] = dashboardsOf(TREE);
  if (shop === undefined || stock === undefined) {
    throw new Error('the tree has two dashboards');
  }
  const index = indexCards([
    { place: shop, view: view(100, [widget(41), widget(42, { chart_type: 'text', body: 'hello', project_id: null })]) },
    { place: stock, view: view(200, [widget(51, { dashboard_id: 200, project_id: 3 })]) },
  ]);
  expect(index.get(41)?.path.at(-1)?.id).toBe(10);
  expect(index.get(41)?.card.dashboard_id).toBe(100);
  expect(index.get(51)?.card.project_id).toBe(3);
  // A text card runs no query, so no alert watches it.
  expect(index.has(42)).toBe(false);
});
