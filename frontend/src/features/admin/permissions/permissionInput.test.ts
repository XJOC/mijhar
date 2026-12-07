import { describe, expect, it } from 'vitest';

import type { ProjectGrant, UserPermissions } from '../../../api/types';
import { grantFor, grantUpdate, grantedFolderIds, newProjectGrant, parseUserParam } from './permissionInput';

const first: ProjectGrant = { user_id: 4, project_id: 1, all_folders: false, can_browse_tables: true };

const permissions: UserPermissions = {
  projects: [
    first,
    { user_id: 4, project_id: 2, all_folders: true, can_browse_tables: false },
  ],
  folders: [
    { user_id: 4, folder_id: 10, project_id: 1 },
    { user_id: 4, folder_id: 11, project_id: 1 },
    { user_id: 4, folder_id: 20, project_id: 2 },
  ],
};

describe('newProjectGrant', () => {
  it('starts with both switches off', () => {
    expect(newProjectGrant(4, 9)).toEqual({ user_id: 4, project_id: 9, all_folders: false, can_browse_tables: false });
  });
});

describe('grantUpdate', () => {
  it('keeps the switch that did not change', () => {
    expect(grantUpdate(first, { all_folders: true })).toEqual({ all_folders: true, can_browse_tables: true });
    expect(grantUpdate(first, { can_browse_tables: false })).toEqual({ all_folders: false, can_browse_tables: false });
  });
});

describe('grantFor and grantedFolderIds', () => {
  it('pick the rows of one project only', () => {
    expect(grantFor(permissions, 2)?.all_folders).toBe(true);
    expect(grantFor(permissions, 3)).toBeUndefined();
    expect([...grantedFolderIds(permissions, 1)]).toEqual([10, 11]);
    expect(grantedFolderIds(permissions, 3).size).toBe(0);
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
