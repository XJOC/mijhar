import { expect, test } from 'vitest';

import type { SearchIndex } from './search';

// The type check is the test here: it holds the shape the server's own tests expect.
test('a database is read with its tables, or is left without them and says so', () => {
  const index = {
    folders: [{ id: 1, parent_id: null, name: 'alpha' }],
    dashboards: [{ id: 9, folder_id: 1, title: 'Revenue' }],
    cards: [{ id: 31, dashboard_id: 9, title: 'By day', chart_type: 'line' }],
    databases: [
      {
        id: 2,
        name: 'sales',
        tables: [
          { name: 'orders', approx_rows: 1920 },
          { name: 'a_view', approx_rows: null },
        ],
        tables_unavailable: false,
      },
      { id: 3, name: 'people', tables: null, tables_unavailable: true },
    ],
    truncated: false,
  } satisfies SearchIndex;
  expect(index.databases.map((database) => database.tables === null)).toEqual([false, true]);
});
