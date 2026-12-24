import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { emptyDef } from '../builder/defOps';
import { bareDef } from '../builder/testDefs';
import type { QueryWidget } from '../dashboards/cardKind';
import { toQuestionBody } from './questionInput';
import { defaultHeight, emptyWidget, sentCard, summaryBuilder, withVisual, setupProblem, toNewWidget, toWidgetBody, validateWidget, widgetToForm, withType } from './widgetInput';

const saved: QueryWidget = {
  id: 7,
  dashboard_id: 3,
  tab_id: null,
  title: 'Sales',
  chart_type: 'bar',
  sql_query: 'SELECT day, total FROM t',
  body: null,
  visual_config: { x: 'day', y: ['total'], money: [] },
  position: 4,
  width: 3,
  height: 3,
  col: null,
  row: null,
  project_id: 2,
};

const EMPTY_WIDGET = emptyWidget(1);

describe('validateWidget', () => {
  it('requires a title and SQL', () => {
    expect(validateWidget(EMPTY_WIDGET)).toEqual({ title: 'form.required', sql_query: 'form.required' });
    expect(validateWidget({ ...EMPTY_WIDGET, title: ' ', sql_query: '\n ' })).toEqual({
      title: 'form.required',
      sql_query: 'form.required',
    });
  });

  it('passes a filled form', () => {
    expect(validateWidget(widgetToForm(saved))).toEqual({});
  });
});

describe('emptyWidget', () => {
  it('starts with the default width and the height of its type', () => {
    expect(EMPTY_WIDGET.width).toBe(12);
    expect(EMPTY_WIDGET.height).toBe(defaultHeight(EMPTY_WIDGET.chart_type));
  });

  it("starts on the dashboard's project", () => {
    expect(emptyWidget(5).project_id).toBe(5);
  });

});

describe('the question builder field', () => {
  it('reads the definition of a builder card and nothing for a SQL card', () => {
    expect(widgetToForm(saved).builder).toBeNull();
    expect(widgetToForm({ ...saved, builder: bareDef() }).builder).toEqual(bareDef());
  });

  it('is sent with every save, and null when the card was detached', () => {
    const built = { ...widgetToForm({ ...saved, builder: bareDef() }), sql_query: 'SELECT `orders`.* FROM `orders`' };
    expect(toWidgetBody(saved, built).builder).toEqual(bareDef());
    expect(toWidgetBody(saved, { ...built, builder: null }).builder).toBeNull();
    expect(toNewWidget(3, built, [saved], null).builder).toEqual(bareDef());
  });

  it('starts a new card with the empty question when the project is a MySQL one', () => {
    expect(emptyWidget(1, emptyDef()).builder).toEqual(emptyDef());
    expect(emptyWidget(1).builder).toBeNull();
  });
});

describe('widgetToForm', () => {
  it("opens a saved card on its own project, not the dashboard's", () => {
    expect(widgetToForm(saved).project_id).toBe(2);
  });
});

describe('toNewWidget', () => {
  it('goes after the last widget with the chosen width and height, SQL as written', () => {
    const form = { ...EMPTY_WIDGET, title: ' Count ', sql_query: '  SELECT 1\n', width: 4, height: 1 };
    expect(toNewWidget(3, form, [saved], null)).toEqual({
      dashboard_id: 3,
      title: 'Count',
      chart_type: 'table',
      sql_query: '  SELECT 1\n',
      visual_config: { x: null, y: [], money: [] },
      rows_sql: null,
      position: 5,
      width: 4,
      height: 1,
      project_id: 1,
      tab_id: null,
      builder: null,
    });
  });

  it('goes into the tab it was opened from, after the last card of that tab and not of the dashboard', () => {
    const form = { ...emptyWidget(1), title: 'Count', sql_query: 'SELECT 1' };
    const onTab = { ...saved, id: 8, tab_id: 12, position: 4 };
    const elsewhere = { ...saved, id: 9, tab_id: 13, position: 9 };
    expect(toNewWidget(3, form, [onTab, elsewhere], 12)).toMatchObject({ tab_id: 12, position: 5 });
  });
});

