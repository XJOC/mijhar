import { describe, expect, test } from 'vitest';

import type { WrittenRole } from '../../../api/types';
import { INDEX } from '../roles/testTree';
import { rolesOfFolder } from './rolesOfFolder';

function role(id: number, name: string, folders: [number, boolean][] = [], is_admin = false): WrittenRole {
  return { id, name, is_admin, users: id, folders: folders.map(([folder_id, can_build]) => ({ folder_id, can_build })), databases: [] };
}

// Folder 1 is "Shop", 11 "Sales" in it, 111 "Monthly" in that, 12 "Customers" beside "Sales".
const ROLES = [
  role(1, 'Admin', [], true),
  role(2, 'Analyst', [[1, false]]),
  role(3, 'Builder', [[11, true]]),
  role(4, 'Reader', [[111, false]]),
  role(5, 'Seller', [[1, false], [11, true]]),
  role(6, 'Empty'),
];

const answer = (folder: number) => rolesOfFolder(INDEX, ROLES, folder).map((item) => [item.role.name, item.level, item.source]);

describe('who sees a folder', () => {
  test('the admin role first, then those that build, then those that view, each as the server lists them', () => {
    expect(answer(111)).toEqual([
      ['Admin', 'build', null],
      ['Builder', 'build', 11],
      ['Seller', 'build', 11],
      ['Analyst', 'view', 1],
      ['Reader', 'view', 111],
    ]);
  });

  test('a grant holds for everything under it, and never for what is above or beside it', () => {
    expect(answer(1)).toEqual([
      ['Admin', 'build', null],
      ['Analyst', 'view', 1],
      ['Seller', 'view', 1],
    ]);
    expect(answer(12)).toEqual(answer(1));
  });

  test('the level is the strongest on the way down, from the nearest folder that gives it', () => {
    const twice = [role(2, 'Twice', [[1, true], [11, false]]), role(3, 'Again', [[1, false], [11, false]])];
    expect(rolesOfFolder(INDEX, twice, 111).map((item) => [item.role.name, item.level, item.source])).toEqual([
      ['Twice', 'build', 1],
      ['Again', 'view', 11],
    ]);
  });
});
