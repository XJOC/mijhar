import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, PeriodConfig, QueryResult, Schema, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import ar from '../../i18n/ar.json';
import en from '../../i18n/en.json';
import { emptyDef } from '../builder/defOps';
import { KpiColumns } from './KpiColumns';
import { changeComparison, periodBinding, periodCalendar, periodIssue, withPeriod, type PeriodSource } from './periodEditor';

const column = (name: string) => ({ table: 'shipments', name });
const builder: BuilderDef = {
  ...emptyDef(), table: 'shipments',
  conditions: [{ column: column('method'), op: 'is', values: ['standard'] }],
  breakdowns: [{ column: column('sent'), as: 'day', bucket: 'day' }],
  measures: [{ column: column('cost'), as: 'total', fn: 'sum' }],
};
const schema: Schema = {
  tables: [{ name: 'shipments', approx_rows: null, relations: [], columns: [
    { name: 'sent', type: 'DATE', primary_key: false },
    { name: 'cost', type: 'decimal', primary_key: false },
    { name: 'method', type: 'varchar', primary_key: false },
  ] }],
};
const filters: DashboardFilter[] = [
  { kind: 'date', name: 'start', label: 'First day', multiple: false, allowed_values: [], range_to: 'finish' },
  { kind: 'date', name: 'finish', label: 'Last day', multiple: false, allowed_values: [] },
];
const source = { builder, schema, filters, values: { start: ['2024-02-01'], finish: ['2024-02-29'] } };
const series: VisualConfig = { x: 'day', y: ['total'], kpi_mode: 'series', money: [], better: 'down' };
const preview: QueryResult = { columns: ['day', 'total'], rows: [['2024-02-01', 800]], truncated: false };

function render(visual: VisualConfig, periodSource?: PeriodSource, result: QueryResult | null = preview) {
  return renderToStaticMarkup(
    <KpiColumns visual={visual} result={result} periodSource={periodSource} label={(name) => name} onVisual={() => undefined} />,
  );
}

test('only an authorized series offers period totals, without changing the default comparison', () => {
  expect(render(series, source)).toContain(t('timeEditor.enable'));
  expect(render(series, source)).toContain(t('editor.kpi_series_hint'));
  expect(render(series)).not.toContain(t('timeEditor.enable'));
  expect(render({ ...series, kpi_mode: 'single' }, source)).not.toContain(t('timeEditor.enable'));
});

const period: PeriodConfig = {
  from: 'start', to: 'finish', time_zone: 'UTC',
  coverage_start: '2023-01-01', coverage_end: '2024-02-29', comparison: 'previous',
};
const active: VisualConfig = { ...series, click: 'off', period };
const february: QueryResult = {
  ...preview, rows: [],
  period: {
    start: '2024-02-01', endExclusive: '2024-03-01', executedAt: '2024-02-29T21:30Z',
    timeZone: 'UTC', coverage: { start: '2023-01-01', endExclusive: '2024-03-01' }, comparison: 'previous',
  },
};

test('the notice says the whole dashboard is affected, in both languages', () => {
  for (const word of ['اللوحة كلها', 'رابطًا عامًا', 'تنبيهًا', 'تقريرًا مجدولًا']) {
    expect(ar['timeEditor.private']).toContain(word);
  }
  for (const word of ['whole dashboard', 'public link', 'alert', 'scheduled report']) {
    expect(en['timeEditor.private']).toContain(word);
  }
});

test('opting in pins only the builder aliases and filter names and never guesses coverage', () => {
  const automatic = { ...series, x: null, y: [], money: ['total'] };
  const binding = periodBinding(automatic, source);
  if (typeof binding === 'string') throw new Error(binding);
  const next = withPeriod(automatic, binding);
  expect(next).toMatchObject({ ...series, click: 'off', money: ['total'] });
  expect(next.period).toEqual({ ...period, coverage_start: '', coverage_end: '' });
  expect(periodIssue(next, source, preview)).toBe('timeEditor.startRequired');
  expect(withPeriod(next, null)).not.toHaveProperty('period');
  expect(automatic).not.toHaveProperty('period');
  expect(periodIssue(series, undefined, null)).toBeNull();
});

test('a second date constraint or a mismatch in the linked range blocks comparison', () => {
  const range = { op: 'filter_range' as const, column: column('sent'), from: 'start', to: 'finish' };
  const check = (conditions: BuilderDef['conditions']) => periodIssue(active, { ...source, builder: { ...builder, conditions } }, null);
  expect(check([...builder.conditions, range])).toBeNull();
  expect(check([range, range])).not.toBeNull();
  expect(check([{ ...range, to: null }])).not.toBeNull();
  expect(check([{ ...range, column: column('method') }])).not.toBeNull();
  expect(check([{ column: column('sent'), op: 'before', values: ['2024-02-02'] }])).not.toBeNull();
  expect(periodIssue(active, { ...source, filters: [] }, null)).toBe('timeEditor.needPair');
  expect(periodIssue(active, { ...source, filters: filters.map(f => ({ ...f, multiple: true })) }, null)).not.toBeNull();
});