describe('the rows query and the click switch in a save', () => {
  const form = widgetToForm(saved);

  it('opens a card without a rows query as an empty box, and a card with one as its text', () => {
    expect(form.rows_sql).toBe('');
    expect(widgetToForm({ ...saved, rows_sql: 'SELECT * FROM orders' }).rows_sql).toBe('SELECT * FROM orders');
    expect(widgetToForm({ ...saved, rows_sql: null }).rows_sql).toBe('');
  });

  it('sends the rows query as written, and null for a blank one', () => {
    expect(toWidgetBody(saved, { ...form, rows_sql: '  SELECT * FROM orders\n' }).rows_sql).toBe('  SELECT * FROM orders\n');
    expect(toWidgetBody(saved, { ...form, rows_sql: ' \n ' }).rows_sql).toBeNull();
    expect(toNewWidget(3, { ...form, rows_sql: '' }, [], null).rows_sql).toBeNull();
  });

  it('sends click off, and nothing when clicks are on', () => {
    const off = { ...form, visual_config: { ...form.visual_config, click: 'off' as const } };
    expect(toWidgetBody(saved, off).visual_config.click).toBe('off');
    expect('click' in toWidgetBody(saved, form).visual_config).toBe(false);
  });
});

describe('toWidgetBody', () => {
  it('keeps the saved position and sends the chosen width and height', () => {
    const form = { ...widgetToForm(saved), chart_type: 'line' as const, width: 1, height: 2 };
    expect(toWidgetBody(saved, form)).toEqual({
      title: 'Sales',
      chart_type: 'line',
      sql_query: 'SELECT day, total FROM t',
      visual_config: { x: 'day', y: ['total'], money: [] },
      rows_sql: null,
      position: 4,
      width: 1,
      height: 2,
      project_id: 2,
      tab_id: null,
      builder: null,
    });
  });

  it('sends the tab the card is on with every save, because a dashboard with tabs refuses a card without one', () => {
    const onTab = { ...saved, tab_id: 12 };
    expect(toWidgetBody(onTab, widgetToForm(onTab)).tab_id).toBe(12);
    expect(toWidgetBody(saved, widgetToForm(saved)).tab_id).toBeNull();
  });

  it('sends the project the admin picked', () => {
    expect(toWidgetBody(saved, { ...widgetToForm(saved), project_id: 3 }).project_id).toBe(3);
  });

  it('sends the saved width and height when they were not changed', () => {
    const body = toWidgetBody(saved, widgetToForm(saved));
    expect([body.width, body.height]).toEqual([3, 3]);
  });
});

describe('defaultHeight', () => {
  it('gives a KPI and a progress bar one row and every other card two', () => {
    expect(defaultHeight('kpi')).toBe(1);
    expect(defaultHeight('progress')).toBe(1);
    expect(['line', 'bar', 'area', 'pie', 'table', 'gauge', 'hbar', 'combo', 'funnel'].map((type) => defaultHeight(type as 'line'))).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2]);
  });
});

describe('withType', () => {
  const lineForm = { ...widgetToForm(saved), visual_config: { x: 'day', y: ['total', 'fees'], money: ['fees'] } };

  it('keeps one value column for a pie, the first', () => {
    expect(withType(lineForm, 'pie', false).visual_config).toEqual({ x: 'day', y: ['total'], money: ['fees'] });
    expect(withType(lineForm, 'bar', false).visual_config.y).toEqual(['total', 'fees']);
  });

  it('moves a new card to the height of its type while the height is still the default', () => {
    expect(withType(EMPTY_WIDGET, 'kpi', true).height).toBe(1);
    expect(withType({ ...EMPTY_WIDGET, chart_type: 'kpi', height: 1 }, 'line', true).height).toBe(2);
  });

  it('keeps a height the admin picked, and the height of a saved card', () => {
    expect(withType({ ...EMPTY_WIDGET, height: 3 }, 'kpi', true).height).toBe(3);
    expect(withType(lineForm, 'kpi', false).height).toBe(3);
  });
});

