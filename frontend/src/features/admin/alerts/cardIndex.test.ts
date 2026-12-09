import { expect, test } from 'vitest';

import type { DashboardView, Widget, WorkspaceTree } from '../../../api/types';
import { dashboardsOf, indexCards } from './cardIndex';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

const TREE: WorkspaceTree = {
  projects: [
    { id: 1, name: 'المتجر', slug: 'shop', can_browse_tables: true, folders: [{ id: 10, name: 'المبيعات', dashboards: [{ id: 100, title: 'الطلبات اليومية', ...SHOWN }] }, { id: 11, name: 'الموردون', dashboards: [] }] },
    { id: 2, name: 'المخزن', slug: 'stock', can_browse_tables: false, folders: [{ id: 20, name: 'العمليات', dashboards: [{ id: 200, title: 'الشحن', ...SHOWN }] }] },
  ],
};

function widget(id: number, partial: Partial<Widget> = {}): Widget {
  return { id, dashboard_id: 100, tab_id: null, title: `card ${String(id)}`, chart_type: 'kpi', body: null, visual_config: { x: null, y: [], money: [] }, position: 0, width: 1, height: 1, project_id: 1, ...partial };
}

function view(id: number, widgets: Widget[]): DashboardView {
  return { id, folder_id: 10, title: 'x', description: '', filters: [], tabs: [], widgets };
}

test('every dashboard of the tree is listed with the folder and project it sits in', () => {
  expect(dashboardsOf(TREE).map((place) => [place.dashboard.id, place.folder.name, place.project.name])).toEqual([
    [100, 'المبيعات', 'المتجر'],
    [200, 'العمليات', 'المخزن'],
  ]);
});

test('a card is found by its id with its dashboard, folder and the project of the dashboard', () => {
  const [shop, stock] = dashboardsOf(TREE);
  if (shop === undefined || stock === undefined) {
    throw new Error('the tree has two dashboards');
  }
  const index = indexCards([
    { place: shop, view: view(100, [widget(41), widget(42, { chart_type: 'text', body: 'hello' })]) },
    { place: stock, view: view(200, [widget(51, { dashboard_id: 200, project_id: 1 })]) },
  ]);
  expect(index.get(41)?.folder.id).toBe(10);
  expect(index.get(41)?.card.dashboard_id).toBe(100);
  expect(index.get(41)?.project.id).toBe(1);
  // A card may read another project than its dashboard's: its own project is on the card.
  expect(index.get(51)?.project.id).toBe(2);
  expect(index.get(51)?.card.project_id).toBe(1);
  // A text card runs no query, so no alert watches it.
  expect(index.has(42)).toBe(false);
});
