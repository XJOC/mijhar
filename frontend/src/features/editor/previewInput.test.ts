import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Cell, DashboardFilter, QueryResult, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { bareDef } from '../builder/testDefs';
import { schemaQueryKey } from '../explorer/schema';
import { SubjectContext } from '../questions/words';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { CHART_TYPES } from './chartTypes';
import { changeComparison } from './periodEditor';
import {
  analysisPreview, clearAxes, keepSaved, needsAxes, periodRunState, previewMatches, savedPeriodKey, shownAxes,
  toggleMoney, toggleY, toPreviewBody, valueColumns, xColumns,
} from './previewInput';
import { SettingsColumn } from './SettingsColumn';
import { useCardDraft } from './useCardDraft';
import { emptyWidget, type WidgetForm } from './widgetInput';

function filter(name: string, multiple: boolean): DashboardFilter {
  return { name, label: name, kind: 'text', multiple, allowed_values: [] };
}

describe('toPreviewBody', () => {
  it('sends every filter definition and only the values that were given, trimmed', () => {
    const filters = [filter('city', true), filter('from', false), filter('to', false)];
    expect(toPreviewBody('SELECT 1', filters, { city: [' Riyadh ', '', 'Jeddah'], from: [' '], to: [] })).toEqual({
      sql: 'SELECT 1',
      filters,
      values: { city: ['Riyadh', 'Jeddah'] },
    });
  });

  it('leaves out values of a filter the dashboard no longer has', () => {
    expect(toPreviewBody('SELECT 1', [], { gone: ['x'] }).values).toEqual({});
  });

  it('sends an empty object when nothing was typed', () => {
    expect(toPreviewBody('SELECT 1', [], {}).values).toEqual({});
  });
});

describe('needsAxes', () => {
  it('is false for kpi and table only', () => {
    expect(CHART_TYPES.filter((type) => !needsAxes(type))).toEqual(['kpi', 'table']);
  });
});

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

describe('xColumns', () => {
  it('lists every result column, then a saved x the result lacks', () => {
    expect(xColumns(['day', 'total'], { x: 'month', y: ['total'], money: [] })).toEqual(['day', 'total', 'month']);
    expect(xColumns(['day', 'total'], { x: 'day', y: [], money: [] })).toEqual(['day', 'total']);
    expect(xColumns(['a'], { x: null, y: [], money: [] })).toEqual(['a']);
  });
});

describe('valueColumns', () => {
  const rows: Cell[][] = [
    ['2026-11-06', 'Riyadh', 120, '47.10', null],
    ['2026-11-07', 'Jeddah', null, '-3.50', null],
  ];
  const preview = result(['day', 'city', 'total', 'fees', 'unknown'], rows);

  it('lists numbers, DECIMAL text and all-NULL columns, not dates or text', () => {
    expect(valueColumns(preview, [])).toEqual(['total', 'fees', 'unknown']);
  });

  it('keeps a saved column in place though it is no longer numeric', () => {
    expect(valueColumns(preview, ['city'])).toEqual(['city', 'total', 'fees', 'unknown']);
  });

  it('keeps saved columns the result lost after the result columns, once each', () => {
    expect(valueColumns(preview, ['refunds', 'total', 'refunds'])).toEqual(['total', 'fees', 'unknown', 'refunds']);
  });

  it('lists every column of an empty result, whose types are unknown', () => {
    expect(valueColumns(result(['day', 'total'], []), [])).toEqual(['day', 'total']);
  });
});

describe('toggleY', () => {
  const options = ['day', 'total', 'count'];

  it('keeps the column order of the options', () => {
    const visual = toggleY(options, { x: 'day', y: ['count'], money: [] }, 'total', true);
    expect(visual).toEqual({ x: 'day', y: ['total', 'count'], money: [] });
  });

  it('removes a column', () => {
    expect(toggleY(options, { x: 'day', y: ['total', 'count'], money: [] }, 'total', false).y).toEqual(['count']);
  });
});

