import { expect, test, vi } from 'vitest';

import { ApiError } from '../../../api/client';
import { previewMatches, selection, type Manual, type Review, type Source } from './layouts';
import { choices, matchError, replaceReview, validMatches } from './manual';

const source: Source = { tab_id: 8, kind: 'question', name: 'Count', row: 0, col: 0, size_x: 6, size_y: 4 };
const manual: Manual = {
  fingerprint: 'original',
  sources: [source, { ...source, col: 6 }],
  targets: [
    { id: 11, tab_id: 8, kind: 'question', name: 'Count' },
    { id: 12, tab_id: 8, kind: 'question', name: 'Count' },
    { id: 13, tab_id: 9, kind: 'question', name: 'Count' },
    { id: 14, tab_id: 8, kind: 'heading', name: 'Count' },
  ],
  matches: [11, null],
};

function ready(id: number): Review {
  return {
    id, title: 'Report', status: 'ready', plan: { id, tabs: [], fingerprint: 'new' }, labels: [], tab_names: [],
    coverage: { matched: 2, source_only: [], local_only: [] },
  };
}

test('each card lists its own selection and only free targets with the same tab and kind', () => {
  const used = new Set([11]);
  expect(choices(manual.targets, source, 11, used).map((card) => card.id)).toEqual([11, 12]);
  expect(choices(manual.targets, source, null, used).map((card) => card.id)).toEqual([12]);
  expect(choices(manual.targets, { ...source, tab_id: null }, null, used)).toEqual([]);
});

test('partial matches are valid but missing, duplicate and incompatible selections are rejected', () => {
  expect(validMatches(manual, [null, 11])).toBe(true);
  expect(validMatches(manual, [12, 11])).toBe(true);
  for (const invalid of [[11], [null, null], [11, 11], [11, 13], [14, null], [1, null]]) {
    expect(validMatches(manual, invalid)).toBe(false);
  }
});

test('manual preview sends only the original placement descriptors and ordered local IDs', async () => {
  const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(ready(7))));
  try {
    expect(await previewMatches(7, manual, [null, 12])).toEqual(ready(7));
    const [path, init] = send.mock.calls[0] ?? [];
    expect(path).toBe('/api/v1/admin/metabase-layouts/manual');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      id: 7, fingerprint: 'original', sources: manual.sources, matches: [null, 12],
    });
    expect(manual.matches).toEqual([11, null]);
  } finally {
    send.mockRestore();
  }
});

test('a collision leaves other selections untouched and can be corrected without resetting the review', () => {
  const excluded = new Set([3]);
  const items = [ready(1), { ...ready(2), manual }, ready(3)];
  const collision: Review = { ...ready(2), status: 'collision', plan: null };
  const blocked = replaceReview(items, collision, manual, [12, 11]);
  expect(blocked[1]?.manual?.matches).toEqual([12, 11]);
  expect(selection(blocked, excluded)).toEqual([ready(1).plan]);
  const fixed = replaceReview(blocked, ready(2), manual, [null, 12]);
  expect(selection(fixed, excluded)).toEqual([ready(1).plan, ready(2).plan]);
  expect(items[1]?.manual).toBe(manual);
  expect(fixed[0]).toBe(items[0]);
});

test('a changed dashboard and an invalid pairing have distinct recovery instructions', () => {
  expect(matchError(new ApiError(409, null))).toBe('layouts.conflict');
  expect(matchError(new ApiError(422, null))).toBe('layouts.match_invalid');
  expect(matchError(new Error())).toBe('layouts.file_request');
});
