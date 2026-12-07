import { expect, test } from 'vitest';

import type { ChartData } from './chartData';
import { chartConfig, withAlpha, type ChartTheme } from './chartConfig';

const theme: ChartTheme = {
  series: ['#111111', '#222222'],
  text: '#333333',
  grid: '#444444',
  surface: '#ffffff',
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

test('series take token colors in turn, wrapping around', () => {
  const config = chartConfig(data, 'bar', theme, 'ltr');
  expect(config.type).toBe('bar');
  expect(config.data.datasets.map((dataset) => dataset.backgroundColor)).toEqual(['#111111', '#222222', '#111111']);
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
  expect(rtl.options?.scales?.x).toMatchObject({ reverse: true });
  expect(rtl.options?.scales?.y).toMatchObject({ position: 'right' });
  expect(rtl.options?.plugins?.legend).toMatchObject({ rtl: true, textDirection: 'rtl' });

  const ltr = chartConfig(data, 'line', theme, 'ltr');
  expect(ltr.options?.scales?.x).toMatchObject({ reverse: false });
  expect(ltr.options?.scales?.y).toMatchObject({ position: 'left' });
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
    backgroundColor: ['#111111', '#222222', '#111111'],
    borderColor: '#ffffff',
  });
});

test('withAlpha only changes hex colors', () => {
  expect(withAlpha('#0f6b6b', '33')).toBe('#0f6b6b33');
  expect(withAlpha('#abc', '33')).toBe('#aabbcc33');
  expect(withAlpha('rgb(1, 2, 3)', '33')).toBe('rgb(1, 2, 3)');
});
