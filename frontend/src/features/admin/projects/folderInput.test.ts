import { describe, expect, it } from 'vitest';

import type { Folder } from '../../../api/types';
import { moveFolder, toNewFolder, validateFolderName } from './folderInput';

function folder(id: number, sortOrder: number): Folder {
  return { id, project_id: 1, name: `f${String(id)}`, sort_order: sortOrder };
}

describe('validateFolderName', () => {
  it('requires a name that is not only spaces', () => {
    expect(validateFolderName('  ')).toEqual({ name: 'form.required' });
    expect(validateFolderName('المبيعات')).toEqual({});
  });
});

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
  it('swaps two neighbours and sends only what changed', () => {
    const folders = [folder(1, 0), folder(2, 1), folder(3, 2)];
    expect(moveFolder(folders, 2, -1)).toEqual([
      { id: 3, body: { name: 'f3', sort_order: 1 } },
      { id: 2, body: { name: 'f2', sort_order: 2 } },
    ]);
  });

  it('renumbers folders that share the default sort_order', () => {
    const folders = [folder(1, 0), folder(2, 0), folder(3, 0)];
    expect(moveFolder(folders, 0, 1)).toEqual([
      { id: 1, body: { name: 'f1', sort_order: 1 } },
      { id: 3, body: { name: 'f3', sort_order: 2 } },
    ]);
  });

  it('does nothing past either end', () => {
    const folders = [folder(1, 0), folder(2, 1)];
    expect(moveFolder(folders, 0, -1)).toEqual([]);
    expect(moveFolder(folders, 1, 1)).toEqual([]);
  });
});
