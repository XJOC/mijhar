import { expect, test } from 'vitest';

import type { DashboardView, Widget, WorkspaceFolder, WorkspaceTree } from '../../../api/types';
import { blockedReason, dashboardsOf, indexCards } from './cardIndex';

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

const period: Widget['visual_config'] = {
  x: 'day', y: ['amount'], money: [], kpi_mode: 'series', click: 'off',
  period: { from: 'start', to: 'end', time_zone: 'UTC', coverage_start: '2024-01-01', coverage_end: '2025-01-01', comparison: 'previous' },
};

test.each([
  widget(42, { shared_metric: true, project_id: null, tab_id: 2 }),
  widget(43, { visual_config: period, tab_id: 2 }),
])('a private card $id excludes all tabs of just its own dashboard', (privateCard) => {
  const [shop, stock] = dashboardsOf(TREE);
  if (!shop || !stock) throw new Error('the tree has two dashboards');
  const index = indexCards([
    { place: shop, view: view(100, [widget(41, { tab_id: 1 }), privateCard]) },
    { place: stock, view: view(200, [widget(51, { dashboard_id: 200 })]) },
  ]);
  expect([...index.keys()]).toEqual([51]);
});

test('multi-level pivots and queries without a database are omitted while flat pivots remain available', () => {
  const [place] = dashboardsOf(TREE);
  if (!place) throw new Error('missing dashboard');
  const pivot = { x: 'region', col_col: 'channel', y: ['sales'], money: [] };
  const cards = [
    widget(41, { chart_type: 'pivot', visual_config: { ...pivot, pivot_levels: { children: ['city'], measures: [{ as: 'sales', fn: 'sum' }] } } }),
    widget(42, { chart_type: 'pivot', visual_config: pivot }),
    widget(43, { project_id: null }),
    widget(44),
  ];
  expect([...indexCards([{ place, view: view(100, cards) }]).keys()]).toEqual([42, 44]);
});

test('only independent filters can be pinned to an alert, even before a child value is selected', () => {
  const [place] = dashboardsOf(TREE);
  if (!place) throw new Error('missing dashboard');
  const dashboard = view(100, [widget(41)]);
  const region = { name: 'region', label: 'Region', kind: 'text' as const, multiple: false, allowed_values: [], values_query: { project_id: 1 } };
  const city = { ...region, name: 'city', label: 'City' };
  const index = (filters: DashboardView['filters']) => indexCards([{ place, view: { ...dashboard, filters } }]);
  expect(index([region, { ...city, depends_on: region.name }]).size).toBe(0);
  expect(index([region, city]).has(41)).toBe(true);
});

test('a card that takes no alert says which rule stops it, and an unknown card says nothing', () => {
  const pivot = widget(43, { chart_type: 'pivot', visual_config: { x: 'region', y: ['sales'], money: [], pivot_levels: { children: ['city'], measures: [{ as: 'sales', fn: 'sum' }] } } });
  const text = widget(42, { chart_type: 'text', body: 'hello', project_id: null });
  const region = { name: 'region', label: 'Region', kind: 'text' as const, multiple: false, allowed_values: [], values_query: { project_id: 1 } };
  const views = [
    view(100, [widget(41), text, pivot]),
    view(200, [widget(51), widget(52, { visual_config: period, tab_id: 2 })]),
    { ...view(300, [widget(61)]), filters: [region, { ...region, name: 'city', depends_on: 'region' }] },
  ];
  expect(blockedReason(views, 42)).toBe('editorLock.alertUnavailable');
  expect(blockedReason(views, 43)).toBe('editorLock.pivot');
  expect(blockedReason(views, 51)).toBe('editorLock.privateBoard');
  expect(blockedReason(views, 61)).toBe('editorLock.linked');
  expect(blockedReason(views, 99)).toBeUndefined();
});
