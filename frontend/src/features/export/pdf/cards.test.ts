import { expect, test } from 'vitest';

import type { TableColumn, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { buildCardDocument } from './cardDocument';
import { cardInside, printsTable, type CardContext, type PdfCard } from './cards';

test('single-card PDFs paginate the same source tables that dashboard PDFs preview', () => {
  for (const type of ['table', 'pivot', 'map', 'waterfall', 'sankey'] as const) {
    expect(printsTable(type)).toBe(true);
  }
  for (const type of ['line', 'area', 'bar', 'kpi', 'combo', 'funnel', 'hbar', 'progress', 'gauge', 'pie'] as const) {
    expect(printsTable(type)).toBe(false);
  }
});

const widget: Widget = {
  id: 7, dashboard_id: 1, tab_id: null, title: 'Total', chart_type: 'table', body: null,
  visual_config: { x: 'city', y: ['total'], money: [] }, position: 0, width: 12, height: 2, col: null, row: null, project_id: 1,
};

const ctx: CardContext = {
  layout: 'seamed',
  theme: { accent: '', prev: '', slots: [], rest: [], ink: '', onAccent: '', pale: '', dir: 'rtl', panel: '', text: '', grid: '', baseline: '', font: '', fontSize: 13 },
  paint: { colors: { bg: '', pale: '', grid: '', field: '', onField: '', fieldMass: '', panel: '', panel2: '', ink: '', ink2: '', muted: '', seam: '', seamStrong: '', up: '', down: '', warn: '', accent: '', prev: '', chart: [] } },
};

test('the PDF distinguishes a first row above the size limit from a truly empty result', () => {
  function table(truncated: boolean) {
    const result = { columns: ['city', 'total'], rows: [], truncated };
    return cardInside({ widget, run: { status: 'ok', result, ranAt: 0 } }, ctx);
  }
  expect(table(true)).toContain(t('result.first_row_too_large'));
  expect(table(true)).not.toContain(t('result.empty'));
  expect(table(false)).toContain(t('result.empty'));
});

test('a pie with a negative slice explains the issue in the PDF before drawing a canvas', () => {
  const result = { columns: ['city', 'total'], rows: [['a', 100], ['b', -20]], truncated: false };
  const html = cardInside({ widget: { ...widget, chart_type: 'pie' }, run: { status: 'ok', result, ranAt: 0 } }, ctx);
  expect(html).toContain(t('chart.pie_negative'));
});

test('a number card of several columns prints each under its name, and a date in words', () => {
  const visual_config = { x: null, y: [], money: ['sales'], table_columns: [{ name: 'sales', label: 'Sales', hidden: false }] };
  const result = { columns: ['sales', 'n', 'last'], rows: [['7744821.69', 41, '2026-12-25']], truncated: false };
  const html = cardInside({ widget: { ...widget, chart_type: 'kpi', visual_config }, run: { status: 'ok', result, ranAt: 0 } }, ctx);
  for (const text of ['Sales', '7,744,821', '>n<', '>41<', '>last<', '25 ديسمبر 2026']) expect(html).toContain(text);
});

test.each(['bar', 'hbar'] as const)('PDF %s labels preserve large decimal cells', (chart_type) => {
  const result = { columns: ['city', 'total'], rows: [['a', '9007199254740993.20'], ['b', '-9007199254740992.10']], truncated: false };
  const html = cardInside({ widget: { ...widget, chart_type }, run: { status: 'ok', result, ranAt: 0 } }, ctx);
  expect(html).toContain('9,007,199,254,740,993.20');
  expect(html).toContain('−9,007,199,254,740,992.10');
});

test('a table is printed as its card shows it: its order, its names, and no hidden column', () => {
  const columns = ['id', 'phone', 'status', 'total'];
  const rows = [[7, '0501234567', 1, '955158.06'], [8, '0507654321', 2, '12.50']];
  const table_columns: TableColumn[] = [
    { name: 'total', hidden: false, label: 'المبلغ' },
    { name: 'status', hidden: false, values: { 1: 'مدفوع' } },
    { name: 'phone', hidden: true },
  ];
  const print = (chart_type: 'table' | 'pivot'): PdfCard => ({
    widget: { ...widget, chart_type, visual_config: { ...widget.visual_config, table_columns } },
    run: { status: 'ok', result: { columns, rows, truncated: false }, ranAt: 0 },
  });
  const meta = { title: '', filters: [], exportedAt: new Date(0), by: '' };
  const onBoard = cardInside(print('table'), ctx);
  const alone = buildCardDocument(print('table'), meta, ctx.paint, ctx.theme).html;
  for (const html of [onBoard, alone]) {
    expect(html).not.toContain('phone');
    expect(html).not.toContain('0501234567');
    const words = ['المبلغ', 'status', 'id', '955,158.06', 'مدفوع', '7', '12.50', '2', '8'];
    const places = words.map((word) => html.indexOf(`>${word}<`));
    expect(places, html).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  }
  // A pivot keeps names for its levels under the same key; its source prints whole.
  expect(cardInside(print('pivot'), ctx)).toContain('0501234567');
});
