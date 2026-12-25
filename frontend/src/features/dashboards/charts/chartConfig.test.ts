import type { Scale } from 'chart.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { ChartData } from './chartData';
import { axisWord, chartConfig, chartRoom, fitLabel, pieNames, withAlpha, xLabel, type ChartTheme } from './chartConfig';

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
  ink: '#666666',
  onAccent: '#777777',
  pale: '#888888',
  dir: 'rtl',
  rest: ['#b1b1b1', '#b2b2b2', '#b3b3b3', '#b4b4b4'],
};

// A lone line measures the value written beside its end, on a canvas.
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterEach(() => vi.unstubAllGlobals());

// Tooltips are drawn by the card; these tests read the configuration only.
const noTip = () => undefined;
// A card two rows tall, the board's usual height, unless a test says otherwise.
const rows = 2;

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
  const config = chartConfig(two, 'bar', theme, noTip, rows);
  expect(config.type).toBe('bar');
  expect(config.data.datasets.map((dataset) => dataset.backgroundColor)).toEqual(['#a1a1a1', '#a2a2a2']);
  expect(config.data.datasets[0]?.data).toEqual([1, null, 3]);
});

test('area is a filled line and line is not filled', () => {
  const area = chartConfig(data, 'area', theme, noTip, rows);
  expect(area.type).toBe('line');
  expect(area.data.datasets[0]).toMatchObject({ fill: 'origin', borderColor: '#a1a1a1', backgroundColor: '#a1a1a133' });
  expect(chartConfig(data, 'line', theme, noTip, rows).data.datasets[0]).toMatchObject({ fill: false });
});

test('plots run left to right in an rtl page, and only their text follows the page', () => {
  const rtl = chartConfig(data, 'line', theme, noTip, rows);
  // DESIGN.md: time runs left to right, with the y axis on the left.
  expect(rtl.data.labels).toEqual(['a', 'b', 'c']);
  expect(rtl.data.datasets[0]?.data).toEqual([1, null, 3]);
  expect(rtl.options?.scales?.y).toMatchObject({ position: 'left' });
  // The canvas tooltip is off: the card draws its own, in the page's direction.
  expect(rtl.options?.plugins?.tooltip).toMatchObject({ enabled: false });
});

test('axis charts leave the legend to the card', () => {
  expect(chartConfig(data, 'line', theme, noTip, rows).options?.plugins?.legend?.display).toBe(false);
  expect(chartConfig(data, 'bar', theme, noTip, rows).options?.plugins?.legend?.display).toBe(false);
});

test('a value line is 2.5px, 3px when alone, and the previous period is a 1.5px prev line', () => {
  const series = [data.series[0], { name: 'previous_value', values: [1, 2, 3], money: false, decimals: null }].filter((one) => one !== undefined);
  const config = chartConfig({ ...data, series }, 'line', theme, noTip, rows);
  expect(config.data.datasets.map((dataset) => dataset.borderWidth)).toEqual([2.5, 1.5]);
  expect(config.data.datasets.map((dataset) => dataset.borderColor)).toEqual(['#111111', '#222222']);
  const alone = chartConfig({ ...data, series: data.series.slice(0, 1) }, 'line', theme, noTip, rows);
  expect(alone.data.datasets[0]?.borderWidth).toBe(3);
});

test('the column under the pointer takes the colour the leading one has', () => {
  const months = { labels: ['a', 'b'], shown: ['a', 'b'], series: [{ name: 'x', values: [3, 1], money: false, decimals: null }], other: false };
  const columns = chartConfig(months, 'bar', theme, noTip, rows, undefined, 'flat');
  expect(columns.data.datasets[0]).toMatchObject({ backgroundColor: ['#111111', theme.pale], hoverBackgroundColor: '#111111' });
});

test('pie colors each slice and turns NULL into an empty slice', () => {
  const slices = { labels: ['a', 'b', 'c'], shown: ['a', 'b', 'c'], series: [{ name: 'x', values: [1, null, 3], money: false, decimals: null }], other: false };
  const pie = chartConfig(slices, 'pie', theme, noTip, rows);
  expect(pie.type).toBe('pie');
  expect(pie.data.datasets).toHaveLength(1);
  expect(pie.data.datasets[0]).toMatchObject({
    data: [1, 0, 3],
    // Few slices: the largest is the accent and the rest are paler by size.
    backgroundColor: ['#b1b1b1', '#b2b2b2', '#111111'],
    borderColor: '#ffffff',
  });
});

test('the pie is a ring, so the total has a hole to sit in', () => {
  const slices = { labels: ['a', 'b'], shown: ['a', 'b'], series: [{ name: 'x', values: [1, 3], money: false, decimals: null }], other: false };
  expect(chartConfig(slices, 'pie', theme, noTip, rows).options).toMatchObject({ cutout: '62%' });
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
  const line = chartConfig(points(10), 'area', theme, noTip, rows);
  expect(line.data.datasets[0]).toMatchObject({ pointRadius: 0, pointHoverRadius: 5 });
  expect(line.options?.interaction).toMatchObject({ mode: 'index', intersect: false });
});

