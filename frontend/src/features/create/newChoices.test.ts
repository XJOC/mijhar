import { describe, expect, it } from 'vitest';

import type { WorkspaceDashboard, WorkspaceFolder } from '../../api/types';
import { folderOf } from '../workspace/treeModel';
import { newCardAddress, newChoices, newQuestionAddress, type NewChoices } from './newChoices';
import { newItemAddress, newItems } from './newItems';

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
    expect(newChoices(TREE(false), false, NOWHERE, true)).toBeNull();
    expect(newChoices(TREE(false), false, { dashboardId: 11, folderId: null }, true)).toBeNull();
  });

  it('offers a builder their folders, and a new folder under one of them', () => {
    const choices = newChoices(TREE(true), false, { dashboardId: null, folderId: 4 }, true);
    expect(names(choices)).toEqual(['المبيعات', 'الرياض']);
    expect(choices?.folder?.parents.map((path) => folderOf(path).name)).toEqual(['المبيعات', 'الرياض']);
    expect(choices?.folder?.preset && folderOf(choices.folder.preset).name).toBe('الرياض');
    // Never a project: the folders above theirs are not among them.
    expect(newChoices(TREE(true), false, { dashboardId: 21, folderId: null }, true)?.folder?.preset?.at(-1)?.name).toBe('المبيعات');
    expect(choices?.card).toEqual({ state: 'closed' });
  });

  it('starts a dashboard in the open folder, else the first they build in', () => {
    const start = (place: Parameters<typeof newChoices>[2]) => {
      const path = newChoices(TREE(true), false, place, true)?.dashboardFolder;
      return path === undefined ? undefined : folderOf(path).name;
    };
    expect(start({ dashboardId: null, folderId: 4 })).toBe('الرياض');
    expect(start({ dashboardId: 11, folderId: null })).toBe('المبيعات');
    // A folder they only view is not offered.
    expect(start({ dashboardId: 21, folderId: null })).toBe('المبيعات');
    expect(start(NOWHERE)).toBe('المبيعات');
  });

  it('adds a card only to a dashboard in a folder they build in', () => {
    expect(newChoices(TREE(true), false, { dashboardId: 11, folderId: null }, true)?.card).toEqual({ state: 'ready', dashboardId: 11, title: 'مبيعات الشهر' });
    expect(newChoices(TREE(true), false, { dashboardId: 21, folderId: null }, true)?.card).toEqual({ state: 'forbidden' });
  });

  it('offers an admin everything, a new folder going into the open one', () => {
    const choices = newChoices(TREE(false), true, { dashboardId: 21, folderId: null }, true);
    expect(choices?.card).toMatchObject({ state: 'ready', dashboardId: 21 });
    expect(choices?.folder?.parents).toHaveLength(4);
    expect(choices?.folder?.preset && folderOf(choices.folder.preset).name).toBe('التسويق');
  });

  it('has no folder to pick before the first project, for an admin', () => {
    const choices = newChoices([], true, NOWHERE, true);
    expect(choices?.dashboardFolder).toBeUndefined();
    expect(choices?.folder).toEqual({ parents: [], preset: undefined });
  });
});

describe('who is offered "جديد › سؤال" and "جديد › استعلام SQL"', () => {
  const keys = (choices: NewChoices | null) => choices && newItems(choices, true).flat().map((item) => item.key);

  it('is a person who builds somewhere and uses a database, with the open folder suggested', () => {
    const choices = newChoices(TREE(true), false, { dashboardId: null, folderId: 4 }, true);
    expect(keys(choices)).toEqual(['question', 'sql', 'dashboard', 'folder', 'draft']);
    const suggested = choices?.question?.folder;
    expect(suggested && folderOf(suggested).name).toBe('الرياض');
  });

  it('is nobody without a database, and nobody who builds nowhere', () => {
    expect(keys(newChoices(TREE(true), false, NOWHERE, false))).toEqual(['dashboard', 'folder']);
    expect(newChoices(TREE(false), false, NOWHERE, true)).toBeNull();
  });

  it('is shut for an admin with nowhere to save yet', () => {
    const items = newItems(newChoices([], true, NOWHERE, true) as NewChoices, true).flat();
    const off = items.filter((item) => item.shut !== undefined).map((item) => item.key);
    expect(off).toEqual(['question', 'sql', 'dashboard', 'draft']);
  });

  it('starts with a card on the board on screen, and off a board there is none to offer', () => {
    const first = (dashboardId: number | null) => newItems(newChoices(TREE(true), false, { dashboardId, folderId: null }, true) as NewChoices, true)[0]?.[0];
    expect(first(11)).toMatchObject({ key: 'card', shut: undefined });
    // Where they do not build, it stays and says so.
    expect(first(21)?.key).toBe('card');
    expect(first(21)?.shut).toBeTruthy();
    expect(first(null)?.key).toBe('question');
  });
});

describe('the new question’s address', () => {
  it('opens the builder by default, or SQL with an optional database', () => {
    expect(newQuestionAddress(4)).toBe('/questions/new?folder=4');
    expect(newQuestionAddress(4, { sql: true })).toBe('/questions/new?folder=4&sql=1');
    expect(newQuestionAddress(4, { sql: true, databaseId: 7 })).toBe('/questions/new?folder=4&sql=1&database=7');
  });

  it('keeps the active database for both editors and scopes the open table to the builder', () => {
    const choices = newChoices(TREE(true), false, { dashboardId: null, folderId: 4 }, true) as NewChoices;
    const here = { pathname: '/data/7/order%20items', search: '' };
    const source = { databaseId: 7, table: 'order items' };
    expect(newItemAddress({ key: 'question' }, choices, here, source)).toBe('/questions/new?folder=4&database=7&table=order+items');
    expect(newItemAddress({ key: 'sql' }, choices, here, source)).toBe('/questions/new?folder=4&sql=1&database=7');
    expect(newQuestionAddress(4, { table: 'order items' })).toBe('/questions/new?folder=4');
  });

  it('routes "جديد › سؤال" and "جديد › استعلام SQL" with the suggested folder and no database override', () => {
    const choices = newChoices(TREE(true), false, { dashboardId: null, folderId: 4 }, true) as NewChoices;
    const items = newItems(choices, true).flat();
    const addressOf = (key: string) => {
      const item = items.find((entry) => entry.key === key);
      return item === undefined ? null : newItemAddress(item, choices, { pathname: '/data/7', search: '' });
    };
    expect(addressOf('draft')).toBeNull();
    expect(addressOf('question')).toBe('/questions/new?folder=4');
    expect(addressOf('sql')).toBe('/questions/new?folder=4&sql=1');
  });
});

describe('the new card’s address', () => {
  it('keeps the tab that is open on that dashboard', () => {
    expect(newCardAddress(9, { pathname: '/dashboards/9', search: '?tab=3&city=x' })).toBe('/dashboards/9/cards/new?tab=3');
    expect(newCardAddress(9, { pathname: '/dashboards/9', search: '' })).toBe('/dashboards/9/cards/new');
    expect(newCardAddress(9, { pathname: '/folders/9', search: '?tab=3' })).toBe('/dashboards/9/cards/new');
  });
});

it('keeps visual questions while omitting SQL and SQL drafts for a builder-only role', () => {
  const choices = newChoices(TREE(true), false, NOWHERE, true);
  if (!choices) throw new Error('Expected a buildable folder');
  const keys = newItems(choices, false, false).flat().map((item) => item.key);
  expect(keys).toContain('question');
  expect(keys).not.toContain('sql');
  expect(keys).not.toContain('draft');
});
