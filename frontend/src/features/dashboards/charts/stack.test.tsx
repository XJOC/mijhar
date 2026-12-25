import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Cell, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { MenuOpenContext } from '../drillContext';
import { toChartData, type PlotType } from './chartData';
import { ChartTooltip } from './ChartTooltip';
import { computeCombo } from './combo';
import { goalRoom } from './goalLine';
import { pileHeights, pileTotal } from './stack';

const rows: Cell[][] = [['a', 30, 10], ['b', null, 5], ['c', 0, 0]];
const visual: VisualConfig = { x: 'city', y: ['paid', 'open'], money: [], stack: 'percent' };

function check(more: Partial<VisualConfig> = {}, type: PlotType = 'bar', cells = rows) {
  return toChartData({ columns: ['city', 'paid', 'open'], rows: cells, truncated: false }, { ...visual, ...more }, type);
}

function data(more?: Partial<VisualConfig>, type?: PlotType, cells?: Cell[][]) {
  const checked = check(more, type, cells);
  if (!checked.ok) throw new Error(checked.problem.kind);
  return checked.data;
}

test('shares are of what stands at the label, and nothing has no share', () => {
  const { series } = data();
  expect(pileHeights(series, 0, 'percent', false)).toEqual([0.75, null, null]);
  expect(pileHeights(series, 1, 'percent', false)).toEqual([0.25, 1, null]);
  expect(pileTotal(series, 1)).toBe(5);
});

test('a stacked area takes a missing value as nothing, and a column has none', () => {
  const { series } = data({ stack: 'stacked' });
  expect(pileHeights(series, 0, 'stacked', true)).toEqual([30, 0, 0]);
  expect(pileHeights(series, 0, 'stacked', false)).toEqual([30, null, 0]);
});

test('a line, and one series alone, have nothing to stack', () => {
  expect(data({}, 'line').stack).toBeUndefined();
  expect(data({ y: ['paid'] }).stack).toBeUndefined();
});

test('shares are refused with a negative value, and amounts are not', () => {
  const refund = [['a', 30, -10]];
  expect(check({}, 'bar', refund)).toEqual({ ok: false, problem: { kind: 'percent_negative' } });
  expect(check({ stack: 'stacked' }, 'bar', refund).ok).toBe(true);
});

test('a goal is a fixed number, and shares have none', () => {
  expect(data({ stack: 'stacked', goal: { value: '40.5' } }).goal).toBe(40.5);
  expect(data({ goal: { value: '40' } }).goal).toBeUndefined();
});

test('the tooltip says the value beside its share, then the total', () => {
  const tip = { points: [{ series: 0, index: 0 }, { series: 1, index: 0 }], x: 10, box: 300, y: 0, flip: false, centred: false };
  const text = renderToStaticMarkup(<ChartTooltip tip={tip} data={data()} colors={[]} pie={false} dir="rtl" />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(text).toContain('paid 30 75%');
  expect(text).toContain(`${t('chart.total')} 40`);
});

const orders = { columns: ['city', 'paid', 'open', 'orders'], rows: [['a', 30, 10, 20]], truncated: false };
const withLine: VisualConfig = { ...visual, y: ['paid', 'open', 'orders'], lines: ['orders'] };

test("a line beside a pile counts in neither its total nor its shares", () => {
  const made = computeCombo(orders, withLine);
  if (!made.ok) throw new Error(made.problem.kind);
  const tip = { points: [0, 1, 2].map((series) => ({ series, index: 0 })), x: 10, box: 300, y: 0, flip: false, centred: false };
  const squares = made.combo.kinds.map((kind) => kind === 'bar');
  const text = renderToStaticMarkup(<ChartTooltip tip={tip} data={made.combo.data} colors={[]} pie={false} dir="rtl" squares={squares} />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(text).toContain('paid 30 75% open 10 25% orders 20 ' + t('chart.total') + ' 40');
});

test('one column beside a line has nothing to stand on', () => {
  const made = computeCombo(orders, { ...withLine, y: ['paid', 'orders'] });
  expect(made.ok && made.combo.data.stack).toBeUndefined();
});

test('the tooltip gives way to the menu of a click', () => {
  const tip = { points: [{ series: 0, index: 0 }], x: 10, box: 300, y: 0, flip: false, centred: false };
  const drawn = <ChartTooltip tip={tip} data={data()} colors={[]} pie={false} dir="rtl" />;
  expect(renderToStaticMarkup(<MenuOpenContext value>{drawn}</MenuOpenContext>)).toBe('');
});

test('a goal keeps a line of its own over the plot', () => {
  expect(goalRoom({ bottom: 26 }, undefined)).toEqual({ bottom: 26 });
  expect(goalRoom({ bottom: 26 }, 40).top).toBeGreaterThan(0);
});

test('beside shares a line has a scale of its own', () => {
  const made = computeCombo(
    { columns: ['city', 'paid', 'open', 'orders'], rows: [['a', 30, 10, 20]], truncated: false },
    { ...visual, y: ['paid', 'open', 'orders'], lines: ['orders'], second_axis: false },
  );
  expect(made.ok && made.combo.secondAxis).toBe(true);
});