test('x labels lie flat and are thinned evenly on line, area and bar charts', () => {
  for (const type of ['line', 'area', 'bar'] as const) {
    for (const count of [10, 51, 180]) {
      const ticks = chartConfig(points(count), type, theme, noTip, rows).options?.scales?.x?.ticks;
      expect(ticks, `${type} with ${String(count)} labels`).toMatchObject({ maxRotation: 0, minRotation: 0, autoSkip: true });
    }
  }
});

test('the value axis carries at most six labels on line, area and bar charts', () => {
  for (const type of ['line', 'area', 'bar'] as const) {
    const y = chartConfig(points(10), type, theme, noTip, rows).options?.scales?.y;
    // Gridlines are drawn at the labels, so they thin with them.
    expect(y?.ticks?.maxTicksLimit, type).toBeLessThanOrEqual(6);
    expect(y?.grid?.display, type).not.toBe(false);
  }
});

describe('a card one row tall leaves room for the plot and its x labels', () => {
  test('at one row there is no legend and at most three value labels', () => {
    expect(chartRoom(1).legend).toBe(false);
    for (const type of ['line', 'area', 'bar'] as const) {
      const y = chartConfig(points(10), type, theme, noTip, 1).options?.scales?.y;
      expect(y?.ticks?.maxTicksLimit, type).toBeLessThanOrEqual(3);
    }
  });

  test('at two rows the legend and six value labels stay', () => {
    expect(chartRoom(2).legend).toBe(true);
    for (const type of ['line', 'area', 'bar'] as const) {
      expect(chartConfig(points(10), type, theme, noTip, 2).options?.scales?.y?.ticks?.maxTicksLimit, type).toBe(6);
    }
  });
});

test('a line or an area on zero stands beside its value axis, whose labels are round steps up to the highest mark', () => {
  for (const type of ['line', 'area'] as const) {
    const config = chartConfig(points(10), type, theme, noTip, rows, undefined, 'body');
    expect(config.options?.scales?.y, type).toMatchObject({ display: true, position: 'left', beginAtZero: true, max: 9, ticks: { includeBounds: false } });
    expect(config.data.datasets[0], type).toMatchObject({ fill: 'origin' });
  }
  // Under a solid area the lines its values are read by would be hidden.
  const layer = (type: 'line' | 'area') => chartConfig(points(10), type, theme, noTip, rows, undefined, 'body').options?.scales?.y?.grid?.z;
  expect([layer('line'), layer('area')]).toEqual([0, 1]);
});

test('columns that carry their own values have no value axis', () => {
  expect(chartConfig(points(3), 'bar', theme, noTip, rows, undefined, 'flat').options?.scales?.y).toMatchObject({ display: false });
});

test('the pie names are drawn by the card, never by Chart.js', () => {
  const slices = { labels: ['a', 'b'], shown: ['a', 'b'], series: [{ name: 'x', values: [1, 3], money: false, decimals: null }], other: false };
  for (const height of [1, 2, 3]) {
    expect(chartConfig(slices, 'pie', theme, noTip, height).options?.plugins?.legend?.display).toBe(false);
  }
});

describe('where the pie names go, from the card size in board units', () => {
  test('a card one row tall has no names', () => {
    for (const cols of [1, 2, 3, 4]) {
      expect(pieNames(cols, 1), `${String(cols)}x1`).toBe('none');
    }
  });

  test('one column by two rows keeps the whole card for the ring, on a phone it shows the names below', () => {
    expect(pieNames(1, 2)).toBe('phone');
  });

  test('a narrow tall card puts the names under the ring', () => {
    expect(pieNames(1, 3)).toBe('below');
  });

  test('two columns or more by two rows or more put the names beside the ring', () => {
    for (const cols of [2, 3, 4]) {
      for (const rows of [2, 3]) {
        expect(pieNames(cols, rows), `${String(cols)}x${String(rows)}`).toBe('side');
      }
    }
  });
});

test('every label on the value axis takes the unit of the largest one', () => {
  const ticks = [0, 200, 400, 600, 800, 1000].map((value) => ({ value }));
  // The callback reads no scale, so an empty one stands in.
  const scale = {} as Scale;
  for (const type of ['line', 'area', 'bar'] as const) {
    const callback = chartConfig(points(10), type, theme, noTip, rows).options?.scales?.y?.ticks?.callback;
    const labels = ticks.map((tick, index) => callback?.call(scale, tick.value, index, ticks));
    expect(labels, type).toEqual(['0', '200', '400', '600', '800', '1,000'].map(axisWord));
  }
});

test('a word on an axis reads in its own direction, and a figure keeps its sign at its left', () => {
  // The plot runs left to right: without the isolate the ellipsis of a cut Arabic name stands before it.
  expect(axisWord('منطقة ا…')).toBe('\u2068منطقة ا…\u2069');
  expect(axisWord('600 ألف')).toBe('\u2068600 ألف\u2069');
  expect(axisWord('\u2212150 ألف')).toBe('\u2068\u2066\u2212150\u2069 ألف\u2069');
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
