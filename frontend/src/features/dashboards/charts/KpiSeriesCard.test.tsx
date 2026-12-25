import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { DashboardFilter, FilterValues, KpiPeriodOptions, PeriodConfig, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { readerPreview } from '../../editor/readerPreview';
import { CardContext, DrillContext } from '../drillContext';
import { headerPeriod } from '../headerPeriod';
import { KpiCard } from './KpiCard';
import { KpiSeriesCard } from './KpiSeriesCard';
import { ResultChart } from './ResultChart';

const period: PeriodConfig = {
  from: 'start', to: 'end', comparison: 'previous', time_zone: 'UTC',
  coverage_start: '2023-01-01', coverage_end: '2024-02-29',
};
const options: KpiPeriodOptions = {
  start: '2024-02-01', endExclusive: '2024-02-04', executedAt: '2024-02-03T21:30Z',
  timeZone: 'UTC', comparison: 'previous', coverage: { start: '2023-01-01', endExclusive: '2024-03-01' },
};
const series: VisualConfig = { kpi_mode: 'series', x: 'day', y: ['cost'], money: ['cost'], better: 'down' };
const saved: VisualConfig = { ...series, click: 'off', period };
const daily: QueryResult = {
  columns: ['day', 'cost'], truncated: false,
  rows: [['2024-02-02', '810.25'], ['2024-01-31', '1200.00'], ['2024-01-30', '800.00'], ['2024-02-01', '789.75']],
};
const executed: QueryResult = { ...daily, period: options };

function render(result: QueryResult, visual: VisualConfig = saved) {
  return renderToStaticMarkup(<KpiSeriesCard result={result} visual={visual} title="Shipping" rows={2} />);
}

/** What a person reads: a large amount's fraction stands small in a mark of its own. */
const text = (html: string) => html.replace(/<[^>]+>/g, '');

test('a saved comparison uses both closed ranges, the board clock, precision, currency and direction', () => {
  const html = render(executed);
  expect(html).toContain('1,600.00');
  expect(html).toContain('2,000.00');
  expect(html).toContain('−20.0%');
  expect(html).toContain('text-up');
  expect(html).toContain(t('money.riyal'));
  expect(html).toContain('UTC');
  expect(html).toContain('<summary');
  // A one-row card shows its top only: the judgement is there, and the basis follows it.
  expect(html.indexOf(t('timeCard.good'))).toBeLessThan(html.indexOf(t('timeView.previous').replace('{zone}', t('timeView.utc'))));
  expect(html).not.toContain('810.25');
  expect(html).not.toContain('789.75');
});

test('a missing configuration or run proof never compares the last two rows, even in accessible text', () => {
  for (const html of [render(daily), render(executed, series)]) {
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('810.25');
    expect(html).not.toContain('789.75');
    expect(html).not.toContain('<summary');
  }
});

test('the header and editor reader preview never describe the last point of a period response', () => {
  for (const [result, visual] of [[executed, saved], [daily, saved], [executed, series]] as const) {
    expect(headerPeriod('kpi', visual, result)).toBeNull();
    expect(readerPreview('kpi', 'Shipping', result, visual).kind).not.toBe('sentence');
  }
});

test('without period metadata a sparse series still compares the latest available points', () => {
  const html = render({ ...daily, rows: [['2024-01-01', 320], ['2024-02-02', 400]] }, series);
  expect(text(html)).toContain('400');
  expect(text(html)).toContain(`${t('kpi.higher').replace('{change}', '25%')} ${t('kpi.than')} `);
  expect(text(html)).toContain('320');
  expect(html).not.toContain('<summary');
});

test('a saved series rejects conflicting modes, comparisons, zones and inclusive coverage bounds', () => {
  const conflicts: VisualConfig[] = [
    { ...saved, kpi_mode: 'single' },
    { ...saved, click: 'auto' },
    { ...saved, click: undefined },
    { ...saved, money: ['day'] },
    { ...saved, board_link: { dashboard_id: 9, column: 'day', target: 'date', filters: [] } },
    { ...saved, pivot_levels: { children: ['category'], measures: [{ as: 'cost', fn: 'sum' }] } },
    { ...saved, period: { ...period, to: period.from } },
    { ...saved, period: { ...period, from: ' ' } },
    { ...saved, period: { ...period, time_zone: 'Asia/Riyadh' } },
    { ...saved, period: { ...period, comparison: 'year' } },
    { ...saved, period: { ...period, custom_start: '2023-01-01' } },
    { ...saved, period: { ...period, coverage_start: '2023-01-02' } },
    { ...saved, period: { ...period, coverage_end: '2024-03-01' } },
    { ...saved, period: { ...period, coverage_end: '2024-02-28' } },
  ];
  for (const visual of conflicts) {
    const html = render(executed, visual);
    expect(html).toContain(t('timeView.unverified'));
    expect(html).not.toMatch(/1,600|810\.25|789\.75|<summary/);
  }
});

test('a saved card rejects results after its dashboard dates or filter pair change', () => {
  const card = { id: 9, title: 'Shipping', off: true, rows: false };
  const field: DashboardFilter = { name: 'start', label: 'Start', kind: 'date', multiple: false, allowed_values: [] };
  const filters = [{ ...field, range_to: 'end' }, { ...field, name: 'end', label: 'End' }];
  const dates = { start: ['2024-02-01'], end: ['2024-02-03'] };
  function onBoard(applied: FilterValues, fields: DashboardFilter[] = filters) {
    return renderToStaticMarkup(
      <DrillContext value={{ filters: fields, applied, pick: () => undefined }}>
        <CardContext value={card}>
          <KpiSeriesCard result={executed} visual={saved} title={card.title} rows={2} />
        </CardContext>
      </DrillContext>,
    );
  }
  expect(onBoard(dates)).toContain('1,600.00');
  expect(onBoard({ start: ['@month:0'], end: ['@day:0'] })).toContain('1,600.00');
  for (const html of [
    onBoard({ ...dates, start: ['2024-02-02'] }),
    onBoard({ ...dates, end: ['2024-02-04'] }),
    onBoard({ ...dates, end: [] }),
    onBoard(dates, []),
  ]) {
    expect(html).toContain(t('timeView.unverified'));
    expect(html).not.toMatch(/1,600|810\.25|789\.75|<summary/);
  }
});

test('a custom baseline needs the exact saved start, and only a custom comparison takes one', () => {
  const custom: VisualConfig = { ...saved, period: { ...period, comparison: 'custom', custom_start: '2024-01-30' } };
  const run = { ...options, comparison: 'custom', customStart: '2024-01-30' } as const;
  const html = render({ ...daily, period: run }, custom);
  expect(html).toContain('2,000.00');
  expect(html).toContain(t('timeView.custom').replace('{zone}', t('timeView.utc')));
  expect(html).toContain(t('timeView.clipped'));
  expect(render({ ...daily, period: { ...run, customStart: '2024-01-29' } }, custom)).toContain(t('timeView.unverified'));
  const extra = { ...saved, period: { ...period, custom_start: run.customStart } };
  expect(render({ ...daily, period: { ...options, customStart: run.customStart } }, extra)).toContain(t('timeView.unverified'));
});

test('a leap day omitted from a closed Riyadh year is not described as an unfinished day', () => {
  const visual: VisualConfig = { ...saved, period: { ...period, comparison: 'year', time_zone: 'Asia/Riyadh' } };
  const run: KpiPeriodOptions = {
    ...options, start: '2024-02-28', endExclusive: '2024-03-01', executedAt: '2024-02-29T21:30Z',
    comparison: 'year', timeZone: 'Asia/Riyadh',
  };
  const html = render({ ...daily, rows: [['2024-02-28', 468], ['2023-02-28', 640]], period: run }, visual);
  expect(html).toContain('468');
  expect(html).toContain('640');
  expect(html).toContain(t('timeView.riyadh'));
  expect(html).not.toContain(t('timeView.clipped'));
});

test('a result must only contain the daily date and sum, with no extra measures or auto-selected axes', () => {
  const extra = { ...executed, columns: [...daily.columns, 'other'], rows: daily.rows.map((row) => [...row, 99]) };
  for (const html of [render(extra), render(executed, { ...saved, x: null }), render(executed, { ...saved, y: [] })]) {
    expect(html).toContain('role="alert"');
    expect(html).not.toMatch(/810\.25|789\.75|1,600|2,000|<summary/);
  }
});

test('a missing base leaves only the full current sum, never a change from the last day', () => {
  const html = render({ ...executed, rows: daily.rows.filter(([day]) => day !== '2024-01-30') });
  expect(text(html)).toContain('1,600.00');
  expect(html).toContain(t('timeCard.missingBase'));
  expect(html).not.toMatch(/810\.25|789\.75|<summary|2\.6%/);
});

test('waiting, partial or invalid runs give their reason without the daily numbers', () => {
  const blocked: [QueryResult, string][] = [
    [{ ...executed, rows: [], period: { ...options, executedAt: '2024-02-01T12:00Z' } }, t('timeCard.waiting')],
    [{ ...executed, truncated: true }, t('timeCard.truncated')],
    [{ ...executed, period: { ...options, executedAt: '' } }, t('timeCard.invalidTime')],
    [{ ...executed, rows: daily.rows.slice(1) }, t('timeCard.missingCurrent')],
    [{ ...executed, rows: [...daily.rows, ['2024-02-01', 5]] }, t('timeCard.invalidSeries')],
    [{ ...executed, columns: ['day', 'other'] }, t('chart.missing_column')],
  ];
  for (const [result, reason] of blocked) {
    const html = render(result);
    expect(html).toContain(reason);
    expect(html).not.toMatch(/810\.25|789\.75|1,600|2,000|<summary/);
  }
});

test('a period cannot fall through to an ordinary single figure or a plot', () => {
  const single = { columns: ['cost'], rows: [[4242]], truncated: false };
  const figure = renderToStaticMarkup(<KpiCard result={single} visual={{ x: null, y: [], money: [] }} />);
  expect(figure).toContain('4,242');
  const blocked = [
    <KpiCard result={{ ...single, period: options }} visual={{ x: null, y: [], money: [] }} />,
    <ResultChart type="pie" result={executed} visual={series} label="cost" cols={4} rows={2} />,
    <ResultChart type="line" result={daily} visual={saved} label="cost" cols={4} rows={2} />,
  ];
  for (const element of blocked) {
    const html = renderToStaticMarkup(element);
    expect(html).toContain(t('timeView.unverified'));
    expect(html).not.toMatch(/4,242|810\.25|789\.75|<canvas/);
  }
});
