import { describe, expect, test } from 'vitest';

import { combined } from '../roles/grants';
import { grants, INDEX } from '../roles/testTree';
import { choices, highestChosen, pointRows, whys, type PointRow } from './personAccess';

const flat = (rows: readonly PointRow[]): PointRow[] => rows.flatMap((row) => [row, ...flat(row.rows)]);
const point = (rows: readonly PointRow[], id: number) => flat(rows).find((row) => row.node.id === id);
const ROLE = grants({ 11: 'build', 21: 'view' });

describe('the tree of grant points', () => {
  const rows = pointRows(INDEX, ROLE, grants({ 12: 'view', 111: 'view', 21: 'view' }));

  test('holds the granted folders and those above them, nothing under a grant', () => {
    expect(flat(rows).map((row) => row.node.id)).toEqual([1, 11, 111, 12, 2, 21]);
    expect(point(rows, 1)).toMatchObject({ level: 'no', given: null });
  });

  test('says which grant is the role and which was added', () => {
    expect(point(rows, 11)).toMatchObject({ level: 'build', given: 'role', repeated: false });
    expect(point(rows, 12)).toMatchObject({ level: 'view', given: 'extra', repeated: false });
  });

  test('marks an addition the role already covers, and where from', () => {
    expect(point(rows, 111)).toMatchObject({ level: 'build', given: 'covered', repeated: true, from: 'Sales' });
    expect(point(rows, 21)).toMatchObject({ given: 'role', repeated: true, from: null });
  });
});

describe('why a person sees a folder', () => {
  const why = (search: string) => whys(INDEX, ROLE, grants({ 12: 'view' }), search);

  test('names the folder that grants it, and whether the role does', () => {
    const [monthly] = why('monthly').shown;
    expect(monthly).toMatchObject({ level: 'build', fromRole: true, via: 11 });
    expect(monthly?.path.map((node) => node.name)).toEqual(['Shop', 'Sales', 'Monthly']);
    expect(why('customers').shown[0]).toMatchObject({ level: 'view', fromRole: false, via: 12 });
  });

  test('says a folder is named only, or not seen at all', () => {
    expect(why('shop').shown[0]).toMatchObject({ level: 'no', via: null, namedOnly: true });
    expect(why('marketing').shown[0]).toMatchObject({ level: 'no', namedOnly: false });
  });

  test('puts what is seen first and counts the rest', () => {
    const found = why('s');
    expect(found.shown[0]?.level).not.toBe('no');
    expect(found.total).toBeGreaterThan(1);
  });
});

test('a seen folder is fixed in the picker and its children are not offered', () => {
  const offered = choices(INDEX, combined(ROLE, grants()));
  expect(offered.map((choice) => [choice.node.id, choice.seen])).toEqual([
    [1, false],
    [11, true],
    [12, false],
    [2, false],
    [21, true],
    [3, false],
  ]);
});

test('only the highest of the chosen folders are added', () => {
  expect(highestChosen(INDEX, new Set([111, 1, 3]))).toEqual([1, 3]);
});
