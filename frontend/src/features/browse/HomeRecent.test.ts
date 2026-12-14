import { describe, expect, it } from 'vitest';

import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { recentCards } from './HomeRecent';

const BASE = { card_count: 1, updated_at: '2026-12-09 10:00:00', outline: [] };
const tree: WorkspaceTree = {
  projects: [
    {
      id: 1,
      name: 'Shop',
      path_only: false,
      dashboards: [],
      folders: [{ id: 10, name: 'Sales', path_only: false, folders: [], dashboards: [{ id: 100, title: 'Monthly', favorite: false, ...BASE }, { id: 101, title: 'Starred', favorite: true, ...BASE }] }],
    },
  ],
  databases: [{ id: 1, name: 'Orders db', kind: 'mysql', is_active: true }],
};
const at = '2026-12-09 10:00:00';
const views: RecentView[] = [
  { kind: 'dashboard', id: 101, title: 'Starred', folder_id: 10, viewed_at: at },
  { kind: 'table', project_id: 1, table: 'orders', viewed_at: at },
  { kind: 'dashboard', id: 100, title: 'Monthly', folder_id: 1, viewed_at: at },
  { kind: 'dashboard', id: 999, title: 'Gone', folder_id: 10, viewed_at: at },
  { kind: 'table', project_id: 7, table: 'x', viewed_at: at },
];

describe('recentCards', () => {
  it('keeps starred dashboards, since favorites no longer show on the home page, and drops what the tree no longer holds', () => {
    expect(recentCards(views, tree).map((card) => card.key)).toEqual(['d101', 't1:orders', 'd100']);
  });

  it('puts the place of a table on the card: its database', () => {
    const [table] = recentCards([{ kind: 'table', project_id: 1, table: 'a b', viewed_at: at }], tree);
    expect(table).toMatchObject({ kind: 'table', table: 'a b', projectId: 1, place: 'Orders db' });
  });

  it('puts the folder without the project as the place of a dashboard when there is one project', () => {
    const [card] = recentCards([views[2] as RecentView], tree);
    expect(card?.place).toBe('Sales');
    expect(card).toMatchObject({ folderId: 10 });
  });
});