test('neither names nor a numeric preview prove an additive source or a civil day', () => {
  for (const extra of [
    { running: true }, { limit: 20 }, { source: builder }, { sort: [{ by: { result: 'day' }, dir: 'asc' as const }] },
    { measures: [{ fn: 'avg' as const, column: column('cost'), as: 'total' }] },
    { measures: [{ fn: 'sum' as const, column: column('method'), as: 'total' }] },
    { measures: [...builder.measures, { fn: 'count' as const, as: 'count' }] },
  ]) {
    expect(periodIssue(active, { ...source, builder: { ...builder, ...extra } }, preview)).not.toBeNull();
  }
  const tables = schema.tables.map(table => ({
    ...table, columns: table.columns.map(field => field.name === 'sent' ? { ...field, type: 'datetime' } : field),
  }));
  expect(periodIssue(active, { ...source, schema: { tables } }, preview)).not.toBeNull();
  expect(periodIssue(active, { ...source, schema: undefined }, preview)).not.toBeNull();
  expect(periodIssue({ ...active, x: null }, source, preview)).not.toBeNull();
  expect(periodIssue({ ...active, period: { ...period, to: 'moved' } }, source, preview)).not.toBeNull();
});

test('an existing configuration is hidden on loss of access and never turns into the last two points', () => {
  const html = render(active);
  expect(html).not.toContain('2023-01-01');
  expect(html).not.toContain(t('timeEditor.enable'));
  expect(html).not.toContain(t('editor.kpi_series_hint'));
  expect(html).not.toContain('<input');
  expect(periodIssue(active, undefined, null)).not.toBeNull();
});

test('only a chosen comparison asks for a date and changing basis removes it from the wire', () => {
  const selected = changeComparison(period, 'custom');
  expect(periodIssue({ ...active, period: selected }, source, null)).toBe('timeEditor.customRequired');
  const custom = { ...selected, custom_start: '2023-12-01' };
  expect(changeComparison(custom, 'year')).toEqual({ ...period, comparison: 'year' });
  expect(changeComparison(custom, 'previous')).toEqual(period);
  const html = render(active, source);
  expect(html).not.toContain(t('editor.kpi_series_hint'));
  expect(html).toContain('First day');
  expect(html).toContain('Last day');
  expect(html.match(/type="date"/g)).toHaveLength(2);
  expect(render({ ...active, period: custom }, source).match(/type="date"/g)).toHaveLength(3);
});

test('the board instant sets the inclusive end and latest start, even with no result rows', () => {
  if (!february.period) throw new Error('Missing window');
  const custom = { ...period, comparison: 'custom' as const, custom_start: '2024-01-04' };
  const utc = { ...active, period: custom };
  expect(periodIssue(utc, source, february)).toBeNull();
  const html = render(utc, source, february);
  expect(html).toContain('2024-01-31');
  expect(html).toContain('max="2024-01-04"');
  expect(render(utc, source)).not.toContain('2024-01-31');
  const time_zone = 'Asia/Riyadh';
  const riyadh = { ...active, period: { ...custom, time_zone } };
  const result = { ...february, period: { ...february.period, timeZone: time_zone } };
  expect(periodIssue(riyadh, source, result)).toBe('timeEditor.overlap');
  const invalid = render(riyadh, source, result);
  expect(invalid).toContain('aria-invalid="true"');
  expect(invalid).not.toContain('2024-01-31');
  expect(invalid).toContain('max="2024-01-03"');
});

test('coverage is inclusive, validates real dates and uses only matching server bounds', () => {
  const check = (patch: Partial<PeriodConfig>, result: QueryResult | null = february) =>
    periodIssue({ ...active, period: { ...period, ...patch } }, source, result);
  expect(check({ coverage_start: '2024-01-04', coverage_end: '2024-02-28' })).toBeNull();
  expect(check({ coverage_start: '2024-01-05' })).toBe('timeEditor.outside');
  expect(check({ coverage_end: '2024-02-27' })).toBe('timeEditor.outside');
  expect(check({ coverage_end: '2024-02-30' }, null)).not.toBeNull();
  expect(check({ coverage_end: '2022-12-31' }, null)).not.toBeNull();
  expect(check({ comparison: 'custom', custom_start: '2022-12-31' }, null)).toBe('timeEditor.customOutside');
  expect(check({ comparison: 'custom', custom_start: '2024-02-01' }, null)).toBe('timeEditor.overlap');
  expect(check({ custom_start: '2023-12-01' }, null)).not.toBeNull();
  const moved = { ...source, values: { start: ['2024-02-02'], finish: ['2024-02-29'] } };
  expect(render({ ...active, period: { ...period, comparison: 'custom', custom_start: '2023-12-01' } }, moved, february))
    .not.toContain('2023-12-28');
});

