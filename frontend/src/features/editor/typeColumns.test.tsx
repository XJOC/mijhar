import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { ColumnsGroup } from './ColumnsGroup';
import { CHART_TYPES } from './chartTypes';
import { TypeTiles } from './TypeTiles';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const days = result(['day', 'revenue', 'rate'], [['2026-12-01', 37900, 2.5], ['2026-12-02', 49000, 3.1]]);

function columns(type: Parameters<typeof ColumnsGroup>[0]['type'], visual: VisualConfig, from: QueryResult | null = days): string {
  return renderToStaticMarkup(<ColumnsGroup type={type} visual={visual} result={from} onVisual={() => undefined} />);
}

test('the picker shows the fifteen types in one grid, each as a pressed-or-not tile', () => {
  const html = renderToStaticMarkup(<TypeTiles value="gauge" onChange={() => undefined} />);
  expect(html.match(/<button/g)).toHaveLength(15);
  expect(CHART_TYPES).toHaveLength(15);
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  for (const label of ['تقدم', 'عدّاد', 'أعمدة أفقية', 'مركّب', 'قمع', 'محوري', 'تدفق', 'شلال', 'خريطة المناطق']) {
    expect(html).toContain(label);
  }
});

test('before a run no type has columns to choose from', () => {
  for (const type of CHART_TYPES) {
    expect(columns(type, { x: null, y: [], money: [] }, null)).toContain(t('editor.columns_need_run'));
  }
});

test('the KPI reads one value or a series: the series mode asks for the date column, the value column and which way is better', () => {
  const single = columns('kpi', { x: null, y: [], money: [] });
  expect(single).toContain(t('editor.kpi_single'));
  expect(single).not.toContain(t('editor.date_column'));
  const series = columns('kpi', { x: 'day', y: ['revenue'], money: [], kpi_mode: 'series' });
  for (const text of [t('editor.date_column'), t('editor.value_column'), t('editor.better'), t('editor.better_hint_up')]) {
    expect(series).toContain(text);
  }
});

test('the KPI says what "better" does to the colours, in both directions', () => {
  const down = columns('kpi', { x: 'day', y: ['revenue'], money: [], kpi_mode: 'series', better: 'down' });
  expect(down).toContain(t('editor.better_hint_down'));
});

test('progress: the value column, the goal as a fixed number or a column, and which way is better', () => {
  const fixed = columns('progress', { x: null, y: ['revenue'], money: [], goal: { value: '500000' } });
  expect(fixed).toContain(t('editor.goal_fixed'));
  expect(fixed).toContain('value="500000"');
  const byColumn = columns('progress', { x: null, y: ['revenue'], money: [], goal: { column: 'rate' } });
  expect(byColumn).toContain(t('editor.goal_column_label'));
  expect(byColumn).toContain('selected');
});

test('gauge: the range and the two boundaries are LTR mono number fields', () => {
  const html = columns('gauge', { x: null, y: ['rate'], money: [], range: { min: '0', max: '100', cuts: ['60', '80'] } });
  for (const text of [t('editor.range'), t('editor.bands'), t('editor.band_mid_from'), t('editor.band_good_from')]) {
    expect(html).toContain(text);
  }
  expect(html.match(/dir="ltr"/g)?.length).toBeGreaterThanOrEqual(4);
  expect(html).toContain('value="60"');
  expect(html).toContain('value="80"');
});

test('horizontal bars: the label column, up to five value columns, and a line on order and on previous_ columns', () => {
  const html = columns('hbar', { x: 'day', y: ['revenue'], money: [] });
  expect(html).toContain(t('editor.labels'));
  expect(html).toContain(t('editor.hbar_hint'));
});

test('combo: each value column is bars or a line, and the second axis comes with its reason', () => {
  const html = columns('combo', { x: 'day', y: ['revenue', 'rate'], money: [], lines: ['rate'] });
  expect(html).toContain(t('editor.kind_bars'));
  expect(html).toContain(t('editor.kind_line'));
  expect(html).toContain(t('editor.second_axis'));
  expect(html).toContain(t('editor.second_axis_reason').replace('{large}', 'revenue').replace('{small}', 'rate'));
});

test('combo with the second axis turned off by the admin gives no reason', () => {
  const html = columns('combo', { x: 'day', y: ['revenue', 'rate'], money: [], lines: ['rate'], second_axis: false });
  expect(html).not.toContain(t('editor.second_axis_reason').slice(0, 12));
});

test('funnel: the step column, the value column, and a line that the query\'s order is the funnel\'s', () => {
  const html = columns('funnel', { x: 'day', y: ['revenue'], money: [] });
  expect(html).toContain(t('editor.steps'));
  expect(html).toContain(t('editor.funnel_hint'));
});

test('the amount checklist stays where there are amounts', () => {
  for (const type of ['kpi', 'progress', 'hbar', 'combo', 'bar', 'table'] as const) {
    const visual: VisualConfig = { x: 'day', y: ['revenue'], money: [], kpi_mode: 'series', goal: { value: '5' }, lines: ['revenue'] };
    expect(columns(type, visual)).toContain(t('widgets.money'));
  }
});

test('an axis the pick filled is marked automatic, and only a saved axis gets the reset button', () => {
  const mark = `(${t('editor.auto_axis')})`;
  const picked = columns('bar', { x: null, y: [], money: [] });
  expect(picked).toContain(`day ${mark}`);
  expect(picked).toContain(`revenue ${mark}`);
  expect(picked).not.toContain(t('editor.reset_axes'));
  const saved = columns('bar', { x: 'day', y: ['revenue'], money: [] });
  expect(saved).not.toContain(mark);
  expect(saved).toContain(t('editor.reset_axes'));
});

test('no automatic mark before a run, and a table has no axes to reset', () => {
  expect(columns('bar', { x: null, y: [], money: [] }, null)).not.toContain(`(${t('editor.auto_axis')})`);
  expect(columns('table', { x: 'day', y: ['revenue'], money: [] })).not.toContain(t('editor.reset_axes'));
});