describe('amount columns', () => {
  const visual = { x: 'day', y: ['total'], money: [] };

  it('keep the order of the list whatever order they were ticked in', () => {
    const options = ['day', 'total', 'fee'];
    const picked = toggleMoney(options, toggleMoney(options, visual, 'fee', true), 'total', true);
    expect(picked.money).toEqual(['total', 'fee']);
    expect(picked.y).toEqual(['total']);
    expect(toggleMoney(options, picked, 'fee', false).money).toEqual(['total']);
  });
});

describe('automatic axes in the editor', () => {
  const sales: QueryResult = { columns: ['city', 'orders', 'revenue'], rows: [['الرياض', 10, '1500.50']], truncated: false };
  const blank: VisualConfig = { x: null, y: [], money: [] };

  it('shows the picked axes as automatic, and the saved settings stay empty', () => {
    expect(shownAxes(sales, 'bar', blank)).toEqual({ visual: { x: 'city', y: ['orders', 'revenue'], money: [] }, autoX: true, autoY: true });
  });

  it('shows nothing automatic before a result arrives', () => {
    expect(shownAxes(null, 'bar', blank)).toEqual({ visual: blank, autoX: false, autoY: false });
  });

  it('an untouched picker saves the empty axes again', () => {
    const shown = shownAxes(sales, 'bar', blank);
    expect(keepSaved(blank, shown.visual, shown.visual)).toEqual(blank);
  });

  it('a changed x is saved alone, and the value columns stay automatic', () => {
    const shown = shownAxes(sales, 'bar', blank);
    expect(keepSaved(blank, shown.visual, { ...shown.visual, x: 'orders' })).toEqual({ x: 'orders', y: [], money: [] });
  });

  it('a changed value list is saved in full, and x stays automatic', () => {
    const shown = shownAxes(sales, 'bar', blank);
    expect(keepSaved(blank, shown.visual, { ...shown.visual, y: ['revenue'] })).toEqual({ x: null, y: ['revenue'], money: [] });
  });

  it('a saved axis is kept when another control changes', () => {
    const saved: VisualConfig = { x: 'city', y: ['orders'], money: [] };
    const shown = shownAxes(sales, 'bar', saved);
    expect(shown).toEqual({ visual: saved, autoX: false, autoY: false });
    expect(keepSaved(saved, shown.visual, { ...shown.visual, money: ['revenue'] })).toEqual({ ...saved, money: ['revenue'] });
  });

  it('clearing the axes returns them to automatic and keeps the other settings', () => {
    expect(clearAxes({ x: 'city', y: ['orders'], money: ['orders'] })).toEqual({ x: null, y: [], money: ['orders'] });
  });
});

function draftMarkup(saved: WidgetForm, question = false, looks = false) {
  const client = new QueryClient();
  const databases = [{ id: saved.project_id, name: 'Test', kind: 'mysql' as const, is_active: true }];
  const filters: DashboardFilter[] = [
    { ...filter('from', false), kind: 'date', range_to: 'to' },
    { ...filter('to', false), kind: 'date' },
  ];
  const columns = ['day', 'price', 'region', 'city', 'channel'].map(name => ({
    name, type: name === 'day' ? 'date' : name === 'price' ? 'decimal' : 'varchar', primary_key: false,
  }));
  client.setQueryData(WORKSPACE_TREE_KEY, { databases, projects: [] });
  client.setQueryData(schemaQueryKey(saved.project_id), { tables: [{ name: 'orders', columns, approx_rows: 10, relations: [] }] });

  function Draft() {
    const save = { run: () => undefined, pending: false, error: null };
    const host = { filters, saved: { ...saved, title: 'Orders' }, backTo: '/', runPath: null, save };
    const draft = useCardDraft(host, saved.project_id, { builder: true, table: null, needsDashboard: false }, looks ? 'looks' : 'admin');
    const settings = createElement(SettingsColumn, {
      ...draft, result: draft.preview.result, onValues: draft.setValues, onRun: draft.run,
      onForm: draft.setForm, onDatabase: draft.setDatabase, databases, clicks: true, sized: !question,
    });
    return createElement('section', {
      'data-hold': draft.status.saveDisabled, 'data-limited': draft.builder.limited, 'data-run': draft.builder.runnable,
    }, draft.status.note, settings);
  }
  const subject = createElement(SubjectContext.Provider, { value: question ? 'question' : 'card' }, createElement(Draft));
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, subject));
}

