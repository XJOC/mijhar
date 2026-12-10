import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, test } from 'vitest';

import type { Me, WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { ProjectsTree } from '../workspace/ProjectsTree';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { dashboardGroups } from './dashboardMenu';
import { FolderMapPage } from './FolderMapPage';
import { folderChoices } from './moveModel';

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

  test('someone who builds there makes dashboards, not folders, and is told they build here', () => {
    const html = renderFolder(person, 'builder', 2);
    for (const part of [t('build.here'), t('browse.new_dashboard'), menuOf('Board 20'), menuOf('Board 30'), menuOf('North')]) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain(t('browse.new_folder'));
    // The folder's own menu renames and moves it, which is the admin's.
    expect(html).not.toContain(menuOf('Sales'));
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

describe('the sidebar', () => {
  function marks(role: 'admin' | 'builder' | 'viewer'): string[] {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ProjectsTree projects={projects(role)} place={{ dashboardId: null, folderId: 3, projectId: null, table: null }} canCreate={role === 'admin'} />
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
  const held = (lock: 'public_link' | null, deleteLock: 'public_link' | 'alerts' | 'schedules' | null) =>
    dashboardGroups({ lock, delete_lock: deleteLock }, run)
      .flat()
      .map((item) => item.lockedBy);

  test('nothing is held when the server names no lock', () => {
    expect(held(null, null)).toEqual([undefined, undefined, undefined, undefined]);
  });

  test('a public link holds arranging, renaming, moving and deleting', () => {
    const own = t('lock.move.public_link');
    expect(held('public_link', 'public_link')).toEqual([own, own, own, t('lock.delete.public_link')]);
  });

  test('an alert or a report holds moving and deleting, each saying which', () => {
    expect(held(null, 'alerts')).toEqual([undefined, undefined, t('lock.move.alerts'), t('lock.delete.alerts')]);
    expect(held(null, 'schedules')).toEqual([undefined, undefined, t('lock.move.schedules'), t('lock.delete.schedules')]);
  });

  test('with nowhere else to build, moving says so', () => {
    const items = dashboardGroups({ lock: null, delete_lock: null }, { ...run, nowhere: t('build.no_other_folder') }).flat();
    expect(items.find((item) => item.label === t('browse.move_to'))?.lockedBy).toBe(t('build.no_other_folder'));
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
