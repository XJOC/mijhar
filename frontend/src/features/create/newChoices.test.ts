import { describe, expect, it } from 'vitest';

import type { WorkspaceDashboard, WorkspaceFolder } from '../../api/types';
import { folderOf } from '../workspace/treeModel';
import { newCardAddress, newChoices, type NewChoices } from './newChoices';

const dashboard = (id: number, title: string) => ({ id, title }) as WorkspaceDashboard;
const folder = (id: number, name: string, extra: Partial<WorkspaceFolder> = {}): WorkspaceFolder => ({
  id,
  name,
  path_only: false,
  folders: [],
  dashboards: [],
  ...extra,
});

// "المتجر" is only the way to "المبيعات", where the builder builds; "التسويق" they only view.
const TREE = (build: boolean): WorkspaceFolder[] => [
  folder(1, 'المتجر', {
    path_only: true,
    folders: [
      folder(2, 'المبيعات', { can_build: build, dashboards: [dashboard(11, 'مبيعات الشهر')], folders: [folder(4, 'الرياض', { can_build: build })] }),
      folder(3, 'التسويق', { can_build: false, dashboards: [dashboard(21, 'الحملات')] }),
    ],
  }),
];

const NOWHERE = { dashboardId: null, folderId: null };
const names = (choices: NewChoices | null) => choices?.buildable.map((path) => folderOf(path).name);

describe('what "جديد" offers', () => {
  it('is nothing to a person who builds nowhere', () => {
    expect(newChoices(TREE(false), false, NOWHERE)).toBeNull();
    expect(newChoices(TREE(false), false, { dashboardId: 11, folderId: null })).toBeNull();
  });

  it('offers a builder their folders, and a new folder under one of them', () => {
    const choices = newChoices(TREE(true), false, { dashboardId: null, folderId: 4 });
    expect(names(choices)).toEqual(['المبيعات', 'الرياض']);
    expect(choices?.folder?.parents.map((path) => folderOf(path).name)).toEqual(['المبيعات', 'الرياض']);
    expect(choices?.folder?.preset && folderOf(choices.folder.preset).name).toBe('الرياض');
    // Never a project: the folders above theirs are not among them.
    expect(newChoices(TREE(true), false, { dashboardId: 21, folderId: null })?.folder?.preset?.at(-1)?.name).toBe('المبيعات');
    expect(choices?.card).toEqual({ state: 'closed' });
  });

  it('starts a dashboard in the open folder, else the first they build in', () => {
    const start = (place: Parameters<typeof newChoices>[2]) => {
      const path = newChoices(TREE(true), false, place)?.dashboardFolder;
      return path === undefined ? undefined : folderOf(path).name;
    };
    expect(start({ dashboardId: null, folderId: 4 })).toBe('الرياض');
    expect(start({ dashboardId: 11, folderId: null })).toBe('المبيعات');
    // A folder they only view is not offered.
    expect(start({ dashboardId: 21, folderId: null })).toBe('المبيعات');
    expect(start(NOWHERE)).toBe('المبيعات');
  });

  it('adds a card only to a dashboard in a folder they build in', () => {
    expect(newChoices(TREE(true), false, { dashboardId: 11, folderId: null })?.card).toEqual({ state: 'ready', dashboardId: 11, title: 'مبيعات الشهر' });
    expect(newChoices(TREE(true), false, { dashboardId: 21, folderId: null })?.card).toEqual({ state: 'forbidden' });
  });

  it('offers an admin everything, a new folder going into the open one', () => {
    const choices = newChoices(TREE(false), true, { dashboardId: 21, folderId: null });
    expect(choices?.card).toMatchObject({ state: 'ready', dashboardId: 21 });
    expect(choices?.folder?.parents).toHaveLength(4);
    expect(choices?.folder?.preset && folderOf(choices.folder.preset).name).toBe('التسويق');
  });

  it('has no folder to pick before the first project, for an admin', () => {
    const choices = newChoices([], true, NOWHERE);
    expect(choices?.dashboardFolder).toBeUndefined();
    expect(choices?.folder).toEqual({ parents: [], preset: undefined });
  });
});

describe('the new card’s address', () => {
  it('keeps the tab that is open on that dashboard', () => {
    expect(newCardAddress(9, { pathname: '/dashboards/9', search: '?tab=3&city=x' })).toBe('/dashboards/9/cards/new?tab=3');
    expect(newCardAddress(9, { pathname: '/dashboards/9', search: '' })).toBe('/dashboards/9/cards/new');
    expect(newCardAddress(9, { pathname: '/folders/9', search: '?tab=3' })).toBe('/dashboards/9/cards/new');
  });
});
