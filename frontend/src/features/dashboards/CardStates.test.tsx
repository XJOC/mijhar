import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { ChartType } from '../../api/types';
import { t } from '../../i18n';
import { CardEmpty, CardError, CardSkeleton } from './CardStates';

const EDITOR = '/cards/4/edit?dashboard=3';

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