const blank = { x: null, y: [], money: [] };
const pivot: VisualConfig = {
  x: 'region', col_col: 'channel', y: ['orders'], money: [], click: 'off',
  pivot_levels: { children: ['city'], measures: [{ as: 'orders', fn: 'count' }] },
};
const series: VisualConfig = {
  x: 'day', y: ['total'], money: [], click: 'off', kpi_mode: 'series',
  period: { from: 'from', to: 'to', time_zone: 'UTC', coverage_start: '2023-01-01', coverage_end: '2024-12-31', comparison: 'year' },
};
const builder = {
  ...bareDef(),
  breakdowns: ['region', 'city', 'channel'].map(as => ({ as, bucket: null, column: { name: as, table: 'orders' } })),
  measures: [{ as: 'orders', fn: 'count' as const }],
};
const form = { builder, chart_type: 'pivot' as const, project_id: 2, visual_config: pivot };

describe('summary controls in the editor', () => {
  it('keeps the pivot editable without results, including on questions, but locks incompatible layouts', () => {
    const saved = { ...emptyWidget(2), ...form };
    for (const html of [draftMarkup(saved), draftMarkup(saved, true)]) {
      expect(html).toContain(t('pivotEditor.enable'));
      expect(html).toContain('data-limited="true"');
      expect(html).toContain('data-hold="false"');
      expect(html).not.toContain(t('editor.click_label'));
      expect(html).not.toContain(t('editor.reset_axes'));
    }
    const changed = draftMarkup({ ...saved, visual_config: { ...pivot, y: ['gone'] } });
    expect(changed).toContain('data-hold="true"');
    expect(changed).toContain('data-run="false"');
    expect(changed).toContain(t('pivotEditor.update'));
    expect(draftMarkup(saved, false, true)).not.toContain(t('pivotEditor.enable'));
  });

  it('keeps the period fields editable with no ordinary run, and validates before submit', () => {
    const daily = {
      ...bareDef(),
      breakdowns: [{ as: 'day', bucket: 'day' as const, column: { name: 'day', table: 'orders' } }],
      measures: [{ as: 'total', fn: 'sum' as const, column: { name: 'price', table: 'orders' } }],
    };
    const saved = { ...emptyWidget(2, daily), chart_type: 'kpi' as const, visual_config: series };
    const html = draftMarkup(saved);
    expect(html).toContain(t('timeEditor.enable'));
    expect(html).toContain('data-run="false"');
    expect(html).toContain('data-hold="false"');
    expect(html).not.toContain(t('editor.kpi_series_hint'));
    expect(html).not.toContain(t('editor.reset_axes'));
    if (!series.period) throw new Error('No period');
    const custom = changeComparison(series.period, 'custom');
    for (const [period, issue] of [
      [{ ...series.period, coverage_start: '', coverage_end: '' }, 'timeEditor.startRequired'],
      [{ ...series.period, coverage_end: '' }, 'timeEditor.endRequired'],
      [custom, 'timeEditor.customRequired'],
      [{ ...custom, custom_start: '' }, 'timeEditor.customRequired'],
      [{ ...custom, custom_start: '2022-12-31' }, 'timeEditor.customOutside'],
    ] as const) {
      const blocked = draftMarkup({ ...saved, visual_config: { ...series, period } });
      expect(blocked).toContain('data-hold="true"');
      expect(blocked).toContain(issue);
      expect(blocked).toContain(t(issue));
      expect(blocked).toMatch(/<input[^>]*aria-invalid="true"[^>]*type="date"/);
    }
    const fixed = { ...series, period: { ...custom, custom_start: '2023-12-01' } };
    expect(draftMarkup({ ...saved, visual_config: fixed })).toContain('data-hold="false"');
    expect(draftMarkup(saved, true)).not.toContain(t('timeEditor.enable'));
    expect(draftMarkup(saved, false, true)).not.toContain(t('timeEditor.enable'));
  });
});

