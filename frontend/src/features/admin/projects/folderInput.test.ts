
import { describe, expect, it } from 'vitest';

import type { Folder } from '../../../api/types';
import { moveFolder, toNewFolder } from './folderInput';

function folder(id: number, sortOrder: number): Folder {
  return { id, project_id: 1, name: `f${String(id)}`, sort_order: sortOrder };
}

describe('toNewFolder', () => {
  it('places the folder after the highest sort_order', () => {
    expect(toNewFolder(1, ' جديد ', [folder(1, 0), folder(2, 7)])).toEqual({
      project_id: 1,
      name: 'جديد',
      sort_order: 8,
    });
  });

  it('starts at zero in an empty project', () => {
    expect(toNewFolder(1, 'a', []).sort_order).toBe(0);
  });
});

describe('moveFolder', () => {
  const rows = [folder(1, 0), folder(2, 1), folder(3, 2)];

  it('swaps a folder with the one above it', () => {
    expect(moveFolder(rows, 2, 'up')).toEqual([
      { id: 2, name: 'f2', sort_order: 0 },
      { id: 1, name: 'f1', sort_order: 1 },
    ]);
  });

  it('swaps a folder with the one below it', () => {
    expect(moveFolder(rows, 2, 'down')).toEqual([
      { id: 3, name: 'f3', sort_order: 1 },
      { id: 2, name: 'f2', sort_order: 2 },
    ]);
  });

  it('changes nothing at either end or for an unknown folder', () => {
    expect(moveFolder(rows, 1, 'up')).toEqual([]);
    expect(moveFolder(rows, 3, 'down')).toEqual([]);
    expect(moveFolder(rows, 9, 'up')).toEqual([]);
  });

  it('numbers folders that share a sort_order by their place, so the swap shows', () => {
    const same = [folder(1, 0), folder(2, 0), folder(3, 0)];
    expect(moveFolder(same, 3, 'up')).toEqual([
      { id: 3, name: 'f3', sort_order: 1 },
      { id: 2, name: 'f2', sort_order: 2 },
    ]);
  });

  it('reads the order as the server lists it, by sort_order then id', () => {
    const unsorted = [folder(5, 9), folder(4, 3)];
    expect(moveFolder(unsorted, 5, 'up')).toEqual([
      { id: 5, name: 'f5', sort_order: 0 },
      { id: 4, name: 'f4', sort_order: 1 },
    ]);
  });
});
