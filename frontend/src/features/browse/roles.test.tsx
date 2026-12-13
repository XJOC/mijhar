import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, test } from 'vitest';

import type { Me, WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { ProjectsTree } from '../workspace/ProjectsTree';
import { findFolder, managesFolder } from '../workspace/treeModel';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { dashboardGroups, type DashboardLocks } from './dashboardMenu';
import { mayOpen, type Editing } from './editing';
import { FolderMapPage } from './FolderMapPage';
import { folderMenuGroups } from './folderMenu';
import { folderChoices, hasFolderDestination } from './moveModel';

const admin: Me = { id: 1, email: 'admin@example.com', name: '', role: 'admin' };
const person: Me = { id: 2, email: 'b@example.com', name: '', role: 'viewer' };

const dashboard = (id: number) => ({ id, title: `Board ${String(id)}`, card_count: 1, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] });

function folder(id: number, name: string, builds: boolean, extra: Partial<WorkspaceFolder> = {}): WorkspaceFolder {
  return { id, name, path_only: false, can_build: builds, folders: [], dashboards: [dashboard(id * 10)], ...extra };
}

/** "Shop" is viewed; "Sales" in it is built, and so is "North" under that. */
function projects(role: 'admin' | 'builder' | 'viewer'): WorkspaceFolder[] {
  const builds = role !== 'viewer';
  const north = folder(3, 'North', builds);
  const sales = folder(2, 'Sales', builds, { folders: [north] });
  return [folder(1, 'Shop', role === 'admin', { folders: [sales] }), folder(4, 'Stock', role === 'admin')];
}