it('blocks an incomplete destination even when clicking is off', () => {
  const board_link = { dashboard_id: 4, column: '', target: '', filters: [] };
  const visual_config = { ...blank, board_link, click: 'off' as const };
  const card = { ...emptyWidget(2), chart_type: 'bar' as const, sql_query: 'SELECT 1' };
  const linked = { ...visual_config, x: 'day', board_link: { ...board_link, column: 'day', target: 'arrival' } };
  for (const invalid of [
    { ...emptyWidget(2), sql_query: 'SELECT 1', visual_config },
    { ...card, visual_config: { ...linked, y: ['day'] } },
  ]) {
    const html = draftMarkup(invalid);
    expect(html).toContain('linkDraft.review');
    expect(html).toContain('data-hold="true"');
  }
  expect(draftMarkup({ ...card, visual_config: linked })).toContain('data-hold="false"');
});

describe('builder summaries', () => {
  it('pins the axes even when they match the automatic choices', () => {
    for (const visual of [pivot, series]) {
      const shown = { ...blank, x: visual.x, y: visual.y };
      expect(keepSaved(blank, shown, visual)).toEqual(visual);
      expect(keepSaved(visual, visual, shown)).toEqual(shown);
    }
    const noAxes = { ...series, x: null, y: [] };
    expect(shownAxes(result(['day', 'total'], [['2024-01-01', 3]]), 'kpi', noAxes)).toEqual({ visual: noAxes, autoX: false, autoY: false });
  });

  it('sends a levels preview only as the original definition with its visual, even for an admin', () => {
    const filters = [filter('area', false)];
    const values = { area: ['Central'] };
    const preview = analysisPreview(form, filters, values);
    expect(preview?.source).toEqual({ builder, pivot_visual: pivot });
    if (!preview) throw new Error('No pivot request');
    expect(toPreviewBody(preview.source, filters, values)).toEqual({ builder, pivot_visual: pivot, filters, values });
    expect(analysisPreview({ ...form, builder: { ...builder, table: 'other' } }, filters, values)?.key).not.toBe(preview.key);
    expect(analysisPreview({ ...form, project_id: 3 }, filters, values)?.key).not.toBe(preview.key);
    const editedFilter = analysisPreview(form, filters, {});
    expect(editedFilter?.key).not.toBe(preview.key);
    expect(editedFilter?.scheduleKey).toBe(preview.scheduleKey);
    const totals = { rows: true, cols: false };
    expect(analysisPreview({ ...form, visual_config: { ...pivot, totals } }, filters, values)?.key).toBe(preview.key);
    expect(analysisPreview({ ...form, visual_config: blank }, [], {})).toBeUndefined();
  });

  it('hides flat rows and late previews whenever the layout or filter scope changes', () => {
    const request = analysisPreview(form, [filter('area', false)], { area: ['East'] });
    if (!request) throw new Error('Missing request');
    expect(previewMatches(request, 'SELECT 1')).toBe(false);
    expect(previewMatches(request, request.key)).toBe(true);
    expect(previewMatches(analysisPreview(form, [], {}), request.key)).toBe(false);
    expect(previewMatches(undefined, request.key)).toBe(false);
    expect(previewMatches(undefined, 'SELECT 1')).toBe(true);
    expect(previewMatches(null, 'SELECT 1')).toBe(false);
  });

  it('never previews a changed or incompatible levels definition as a saved layout', () => {
    expect(analysisPreview({ ...form, builder: bareDef() }, [], {})).toBeNull();
    expect(analysisPreview({ ...form, visual_config: { ...pivot, y: ['price'] } }, [], {})).toBeNull();
  });

  it('never substitutes a flat builder or SQL for a period or detached pivot', () => {
    expect(analysisPreview({ ...form, builder: null }, [], {})).toBeNull();
    expect(analysisPreview({ ...form, chart_type: 'kpi', visual_config: series }, [], {})).toBeNull();
    expect(analysisPreview({ ...form, chart_type: 'line' }, [], {})).toBeNull();
  });
});

