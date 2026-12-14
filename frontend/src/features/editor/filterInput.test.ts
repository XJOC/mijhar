import { describe, expect, it } from 'vitest';

import type { Dashboard, DashboardFilter } from '../../api/types';
import {
  EMPTY_FILTER,
  toDrafts,
  toFilters,
  rangeChoices,
  toFiltersUpdate,
  validateRange,
  validateFilterNames,
  validateValuesSource,
  withSource,
  type FilterDraft,
} from './filterInput';

function draft(name: string, extra: Partial<FilterDraft> = {}): FilterDraft {
  return { ...EMPTY_FILTER, name, ...extra };
}

describe('validateFilterNames', () => {
  it('accepts distinct names', () => {
    expect(validateFilterNames([draft('city'), draft('from')])).toEqual([undefined, undefined]);
  });

  it('requires a name that is more than spaces', () => {
    expect(validateFilterNames([draft('  ')])).toEqual(['form.required']);
  });

  it('marks the second of two equal names, compared trimmed', () => {
    expect(validateFilterNames([draft('city'), draft(' city ')])).toEqual([undefined, 'filters.name_taken']);
  });

  it('accepts an empty list', () => {
    expect(validateFilterNames([])).toEqual([]);
  });
});

describe('toFilters', () => {
  it('trims, splits allowed values per line and drops blank lines', () => {
    const filters = toFilters([
      draft(' city ', { label: ' City ', multiple: true, source: 'fixed', allowedText: 'Riyadh\n\n  Jeddah  \n' }),
    ]);
    expect(filters).toEqual([
      { name: 'city', label: 'City', kind: 'text', multiple: true, allowed_values: ['Riyadh', 'Jeddah'] },
    ]);
  });

  it('uses the name when the label is blank', () => {
    expect(toFilters([draft('from', { kind: 'date', label: ' ' })])[0]?.label).toBe('from');
  });

  it('round-trips through drafts', () => {
    const saved: DashboardFilter[] = [
      { name: 'n', label: 'N', kind: 'number', multiple: false, allowed_values: ['1', '2'] },
    ];
    expect(toFilters(toDrafts(saved))).toEqual(saved);
  });
});

describe('toFiltersUpdate', () => {
  it('keeps the folder, title and description as they are', () => {
    const dashboard: Dashboard = { id: 1, folder_id: 2, title: 'Sales', description: 'Daily', filters: [] };
    expect(toFiltersUpdate(dashboard, [draft('city')])).toEqual({
      folder_id: 2,
      title: 'Sales',
      description: 'Daily',
      filters: [{ name: 'city', label: 'city', kind: 'text', multiple: false, allowed_values: [] }],
    });
  });
});

const QUERY = { project_id: 3, sql: 'SELECT id, name FROM cities ORDER BY name' };

describe('the three sources of a filter', () => {
  it('opens a filter by the source it was saved with', () => {
    const [typed, fixed, query] = toDrafts([
      { name: 'a', label: 'a', kind: 'text', multiple: false, allowed_values: [] },
      { name: 'b', label: 'b', kind: 'text', multiple: false, allowed_values: ['x', 'y'] },
      { name: 'c', label: 'c', kind: 'text', multiple: true, allowed_values: [], values_query: QUERY },
    ]);
    expect(typed?.source).toBe('typed');
    expect(fixed).toMatchObject({ source: 'fixed', allowedText: 'x\ny' });
    expect(query).toMatchObject({ source: 'query', queryProjectId: 3, querySql: QUERY.sql });
  });

  it('sends a query only for the query source, and no allowed values with it', () => {
    const [saved] = toFilters([draft('city', { source: 'query', queryProjectId: 3, querySql: `  ${QUERY.sql}\n` , allowedText: 'left\nover' })]);
    expect(saved?.values_query).toEqual(QUERY);
    expect(saved?.allowed_values).toEqual([]);
  });

  it('sends allowed values only for a fixed list, and neither for a typed filter', () => {
    const left = { allowedText: 'a\nb', queryProjectId: 3, querySql: 'SELECT 1' };
    const [fixed] = toFilters([draft('f', { ...left, source: 'fixed' })]);
    expect(fixed?.allowed_values).toEqual(['a', 'b']);
    expect(fixed).not.toHaveProperty('values_query');
    const [typed] = toFilters([draft('t', { ...left, source: 'typed' })]);
    expect(typed?.allowed_values).toEqual([]);
    expect(typed).not.toHaveProperty('values_query');
  });

  it('never sends both at once, whichever source is chosen', () => {
    for (const source of ['typed', 'fixed', 'query'] as const) {
      const [saved] = toFilters([draft('x', { source, allowedText: 'a', queryProjectId: 1, querySql: 'SELECT 1' })]);
      const lists = (saved?.allowed_values.length ?? 0) > 0;
      expect(lists && saved?.values_query != null).toBe(false);
    }
  });

  it('opens and saves a filter saved before values queries existed without changing it', () => {
    const old: DashboardFilter[] = [
      { name: 'n', label: 'N', kind: 'number', multiple: false, allowed_values: ['1', '2'] },
      { name: 'free', label: 'Free', kind: 'text', multiple: true, allowed_values: [] },
    ];
    const back = toFilters(toDrafts(old));
    expect(back).toEqual(old);
    expect(back.every((filter) => !('values_query' in filter))).toBe(true);
  });

  it('saves a filter the server sent with a null query as one without it', () => {
    const [back] = toFilters(toDrafts([{ name: 'n', label: 'N', kind: 'text', multiple: false, allowed_values: [], values_query: null }]));
    expect(back).not.toHaveProperty('values_query');
  });

  it('round-trips a query filter', () => {
    const saved: DashboardFilter[] = [{ name: 'c', label: 'C', kind: 'text', multiple: true, allowed_values: [], values_query: QUERY }];
    expect(toFilters(toDrafts(saved))).toEqual(saved);
  });

  it('puts the query in the dashboard update', () => {
    const dashboard: Dashboard = { id: 1, folder_id: 2, title: 'S', description: '', filters: [] };
    const update = toFiltersUpdate(dashboard, [draft('c', { source: 'query', queryProjectId: 3, querySql: QUERY.sql })]);
    expect(update.filters[0]?.values_query).toEqual(QUERY);
  });
});

