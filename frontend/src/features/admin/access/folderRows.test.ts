import { describe, expect, test } from 'vitest';

import { INDEX } from '../roles/testTree';
import { folderRows } from './folderRows';

// Shop > Sales > (Monthly, Regions), Customers; Warehouse > Stock; Marketing.
const names = (state: Partial<Parameters<typeof folderRows>[1]>) =>
  folderRows(INDEX, { search: '', open: new Map(), chosen: null, ...state }).map((row) => `${row.node.name}${row.open ? ' +' : ''}`);

describe('the folders of the who-sees view', () => {
  test('projects open on their folders, which stay closed', () => {
    expect(names({})).toEqual(['Shop +', 'Sales', 'Customers', 'Warehouse +', 'Stock', 'Marketing']);
  });

  test('a fold made by hand holds', () => {
    expect(names({ open: new Map([[1, false], [11, true]]) })).toEqual(['Shop', 'Warehouse +', 'Stock', 'Marketing']);
    expect(names({ open: new Map([[11, true]]) })).toEqual(['Shop +', 'Sales +', 'Monthly', 'Regions', 'Customers', 'Warehouse +', 'Stock', 'Marketing']);
  });

  test('the folders above the chosen one are open, so the address shows it', () => {
    expect(names({ chosen: 112 })).toContain('Regions');
    expect(names({ chosen: 11 })).not.toContain('Regions');
  });

  test('a search shows what matches with the way to it', () => {
    expect(names({ search: 'reg' })).toEqual(['Shop +', 'Sales +', 'Regions']);
    expect(names({ search: 'nothing like it' })).toEqual([]);
  });
});
