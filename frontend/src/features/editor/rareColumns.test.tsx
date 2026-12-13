import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { ColumnsGroup } from './ColumnsGroup';
import { fittingTypes, validAxes } from './rareAxes';
import { TypeTiles } from './TypeTiles';
import { visualFor } from './typeConfig';
import { emptyWidget, setupProblem, withType } from './widgetInput';

const flow: QueryResult = { columns: ['from', 'to', 'v'], rows: [['A', 'B', '2.1'], ['C', 'B', '4.2']], truncated: false };
const places: QueryResult = { columns: ['name', 'v'], rows: [['الرياض', 5], ['عسير', 2], ['حائل', 0]], truncated: false };

test('the type picker suggests matching shapes without forbidding other types', () => {
  expect(fittingTypes(null)).toEqual([]);
  expect(fittingTypes(places)).toEqual(['waterfall', 'map']);
  expect(fittingTypes(flow)).toEqual(['sankey', 'pivot']);
  expect(fittingTypes({ ...places, rows: [['A', 1], ['B', 2]] })).toEqual([]);
  expect(fittingTypes({ ...flow, truncated: true })).toEqual([]);
  const tiles = renderToStaticMarkup(<TypeTiles result={flow} value="table" onChange={() => undefined} />);
  expect(tiles).toContain('aria-live="polite"');
  expect(tiles.split(t('rare.fit'))).toHaveLength(4);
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
