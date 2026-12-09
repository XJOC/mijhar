import { describe, expect, it } from 'vitest';

import type { WorkspaceProject, WorkspaceTree } from '../../api/types';
import { allDashboards, dashboardsMatching, findFolder, matchPanels, placeLine, withFavorite } from './browseModel';

const BASE = { card_count: 1, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

function project(id: number, name: string, folders: Array<[number, string, Array<[number, string]>]>): WorkspaceProject {
  return {
    id,
    name,
    slug: `p${String(id)}`,
    can_browse_tables: false,
    folders: folders.map(([folderId, folderName, dashboards]) => ({
      id: folderId,
      name: folderName,
      dashboards: dashboards.map(([dashboardId, title]) => ({ id: dashboardId, title, ...BASE })),
    })),
  };
}

const tree: WorkspaceTree = {
  projects: [
    project(1, 'Shop', [[10, 'Sales', [[100, 'Monthly'], [101, 'Daily']]], [11, 'Ops', []]]),
    project(2, 'Fleet', [[20, 'Trips', [[200, 'Fuel']]]]),
  ],
};

describe('allDashboards', () => {
  it('lists every dashboard with its folder and project, in tree order', () => {
    expect(allDashboards(tree.projects).map((item) => [item.project.id, item.folder.id, item.dashboard.id])).toEqual([
      [1, 10, 100],
      [1, 10, 101],
      [2, 20, 200],
    ]);
  });
});

describe('findFolder', () => {
  it('finds the folder with its project, and null for an unknown id', () => {
    expect(findFolder(tree.projects, 20)?.project.id).toBe(2);
    expect(findFolder(tree.projects, 99)).toBeNull();
  });
});

describe('withFavorite', () => {
  it('sets one dashboard and leaves the rest and the input alone', () => {
    const next = withFavorite(tree, 101, true);
    expect(allDashboards(next.projects).map((item) => item.dashboard.favorite)).toEqual([false, true, false]);
    expect(allDashboards(tree.projects).some((item) => item.dashboard.favorite)).toBe(false);
  });
});

describe('matchPanels', () => {
  it('keeps everything without text', () => {
    expect(matchPanels(tree.projects, '  ').map((item) => item.hits)).toEqual([null, null]);
  });

  it('keeps a project whose name matches, with no hits', () => {
    expect(matchPanels(tree.projects, 'shop')).toEqual([{ project: tree.projects[0], hits: null }]);
  });

  it('keeps a project for the dashboards whose names match', () => {
    const [match] = matchPanels(tree.projects, 'fuel');
    expect(match?.project.id).toBe(2);
    expect(match?.hits?.map((dashboard) => dashboard.id)).toEqual([200]);
  });

  it('keeps nothing when nothing matches', () => {
    expect(matchPanels(tree.projects, 'zzz')).toEqual([]);
  });
});

describe('dashboardsMatching', () => {
  it('filters a folder by name, ignoring case', () => {
    const folder = tree.projects[0]?.folders[0];
    expect(folder === undefined ? [] : dashboardsMatching(folder, 'DAI').map((dashboard) => dashboard.id)).toEqual([101]);
  });
});

describe('placeLine', () => {
  it('names the project too unless it is the only one', () => {
    const [shop] = tree.projects;
    const folder = shop?.folders[0];
    if (shop === undefined || folder === undefined) {
      throw new Error('fixture');
    }
    expect(placeLine(shop, folder, false)).toBe('Shop › Sales');
    expect(placeLine(shop, folder, true)).toBe('Sales');
  });
});
