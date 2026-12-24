import { afterEach, describe, expect, it, vi } from 'vitest';

import { queryClient } from '../../api/queryClient';
import { ME_QUERY_KEY } from '../auth/useMe';
import { downloadResult, filesOf, resultFileName, type ResultFormat } from './resultFile';

describe('filesOf', () => {
  it('puts the files beside the run, and beside the preview under it', () => {
    expect(filesOf('/questions/7/run', { filters: {} }).path).toBe('/questions/7/export');
    expect(filesOf('/projects/2/preview-sql', { sql: 'SELECT 1', filters: [], values: {} }).path).toBe('/projects/2/preview-sql/export');
  });

  it('offers a card the formats its dashboard has', () => {
    expect(filesOf('/widgets/3/run', { filters: {} })).toMatchObject({ path: '/widgets/3/export', formats: ['xlsx', 'csv'] });
    expect(filesOf('/questions/7/run', { filters: {} }).formats).toEqual(['xlsx', 'csv', 'json']);
  });
});

it('names a file by its title, and a question with no title yet by what it is', () => {
  expect(resultFileName('طلبات 2024/2025', 'xlsx')).toBe('طلبات 2024-2025.xlsx');
  expect(resultFileName('  ', 'json')).toBe('results.json');
});

describe('downloadResult', () => {
  const user = { id: 1, role: 'viewer', role_id: 2, access_revision: 'r1' };
  const saved: Blob[] = [];

  afterEach(() => {
    queryClient.clear();
    saved.length = 0;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function serve(body: string, headers: Record<string, string>) {
    queryClient.setQueryData(ME_QUERY_KEY, user);
    vi.stubGlobal('document', { createElement: () => ({ click: vi.fn(), remove: vi.fn() }), body: { append: vi.fn() } });
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved.push(blob as Blob);
      return 'blob:x';
    });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(body, { headers }))
      .mockResolvedValueOnce(Response.json(user));
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  }

  const take = (format: ResultFormat) =>
    downloadResult(filesOf('/questions/7/run', { filters: { city: ['جدة'] } }), format, `x.${format}`, new AbortController().signal);

  it('asks once for the format with the body of the run, and saves the file as it came', async () => {
    const fetcher = serve('id\r\n1\r\n', { 'X-Row-Count': '1' });
    expect(await take('csv')).toEqual({ truncated: false, rowCount: 1 });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/questions/7/export.csv');
    expect(init?.body).toBe('{"filters":{"city":["جدة"]}}');
    expect(await saved[0]?.text()).toBe('id\r\n1\r\n');
  });

  it('writes the JSON file as a list of records, and still says when it was cut', async () => {
    serve('{"columns":["id","city"],"rows":[[1,"جدة"]],"truncated":true}', { 'X-Row-Count': '1', 'X-Truncated': 'true' });
    expect(await take('json')).toEqual({ truncated: true, rowCount: 1 });
    expect(await saved[0]?.text()).toBe('[\n{"id":1,"city":"جدة"}\n]\n');
  });
});