describe('saving sends the settings of the type and no others', () => {
  const base = { x: 'day', y: ['total', 'rate'], money: [] };
  const sent = (chart_type: QueryWidget['chart_type'], visual_config: Widget['visual_config']) =>
    toWidgetBody(saved, { ...widgetToForm(saved), chart_type, visual_config }).visual_config;

  it('a KPI over a series sends its mode and which way is better', () => {
    expect(sent('kpi', { ...base, y: ['total'], kpi_mode: 'series', better: 'down' })).toEqual({ ...base, y: ['total'], kpi_mode: 'series', better: 'down' });
  });

  it('a progress bar sends its goal, fixed or from a column', () => {
    expect(sent('progress', { ...base, y: ['total'], goal: { value: '500000' } }).goal).toEqual({ value: '500000' });
    expect(sent('progress', { ...base, y: ['total'], goal: { column: 'target' } }).goal).toEqual({ column: 'target' });
  });

  it('a gauge sends its range and its boundaries', () => {
    expect(sent('gauge', { ...base, y: ['total'], range: { min: '0', max: '100', cuts: ['60', '80'] } }).range).toEqual({ min: '0', max: '100', cuts: ['60', '80'] });
  });

  it('a combo sends which columns are lines and whether they take a second axis', () => {
    expect(sent('combo', { ...base, lines: ['rate'], second_axis: false })).toEqual({ ...base, lines: ['rate'], second_axis: false });
  });

  it('horizontal bars and a funnel send the columns alone, though the form still holds another type\'s settings', () => {
    const left = { ...base, goal: { value: '5' }, range: { min: '0', max: '9', cuts: ['3', '6'] } satisfies NonNullable<Widget['visual_config']['range']>, lines: ['rate'] };
    expect(sent('hbar', left)).toEqual(base);
    expect(sent('funnel', left)).toEqual(base);
  });

  it('a card saved before these settings opens and saves with none added', () => {
    for (const type of ['kpi', 'line', 'bar', 'area', 'pie', 'table'] as const) {
      const old: QueryWidget = { ...saved, chart_type: type };
      expect(toWidgetBody(old, widgetToForm(old)).visual_config).toEqual(old.visual_config);
      expect(Object.keys(toWidgetBody(old, widgetToForm(old)).visual_config)).toEqual(['x', 'y', 'money']);
    }
  });
});

describe('withType starts a type valid', () => {
  it('a gauge gets a range, a combo gets its lines, and a progress bar has no goal until the admin gives one', () => {
    const form = { ...widgetToForm(saved), visual_config: { x: 'day', y: ['total', 'rate'], money: [] } };
    expect(withType(form, 'gauge', false).visual_config.range).toEqual({ min: '0', max: '100', cuts: ['60', '80'] });
    expect(withType(form, 'combo', false).visual_config.lines).toEqual(['rate']);
    expect(withType(form, 'progress', false).visual_config.goal).toBeUndefined();
  });

  it('saving is held back, with the sentence, while a progress bar has no goal above zero', () => {
    const form = { ...widgetToForm(saved), chart_type: 'progress' as const };
    expect(setupProblem(form)).toEqual({ kind: 'progress_goal' });
    expect(setupProblem({ ...form, visual_config: { ...form.visual_config, goal: { value: '100' } } })).toBeNull();
    expect(setupProblem(widgetToForm(saved))).toBeNull();
  });
});