test('a comparison can be edited without an ordinary preview or its inferred columns', () => {
  const html = render(active, source, null);
  expect(html).toContain('2024-02-29');
  expect(html).toContain('total');
  expect(html).toContain('Asia/Riyadh');
  expect(html).toContain(t('timeEditor.coverageHint'));
  expect(html).toContain(t('timeEditor.previousHint'));
  expect(html).toContain(t('timeEditor.gaps'));
  expect(html).toContain(t('timeEditor.private'));
  expect(html).toContain(t('editor.better_down'));
  expect(html).not.toContain(t('editor.kpi_series_hint'));
  expect(render(active, { ...source, filters: [] }, null)).not.toContain('2024-02-29');
  expect(render(series, source, null)).toContain(t('editor.columns_need_run'));
});

test('the editor distinguishes a waiting day, an unmatched leap day and an unresolved range', () => {
  if (!february.period) throw new Error('Missing window');
  const year = { ...period, comparison: 'year' as const };
  const values = { start: ['2024-02-29'], finish: ['2024-02-29'] };
  const leap = { ...february, period: { ...february.period, start: '2024-02-29' } };
  expect(periodCalendar(year, values, leap)).toEqual({ note: 'timeEditor.waiting' });
  const closed = { ...leap, period: { ...leap.period, executedAt: '2024-03-01T00:00Z' } };
  expect(periodCalendar(year, values, closed)).toEqual({ note: 'timeEditor.noMatch' });
  expect(periodCalendar(year, { start: [], finish: [] }, closed)).toEqual({ note: 'timeEditor.onRun' });
  expect(periodCalendar(year, { start: ['@month:0'], finish: ['@day:0'] }, null)).toEqual({ note: 'timeEditor.onRun' });
  expect(periodCalendar(year, { start: ['@month:0'], finish: ['@day:0'] }, february).issue).toBeUndefined();
});

test('check the full inclusive length before the board timezone clips the current day', () => {
  const start = ['2023-01-01'];
  const check = (finish: string[]) => periodCalendar({ ...period, coverage_start: '2020-01-01' }, { start, finish }, null);
  expect(check(['2025-03-10']).issue).toBeUndefined();
  for (const finish of [[], ['2022-12-31'], ['2025-03-11'], ['2024-02-30'], ['2024-01-01', '2024-01-02']]) {
    expect(check(finish).issue).toBe('timeEditor.invalidRange');
  }
});

test('the start picker gives the latest possible date while the custom start is still blank', () => {
  const draft = changeComparison(period, 'custom');
  expect(periodCalendar(draft, source.values, february)).toMatchObject({ issue: 'timeEditor.customRequired', latest: '2024-01-04' });
  expect(render({ ...active, period: draft }, source, february)).toContain('max="2024-01-04"');
});

test('the amount flag is limited to the sum, and a stale axis or a reserved filter name cannot be saved', () => {
  const before = { ...series, money: ['day', 'total', 'old'] };
  const binding = periodBinding(before, source);
  if (typeof binding === 'string') throw new Error(binding);
  expect(withPeriod(before, binding).money).toEqual(['total']);
  expect(periodIssue({ ...active, money: before.money }, source, null)).toBe('timeEditor.changed');
  const reserved = filters.map(f => f.name === 'start' ? { ...f, name: 'tab' } : f);
  expect(periodIssue(active, { ...source, filters: reserved }, null)).toBe('timeEditor.needPair');
  const measures = builder.measures.map(m => ({ ...m, as: 'DAY' }));
  expect(periodBinding(series, { ...source, builder: { ...builder, measures } })).toBe('timeEditor.names');
});

test('never show a computed end when time, zone or completeness cannot be verified', () => {
  if (!february.period) throw new Error('Missing window');
  const custom = { ...period, comparison: 'custom' as const, custom_start: '2023-12-01' };
  for (const input of [
    { ...february, truncated: true },
    { ...february, period: { ...february.period, executedAt: '2024-02-29T21:30' } },
    { ...february, period: { ...february.period, timeZone: 'Asia/Riyadh' } },
  ]) {
    const calendar = periodCalendar(custom, source.values, input);
    expect(calendar.last).toBeUndefined();
    expect(calendar.issue ?? calendar.note).toBeDefined();
  }
});
