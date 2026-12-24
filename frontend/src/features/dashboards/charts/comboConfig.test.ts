import type { Scale } from 'chart.js';
import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import type { ChartTheme } from './chartConfig';
import { computeCombo } from './combo';
import { comboConfig } from './comboConfig';

const theme: ChartTheme = {
  accent: '#4cb5d5',
  prev: '#6b727d',
  slots: ['#3fa9c9', '#dd7b2e', '#7b93f0', '#c49117', '#e2689a'],
  panel: '#16191e',
  text: '#8d949e',
  grid: '#21252c',
  baseline: '#343943',
  font: 'sans-serif',
  fontSize: 13,
  ink: '#666666',
  onAccent: '#777777',
  pale: '#888888',
  dir: 'rtl',
  rest: ['#b1b1b1', '#b2b2b2', '#b3b3b3', '#b4b4b4'],
};

function build(rows: Cell[][], visual: VisualConfig, height = 2, narrow = false) {
  const result: QueryResult = { columns: ['day', 'revenue', 'rate'], rows, truncated: false };
  const computed = computeCombo(result, visual);
  if (!computed.ok) {
    throw new Error(computed.problem.kind);
  }
  return comboConfig(computed.combo, theme, () => undefined, height, narrow);
}

const rows: Cell[][] = [['2026-12-01', 37900, 2.5], ['2026-12-02', 49000, 3.1], ['2026-12-03', 41300, 2.9]];
const visual: VisualConfig = { x: 'day', y: ['revenue', 'rate'], money: [], lines: ['rate'] };

test('a bar dataset and a line dataset, bars drawn first and the line over them, in palette slots 1 and 2', () => {
  const [bars, line] = build(rows, visual).data.datasets;
  expect(bars?.type).toBe('bar');
  expect(line?.type).toBe('line');
  expect(bars?.backgroundColor).toBe(theme.slots[0]);
  expect(line?.borderColor).toBe(theme.slots[1]);
  expect((bars?.order ?? 0) > (line?.order ?? 0)).toBe(true);
});

test('hovering a bar keeps its colour: the others are dimmed by a plugin, not by Chart.js lightening it', () => {
  const [bars] = build(rows, visual).data.datasets;
  expect(bars?.hoverBackgroundColor).toBe(theme.slots[0]);
});

test('with a second axis the line reads y1 at the right and the bars keep y at the left', () => {
  const config = build(rows, visual);
  expect(config.data.datasets.map((set) => set.yAxisID)).toEqual(['y', 'y1']);
  expect(config.options?.scales?.y?.position).toBe('left');
  expect(config.options?.scales?.y1?.position).toBe('right');
});

test('the gridlines follow the left axis: the right axis has none and the same number of steps', () => {
  const scales = build(rows, visual).options?.scales;
  expect(scales?.y1?.grid?.drawOnChartArea).toBe(false);
  expect((scales?.y as { max?: number } | undefined)?.max).toBe(60000);
  expect((scales?.y1 as { max?: number } | undefined)?.max).toBe(4);
});

test('a one-row card has two steps and so three labels per axis', () => {
  const scales = build(rows, visual, 1).options?.scales;
  expect((scales?.y as { ticks?: { stepSize?: number } } | undefined)?.ticks?.stepSize).toBe(25000);
  expect((scales?.y as { max?: number } | undefined)?.max).toBe(50000);
});

test('without a second axis every series reads y', () => {
  const config = build(rows, { ...visual, second_axis: false });
  expect(config.data.datasets.map((set) => set.yAxisID)).toEqual(['y', 'y']);
  expect(config.options?.scales?.y1).toBeUndefined();
});

test('a narrow plot labels only its first and last x', () => {
  const ticks = build(rows, visual, 2, true).options?.scales?.x?.ticks;
  // The scale only has to measure text and know its width.
  const scale = { width: 200, ctx: { save: () => undefined, restore: () => undefined, measureText: () => ({ width: 10 }) } } as unknown as Scale;
  const all = [0, 1, 2].map((value) => ({ value, label: String(value) }));
  const labelled = all.map((tick, index) => ticks?.callback?.call(scale, tick.value, index, all));
  expect(labelled[0]).not.toBe('');
  expect(labelled[1]).toBe('');
  expect(labelled[2]).not.toBe('');
  expect(ticks?.align).toBe('inner');
  expect(ticks?.autoSkip).toBe(false);
});
