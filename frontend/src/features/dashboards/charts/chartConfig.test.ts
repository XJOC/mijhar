import { expect, test } from 'vitest';

import type { ChartData } from './chartData';
import { chartConfig, MAX_POINTS_WITH_DOTS, withAlpha, type ChartTheme } from './chartConfig';
import { sliceColors } from './palette';

const theme: ChartTheme = {
  accent: '#111111',
  prev: '#222222',
  panel: '#ffffff',
  text: '#333333',
  grid: '#444444',
  font: 'system-ui',
};

const data: ChartData = {
  labels: ['a', 'b', 'c'],
  series: [
    { name: 'x', values: [1, null, 3] },
    { name: 'y', values: [4, 5, 6] },
    { name: 'z', values: [7, 8, 9] },
  ],
};

test('two series are the accent and the previous period', () => {
  const two = { labels: data.labels, series: data.series.slice(0, 2) };
  const config = chartConfig(two, 'bar', theme, 'ltr');
  expect(config.type).toBe('bar');
  expect(config.data.datasets.map((dataset) => dataset.backgroundColor)).toEqual(['#111111', '#222222']);
  expect(config.data.datasets[0]?.data).toEqual([1, null, 3]);
});

test('area is a filled line and line is not filled', () => {
  const area = chartConfig(data, 'area', theme, 'ltr');
  expect(area.type).toBe('line');
  expect(area.data.datasets[0]).toMatchObject({ fill: 'origin', borderColor: '#111111', backgroundColor: '#11111133' });
  expect(chartConfig(data, 'line', theme, 'ltr').data.datasets[0]).toMatchObject({ fill: false });
});

test('rtl starts the x axis on the right and puts the y axis there', () => {
  const rtl = chartConfig(data, 'line', theme, 'rtl');
  // Chart.js draws index 0 on the left, so the first category comes last.
  expect(rtl.data.labels).toEqual(['c', 'b', 'a']);
  expect(rtl.data.datasets[0]?.data).toEqual([3, null, 1]);
  expect(rtl.options?.scales?.x).not.toHaveProperty('reverse');
  expect(rtl.options?.scales?.y).toMatchObject({ position: 'right' });
  expect(rtl.options?.plugins?.legend).toMatchObject({ rtl: true, textDirection: 'rtl' });

  const ltr = chartConfig(data, 'line', theme, 'ltr');
  expect(ltr.data.labels).toEqual(['a', 'b', 'c']);
  expect(ltr.options?.scales?.y).toMatchObject({ position: 'left' });
  // The caller's data is left as it was.
  expect(data.labels).toEqual(['a', 'b', 'c']);
});

test('a single series hides the legend', () => {
  const single = chartConfig({ labels: ['a'], series: [{ name: 'x', values: [1] }] }, 'bar', theme, 'ltr');
  expect(single.options?.plugins?.legend?.display).toBe(false);
});

test('pie colors each slice and turns NULL into an empty slice', () => {
  const pie = chartConfig({ labels: ['a', 'b', 'c'], series: [{ name: 'x', values: [1, null, 3] }] }, 'pie', theme, 'rtl');
  expect(pie.type).toBe('pie');
  expect(pie.data.datasets).toHaveLength(1);
  expect(pie.data.datasets[0]).toMatchObject({
    data: [1, 0, 3],
    backgroundColor: sliceColors(theme, 3),
    borderColor: '#ffffff',
  });
});

test('withAlpha only changes hex colors', () => {
  expect(withAlpha('#0f6b6b', '33')).toBe('#0f6b6b33');
  expect(withAlpha('#abc', '33')).toBe('#aabbcc33');
  expect(withAlpha('rgb(1, 2, 3)', '33')).toBe('rgb(1, 2, 3)');
});

function points(count: number): ChartData {
  return {
    labels: Array.from({ length: count }, (_, index) => String(index)),
    series: [{ name: 'x', values: Array.from({ length: count }, (_, index) => index) }],
  };
}

test('a line keeps its dots up to the threshold and drops them past it', () => {
  const few = chartConfig(points(MAX_POINTS_WITH_DOTS), 'line', theme, 'rtl');
  expect(few.options).not.toHaveProperty('elements');
  expect(few.options).not.toHaveProperty('interaction');

  const many = chartConfig(points(MAX_POINTS_WITH_DOTS + 1), 'area', theme, 'rtl');
  expect(many.options?.elements?.point).toMatchObject({ radius: 0 });
  // With no dot to aim at, the tooltip picks the point under the pointer's x.
  expect(many.options?.interaction).toMatchObject({ mode: 'index', intersect: false });
});

test('line labels are thinned, never tilted', () => {
  for (const count of [10, 180]) {
    const line = chartConfig(points(count), 'line', theme, 'rtl');
    expect(line.options?.scales?.x?.ticks).toMatchObject({ maxRotation: 0 });
  }
});

test('bars keep the default x labels, which may tilt to fit category names', () => {
  const bar = chartConfig(points(MAX_POINTS_WITH_DOTS + 1), 'bar', theme, 'rtl');
  expect(bar.options).not.toHaveProperty('elements');
  expect(bar.options?.scales?.x?.ticks).not.toHaveProperty('maxRotation');
});
