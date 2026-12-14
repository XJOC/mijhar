import type { WorkspaceDatabase, WorkspaceFolder } from '../../../api/types';
import { indexFolders } from './folderIndex';
import type { Grants, Level } from './grants';

// Shared by the tests of the role rules: an invented tree and two databases.
const folder = (id: number, name: string, folders: WorkspaceFolder[] = []): WorkspaceFolder => ({ id, name, path_only: false, folders, dashboards: [] });

export const PROJECTS = [
  folder(1, 'Shop', [folder(11, 'Sales', [folder(111, 'Monthly'), folder(112, 'Regions')]), folder(12, 'Customers')]),
  folder(2, 'Warehouse', [folder(21, 'Stock')]),
  folder(3, 'Marketing'),
];

export const INDEX = indexFolders(PROJECTS);

export const DATABASES: WorkspaceDatabase[] = [
  { id: 1, name: 'Production', kind: 'mysql', is_active: true },
  { id: 2, name: 'Archive', kind: 'postgres', is_active: true },
];

export function grants(folders: Record<number, Level> = {}, databases: number[] = []): Grants {
  return { folders: new Map(Object.entries(folders).map(([id, level]) => [Number(id), level])), databases: new Set(databases), builderOnly: new Set() };
}
