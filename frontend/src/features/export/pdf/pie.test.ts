import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { toChartData } from '../../dashboards/charts/chartData';
import { pieLayout, printedPie } from './pie';

const labels = [...Array.from({ length: 14 }, (_, i) => String(i)), t('chart.other')];
const values = [183, 157, 121, 95, 80, 73, 58, 53, 44, 39, 30, 25, 45, 240, 5];
const pie = printedPie({
  labels, shown: labels, other: true,
  series: [{ name: 'n', values, decimals: null, money: false }],
}, labels.map(() => '#555555'));

test('the city example fits all fifteen entries beside the total on a two-row half board', () => {
  expect(pie.total).toBe('1,248');
  for (const height of [297, 308]) {
    const layout = pieLayout({ width: 490, height }, pie);
    expect(layout.beside).toBe(true);
    expect(layout.overflow).toBe(false);
    expect(layout.shown).toHaveLength(15);
    expect(layout.shown.at(-1)).toMatchObject({ name: t('chart.other'), value: '5', share: '0.4%' });
    expect(layout.rowHeight * layout.shown.length).toBeLessThanOrEqual(height);
  }
});

test('a narrow card stacks the legend and keeps Other when names continue', () => {
  for (const height of [122, 297, 308]) {
    const layout = pieLayout({ width: 224, height }, pie);
    expect(layout.beside).toBe(false);
    expect(layout.overflow).toBe(true);
    expect(layout.shown.at(-1)).toEqual(pie.slices.at(-1));
    expect(layout.side + layout.gap + layout.rowHeight * layout.shown.length + 18).toBeLessThanOrEqual(height);
  }
});

test('a small reduction in ring size can avoid an entire extra page for a quarter-width card', () => {
  const layout = pieLayout({ width: 224, height: 308 }, { ...pie, other: false, slices: pie.slices.slice(0, 8) });
  expect(layout.shown).toHaveLength(8);
  expect(layout.overflow).toBe(false);
  expect(layout.side).toBeGreaterThan(130);
  expect(layout.side + layout.gap + 8 * layout.rowHeight).toBeLessThanOrEqual(308);
});

test('printed pie totals and slices use the same automatic measure as the dashboard', () => {
  const result = { columns: ['id', 'city', 'count'], rows: [[800, 'East', 3], [900, 'West', 9]], truncated: false };
  const chart = toChartData(result, { x: 'city', y: [], money: [] }, 'pie');
  expect(chart.ok).toBe(true);
  if (!chart.ok) return;
  const printed = printedPie(chart.data, []);
  expect(printed.total).toBe('12');
  expect(printed.slices).toMatchObject([{ value: '3', share: '25.0%' }, { value: '9', share: '75.0%' }]);
});
