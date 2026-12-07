import type { Scale } from 'chart.js';
import { expect, test } from 'vitest';

import type { ChartData } from './chartData';
import { chartConfig, fitLabel, withAlpha, xLabel, type ChartTheme } from './chartConfig';

const theme: ChartTheme = {
  accent: '#111111',
  prev: '#222222',
  slots: ['#a1a1a1', '#a2a2a2', '#a3a3a3', '#a4a4a4', '#a5a5a5'],
  panel: '#ffffff',
  text: '#333333',
  grid: '#444444',
  baseline: '#555555',
  font: 'system-ui',
  fontSize: 13,
};

// Tooltips are drawn by the card; these tests read the configuration only.
const noTip = () => undefined;

const data: ChartData = {
  labels: ['a', 'b', 'c'],
  shown: ['a', 'b', 'c'],
  series: [
    { name: 'x', values: [1, null, 3], money: false, decimals: null },
    { name: 'y', values: [4, 5, 6], money: false, decimals: null },
    { name: 'z', values: [7, 8, 9], money: false, decimals: null },
  ],
  other: false,
};

test('two series take the first two palette slots', () => {
  const two = { ...data, series: data.series.slice(0, 2) };
  const config = chartConfig(two, 'bar', theme, 'ltr', noTip);
  expect(config.type).toBe('bar');
  expect(config.data.datasets.map((dataset) => dataset.backgroundColor)).toEqual(['#a1a1a1', '#a2a2a2']);
  expect(config.data.datasets[0]?.data).toEqual([1, null, 3]);
});

test('area is a filled line and line is not filled', () => {
  const area = chartConfig(data, 'area', theme, 'ltr', noTip);
  expect(area.type).toBe('line');
  expect(area.data.datasets[0]).toMatchObject({ fill: 'origin', borderColor: '#a1a1a1', backgroundColor: '#a1a1a133' });
  expect(chartConfig(data, 'line', theme, 'ltr', noTip).data.datasets[0]).toMatchObject({ fill: false });
});

test('plots run left to right in an rtl page, and only their text follows the page', () => {
  const rtl = chartConfig(data, 'line', theme, 'rtl', noTip);
  // DESIGN.md: time runs left to right, with the y axis on the left.
  expect(rtl.data.labels).toEqual(['a', 'b', 'c']);
  expect(rtl.data.datasets[0]?.data).toEqual([1, null, 3]);
  expect(rtl.options?.scales?.y).toMatchObject({ position: 'left' });
  // The canvas tooltip is off: the card draws its own, in the page's direction.
  expect(rtl.options?.plugins?.tooltip).toMatchObject({ enabled: false });
});

test('axis charts leave the legend to the card', () => {
  expect(chartConfig(data, 'line', theme, 'rtl', noTip).options?.plugins?.legend?.display).toBe(false);
  expect(chartConfig(data, 'bar', theme, 'rtl', noTip).options?.plugins?.legend?.display).toBe(false);
});

test('a value line is 2px and the previous period is a 1.5px prev line', () => {
  const series = [data.series[0], { name: 'previous_value', values: [1, 2, 3], money: false, decimals: null }].filter((one) => one !== undefined);
  const config = chartConfig({ ...data, series }, 'line', theme, 'ltr', noTip);
  expect(config.data.datasets.map((dataset) => dataset.borderWidth)).toEqual([2, 1.5]);
  expect(config.data.datasets.map((dataset) => dataset.borderColor)).toEqual(['#111111', '#222222']);
});

test('pie colors each slice and turns NULL into an empty slice', () => {
  const slices = { labels: ['a', 'b', 'c'], shown: ['a', 'b', 'c'], series: [{ name: 'x', values: [1, null, 3], money: false, decimals: null }], other: false };
  const pie = chartConfig(slices, 'pie', theme, 'rtl', noTip);
  expect(pie.type).toBe('pie');
  expect(pie.data.datasets).toHaveLength(1);
  expect(pie.data.datasets[0]).toMatchObject({
    data: [1, 0, 3],
    backgroundColor: ['#a1a1a1', '#a2a2a2', '#a3a3a3'],
    borderColor: '#ffffff',
  });
});

