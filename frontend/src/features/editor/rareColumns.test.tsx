import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { ChartType, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { joinList } from '../../i18n/list';
import { emptyDef, withTable } from '../builder/defOps';
import { fill } from '../dashboards/drill';
import { CHART_TYPE_LABEL } from './chartTypes';
import { ColumnsGroup } from './ColumnsGroup';
import { fittingTypes, validAxes } from './rareAxes';
import { TypeTiles } from './TypeTiles';
import { visualFor } from './typeConfig';
import { emptyWidget, setupProblem, withType } from './widgetInput';

const flow: QueryResult = { columns: ['from', 'to', 'v'], rows: [['A', 'B', '2.1'], ['C', 'B', '4.2']], truncated: false };
const steps: QueryResult = { columns: ['step', 'v'], rows: [['A', '184.2'], ['B', '142.8'], ['C', '-58.9']], truncated: false };
const places: QueryResult = { columns: ['name', 'v'], rows: [['الرياض', 5], ['عسير', 2], ['حائل', 0]], truncated: false };

test('the type picker suggests matching shapes without forbidding other types', () => {
  expect(fittingTypes(null)).toEqual([]);
  expect(fittingTypes(places)).toEqual(['map']);
  // Amounts that only add up are no way up and down.
  expect(fittingTypes(steps)).toEqual(['waterfall']);
  expect(fittingTypes({ ...steps, rows: [['A', 1], ['B', -2]] })).toEqual([]);
  expect(fittingTypes(flow)).toEqual(['sankey', 'pivot']);
  expect(fittingTypes({ ...places, rows: [['A', 1], ['B', 2]] })).toEqual([]);
  expect(fittingTypes({ ...flow, truncated: true })).toEqual([]);
  const tiles = renderToStaticMarkup(<TypeTiles result={flow} value="table" onChange={() => undefined} />);
  expect(tiles).toContain('aria-live="polite"');
  const fits = (types: readonly ChartType[]) => fill(t('rare.fit'), { types: joinList(types.map((type) => t(CHART_TYPE_LABEL[type]))) });
  expect(tiles).toContain(fits(['sankey', 'pivot']));
  // The chosen one needs no suggestion beside it.
  expect(renderToStaticMarkup(<TypeTiles result={flow} value="pivot" onChange={() => undefined} />)).toContain(fits(['sankey']));
  expect(tiles).not.toContain('disabled');
});

test('each chart chooses and displays the axes on an explicit switch', () => {
  for (const type of ['pivot', 'sankey', 'waterfall', 'map'] as const) {
    const result = type === 'pivot' || type === 'sankey' ? flow : places;
    const form = withType(emptyWidget(1), type, true, result);
    expect(setupProblem(form, result)).toBeNull();
    const visual = form.visual_config;
    expect(visual.x).toBe(result.columns[0]);
    expect(visual.y).toEqual(['v']);
    const html = renderToStaticMarkup(<ColumnsGroup type={type} visual={visual} result={result} onVisual={() => undefined} />);
    const key = { pivot: 'rare.col', sankey: 'rare.target', waterfall: 'rare.first', map: 'rare.region' } as const;
    expect(html).toContain(t(key[type]));
    if (type === 'pivot') expect(visual.col_col).toBe('to');
    if (type === 'sankey') expect(visual.target).toBe('to');
  }
});

test('reselecting a saved pivot preserves swapped axes and explicit false values', () => {
  const form = withType(emptyWidget(1), 'pivot', false, flow);
  const saved = { ...form.visual_config, x: 'to', col_col: 'from', totals: { rows: true, cols: false } };
  expect(withType({ ...form, visual_config: saved }, 'pivot', false, flow).visual_config).toEqual(saved);
  expect(visualFor('sankey', saved)).toEqual({ x: 'to', y: ['v'], money: [] });
  const options = { x: 'name', y: ['v'], money: [], first_is_total: false, end_total: false };
  expect(visualFor('waterfall', options)).toEqual(options);
  expect(visualFor('map', options)).toEqual({ x: 'name', y: ['v'], money: [] });
});

test('validation catches stale or ambiguous columns before saving', () => {
  const form = withType(emptyWidget(1), 'sankey', true, flow);
  const config = form.visual_config;
  expect(validAxes('sankey', { ...config, target: config.x ?? '' }, flow)).toBe(false);
  expect(validAxes('pivot', { ...config, col_col: 'v' }, flow)).toBe(false);
  expect(validAxes('map', { ...config, y: ['to'] }, flow)).toBe(false);
  expect(validAxes('sankey', config, { ...flow, columns: ['from', 'from', 'v'] })).toBe(false);
  expect(setupProblem(form, places)).toEqual({ kind: 'rare_axes' });
  expect(setupProblem(withType(emptyWidget(1), 'pivot', true))).toEqual({ kind: 'rare_axes' });
});

test('the shorter list of names goes across the top, and a total is of what adds up', () => {
  const wide: QueryResult = { columns: ['status', 'city', 'v'], rows: Array.from({ length: 40 }, (_, i) => ['s' + String(i % 3), 'c' + String(i), i]), truncated: false };
  expect(fittingTypes(wide)).toEqual(['sankey', 'pivot']);
  const def: BuilderDef = {
    ...withTable(emptyDef(), 'orders'),
    breakdowns: [{ column: { table: 'orders', name: 'status' }, bucket: null, as: 'status' }, { column: { table: 'orders', name: 'city' }, bucket: null, as: 'city' }],
  };
  const crossed = (fn: 'sum' | 'avg') =>
    withType(emptyWidget(1, { ...def, measures: [{ fn, column: { table: 'orders', name: 'total' }, as: 'v' }] }), 'pivot', true, wide).visual_config;
  expect(crossed('sum')).toEqual({ x: 'city', col_col: 'status', y: ['v'], money: [] });
  expect(crossed('avg').totals).toEqual({ rows: false, cols: false });
  // A written query says nothing of how its value was counted.
  expect(withType(emptyWidget(1), 'pivot', true, wide).visual_config.totals).toBeUndefined();
});

test('a missing dimension is never suggested or saved for a pivot or flow', () => {
  const missing = { ...flow, rows: [['A', 'Jan', 1], [null, 'Feb', 2]] };
  expect(fittingTypes(missing)).toEqual([]);
  for (const type of ['pivot', 'sankey'] as const) {
    const form = withType(emptyWidget(1), type, true, missing);
    expect(setupProblem(form, missing)).toEqual({ kind: 'rare_axes' });
  }
});

test('pivot suggestions and save enforce both axis limits and refuse incomplete totals', () => {
  for (const [n, m] of [[500, 24], [501, 24], [500, 25]] as const) {
    const sample = { ...flow, rows: Array.from({ length: n }, (_, i) => ['r' + String(i), 'c' + String(i % m), 1]) };
    const form = withType(emptyWidget(1), 'pivot', true, sample);
    const allowed = n === 500 && m === 24;
    expect(fittingTypes(sample).includes('pivot')).toBe(allowed);
    expect(setupProblem(form, sample) === null).toBe(allowed);
    expect(setupProblem(form, { ...sample, truncated: true })).not.toBeNull();
  }
});