function renderFolder(me: Me, role: 'admin' | 'builder' | 'viewer', id: number): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(WORKSPACE_TREE_KEY, { projects: projects(role), databases: [] } satisfies WorkspaceTree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/folders/${String(id)}`]}>
        <Routes>
          <Route path="/folders/:id" element={<FolderMapPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const menuOf = (name: string) => `aria-label="${t('browse.actions_of').replace('{name}', name)}"`;

describe('a folder page', () => {
  test('an admin makes folders and dashboards, and reads no build tag', () => {
    const html = renderFolder(admin, 'admin', 2);
    for (const part of [t('browse.new_folder'), t('browse.new_dashboard'), menuOf('Sales'), menuOf('Board 20'), menuOf('North')]) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain(t('build.here'));
  });

  test('someone who builds there makes dashboards and folders, and is told they build here', () => {
    const html = renderFolder(person, 'builder', 2);
    for (const part of [t('build.here'), t('browse.new_dashboard'), t('browse.new_folder'), menuOf('Board 20'), menuOf('Board 30'), menuOf('North')]) {
      expect(html).toContain(part);
    }
    // The granted folder itself is not theirs to rename, move or delete.
    expect(html).not.toContain(menuOf('Sales'));
  });

  test('a folder under the granted one is theirs to manage on its own page', () => {
    expect(renderFolder(person, 'builder', 3)).toContain(menuOf('North'));
  });

  test('a folder they only view says so, and offers nothing on its own dashboards', () => {
    const html = renderFolder(person, 'builder', 1);
    expect(html).toContain(t('build.view_only'));
    expect(html).not.toContain(menuOf('Board 10'));
    expect(html).not.toContain(t('build.here'));
  });

  test('a viewer sees what they saw before: no tag, no sentence, no button, no menu', () => {
    const html = renderFolder(person, 'viewer', 2);
    for (const part of [t('build.here'), t('build.view_only'), t('browse.new_dashboard'), menuOf('Board 20'), menuOf('North')]) {
      expect(html).not.toContain(part);
    }
  });
});

describe('the folders of someone who builds', () => {
  // "Shop" (1) holds "Sales" (2), which holds "North" (3); the build grant is on "Sales". "Stock" (4) is apart.
  const tree = projects('builder');
  const path = (id: number) => findFolder(tree, id) ?? [tree[0] as WorkspaceFolder];

  test('theirs to manage are those under a folder they build in, never the granted one or a project', () => {
    expect([1, 2, 3, 4].map((id) => managesFolder(path(id), false))).toEqual([false, false, true, false]);
    expect([1, 3].map((id) => managesFolder(path(id), true))).toEqual([true, true]);
  });

  test('a change the address asks for opens only where it is theirs', () => {
    const opens = (editing: Editing) => mayOpen(editing, false, tree);
    expect(opens({ kind: 'new-folder', parentId: 2 })).toBe(true);
    expect(opens({ kind: 'new-folder', parentId: 1 })).toBe(false);
    expect(opens({ kind: 'new-folder', parentId: null })).toBe(false);
    for (const kind of ['rename-folder', 'confirm-folder', 'move-folder'] as const) {
      expect(opens({ kind, folderId: 3 })).toBe(true);
      expect(opens({ kind, folderId: 2 })).toBe(false);
    }
    expect(opens({ kind: 'new-dashboard', folderId: 2 })).toBe(true);
    expect(mayOpen({ kind: 'new-folder', parentId: null }, true, tree)).toBe(true);
  });

  test('moving takes another folder they build in, outside the one moved', () => {
    expect(hasFolderDestination(tree, 3)).toBe(false);
    const twice = [folder(1, 'Shop', false, { folders: [folder(2, 'Sales', true, { folders: [folder(3, 'North', true), folder(5, 'South', true)] })] })];
    expect(hasFolderDestination(twice, 3)).toBe(true);
    // Its own folders are no way out of it.
    const nested = [folder(2, 'Sales', true, { folders: [folder(3, 'North', true, { folders: [folder(6, 'City', true)] })] })];
    expect(hasFolderDestination(nested, 3)).toBe(false);
  });

  test('the menu adds in the folder and manages only what is theirs', () => {
    const run = { newDashboard: () => undefined, newFolder: () => undefined, rename: () => undefined, move: () => undefined, up: () => undefined, down: () => undefined, remove: () => undefined };
    const labels = (adding: boolean, managed: boolean, nowhere?: string) =>
      folderMenuGroups({ adding, managed, place: { first: true, last: false }, nowhere }, run).map((group) => group.map((item) => item.label));
    expect(labels(true, false)).toEqual([[t('browse.new_dashboard_here'), t('browse.new_folder_here')]]);
    expect(labels(false, true)).toEqual([[t('browse.rename'), t('browse.move_to')], [t('browse.move_up'), t('browse.move_down')], [t('browse.delete_folder')]]);
    expect(folderMenuGroups({ adding: false, managed: true, place: { first: true, last: true }, nowhere: 'none' }, run)[0]?.[1]?.lockedBy).toBe('none');
  });
});

describe('the sidebar', () => {
  function marks(role: 'admin' | 'builder' | 'viewer'): string[] {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ProjectsTree projects={projects(role)} place={{ dashboardId: null, folderId: 3, projectId: null }} canCreate={role === 'admin'} />
      </MemoryRouter>,
    );
    // The folder rows that carry the mark, by their names.
    return html.split('<a ').filter((row) => row.includes(t('build.starts'))).map((row) => /title="([^"]+)"/.exec(row)?.[1] ?? '');
  }

  test('marks the folder where building starts, not what is under it', () => {
    expect(marks('builder')).toEqual(['Sales']);
  });

  test('marks nothing for an admin or a viewer', () => {
    expect(marks('admin')).toEqual([]);
    expect(marks('viewer')).toEqual([]);
  });
});

describe('the menu of a dashboard', () => {
  const run = { arrange: () => undefined, rename: () => undefined, move: () => undefined, remove: () => undefined };
  const unlocked: DashboardLocks = { lock: null, delete_lock: null, filters_locked: false };
  const filtersLocked = { ...unlocked, filters_locked: true };
  const held = (locks: DashboardLocks) =>
    dashboardGroups(locks, run)
      .flat()
      .map((item) => item.lockedBy);

  test('nothing is held when the server names no lock', () => {
    expect(held(unlocked)).toEqual([undefined, undefined, undefined, undefined]);
  });

  test('SQL on a database the builder cannot use blocks only moving, even with a destination', () => {
    const items = dashboardGroups(filtersLocked, run).flat();
    const move = items.find((item) => item.label === t('browse.move_to'));
    expect(move?.lockedBy).toBeDefined();
    expect(move?.lockedBy).toBe(t('lock.move.sql'));
    expect(items.filter((item) => item.lockedBy === undefined).map((item) => item.label)).toEqual([
      t('arrange.menu'), t('browse.rename'), t('action.move_to_trash'),
    ]);
  });

  test('a public link holds arranging, renaming, moving and deleting', () => {
    const own = t('lock.move.public_link');
    expect(held({ ...unlocked, lock: 'public_link', delete_lock: 'public_link' })).toEqual([own, own, own, t('lock.delete.public_link')]);
  });

  test('an alert or a report holds moving and deleting, each saying which', () => {
    expect(held({ ...filtersLocked, delete_lock: 'alerts' })).toEqual([undefined, undefined, t('lock.move.alerts'), t('lock.delete.alerts')]);
    expect(held({ ...filtersLocked, delete_lock: 'schedules' })).toEqual([undefined, undefined, t('lock.move.schedules'), t('lock.delete.schedules')]);
  });

  test('with nowhere else to build, moving says so', () => {
    const items = dashboardGroups(unlocked, { ...run, nowhere: t('build.no_other_folder') }).flat();
    expect(items.find((item) => item.label === t('browse.move_to'))?.lockedBy).toBe(t('build.no_other_folder'));
  });

  test('the tile shows the dashboard lock before a missing destination', () => {
    const tile = { rename: run.rename, move: run.move, remove: run.remove, nowhere: t('build.no_other_folder') };
    const reasons = (locks: DashboardLocks) => dashboardGroups(locks, tile).flat().map((item) => item.lockedBy);
    expect(reasons(filtersLocked)).toEqual([undefined, t('lock.move.sql'), undefined]);
    expect(reasons({ ...filtersLocked, lock: 'public_link', delete_lock: 'public_link' })).toEqual([
      t('lock.move.public_link'), t('lock.move.public_link'), t('lock.delete.public_link'),
    ]);
  });
});

describe('the move picker', () => {
  test('a builder picks any folder they build in, in any project, and sees the way to it', () => {
    const both = [folder(1, 'Shop', false, { folders: [folder(2, 'Sales', true)] }), folder(4, 'Stock', true), folder(5, 'Other', false)];
    const choices = folderChoices(both, { current: 2, choosable: (target) => target.can_build === true });
    expect(choices.map((choice) => [choice.name, choice.closed])).toEqual([
      ['Shop', true],
      ['Sales', false],
      ['Stock', false],
    ]);
  });
});