test('withAlpha only changes hex colors', () => {
  expect(withAlpha('#0f6b6b', '33')).toBe('#0f6b6b33');
  expect(withAlpha('#abc', '33')).toBe('#aabbcc33');
  expect(withAlpha('rgb(1, 2, 3)', '33')).toBe('rgb(1, 2, 3)');
});

function points(count: number): ChartData {
  const labels = Array.from({ length: count }, (_, index) => String(index));
  return {
    labels,
    shown: labels,
    series: [{ name: 'x', values: Array.from({ length: count }, (_, index) => index), money: false, decimals: null }],
    other: false,
  };
}

test('a line draws no dots and the tooltip follows the pointer', () => {
  const line = chartConfig(points(10), 'area', theme, 'rtl', noTip);
  expect(line.data.datasets[0]).toMatchObject({ pointRadius: 0, pointHoverRadius: 4.5 });
  expect(line.options?.interaction).toMatchObject({ mode: 'index', intersect: false });
});

test('x labels lie flat and are thinned evenly on line, area and bar charts', () => {
  for (const type of ['line', 'area', 'bar'] as const) {
    for (const count of [10, 51, 180]) {
      const ticks = chartConfig(points(count), type, theme, 'rtl', noTip).options?.scales?.x?.ticks;
      expect(ticks, `${type} with ${String(count)} labels`).toMatchObject({ maxRotation: 0, minRotation: 0, autoSkip: true });
    }
  }
});

test('the value axis carries at most six labels on line, area and bar charts', () => {
  for (const type of ['line', 'area', 'bar'] as const) {
    const y = chartConfig(points(10), type, theme, 'rtl', noTip).options?.scales?.y;
    // Gridlines are drawn at the labels, so they thin with them.
    expect(y?.ticks?.maxTicksLimit, type).toBeLessThanOrEqual(6);
    expect(y?.grid?.display, type).not.toBe(false);
  }
});

test('every label on the value axis takes the unit of the largest one', () => {
  const ticks = [0, 200, 400, 600, 800, 1000].map((value) => ({ value }));
  // The callback reads no scale, so an empty one stands in.
  const scale = {} as Scale;
  for (const type of ['line', 'area', 'bar'] as const) {
    const callback = chartConfig(points(10), type, theme, 'rtl', noTip).options?.scales?.y?.ticks?.callback;
    const labels = ticks.map((tick, index) => callback?.call(scale, tick.value, index, ticks));
    expect(labels, type).toEqual(['0', '200', '400', '600', '800', '1,000']);
  }
});

// Ten pixels a character, so widths are easy to read.
const measure = (text: string) => [...text].length * 10;

test('a label that fits its slot is kept whole', () => {
  expect(fitLabel('الرياض', 60, measure)).toBe('الرياض');
});

test('a label wider than its slot is cut at its end with an ellipsis', () => {
  expect(fitLabel('منطقة الرياض الكبرى', 80, measure)).toBe('منطقة ا…');
  // A space before the ellipsis is dropped, so the cut reads as one word.
  expect(fitLabel('منطقة الرياض الكبرى', 70, measure)).toBe('منطقة…');
});

test('a slot too narrow for any letter keeps the ellipsis alone', () => {
  expect(fitLabel('منطقة', 5, measure)).toBe('…');
});

test('category labels share the plot, but never below a readable slot', () => {
  // 13 categories on 300px: each slot would be 23px, so the slot is the minimum and the rest are skipped.
  const narrow = xLabel('منطقة الرياض الكبرى', 300, 13, measure);
  expect(narrow.endsWith('…')).toBe(true);
  expect(measure(narrow)).toBeLessThanOrEqual(80);
  // Five categories on 1200px have room for the whole name.
  expect(xLabel('منطقة الرياض الكبرى', 1200, 5, measure)).toBe('منطقة الرياض الكبرى');
});

test('dates and times are thinned, never cut', () => {
  expect(xLabel('2026-11-08', 300, 30, measure)).toBe('2026-11-08');
  expect(xLabel('2026-11-08 10:00:00', 300, 30, measure)).toBe('2026-11-08 10:00:00');
});