describe('the saved period run', () => {
  const period = {
    from: 'start', to: 'finish', comparison: 'previous', time_zone: 'UTC',
    coverage_start: '2023-01-01', coverage_end: '2024-12-31',
  } as const;
  const visual: VisualConfig = { x: 'day', y: ['total'], kpi_mode: 'series', period, money: [], click: 'off' };
  const form = { project_id: 1, chart_type: 'kpi' as const, builder: bareDef(), visual_config: visual };
  const values = { start: ['2024-02-01'], finish: ['2024-02-29'] };
  const options = {
    start: '2024-02-01', endExclusive: '2024-03-01', executedAt: '2024-03-02T21:30Z', timeZone: 'UTC',
    coverage: { start: '2023-01-01', endExclusive: '2025-01-01' }, comparison: period.comparison,
  };
  const response = { ...result(['day', 'total'], []), period: options };

  it('only runs the saved definition and binds the response to all trial filters', () => {
    const path = '/widgets/7/run';
    const key = savedPeriodKey(path, form, form, values);
    expect(key).toBeTruthy();
    expect(savedPeriodKey(null, form, form, values)).toBeNull();
    expect(savedPeriodKey('/questions/7/run', form, form, values)).toBeNull();
    expect(savedPeriodKey(path, form, form, {})).toBeNull();
    expect(savedPeriodKey(path, form, { ...form, builder: bareDef('other') }, values)).toBeNull();
    expect(savedPeriodKey(path, form, { ...form, project_id: 2 }, values)).toBeNull();
    const changed = { ...form, visual_config: { ...visual, period: { ...period, comparison: 'year' as const } } };
    expect(savedPeriodKey(path, form, changed, values)).toBeNull();
    expect(savedPeriodKey(path, form, form, { ...values, city: ['East'] })).not.toBe(key);
  });

  it('keeps the reason for hiding overlapping periods that only the server can resolve', () => {
    const custom = { ...period, comparison: 'custom' as const, custom_start: '2024-01-20' };
    const exact = { ...options, comparison: custom.comparison, customStart: custom.custom_start };
    const relative = { start: ['@month:1'], finish: ['@month_end:1'] };
    const state = periodRunState({ ...visual, period: custom }, relative, { ...response, period: exact });
    expect(state).toEqual({ show: false, issue: 'timeEditor.overlap' });
  });

  it('requires the requested days, time zone, basis and coverage even for an empty response', () => {
    expect(periodRunState(visual, values, response).show).toBe(true);
    expect(periodRunState(visual, { start: ['@month:1'], finish: ['@month_end:1'] }, response).show).toBe(true);
    expect(periodRunState(visual, values, { ...response, columns: ['day', 'other'] }).show).toBe(false);
    expect(periodRunState(visual, values, result(['day', 'total'], [['2024-02-01', 4]])).show).toBe(false);
    expect(periodRunState(visual, values, { ...response, rows: [['2024-02-01']] }).show).toBe(false);
    for (const patch of [
      { endExclusive: '2024-03-02' }, { start: '2024-02-02' }, { timeZone: 'Asia/Riyadh' },
      { executedAt: '' }, { coverage: { ...options.coverage, endExclusive: '2025-01-01T00:00:00Z' } }, { comparison: 'year' as const }, { coverage: { ...options.coverage, endExclusive: '2024-12-31' } },
    ]) {
      expect(periodRunState(visual, values, { ...response, period: { ...options, ...patch } }).show).toBe(false);
    }
    expect(periodRunState(visual, values, { ...response, truncated: true }).show).toBe(false);
  });
});
