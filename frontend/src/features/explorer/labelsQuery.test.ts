import { expect, it } from 'vitest';

import { LABELS_STALE_TIME_MS, labelsQueryKey } from './labelsQuery';

it('keys the names by project, beside the schema', () => {
  expect(labelsQueryKey(4)).toEqual(['projects', 4, 'labels']);
});

it('keeps the names for five minutes', () => {
  expect(LABELS_STALE_TIME_MS).toBe(300_000);
});
