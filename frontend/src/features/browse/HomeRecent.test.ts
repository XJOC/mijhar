import { describe, expect, it } from 'vitest';

import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { recentRows } from './HomeRecent';

const BASE = { card_count: 1, updated_at: '2026-12-09 10:00:00', outline: [] };
const tree: WorkspaceTree = {
  projects: [
    {
      id: 1,
      name: 'Shop',
      slug: 'shop',
      can_browse_tables: true,
      folders: [{ id: 10, name: 'Sales', dashboards: [{ id: 100, title: 'Monthly', favorite: false, ...BASE }, { id: 101, title: 'Starred', favorite: true, ...BASE }] }],
    },
  ],
};
const at = '2026-12-09 10:00:00';
const views: RecentView[] = [
  { kind: 'dashboard', id: 101, title: 'Starred', project_id: 1, folder_id: 10, viewed_at: at },
  { kind: 'table', project_id: 1, table: 'orders', viewed_at: at },
  { kind: 'dashboard', id: 100, title: 'Monthly', project_id: 1, folder_id: 10, viewed_at: at },
  { kind: 'dashboard', id: 999, title: 'Gone', project_id: 1, folder_id: 10, viewed_at: at },
  { kind: 'table', project_id: 7, table: 'x', viewed_at: at },
];

describe('recentRows', () => {
  it('leaves out starred dashboards, and what the tree no longer holds', () => {
    expect(recentRows(views, tree).map((row) => row.name)).toEqual(['orders', 'Monthly']);
  });

  it('names tables in monospace, linking to the data page with the name encoded', () => {
    const [table] = recentRows([{ kind: 'table', project_id: 1, table: 'a b', viewed_at: at }], tree);
    expect(table?.mono).toBe(true);
    expect(table?.to).toBe('/data/1/a%20b');
  });

  it('keeps the order of the list, newest first as the server sends it', () => {
    expect(recentRows(views, tree).map((row) => row.key)).toEqual(['t1:orders', 'd100']);
  });
});
