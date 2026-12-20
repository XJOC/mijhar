import { describe, expect, it } from 'vitest';

import type { Dashboard, DashboardFilter, WorkspaceDatabase } from '../../api/types';
import { holdDrafts, toDrafts, toFilters, toFiltersUpdate, type FilterDraft } from './filterInput';
import { linkedChild, linkEditor, linkProblem, parentChoices } from './linkedFilters';

function query(name: string, label: string): DashboardFilter {
  return {
    name, label, kind: 'text', multiple: false, allowed_values: [],
    values_query: { project_id: 3, sql: `SELECT DISTINCT ${name}_id, ${name}_name FROM branches WHERE ${name}_id IS NOT NULL ORDER BY ${name}_id` },
  };
}

const region = query('region', 'Region');
const city = query('city', 'City');
const linked = { ...city, depends_on: 'region', default_values: ['shared'] };
const dashboard: Dashboard = { id: 42, folder_id: 3, title: 'Branches', description: '', filters: [region, linked] };
const db: WorkspaceDatabase = { id: 3, name: 'Demo', kind: 'mysql', is_active: true };
const access = { databases: [db], blocked: false };

function draft(filter: DashboardFilter, changes: Partial<FilterDraft> = {}): FilterDraft {
  const [item] = toDrafts([filter]);
  if (!item) throw new Error('Missing draft');
  return { ...item, ...changes };
}

const parent = draft(region);
const child = draft(city, { dependsOn: 'region' });
const other = draft(query('district', 'District'));

describe('dashboard link conversion', () => {
  it('retains the parent name, query and default through editing and a single dashboard update', () => {
    const drafts = toDrafts(dashboard.filters);
    expect(toFilters(drafts)).toEqual([region, linked]);
    expect(toFiltersUpdate(dashboard, drafts).filters).toEqual([region, linked]);
  });

  it('sends the technical name only on the child and omits the property after unlinking', () => {
    const before = [draft(city), parent];
    expect(toFilters(before)).toEqual([city, region]);
    expect(toFiltersUpdate(dashboard, [child, parent]).filters).toEqual([{ ...city, depends_on: 'region' }, region]);
    expect(toFilters([{ ...child, dependsOn: undefined }, parent])).toEqual([city, region]);
    expect(toFilters(before)).toEqual([city, region]);
  });

  it('keeps a held pair intact without offering it to another filter', () => {
    const saved = dashboard.filters.map((filter) => ({ ...filter, values_query: { project_id: 3 } }));
    const drafts = holdDrafts(toDrafts(saved), saved, false);
    expect(linkProblem(drafts, access)).toBeUndefined();
    expect(parentChoices([...drafts, other], 2, access)).toEqual([]);
    expect(toFiltersUpdate(dashboard, drafts).filters[1]).toMatchObject({ depends_on: 'region', values_query: null });
  });
});

describe('one linked pair per dashboard', () => {
  it('keeps links out of questions, even if both filters are copied', () => {
    expect(linkProblem([child])).toBe(0);
    expect(linkProblem([parent, child])).toBe(1);
    expect(linkProblem([parent, other])).toBeUndefined();
  });

  it('previews the same chips from either side and never previews an invalid or hidden pair', () => {
    const drafts = [child, parent, other];
    for (const at of [0, 1]) {
      expect(linkEditor(drafts, at, access)).toMatchObject({ member: true, pair: { parent, child } });
      expect(linkEditor([child, { ...parent, querySql: '' }], at, access).pair).toBeUndefined();
      expect(linkEditor([child, { ...parent, kept: region }], at, access).pair).toBeUndefined();
      expect(linkEditor(drafts, at, { ...access, blocked: true }).pair).toBeUndefined();
    }
    expect(linkEditor(drafts, 2, access)).toMatchObject({ member: false, taken: true });
    expect(linkEditor([draft(city), parent], 0, access).member).toBe(false);
  });

  it('derives the order from names, and disambiguates equal labels without showing hidden sources', () => {
    const same = { ...other, label: 'Region' };
    const hidden = { ...parent, name: 'internal', kept: region };
    const choices = parentChoices([child, { ...parent, name: ' region ' }, same, hidden], 0, access);
    expect(choices).toEqual([{ name: 'region', label: 'Region (region)' }, { name: 'district', label: 'Region (district)' }]);
    expect(parentChoices([child, parent, other], 0, access)[0]).toEqual({ name: 'region', label: 'Region' });
    expect(parentChoices([child, parent, other], 1, access)).toEqual([]);
    expect(parentChoices([child, parent, other], 2, access)).toEqual([]);
    expect(linkedChild([child, parent], 1)).toBe(0);
    expect(linkedChild([child, parent], 0)).toBe(-1);
    expect(linkProblem([child, { ...parent, label: 'Area' }], access)).toBeUndefined();
  });

  it('does not silently retarget a missing, renamed, duplicate or self reference', () => {
    for (const items of [
      [child], [child, { ...parent, name: 'area' }], [child, parent, { ...parent, name: ' region ' }],
      [child, { ...parent, name: ' ' }], [{ ...child, dependsOn: 'city' }, parent], [{ ...child, dependsOn: ' ' }, parent],
    ]) expect(linkProblem(items, access)).toBe(0);
  });

  it('rechecks copies, cycles, chains and a second pair across the entire draft', () => {
    for (const items of [
      [child, { ...parent, dependsOn: 'city' }],
      [parent, child, { ...child, name: 'second' }],
      [parent, child, { ...other, dependsOn: 'city' }],
      [parent, child, other, draft(query('block', 'Block'), { dependsOn: 'district' })],
    ]) expect(linkProblem(items, access)).toBeDefined();
  });

  it('checks the current grants and active project on both sides', () => {
    for (const current of [
      { ...access, blocked: true }, { databases: [], blocked: false },
      ...[{ is_active: false }, { builder_only: true }, { field_scope: 'selected' as const }].map((flags) => (
        { databases: [{ ...db, ...flags }], blocked: false }
      )),
    ]) {
      expect(parentChoices([parent, child], 1, current)).toEqual([]);
      expect(linkProblem([parent, child], current)).toBe(1);
    }
    expect(parentChoices([parent, { ...child, kept: linked }], 1, access)).toEqual([]);
  });
});

