import { describe, expect, it } from 'vitest';

import type { UserPermissions } from '../../../api/types';
import { grantedDatabaseIds, grantedFolderIds, parseUserParam } from './permissionInput';

const permissions: UserPermissions = {
  folders: [
    { user_id: 4, folder_id: 10 },
    { user_id: 4, folder_id: 11 },
  ],
  databases: [{ user_id: 4, project_id: 2 }],
  from_role: { folders: [], databases: [] },
};

describe('the granted ids', () => {
  it('keeps folders and databases apart', () => {
    expect([...grantedFolderIds(permissions)]).toEqual([10, 11]);
    expect([...grantedDatabaseIds(permissions)]).toEqual([2]);
  });
});

describe('parseUserParam', () => {
  it('reads a whole number and nothing else', () => {
    expect(parseUserParam('3')).toBe(3);
    expect(parseUserParam(null)).toBeNull();
    expect(parseUserParam('')).toBeNull();
    expect(parseUserParam('3x')).toBeNull();
    expect(parseUserParam('-1')).toBeNull();
  });
});
