import { describe, expect, it } from 'vitest';

import type { ChartType, VisualConfig } from '../../api/types';
import { CHART_TYPES } from './chartTypes';
import type { EditorStatus } from './editorStatus';
import { configProblem, holdSave, linkIssue, setKpiMode, setLineKind, toggleSeries, visualFor, visualOnType } from './typeConfig';

const plain: VisualConfig = { x: 'day', y: ['total', 'rate'], money: ['total'] };

const full: VisualConfig = {
  ...plain,
  kpi_mode: 'series',
  better: 'down',
  goal: { value: '500000' },
  range: { min: '0', max: '100', cuts: ['60', '80'] },
  lines: ['rate'],
  second_axis: true,
};

describe('visualFor: a card sends only the settings its type reads', () => {
  const expected: Record<ChartType, VisualConfig> = {
    kpi: { ...plain, kpi_mode: 'series', better: 'down' },
    progress: { ...plain, better: 'down', goal: { value: '500000' } },
    gauge: { ...plain, better: 'down', range: { min: '0', max: '100', cuts: ['60', '80'] } },
    combo: { ...plain, lines: ['rate'], second_axis: true, goal: { value: '500000' } },
    line: { ...plain, goal: { value: '500000' } },
    area: { ...plain, goal: { value: '500000' } },
    bar: { ...plain, goal: { value: '500000' } },
    hbar: plain,
    funnel: plain,
    pie: plain,
    table: plain,
    pivot: plain,
    waterfall: { ...plain, better: 'down' },
    map: plain,
    sankey: plain,
  };

  it.each(CHART_TYPES)('%s', (type) => {
    expect(visualFor(type, full)).toEqual(expected[type]);
  });

  it('leaves out a setting that is absent or null, so an old card is sent as it was read', () => {
    for (const type of CHART_TYPES) {
      expect(visualFor(type, plain)).toEqual(plain);
    }
    const asReceived = { ...plain, better: null, goal: null } as unknown as VisualConfig;
    expect(visualFor('progress', asReceived)).toEqual(plain);
  });

  it('keeps an explicit default as it was saved', () => {
    expect(visualFor('kpi', { ...plain, kpi_mode: 'single', better: 'up' })).toEqual({ ...plain, kpi_mode: 'single', better: 'up' });
  });
});