describe('query source shape', () => {
  it('matches the identifier rules of the selected engine', () => {
    const postgres = { ...access, databases: [{ ...db, kind: 'postgres' as const }] };
    const sqlite = { ...access, databases: [{ ...db, kind: 'sqlite' as const }] };
    const brackets = { ...parent, querySql: parent.querySql.replace('branches', '[BRANCHES]') };
    expect(linkProblem([brackets, child], sqlite)).toBeUndefined();
    expect(linkProblem([brackets, child], access)).toBe(1);
    expect(linkProblem([brackets, child], postgres)).toBe(1);
    const long = { ...child, querySql: child.querySql.replace('city_name', `"${'é'.repeat(32)}"`) };
    expect(linkProblem([parent, long], postgres)).toBe(1);
    const upper = { ...parent, querySql: parent.querySql.replace('branches', 'BRANCHES') };
    expect(linkProblem([upper, child], postgres)).toBeUndefined();
    expect(linkProblem([upper, child], access)).toBe(1);
  });

  it('offers two distinct keys on one table, with optional labels, quoted names and ASC', () => {
    const sql = 'select distinct `region id` from `branches` where `region id` is not null order by `region id` asc;';
    expect(linkProblem([{ ...parent, querySql: sql }, child], access)).toBeUndefined();
    for (const kind of ['postgres', 'sqlite'] as const) {
      const project = { ...db, kind };
      const quoted = { ...parent, querySql: sql.replaceAll('`', '"') };
      expect(linkProblem([quoted, child], { ...access, databases: [project] })).toBeUndefined();
    }
  });

  it('rechecks both filters when their type, selection mode, database or query changes', () => {
    const changes: Partial<FilterDraft>[] = [
      { kind: 'date' }, { kind: 'number' }, { multiple: true }, { name: '' }, { source: 'typed' }, { source: 'fixed' },
      { queryProjectId: 7 }, { queryProjectId: null }, { querySql: '' }, { kept: region },
    ];
    for (const change of changes) {
      expect(linkProblem([{ ...parent, ...change }, child], access)).toBe(1);
      expect(linkProblem([parent, { ...child, ...change }], access)).toBe(1);
    }
  });

  it('rejects extra predicates, projections, expressions and unsupported SQL even when the prefix matches', () => {
    const sql = child.querySql;
    for (const querySql of [
      sql.replace('NULL', 'NULL AND orders > 0'), sql.replace('branches', 'places'), sql.replace('branches', 'demo.branches'),
      sql.replaceAll('city_id', 'REGION_ID'), sql.replace('city_id', 'lower(city_id)'), sql.replace('city_name', 'city_name, id'),
      sql.replace('city_name', 'city_name AS label'), sql.replace('WHERE city_id', 'WHERE region_id'),
      sql.replace('branches', 'branches JOIN regions USING (region_id)'), sql.replace('ORDER BY city_id', 'ORDER BY city_name'),
      sql.replace('DISTINCT', ''), sql + ' LIMIT 1', sql + ' DESC', sql + '; SELECT 1',
    ]) expect(linkProblem([parent, { ...child, querySql }], access)).toBe(1);
    expect(linkProblem([parent, { ...draft(city), querySql: 'SELECT 1' }], access)).toBeUndefined();
  });
});