describe('validateValuesSource', () => {
  it('asks for the SQL of a query source', () => {
    expect(validateValuesSource([draft('c', { source: 'query', queryProjectId: 3, querySql: '  ' })])).toEqual(['filters.values_sql_required']);
  });

  it('asks for a project, once the SQL is there', () => {
    expect(validateValuesSource([draft('c', { source: 'query', queryProjectId: null, querySql: 'SELECT 1' })])).toEqual([
      'filters.values_project_required',
    ]);
  });

  it('passes the other sources, whatever the query fields still hold', () => {
    expect(validateValuesSource([draft('a'), draft('b', { source: 'fixed', querySql: '' })])).toEqual([undefined, undefined]);
  });
});

describe('withSource', () => {
  it('starts a new query on the default project', () => {
    expect(withSource(draft('c'), 'query', 5)).toMatchObject({ source: 'query', queryProjectId: 5 });
  });

  it('keeps a project the filter already had, and the other fields', () => {
    const had = draft('c', { queryProjectId: 2, querySql: 'SELECT 1', allowedText: 'a' });
    expect(withSource(had, 'query', 5)).toMatchObject({ queryProjectId: 2, querySql: 'SELECT 1', allowedText: 'a' });
    expect(withSource(had, 'fixed', 5).source).toBe('fixed');
  });
});

describe('a period of two date filters', () => {
  const date = (name: string, extra: Partial<FilterDraft> = {}) => draft(name, { kind: 'date', ...extra });

  it('is written and read as range_to on the start filter only', () => {
    const sent = toFilters([date('from', { rangeTo: ' to ' }), date('to'), draft('city', { rangeTo: 'to' })]);
    expect(sent.map((filter) => filter.range_to)).toEqual(['to', undefined, undefined]);
    expect('range_to' in (sent[1] ?? {})).toBe(false);
    expect(toDrafts(sent).map((item) => item.rangeTo)).toEqual(['to', '', '']);
  });

  it('offers the other date filters that take one typed value', () => {
    const drafts = [date('from'), date('to'), date('many', { multiple: true }), date('listed', { source: 'fixed' }), draft('city')];
    expect(rangeChoices(drafts, 0)).toEqual(['to']);
    expect(rangeChoices(drafts, 4)).toEqual([]);
    expect(rangeChoices(drafts, 2)).toEqual([]);
  });

  it('offers nothing once a pair exists, except to its start and not to its end', () => {
    const drafts = [date('from', { rangeTo: 'to' }), date('to'), date('other'), date('more')];
    expect(rangeChoices(drafts, 0)).toEqual(['to', 'other', 'more']);
    expect(rangeChoices(drafts, 1)).toEqual([]);
    expect(rangeChoices(drafts, 2)).toEqual([]);
  });

  it('refuses what the server refuses', () => {
    const ok = [date('from', { rangeTo: 'to' }), date('to')];
    expect(validateRange(ok)).toEqual([undefined, undefined]);
    for (const bad of [
      [date('from', { rangeTo: 'gone' })],
      [date('from', { rangeTo: 'from' })],
      [date('from', { rangeTo: 'city' }), draft('city')],
      [date('from', { rangeTo: 'to' }), date('to', { multiple: true })],
      [date('from', { rangeTo: 'to' }), date('to', { source: 'fixed' })],
      [date('from', { rangeTo: 'to' }), date('to', { rangeTo: 'from' })],
    ]) {
      expect(validateRange(bad).some((error) => error === 'filters.range_invalid')).toBe(true);
    }
    const second = [date('a', { rangeTo: 'b' }), date('b'), date('c', { rangeTo: 'd' }), date('d')];
    expect(validateRange(second)).toEqual([undefined, undefined, 'filters.range_invalid', undefined]);
  });

  it('ignores a range left on a filter that is no longer a date', () => {
    expect(validateRange([draft('city', { rangeTo: 'gone' })])).toEqual([undefined]);
  });
});

describe('editing a filter with imported defaults', () => {
  const filter = { name: 'tier', label: 'Tier', kind: 'text' as const, multiple: false, allowed_values: ['a', 'b'], default_values: ['a'] };

  it('drops a literal comma when changing a single text box into a comma-separated list', () => {
    for (const text of ['one,two', 'one،two']) {
      const [original] = toDrafts([{ ...filter, allowed_values: [], default_values: [text] }]);
      if (!original) throw new Error('Expected a filter draft');
      expect(toFilters([original])[0]?.default_values).toEqual([text]);
      expect(toFilters([{ ...original, multiple: true }])[0]).not.toHaveProperty('default_values');
    }
  });

  it('preserves a default when renaming the label and removes it if the value no longer fits', () => {
    const [original] = toDrafts([filter]);
    if (!original) throw new Error('Expected a filter draft');
    expect(toFilters([{ ...original, label: 'Membership' }])).toEqual([{ ...filter, label: 'Membership' }]);
    for (const change of [{ kind: 'number' as const }, { name: 'other' }, { allowedText: 'b' }]) {
      expect(toFilters([{ ...original, ...change }])[0]).not.toHaveProperty('default_values');
    }
  });
});
