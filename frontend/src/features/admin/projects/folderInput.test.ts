
import { describe, expect, it } from 'vitest';

import type { Folder } from '../../../api/types';
import { toNewFolder } from './folderInput';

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