describe('dashboard-only visual settings', () => {
  const link = { dashboard_id: 4, column: 'day', target: 'date', filters: [] };
  const pivot = {
    x: 'region', y: ['orders'], money: [], col_col: 'channel', click: 'off',
    pivot_levels: { children: ['city'], measures: [{ as: 'orders', fn: 'count' }] },
  } satisfies Widget['visual_config'];
  const series = {
    ...saved.visual_config, kpi_mode: 'series', click: 'off',
    period: {
      from: 'from', to: 'to', time_zone: 'Asia/Riyadh', coverage_start: '2024-01-01', coverage_end: '2024-12-31',
      comparison: 'custom', custom_start: '2024-03-01',
    },
  } satisfies Widget['visual_config'];
  const base = { ...widgetToForm(saved), builder: bareDef(), rows_sql: 'SELECT 1' };

  it('keeps links on create and update without changing the rows query', () => {
    const form = withVisual(base, { ...base.visual_config, board_link: link, click: 'off' });
    expect(toNewWidget(3, form, [], null).visual_config.board_link).toEqual(link);
    expect(toWidgetBody(saved, form)).toMatchObject({ rows_sql: base.rows_sql, visual_config: { board_link: link } });
  });

  it('clears rows on activation and never sends the flat SQL of a levels pivot, including as admin', () => {
    const form = withVisual({ ...base, chart_type: 'pivot' }, pivot);
    expect(form.rows_sql).toBe('');
    const update = toWidgetBody(saved, { ...form, rows_sql: 'SELECT 2' });
    const create = toNewWidget(3, form, [], null);
    for (const body of [update, create]) {
      expect(sentCard(body, 'admin')).toMatchObject({ visual_config: pivot, sql_query: '', rows_sql: null, builder: base.builder });
      expect(sentCard(body, 'uses')).toMatchObject({ visual_config: pivot, sql_query: '', rows_sql: null });
    }
  });

  it('round-trips a saved period and never restores a rows query on submit', () => {
    const form = withVisual({ ...base, chart_type: 'kpi' }, series);
    expect(form.rows_sql).toBe('');
    const reopened = widgetToForm({ ...saved, ...toNewWidget(3, form, [], null), rows_sql: 'SELECT 2' });
    const update = toWidgetBody(saved, reopened);
    expect(sentCard(update, 'admin')).toMatchObject({ visual_config: series, rows_sql: null, sql_query: '', builder: base.builder });
    expect(sentCard({ ...update, sql_query: 'SELECT 1', rows_sql: 'SELECT 2' }, 'admin')).toMatchObject({ sql_query: '', rows_sql: null });
    expect(sentCard(update, 'uses')).toMatchObject({ visual_config: series, rows_sql: null, sql_query: '' });
  });

  it('keeps a builder pivot on a saved question and leaves its query to the server', () => {
    const form = withVisual({ ...base, chart_type: 'pivot' }, pivot);
    expect(toQuestionBody(form, 2, [], 'admin')).toMatchObject({
      builder: base.builder, visual_config: pivot, sql_query: '', rows_sql: null,
    });
  });

  it('does not send a board destination, period or linked filter from a question', () => {
    for (const form of [
      { ...base, visual_config: { ...base.visual_config, board_link: link } },
      { ...base, chart_type: 'kpi' as const, visual_config: series },
    ]) {
      const filter = { name: 'city', label: 'City', kind: 'text' as const, multiple: false, allowed_values: [], depends_on: 'area' };
      const { visual_config, filters } = toQuestionBody(form, 2, [filter], 'admin');
      expect(filters[0]).not.toHaveProperty('depends_on');
      expect(visual_config).not.toHaveProperty('board_link');
      expect(visual_config).not.toHaveProperty('period');
      expect(visual_config).not.toHaveProperty('pivot_levels');
    }
  });
});

it('limits builder configuration to an active, authorized MySQL card', () => {
  const form = { ...emptyWidget(2, bareDef()) };
  const db = { id: 2, kind: 'mysql' as const, name: 'Orders', is_active: true };
  expect(summaryBuilder(form, [db], 'admin')).toBe(form.builder);
  expect(summaryBuilder(form, [db], 'uses')).toBe(form.builder);
  expect(summaryBuilder(form, [db], 'looks')).toBeNull();
  expect(summaryBuilder(emptyWidget(2), [db], 'uses')).toBeNull();
  for (const patch of [{ id: 3 }, { is_active: false }, { kind: 'sqlite' as const }, { field_scope: 'selected' as const }]) {
    expect(summaryBuilder(form, [{ ...db, ...patch }], 'uses')).toBeNull();
  }
});
