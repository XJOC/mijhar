import { QueryClient, QueryObserver } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { ChartType, KpiPeriodOptions, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { CardBody, type CardFace } from './CardBody';
import { CardEmpty, CardError, CardSkeleton } from './CardStates';
import { WidgetBody } from './WidgetBody';

const EDITOR = '/cards/4/edit?dashboard=3';

const period: KpiPeriodOptions = {
  coverage: { start: '2023-01-01', endExclusive: '2024-03-01' }, comparison: 'previous', timeZone: 'UTC',
  start: '2024-02-01', endExclusive: '2024-02-02', executedAt: '2024-02-03T09:00Z',
};
const comparison: CardFace = {
  id: 4, chart_type: 'kpi', title: 'Cost', height: 3, width: 12,
  visual_config: {
    x: 'day', y: ['cost'], money: [], kpi_mode: 'series', click: 'off',
    period: { from: 'from', to: 'to', coverage_start: '2023-01-01', coverage_end: '2024-02-29', time_zone: 'UTC', comparison: 'previous' },
  },
};
const metric: CardFace = {
  ...comparison, shared_metric: true, visual_config: { x: null, y: ['net_sales'], money: [], click: 'off' },
};
const amount: QueryResult = { columns: ['net_sales'], rows: [['12345.00']], truncated: false };

/** What a person reads: a large amount's fraction stands small in a mark of its own. */
const text = (html: string) => html.replace(/<[^>]+>/g, '');

test('a period on either side cannot go to a table or a single KPI, even with ordinary-looking rows', () => {
  for (const chart_type of ['table', 'kpi'] as const) {
    const widget = { ...comparison, chart_type, visual_config: { ...comparison.visual_config, kpi_mode: 'single' as const } };
    for (const node of [
      <WidgetBody widget={widget} result={amount} />,
      <WidgetBody widget={{ ...widget, visual_config: metric.visual_config }} result={{ ...amount, period }} />,
    ]) {
      const html = render(node);
      expect(html).toContain(t('timeView.unverified'));
      expect(html).not.toMatch(/12,345|12345|<table/);
    }
  }
});

test('the card lets the verified comparison explain a run with no rows', async () => {
  const client = new QueryClient();
  const observer = new QueryObserver<QueryResult>(client, { queryKey: ['period'], enabled: false });
  for (const [options, reason] of [
    [period, t('timeCard.missingCurrent')],
    [{ ...period, executedAt: '2024-02-01T09:00Z' }, t('timeCard.waiting')],
    [{ ...period, comparison: 'year', start: '2024-02-29', endExclusive: '2024-03-01', executedAt: '2024-03-01T09:00Z' }, t('timeCard.noMatch')],
  ] as const) {
    const visual = comparison.visual_config;
    const widget = { ...comparison, visual_config: { ...visual, period: visual.period && { ...visual.period, comparison: options.comparison } } };
    observer.getCurrentQuery().setState({ status: 'success', data: { columns: ['day', 'cost'], rows: [], truncated: false, period: options } });
    observer.updateResult();
    const stream = await renderToReadableStream(<CardBody widget={widget} run={observer.getCurrentResult()} actions={{}} />);
    await stream.allReady;
    const html = await new Response(stream).text();
    expect(html).toContain(reason);
    expect(html).not.toContain(t('widget.empty'));
  }
  client.clear();
});

test('a refused comparison carries neither its previous days nor an editor action', () => {
  const client = new QueryClient();
  const observer = new QueryObserver<QueryResult>(client, { queryKey: ['period'], enabled: false });
  const data = { columns: ['day', 'cost'], rows: [['2024-02-01', 615]], truncated: false, period };
  observer.getCurrentQuery().setState({ data, status: 'error', error: new ApiError(403, 'forbidden') });
  observer.updateResult();
  const html = render(<CardBody widget={comparison} run={observer.getCurrentResult()} actions={{ editTo: EDITOR }} />);
  expect(html).toContain(t('widget.forbidden'));
  expect(html).not.toContain(EDITOR);
  expect(html).not.toMatch(/615|<summary|<time /);
  client.clear();
});

test('a metric hides the last answer during a refresh, errors and denials, and accepts a real zero', () => {
  const client = new QueryClient();
  const observer = new QueryObserver<QueryResult>(client, { queryKey: ['metric'], enabled: false });
  const query = observer.getCurrentQuery();
  const show = () => {
    observer.updateResult();
    return render(<CardBody widget={metric} run={observer.getCurrentResult()} actions={{ editTo: EDITOR }} />);
  };
  query.setState({ status: 'success', data: amount });
  expect(text(show())).toContain('12,345.00');
  for (const fetchStatus of ['fetching', 'paused'] as const) {
    query.setState({ fetchStatus });
    expect(show()).toContain('aria-busy="true"');
    expect(show()).not.toContain('12,345');
  }
  query.setState({ fetchStatus: 'idle', status: 'error', error: new ApiError(504, 'query_timeout') });
  expect(show()).toContain(t('action.retry'));
  expect(show()).not.toContain('12,345');
  expect(show()).not.toContain(EDITOR);
  query.setState({ error: new ApiError(403, 'forbidden') });
  expect(show()).toContain(t('widget.forbidden'));
  expect(show()).not.toContain('12,345');
  query.setState({ status: 'success', error: null, data: { ...amount, rows: [] } });
  expect(show()).toContain(t('widget.empty'));
  expect(show()).not.toContain(EDITOR);
  query.setState({ data: { ...amount, rows: [['0.00']] } });
  expect(show()).toContain('0.00');
  client.clear();
});

test('metric cards never substitute an ordinary query, an impact preview, or a partial result', () => {
  for (const data of [
    { ...amount, columns: ['other'] }, { ...amount, rows: [[null]] }, { ...amount, truncated: true },
    { ...amount, rows: [[12345.25]] }, { ...amount, rows: [['12,345.00']] },
    { ...amount, rows: [[12345], [98765]] }, { ...amount, columns: ['before_net_sales', 'net_sales'], rows: [[12345, 98765]] },
  ]) {
    const html = render(<WidgetBody widget={metric} result={data} />);
    expect(html).toContain('role="alert"');
    expect(html).not.toMatch(/12,345|98,765/);
  }
});

test('amounts preserve decimal text and use the one currency unit declared by the placement', () => {
  const money = { ...metric, visual_config: { ...metric.visual_config, money: ['net_sales'] } };
  const result = { ...amount, rows: [['9007199254740993.25']] };
  const riyals = render(<WidgetBody widget={money} result={result} />);
  const halalas = render(<WidgetBody widget={metric} result={result} />);
  expect(riyals).toContain(t('money.riyal'));
  expect(riyals).not.toContain(t('metricsUi.halala'));
  expect(halalas).toContain(t('metricsUi.halala'));
  expect(halalas).not.toContain(t('money.riyal'));
  for (const html of [riyals, halalas]) expect(text(html)).toContain('9,007,199,254,740,993.25');
  const invalid = { ...metric, visual_config: { ...metric.visual_config, money: ['other'] } };
  expect(render(<WidgetBody widget={invalid} result={amount} />)).not.toContain('12,345');
});

function render(node: ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
}

test('the bar-list skeleton carries both row shapes, so a narrow cell does not change shape when the rows arrive', () => {
  const html = renderToStaticMarkup(<CardSkeleton kind="bar" bars />);
  const widths = [...html.matchAll(/style="--bar-inline:([\d.]+)%;--bar-stacked:([\d.]+)%"/g)].map(([, inline, stacked]) => [inline, stacked]);
  // Beside the value the longest bar is 76% of its column; under the label and value it spans the row.
  expect(widths).toEqual([
    ['76.0', '100.0'],
    ['55.0', '72.4'],
    ['30.0', '39.5'],
    ['25.0', '32.9'],
    ['23.0', '30.3'],
  ]);
  // The same 292px content box as the list, where the bar drops to 8px under its label.
  expect(html).toContain('@max-[292px]:h-2');
});

test('a failed card says why in Arabic and never shows the machine code', () => {
  const html = render(<CardError kind="line" error={new ApiError(504, 'query_timeout')} onRetry={() => undefined} actions={{}} />);
  expect(html).toContain(t('errors.query_timeout'));
  expect(html).toContain(t('action.retry'));
  expect(html).not.toContain('query_timeout');
});

test('a card that changed while it ran says so and offers a retry', () => {
  const html = render(<CardError kind="line" error={new ApiError(409, 'conflict')} onRetry={() => undefined} actions={{}} />);
  expect(html).toContain(t('state.changed'));
  expect(html).toContain(t('action.retry'));
});

test('an admin can open a failed card in the editor; a viewer cannot', () => {
  const error = new ApiError(422, 'sql_syntax');
  const admin = render(<CardError kind="line" error={error} onRetry={() => undefined} actions={{ editTo: EDITOR }} />);
  expect(admin).toContain(t('widget.open_editor'));
  expect(admin).toContain(`href="${EDITOR}"`);
  const viewer = render(<CardError kind="line" error={error} onRetry={() => undefined} actions={{}} />);
  expect(viewer).not.toContain(t('widget.open_editor'));
});

test('an admin can open an empty card in the editor; a viewer cannot', () => {
  const admin = render(<CardEmpty kind="table" actions={{ editTo: EDITOR }} />);
  expect(admin).toContain(t('widget.empty'));
  expect(admin).toContain(`href="${EDITOR}"`);
  expect(render(<CardEmpty kind="table" actions={{}} />)).not.toContain(t('widget.open_editor'));
});

test("a card whose project the viewer may not read says so in the card, with no retry", () => {
  const html = render(<CardError kind="bar" error={new ApiError(403, 'forbidden')} onRetry={() => undefined} actions={{}} />);
  expect(html).toContain(t('widget.forbidden'));
  expect(html).not.toContain(t('errors.forbidden'));
  expect(html).not.toContain(t('action.retry'));
});

const COUNT = (html: string, pattern: string) => html.split(pattern).length - 1;

test('a card of each new type loads in its own shape, not in the generic block', () => {
  const shapeOf = (kind: ChartType) => renderToStaticMarkup(<CardSkeleton kind={kind} bars={false} rows={2} />);
  // A pulsing arc for the gauge, label and bar rows, name and track pairs, a figure and a track.
  expect(shapeOf('gauge')).toContain('<path');
  expect(COUNT(shapeOf('hbar'), 'grid-cols-[56px_1fr]')).toBe(5);
  expect(COUNT(shapeOf('funnel'), 'h-2.5')).toBe(5);
  expect(COUNT(shapeOf('progress'), 'h-3 animate-pulse')).toBe(3);
  expect(shapeOf('kpi')).toContain('h-6');
  expect(shapeOf('combo')).toContain('h-42.5');
  expect(shapeOf('gauge')).not.toContain('h-42.5');
  for (const kind of ['kpi', 'progress', 'gauge', 'hbar', 'funnel', 'combo'] as const) {
    expect(shapeOf(kind)).toContain(`aria-label="${t('state.loading')}"`);
  }
});

test('a one-row card draws fewer placeholder rows, so the skeleton fits the card', () => {
  const rows = (kind: ChartType, height: number) => renderToStaticMarkup(<CardSkeleton kind={kind} bars={false} rows={height} />);
  expect(COUNT(rows('hbar', 1), 'grid-cols-[56px_1fr]')).toBe(3);
  expect(COUNT(rows('funnel', 1), 'h-2.5')).toBe(2);
});

test('the skeleton of a figure card sits at the top of the cell, like the figure; a chart skeleton fills it', () => {
  expect(renderToStaticMarkup(<CardSkeleton kind="progress" bars={false} />)).toContain('flex flex-col"');
  expect(renderToStaticMarkup(<CardSkeleton kind="combo" bars={false} />)).toContain('flex-1 flex-col justify-center');
});

test('a one-row figure card says one short sentence and offers one button, with no way into the editor', () => {
  for (const kind of ['kpi', 'progress', 'gauge'] as const) {
    const empty = render(<CardEmpty kind={kind} rows={1} actions={{ editTo: EDITOR, onClearFilters: () => undefined }} />);
    expect(empty, kind).toContain(t('widget.empty_filtered_short'));
    expect(empty, kind).not.toContain(t('widget.empty_filtered'));
    expect(empty, kind).toContain(t('filters.clear'));
    expect(empty, kind).not.toContain(t('widget.open_editor'));
    expect(empty, kind).not.toContain('flex-1 flex-col justify-center');
    const failed = render(<CardError kind={kind} rows={1} error={new ApiError(504, 'query_timeout')} onRetry={() => undefined} actions={{ editTo: EDITOR }} />);
    expect(failed, kind).toContain(t('action.retry'));
    expect(failed, kind).not.toContain(t('widget.open_editor'));
    expect(failed, kind).not.toContain('flex-1 flex-col justify-center');
  }
});

test('a taller figure card, and every other type, keep the full states with the editor link', () => {
  const taller = render(<CardError kind="gauge" rows={2} error={new ApiError(504, 'query_timeout')} onRetry={() => undefined} actions={{ editTo: EDITOR }} />);
  expect(taller).toContain(t('widget.open_editor'));
  expect(taller).toContain('flex-1 flex-col justify-center');
  const bars = render(<CardError kind="hbar" rows={1} error={new ApiError(504, 'query_timeout')} onRetry={() => undefined} actions={{ editTo: EDITOR }} />);
  expect(bars).toContain(t('widget.open_editor'));
  const filtered = render(<CardEmpty kind="funnel" rows={1} actions={{ onClearFilters: () => undefined }} />);
  expect(filtered).toContain(t('widget.empty_filtered'));
});

test('a cut before the first row never suggests that clearing filters will reveal matches', () => {
  const actions = { editTo: EDITOR, onClearFilters: () => undefined };
  const cut = render(<CardEmpty kind="table" actions={actions} truncated />);
  expect(cut).toContain(t('result.first_row_too_large'));
  expect(cut).not.toContain(t('widget.empty_filtered'));
  expect(cut).not.toContain(t('filters.clear'));
  expect(cut).toContain(t('widget.open_editor'));
  const empty = render(<CardEmpty kind="table" actions={actions} truncated={false} />);
  expect(empty).toContain(t('widget.empty_filtered'));
  expect(empty).toContain(t('filters.clear'));
});
