import { afterEach, describe, expect, test, vi } from 'vitest';

import { ApiError } from '../../api/client';
import type { Question, WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import { folderOf } from '../workspace/treeModel';
import { canCopyQuestion, copyDashboard, copyFolders, copyName, copyQuestion } from './copy';
import { copyFailure } from './CopyDialog';
import { dashboardGroups } from './dashboardMenu';

afterEach(() => vi.unstubAllGlobals());

const folder = (id: number, builds: boolean, extra: Partial<WorkspaceFolder> = {}): WorkspaceFolder => ({
  id, name: `F${String(id)}`, path_only: false, can_build: builds, folders: [], dashboards: [], ...extra,
});

const projects = [folder(1, false, { folders: [folder(2, true), folder(3, false), folder(4, true)] })];

const question: Question = {
  id: 7, folder_id: 2, title: 'Orders', chart_type: 'table', project_id: 5,
  sql_query: 'SELECT 1', rows_sql: null, builder: null,
  visual_config: { x: null, y: [], money: [] }, filters: [],
  can_build: true, lock: 'alerts', dashboards: [], hidden_dashboards: 0, trashed_dashboards: 0,
};

const ids = (list: ReturnType<typeof copyFolders>) => list.folders.map((path) => folderOf(path).id);

function answers(...bodies: unknown[]) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  for (const body of bodies) fetch.mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

describe('where a copy may go', () => {
  test('only where they build, starting at the original’s folder', () => {
    const offered = copyFolders(projects, false, 4);
    expect(ids(offered)).toEqual([2, 4]);
    expect(offered.preset).toBe(4);
  });

  test('the first folder when the original’s is not theirs, and none when they build nowhere', () => {
    expect(copyFolders(projects, false, 3).preset).toBe(2);
    expect(copyFolders([folder(1, false)], false, 1)).toEqual({ folders: [], preset: null });
  });

  test('an admin chooses among all of them', () => {
    expect(ids(copyFolders(projects, true, 3))).toEqual([1, 2, 3, 4]);
  });
});

describe('the requests', () => {
  test('a dashboard is copied by the server', async () => {
    const fetch = answers({ id: 9 });
    await copyDashboard(3, 4, 'Copy');
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/admin/dashboards/3/copy');
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: '{"folder_id":4,"title":"Copy"}' });
  });

  test('a question is read, then saved under the new name and folder', async () => {
    const fetch = answers(question, { ...question, id: 8 });
    await copyQuestion(7, 4, 'Copy');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/v1/questions/7', '/api/v1/admin/questions']);
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1].body))).toEqual({
      folder_id: 4, title: 'Copy', chart_type: 'table', project_id: 5, sql_query: 'SELECT 1', builder: null, rows_sql: null,
      visual_config: question.visual_config, filters: [],
    });
  });

  test('a question whose SQL was not sent cannot be copied', () => {
    expect(canCopyQuestion(question)).toBe(true);
    expect(canCopyQuestion({ ...question, sql_query: undefined })).toBe(false);
    const list = { name: 'city', label: 'City', kind: 'text' as const, multiple: false, allowed_values: [], values_query: { project_id: 5 } };
    expect(canCopyQuestion({ ...question, filters: [list] })).toBe(false);
  });

  test('the name starts as a copy of the original', () => {
    expect(copyName('Sales')).toBe(t('copy.name').replace('{name}', 'Sales'));
  });
});

describe('a copy that was refused', () => {
  const said = (error: unknown) => copyFailure({ error, conflict: 'changed' });

  test('says what is missing and offers no retry', () => {
    expect(said(new ApiError(403, 'copy_not_allowed'))).toEqual({ text: t('errors.copy_not_allowed'), retry: false });
  });

  test('offers a retry when the original changed meanwhile', () => {
    expect(said(new ApiError(409, 'conflict'))).toEqual({ text: 'changed', retry: true });
    expect(said(null)).toBeNull();
  });
});

test('copying is in a dashboard’s menu, whatever holds the dashboard', () => {
  const run = { rename: () => undefined, move: () => undefined, remove: () => undefined };
  const locks = { lock: 'public_link' as const, delete_lock: 'public_link' as const, filters_locked: true };
  const item = dashboardGroups(locks, { ...run, copy: () => undefined }).flat().find((one) => one.label === t('browse.copy_dashboard'));
  expect(item).toBeDefined();
  expect(item?.lockedBy).toBeUndefined();
});
