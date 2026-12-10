import { describe, expect, test } from 'vitest';

import { accessMap, type Grants } from './grants';
import { grants, INDEX } from './testTree';
import { treeRows, type TreeRow, type TreeState } from './treeRows';

const START: TreeState = { view: 'granted', search: '', open: new Map(), touched: new Set() };
const rows = (given: Grants, state: Partial<TreeState> = {}) => treeRows(INDEX, given, accessMap(INDEX, given.folders), { ...START, ...state });
/** Every row on screen, with those under an open one. */
const flat = (list: readonly TreeRow[]): TreeRow[] => list.flatMap((row) => [row, ...flat(row.rows)]);
const names = (list: readonly TreeRow[]) => flat(list).map((row) => row.node.name);
const row = (list: readonly TreeRow[], id: number) => flat(list).find((found) => found.node.id === id);

describe('what the tree shows', () => {
  test('"what it grants" holds the granted branches, open down to a grant', () => {
    expect(names(rows(grants({ 111: 'view' })))).toEqual(['Shop', 'Sales', 'Monthly']);
  });

  test('"all folders" shows every project, closed where nothing is granted', () => {
    expect(names(rows(grants(), { view: 'all' }))).toEqual(['Shop', 'Warehouse', 'Marketing']);
  });

  test('a row whose grant was removed stays until the save', () => {
    expect(names(rows(grants(), { touched: new Set([21]), open: new Map([[2, true]]) }))).toEqual(['Warehouse', 'Stock']);
    expect(names(rows(grants()))).toEqual([]);
  });

  test('a search shows the matches under the folders above them, whatever the view', () => {
    const found = rows(grants(), { search: 'regio' });
    expect(names(found)).toEqual(['Shop', 'Sales', 'Regions']);
    expect(row(found, 112)?.matched).toBe(true);
    expect(rows(grants(), { search: 'لا شيء' })).toEqual([]);
  });

  test('a folder opened or closed by hand stays so', () => {
    expect(names(rows(grants({ 111: 'view' }), { open: new Map([[1, false]]) }))).toEqual(['Shop']);
  });
});

describe('what a row says', () => {
  test('a granted folder says what it takes with it', () => {
    expect(row(rows(grants({ 1: 'view' })), 1)?.note).toEqual({ text: 'ويشمل 4 مجلدات تحته', later: true });
  });

  test('a folder above a grant is seen by name only, and names the grant while closed', () => {
    expect(row(rows(grants({ 111: 'view' })), 1)?.note?.text).toBe('يرى اسمه فقط');
    expect(row(rows(grants({ 111: 'view' }), { open: new Map([[1, false]]) }), 1)?.note?.text).toBe('يرى اسمه فقط، وفيه «Monthly»');
  });

  test('a closed viewed folder says where it builds', () => {
    const given = grants({ 1: 'view', 11: 'build' });
    const closed = rows(given, { open: new Map([[1, false]]) });
    expect(row(closed, 1)?.note?.text).toBe('ويشمل 4 مجلدات تحته');
    expect(row(rows(grants({ 12: 'build' }), { view: 'all' }), 1)?.note?.text).toBe('يرى اسمه فقط');
    expect(row(rows(grants(), { view: 'all' }), 1)?.note?.text).toBe('4 مجلدات');
  });

  test('a row under a grant names the folder its access comes from', () => {
    const found = rows(grants({ 1: 'view' }), { open: new Map([[1, true]]) });
    expect(row(found, 12)?.from).toBe('Shop');
    expect(row(found, 1)?.from).toBeNull();
  });
});
