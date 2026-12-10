import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { markSearchStale, SEARCH_INDEX_KEY, type SearchIndex } from './search';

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
    questions: [],
    truncated: false,
  } satisfies SearchIndex;
  expect(index.databases.map((database) => database.tables === null)).toEqual([false, true]);
});

test('a change marks a kept index old, and drops a request still out', async () => {
  const client = new QueryClient();
  client.setQueryData(SEARCH_INDEX_KEY, 'before');
  await markSearchStale(client);
  expect(client.getQueryState(SEARCH_INDEX_KEY)?.isInvalidated).toBe(true);

  // Asked before the change and answered after it: the answer must not pass for a fresh one.
  let answer: (value: string) => void = () => undefined;
  client.removeQueries({ queryKey: SEARCH_INDEX_KEY });
  const asked = client.fetchQuery({ queryKey: SEARCH_INDEX_KEY, queryFn: () => new Promise<string>((resolve) => (answer = resolve)) });
  const dropped = expect(asked).rejects.toThrow();
  await markSearchStale(client);
  answer('late');
  await dropped;
  expect(client.getQueryData(SEARCH_INDEX_KEY)).toBeUndefined();
});
