import { describe, expect, it } from 'vitest';

import type { Folder } from '../../../api/types';
import { reorderFolder, siblingsOf, toMovedFolder, toNewFolder } from './folderInput';

function folder(id: number, sortOrder: number, parentId: number | null = 1, name = `f${String(id)}`): Folder {
  return { id, parent_id: parentId, name, sort_order: sortOrder };
}

describe('siblingsOf', () => {
  it('lists one parent in the server order: sort_order, then name, then id', () => {
    const all = [folder(2, 1), folder(3, 0, 1, 'b'), folder(4, 0, 1, 'a'), folder(5, 0, null)];
    expect(siblingsOf(all, 1).map((item) => item.id)).toEqual([4, 3, 2]);
    expect(siblingsOf(all, null).map((item) => item.id)).toEqual([5]);
  });
});

describe('toNewFolder', () => {
  it('places the folder after the last one of its parent', () => {
    const all = [folder(1, 0), folder(2, 7), folder(3, 20, null)];
    expect(toNewFolder(1, ' جديد ', all)).toEqual({ parent_id: 1, name: 'جديد', sort_order: 8 });
    expect(toNewFolder(null, 'p', all).sort_order).toBe(21);
  });

  it('starts at zero in an empty parent', () => {
    expect(toNewFolder(9, 'a', [folder(1, 4)]).sort_order).toBe(0);
  });
});

describe('toMovedFolder', () => {
  it('keeps the name and goes after the last one in the new place', () => {
    const moved = folder(2, 0, 1, 'Sales');
    expect(toMovedFolder(moved, 3, [moved, folder(4, 5, 3)])).toEqual({ parent_id: 3, name: 'Sales', sort_order: 6 });
    expect(toMovedFolder(moved, null, [moved])).toEqual({ parent_id: null, name: 'Sales', sort_order: 0 });
  });
});

describe('reorderFolder', () => {
  const rows = [folder(1, 0), folder(2, 1), folder(3, 2), folder(9, 0, null)];

  it('swaps a folder with the one above it among its siblings', () => {
    expect(reorderFolder(rows, 2, 'up')).toEqual([
      { id: 2, parent_id: 1, name: 'f2', sort_order: 0 },
      { id: 1, parent_id: 1, name: 'f1', sort_order: 1 },
    ]);
  });

  it('swaps a folder with the one below it', () => {
    expect(reorderFolder(rows, 2, 'down').map((item) => [item.id, item.sort_order])).toEqual([
      [3, 1],
      [2, 2],
    ]);
  });

  it('changes nothing at either end or for an unknown folder', () => {
    expect(reorderFolder(rows, 1, 'up')).toEqual([]);
    expect(reorderFolder(rows, 3, 'down')).toEqual([]);
    expect(reorderFolder(rows, 42, 'up')).toEqual([]);
  });

  it('numbers folders that share a sort_order by their place, so the swap shows', () => {
    const same = [folder(1, 0), folder(2, 0), folder(3, 0)];
    expect(reorderFolder(same, 3, 'up').map((item) => [item.id, item.sort_order])).toEqual([
      [3, 1],
      [2, 2],
    ]);
  });
});
