import { expect, test } from 'vitest';

import type { Cell, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { toChartData } from './chartData';
import { isQuietSeries } from './palette';
import { plotFace } from './plotFace';

const visual: VisualConfig = { x: 'day', y: ['total'], col_col: 'status', money: [] };

function split(rows: Cell[][], more: Partial<VisualConfig> = {}) {
  const settings = { ...visual, ...more };
  return toChartData({ columns: ['day', 'status', settings.y[0] ?? ''], rows, truncated: false }, settings, 'line');
}

function data(rows: Cell[][], more?: Partial<VisualConfig>) {
  const checked = split(rows, more);
  if (!checked.ok) throw new Error(checked.problem.kind);
  return checked.data;
}

const figures = (rows: Cell[][], more?: Partial<VisualConfig>) => data(rows, more).series.map(({ name, values }) => [name, values]);

const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((name, index) => ['2026-12-01', name, 10 - index]);

test('each value is a series, days run in time, and a missing pair stays a gap', () => {
  const rows = [['2026-12-02', 'paid', 5], ['2026-12-01', 'new', 2], ['2026-12-01', 'paid', 3]];
  expect(data(rows).labels).toEqual(['2026-12-01', '2026-12-02']);
  expect(data(rows).sliceRows).toEqual([1, 0]);
  expect(figures(rows)).toEqual([['new', [2, null]], ['paid', [3, 5]]]);
});

test('numbers on the axis run upwards and names stay as they first came', () => {
  expect(data([[10, 'a', 1], [9, 'b', 1]]).labels).toEqual(['9', '10']);
  expect(data([['Riyadh', 'a', 1], ['Abha', 'b', 1]]).labels).toEqual(['Riyadh', 'Abha']);
});

test('series keep their order when their sizes change, with NULL last', () => {
  const rows = (first: number, second: number) => [['x', null, 99], ['x', 2026, first], ['x', 2025, second]];
  const names = ['2025', '2026', t('value.null')];
  expect(data(rows(1, 9)).series.map(({ name }) => name)).toEqual(names);
  expect(data(rows(9, 1)).series.map(({ name }) => name)).toEqual(names);
});

test('repeated rows add up only where their values do', () => {
  const rows = [['x', 'a', '0.10'], ['x', 'a', '0.20']];
  expect(data(rows).series[0]?.values[0]).toBeCloseTo(0.3);
  expect(split(rows, { y: ['avg_total'] })).toEqual({ ok: false, problem: { kind: 'split_repeats' } });
  expect(data(rows, { y: ['avg_total'], stack: 'stacked' }).series[0]?.values[0]).toBeCloseTo(0.3);
});

test('a sixth value keeps its name, quietly', () => {
  const drawn = data(six);
  expect(drawn.series.map(({ name }) => name)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  expect(isQuietSeries(drawn, 5)).toBe(true);
  expect(drawn.split?.cells.at(-1)).toBe('f');
});

test('from the seventh the smallest are one, or are left out and counted', () => {
  const rows = [['2026-12-01', 'aa', 1], ...six];
  expect(figures(rows).at(-1)).toEqual([t('chart.other'), [6]]);
  expect(data(rows).split).toMatchObject({ cells: ['a', 'b', 'c', 'd', 'e', null], left: 0 });
  const averages = data(rows, { y: ['avg_total'] });
  expect(averages.series).toHaveLength(5);
  expect(averages.split?.left).toBe(2);
});

test('a value goes by the name the card gives it, and one called like a comparison is not one', () => {
  const rows = [['x', 'previous_buyer', 1], ['x', 'z', 2]];
  expect(isQuietSeries(data(rows), 0)).toBe(false);
  const values = { z: 'مدفوع' };
  expect(data(rows, { table_columns: [{ name: 'status', label: 'الحالة', hidden: false, values }] }).series.map(({ name }) => name)).toContain('مدفوع');
});

test('a filter that leaves one value keeps the axes, where a lone series writes on its columns', () => {
  const rows = [['2026-12-01', 'paid', 5], ['2026-12-02', 'paid', 6]];
  const room = { width: 600, height: 300 };
  const lone = toChartData({ columns: ['day', 'status', 'total'], rows, truncated: false }, { x: 'day', y: ['total'], money: [] }, 'bar');
  expect(lone.ok && plotFace(lone.data, 'bar', room, (text) => text.length * 8)).not.toBe('axes');
  expect(plotFace(data(rows), 'bar', room, (text) => text.length * 8)).toBe('axes');
});