describe('visualOnType: a type picked starts valid', () => {
  it('gives a gauge the range 0 to 100 with boundaries at 60 and 80', () => {
    expect(visualOnType('gauge', plain).range).toEqual({ min: '0', max: '100', cuts: ['60', '80'] });
  });

  it('keeps a gauge range the card already has', () => {
    const own = { min: '0', max: '7', cuts: ['3', '5'] } satisfies NonNullable<VisualConfig['range']>;
    expect(visualOnType('gauge', { ...plain, range: own }).range).toEqual(own);
  });

  it('makes the first value column the bars and the rest the lines of a combo', () => {
    expect(visualOnType('combo', plain).lines).toEqual(['rate']);
    expect(visualOnType('combo', { ...plain, y: ['a', 'b', 'c'] }).lines).toEqual(['b', 'c']);
  });

  it('keeps one value column for a gauge, a progress bar, a funnel and a pie, the first', () => {
    for (const type of ['gauge', 'progress', 'funnel', 'pie'] as const) {
      expect(visualOnType(type, plain).y).toEqual(['total']);
    }
  });

  it('keeps five value columns at most for horizontal bars and a combo', () => {
    const six = { ...plain, y: ['a', 'b', 'c', 'd', 'e', 'f'] };
    expect(visualOnType('hbar', six).y).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(visualOnType('combo', six).y).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('clears the x column of a card that reads none', () => {
    expect(visualOnType('gauge', plain).x).toBeNull();
    expect(visualOnType('progress', plain).x).toBeNull();
    expect(visualOnType('hbar', plain).x).toBe('day');
  });

  it('reads the whole row of a number, whatever columns the chart before it drew', () => {
    expect(visualOnType('kpi', { ...plain, y: ['total'] })).toEqual({ x: null, y: [], money: ['total'] });
    expect(visualOnType('kpi', { ...plain, y: ['total'], kpi_mode: 'series' })).toEqual({ ...plain, y: ['total'], kpi_mode: 'series' });
  });

  it('drops the settings of the type it leaves', () => {
    expect(visualOnType('hbar', full)).toEqual(plain);
  });

  it('leaves the other types as they were', () => {
    for (const type of ['line', 'area', 'bar', 'table'] as const) {
      expect(visualOnType(type, plain)).toEqual(plain);
    }
  });
});

describe('the KPI reads one value or a series', () => {
  it('the series mode needs one value column and keeps the date column', () => {
    expect(setKpiMode(plain, 'series')).toEqual({ ...plain, y: ['total'], kpi_mode: 'series' });
  });

  it('back to one value drops the mode and the axes, which one value does not read', () => {
    expect(setKpiMode({ ...plain, kpi_mode: 'series' }, 'single')).toEqual({ x: null, y: [], money: ['total'] });
  });
});

describe('value columns of horizontal bars and a combo', () => {
  const options = ['a', 'b', 'c', 'd', 'e', 'f'];
  const visual: VisualConfig = { x: 'k', y: ['a', 'b', 'c', 'd', 'e'], money: [] };

  it('stops at five', () => {
    expect(toggleSeries('hbar', options, visual, 'f', true).y).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(toggleSeries('hbar', options, visual, 'e', false).y).toEqual(['a', 'b', 'c', 'd']);
  });

  it('a column added to a combo is a line, and one removed leaves the lines', () => {
    const combo: VisualConfig = { x: 'k', y: ['a', 'b'], money: [], lines: ['b'] };
    expect(toggleSeries('combo', options, combo, 'c', true)).toEqual({ x: 'k', y: ['a', 'b', 'c'], money: [], lines: ['b', 'c'] });
    expect(toggleSeries('combo', options, combo, 'b', false)).toEqual({ x: 'k', y: ['a'], money: [], lines: [] });
  });

  it('the first column of an empty combo is a bar', () => {
    const empty: VisualConfig = { x: 'k', y: [], money: [], lines: [] };
    expect(toggleSeries('combo', options, empty, 'a', true).lines).toEqual([]);
  });

  it('a column is set to bars or to a line, keeping the order of y', () => {
    const combo: VisualConfig = { x: 'k', y: ['a', 'b', 'c'], money: [], lines: ['c'] };
    expect(setLineKind(combo, 'a', 'line').lines).toEqual(['a', 'c']);
    expect(setLineKind(combo, 'c', 'bar').lines).toEqual([]);
  });
});

describe('configProblem: what the server would refuse, said before saving', () => {
  const progress = (goal: VisualConfig['goal']): VisualConfig => (goal === undefined ? plain : { ...plain, goal });

  it('a progress bar needs a goal above zero, as a number or a column', () => {
    expect(configProblem('progress', progress({ value: '500000' }))).toBeNull();
    expect(configProblem('progress', progress({ column: 'target' }))).toBeNull();
    expect(configProblem('progress', progress(undefined))).toEqual({ kind: 'progress_goal' });
    expect(configProblem('progress', progress({ value: '' }))).toEqual({ kind: 'progress_goal' });
    expect(configProblem('progress', progress({ value: '0' }))).toEqual({ kind: 'progress_goal' });
    expect(configProblem('progress', progress({ value: '-3' }))).toEqual({ kind: 'progress_goal' });
    expect(configProblem('progress', progress({ column: ' ' }))).toEqual({ kind: 'progress_goal' });
  });

  it('a gauge needs boundaries strictly inside its range, in order', () => {
    expect(configProblem('gauge', { ...plain, range: { min: '0', max: '100', cuts: ['60', '80'] } })).toBeNull();
    expect(configProblem('gauge', { ...plain, range: { min: '0', max: '100', cuts: ['80', '60'] } })).toEqual({ kind: 'gauge_range' });
    expect(configProblem('gauge', { ...plain, range: { min: '0', max: '100', cuts: ['0', '60'] } })).toEqual({ kind: 'gauge_range' });
    expect(configProblem('gauge', plain)).toEqual({ kind: 'gauge_range' });
  });

  it('a combo needs lines that are some, but not all, of its value columns', () => {
    expect(configProblem('combo', { ...plain, lines: ['rate'] })).toBeNull();
    expect(configProblem('combo', { ...plain, lines: [] })).toEqual({ kind: 'combo_kinds' });
    expect(configProblem('combo', { ...plain, lines: ['total', 'rate'] })).toEqual({ kind: 'combo_kinds' });
    expect(configProblem('combo', { ...plain, lines: ['other'] })).toEqual({ kind: 'combo_kinds' });
    expect(configProblem('combo', plain)).toEqual({ kind: 'combo_kinds' });
  });

  it('the other types have nothing to refuse', () => {
    for (const type of ['kpi', 'line', 'area', 'bar', 'hbar', 'funnel', 'pie', 'table'] as const) {
      expect(configProblem(type, plain)).toBeNull();
    }
  });
});

describe('holdSave', () => {
  const ready: EditorStatus = { primary: 'save', saveDisabled: false, note: 'editor.note_dirty', noteWarn: false };

  it('holds saving and says why while the settings are ones the server would refuse', () => {
    expect(holdSave(ready, { kind: 'progress_goal' })).toEqual({ primary: null, saveDisabled: true, note: 'chart.progress_goal', noteWarn: true });
  });

  it('leaves running as the primary action when the query must run first', () => {
    expect(holdSave({ ...ready, primary: 'run', noteWarn: true }, { kind: 'gauge_range' }).primary).toBe('run');
  });

  it('changes nothing when the settings are fine, and keeps the blank-title note when that is the reason', () => {
    expect(holdSave(ready, null)).toBe(ready);
    const blank: EditorStatus = { primary: null, saveDisabled: true, note: 'editor.note_blank', noteWarn: false };
    expect(holdSave(blank, { kind: 'progress_goal' })).toBe(blank);
  });
});

describe('dashboard analysis settings', () => {
  const link = { dashboard_id: 9, column: 'day', target: 'arrival', filters: [{ source: 'zone', target: 'area' }] };
  const linked: VisualConfig = { ...plain, click: 'off', board_link: link };
  const pivot: VisualConfig = {
    ...plain, y: ['total'], col_col: 'region', click: 'off',
    pivot_levels: { children: ['city'], measures: [{ as: 'total', fn: 'sum' }] },
  };
  const series: VisualConfig = {
    ...plain, y: ['total'], kpi_mode: 'series', click: 'off', better: 'down',
    period: { from: 'start', to: 'end', time_zone: 'UTC', coverage_start: '2024-01-01', coverage_end: '2025-12-31', comparison: 'year' },
  };

  it('keeps explicit bindings only on compatible types and excludes links from level pivots', () => {
    expect(visualFor('pivot', { ...pivot, board_link: link })).toEqual(pivot);
    expect(visualFor('kpi', series)).toEqual(series);
    expect(visualFor('kpi', { ...series, kpi_mode: 'single' })).not.toHaveProperty('period');
    expect(setKpiMode(series, 'single')).not.toHaveProperty('period');
    for (const type of CHART_TYPES) {
      if (type !== 'pivot') expect(visualOnType(type, pivot)).not.toHaveProperty('pivot_levels');
      if (type !== 'kpi') expect(visualOnType(type, series)).not.toHaveProperty('period');
    }
  });

  it('keeps the destination when clicks are off but never carries it to a figure', () => {
    expect(visualFor('bar', linked)).toEqual(linked);
    expect(visualFor('table', linked)).toEqual(linked);
    expect(visualOnType('line', linked).board_link).toEqual(link);
    for (const type of ['progress', 'gauge', 'kpi'] as const) {
      expect(visualOnType(type, linked)).not.toHaveProperty('board_link');
    }
  });

  it('checks the destination id and optional mappings from the saved settings with clicks off', () => {
    const pairs = Array.from({ length: 24 }, (_, i) => ({ source: 'from' + String(i), target: 'to' + String(i) }));
    const check = (board_link: typeof link) => linkIssue({ ...linked, board_link }, 'bar');
    expect(check({ ...link, filters: pairs })).toBeNull();
    for (const dashboard_id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(check({ ...link, dashboard_id })).toBe('linkDraft.review');
    }
    for (const pair of [
      { source: 'zone', target: 'other' }, { source: 'place', target: 'area' },
      { source: 'place', target: 'arrival' }, { source: 'card', target: 'other' },
      { source: 'place', target: 'tab' }, { source: '', target: 'other' }, { source: 'place', target: '' },
    ]) {
      expect(check({ ...link, filters: [...link.filters, pair] })).toBe('linkDraft.review');
    }
    expect(check({ ...link, filters: [...pairs, ...link.filters] })).toBe('linkDraft.review');
  });

  it('requires the saved mark and destination even if clicks are disabled', () => {
    expect(linkIssue(plain, 'bar')).toBeNull();
    expect(linkIssue(linked, 'bar')).toBeNull();
    expect(linkIssue({ ...linked, x: 'other' }, 'bar')).toBe('linkDraft.review');
    expect(linkIssue({ ...linked, y: ['day'] }, 'bar')).toBe('linkDraft.review');
    expect(linkIssue({ ...linked, y: ['total', 'total'] }, 'bar')).toBe('linkDraft.review');
    expect(linkIssue(linked, 'bar', { columns: ['day', 'day'], rows: [], truncated: false })).toBe('linkDraft.review');
    expect(linkIssue({ ...pivot, board_link: link }, 'pivot')).toBe('linkDraft.review');
    expect(linkIssue({ ...linked, board_link: { ...link, target: 'tab' } }, 'bar')).toBe('linkDraft.review');
    expect(linkIssue({ ...linked, table_columns: [{ name: 'day', hidden: true }] }, 'table')).toBe('linkDraft.review');
    expect(linkIssue(linked, 'bar', { columns: ['month'], rows: [], truncated: false })).toBe('linkDraft.review');
    expect(linkIssue({ ...linked, board_link: { ...link, target: '' } }, 'bar')).toBe('linkDraft.review');
    expect(linkIssue({ ...linked, x: '', board_link: { ...link, column: '' } }, 'bar')).toBe('linkDraft.review');
  });
});
