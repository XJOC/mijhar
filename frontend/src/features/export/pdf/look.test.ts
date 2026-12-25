import { afterAll, beforeAll, expect, test, vi } from 'vitest';

import type { Widget } from '../../../api/types';
import { t } from '../../../i18n';
import type { ChartTheme } from '../../dashboards/charts/chartConfig';
import { toChartData, type PlotType } from '../../dashboards/charts/chartData';
import { buildCardDocument } from './cardDocument';
import { cardInside, type CardContext, type PdfCard, periodOf } from './cards';
import { buildDocument } from './document';
import type { PdfColors } from './palette';
import { printedFace } from './plots';

// Every word is 7px a character, so the face depends only on the box.
beforeAll(() => {
  const pen = { font: '', measureText: (text: string) => ({ width: text.length * 7 }) };
  vi.stubGlobal('document', { documentElement: { dataset: {} }, createElement: () => ({ getContext: () => pen }) });
});
afterAll(() => vi.unstubAllGlobals());

const colors: PdfColors = {
  bg: '#bg', panel: '#panel', panel2: '#panel2', ink: '#ink', ink2: '#ink2', muted: '#muted', seam: '#seam', seamStrong: '#strong',
  up: '#up', down: '#down', warn: '#warn', accent: '#accent', prev: '#prev', pale: '#pale', grid: '#grid',
  field: '#field', onField: '#onfield', fieldMass: '#mass', chart: ['#c1', '#c2'],
};
const theme: ChartTheme = {
  accent: '#accent', prev: '#prev', slots: ['#c1', '#c2'], rest: [], panel: '#panel', text: '#muted', ink: '#ink', onAccent: '#on',
  pale: '#pale', grid: '#grid', baseline: '#base', font: 'x', fontSize: 13, dir: 'rtl',
};
const ctx: CardContext = { layout: 'spaced', theme, paint: { colors } };
const meta = { title: 'Board', filters: [], exportedAt: new Date(0), by: 'a' };

function card(patch: Partial<Widget>, columns: string[], rows: (string | number)[][], id = 1): PdfCard {
  const widget: Widget = {
    id, dashboard_id: 1, tab_id: null, title: 'Sales', chart_type: 'kpi', body: null,
    visual_config: { x: null, y: [], money: [] }, position: 0, width: 24, height: 2, col: null, row: null, project_id: 1, ...patch,
  };
  return { widget, run: { status: 'ok', result: { columns, rows, truncated: false }, ranAt: 0 } };
}

function face(type: PlotType, rows: (string | number)[][], box: { width: number; height: number }, columns = ['month', 'total']) {
  const visual = { x: 'month', y: columns.slice(1), money: columns.slice(1) };
  const checked = toChartData({ columns, rows, truncated: false }, visual, type);
  if (!checked.ok) throw new Error('no data');
  return printedFace(checked.data, type, box, true, theme);
}

const months = [['2026-01-01', 300000], ['2026-02-01', 400000], ['2026-03-01', 350000]];

test('a print asks the plot for its face, which takes the whole box', () => {
  expect(face('bar', months, { width: 500, height: 280 })).toMatchObject({ face: 'flat', named: false, size: { height: 280 } });
  expect(face('area', months, { width: 500, height: 280 })).toMatchObject({ face: 'body' });
  const two = face('line', [['2026-01-01', 5, 6], ['2026-02-01', 7, 8]], { width: 500, height: 280 }, ['month', 'a', 'b']);
  expect(two).toMatchObject({ face: 'axes', named: true });
});

test('the unit of upright columns is printed in the header, after the period', () => {
  const rows = Array.from({ length: 24 }, (_, i) => [`2026-${String((i % 12) + 1).padStart(2, '0')}-${i < 12 ? '01' : '15'}`, 300000]);
  const columns = card({ chart_type: 'bar', visual_config: { x: 'day', y: ['total'], money: ['total'] } }, ['day', 'total'], rows);
  expect(periodOf(columns)).toBe(`2026، ${t('chart.in_riyals')}`);
});

const byDay = card({ chart_type: 'hbar', visual_config: { x: 'day', y: ['total'], money: [] } }, ['day', 'total'], [['2026-01-05', 4], ['2026-02-06', 9]]);

test('the header says the year its chart labels leave out, on the board and on a card of its own', () => {
  const inside = cardInside(byDay, ctx);
  expect(inside).toMatch(/>2026<\/span>/);
  const alone = buildCardDocument(byDay, meta, ctx.paint, theme).html;
  expect(alone).toMatch(/>2026<\/span>/);
  expect(alone.split('Sales')).toHaveLength(2);
});

test('a page says who exported it only when the account has a name', () => {
  const by = t('pdf.exported_by').replace('{name}', '').trim();
  expect(buildCardDocument(byDay, meta, ctx.paint, theme).html).toContain(by);
  expect(buildCardDocument(byDay, { ...meta, by: '' }, ctx.paint, theme).html).not.toContain(by);
});

const series = card(
  { visual_config: { x: 'month', y: ['total'], money: ['total'], kpi_mode: 'series' } },
  ['month', 'total'],
  [['2026-01-01', '1000.50'], ['2026-02-01', '4528473.83']],
);

test('the first number of a board stands on the brand with its sentence and its trend', () => {
  const html = buildDocument({ meta, layout: 'spaced', tabs: [{ name: null, cards: [series] }] }, ctx.paint, theme).html;
  expect(html).toContain('background:#field');
  expect(html).toContain('background:#bg');
  expect(html).toContain('fill="#mass"');
  expect(html).toContain('4,528,473<span');
  expect(html).toContain(t('kpi.than'));
  expect(html).not.toContain(t('kpi.versus'));
});

test('a number that does not lead keeps the plain card and the series colour under its trend', () => {
  const inside = cardInside(series, ctx);
  expect(inside).toContain('fill="#accent" fill-opacity="0.16"');
  expect(inside).not.toContain('#field');
});

test('only the leading bar takes the colour, and every figure is printed with the digits its total adds up', () => {
  const bars = card({ chart_type: 'hbar', visual_config: { x: 'city', y: ['total'], money: [] } }, ['city', 'total'], [['a', '1200.40'], ['b', '900.20']]);
  const html = cardInside(bars, ctx);
  expect(html.match(/background:#accent/g)).toHaveLength(1);
  expect(html.match(/background:#pale/g)).toHaveLength(1);
  expect(html).toContain('>1,200.40<');
  expect(html).toContain('>900.20<');
  expect(html).toContain('2,100.60');
});

test('a table writes dates in words and an identifier as stored', () => {
  const table = card({ chart_type: 'table', visual_config: { x: null, y: [], money: ['total'] } }, ['id', 'at', 'total'], [[128509, '2026-12-20T21:56:00', 97.5]]);
  const html = cardInside(table, ctx);
  expect(html).toContain('21:56');
  expect(html).not.toContain('2026-12-20');
  expect(html).toContain('>128509<');
  expect(html).toContain('<svg');
});
