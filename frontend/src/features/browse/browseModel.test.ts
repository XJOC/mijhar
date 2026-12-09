import { describe, expect, it } from 'vitest';

import type { WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { allDashboards, findFolder } from '../workspace/treeModel';
import { dashboardsMatching, placeLine, withFavorite } from './browseModel';

const BASE = { card_count: 1, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

function folder(id: number, name: string, folders: WorkspaceFolder[] = [], dashboards: Array<[number, string]> = []): WorkspaceFolder {
  return { id, name, path_only: false, folders, dashboards: dashboards.map(([dashboardId, title]) => ({ id: dashboardId, title, ...BASE })) };
}

const tree: WorkspaceTree = {
  projects: [
    folder(1, 'Shop', [folder(10, 'Sales', [folder(12, 'North', [], [[120, 'Deep']])], [[100, 'Monthly'], [101, 'Daily']])]),
    folder(2, 'Fleet', [], [[200, 'Fuel']]),
  ],
  databases: [],
};

describe('withFavorite', () => {
  it('sets one dashboard at any depth and leaves the rest and the input alone', () => {
    const next = withFavorite(tree, 120, true);
    const starred = (projects: WorkspaceFolder[]) => allDashboards(projects).filter((item) => item.dashboard.favorite).map((item) => item.dashboard.id);
    expect(starred(next.projects)).toEqual([120]);
    expect(starred(tree.projects)).toEqual([]);
    expect(next.databases).toBe(tree.databases);
  });
});

describe('dashboardsMatching', () => {
  it('filters a folder by name, ignoring case', () => {
    const sales = tree.projects[0]?.folders[0];
    expect(sales === undefined ? [] : dashboardsMatching(sales, 'DAI').map((dashboard) => dashboard.id)).toEqual([101]);
  });
});

describe('placeLine', () => {
  it('names the way down to the folder, without the project when it is the only one', () => {
    const north = findFolder(tree.projects, 12);
    const fleet = findFolder(tree.projects, 2);
    if (north === null || fleet === null) {
      throw new Error('fixture');
    }
    expect(placeLine(north, false)).toBe('Shop › Sales › North');
    expect(placeLine(north, true)).toBe('Sales › North');
    // A dashboard in a project itself keeps the project's name.
    expect(placeLine(fleet, true)).toBe('Fleet');
  });
});
