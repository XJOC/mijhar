import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { filterValuesOptions } from './useFilterValues';

afterEach(() => {
  vi.unstubAllGlobals();
});

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/**
 * The panel is loaded when a viewer first opens the filter, so a fast reply
 * can land before any code that reads `isError` has run. The chip reads only
 * `data`; React Query tells a reader only about the properties it has read,
 * so the failure would never reach the panel unless the options ask for it.
 */
async function updatesSeenByADataReader(status: number, body: unknown): Promise<number> {
  vi.stubGlobal('fetch', () => Promise.resolve(reply(status, body)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver(client, filterValuesOptions({ kind: 'dashboards', id: 7 }, 'city', true));
  const result = observer.trackResult(observer.getCurrentResult());
  expect(result.data).toBeUndefined();
  let updates = 0;
  const unsubscribe = observer.subscribe(() => {
    updates += 1;
  });
  await vi.waitFor(() => {
    expect(observer.getCurrentResult().fetchStatus).toBe('idle');
  });
  unsubscribe();
  return updates;
}

describe('filterValuesOptions', () => {
  it('reaches a reader of the data when the list fails', async () => {
    expect(await updatesSeenByADataReader(422, { code: 'template_undefined_variable' })).toBeGreaterThan(0);
  });

  it('reaches a reader of the data when the list arrives', async () => {
    expect(await updatesSeenByADataReader(200, { columns: ['v'], rows: [['a']], truncated: false })).toBeGreaterThan(0);
  });
});
