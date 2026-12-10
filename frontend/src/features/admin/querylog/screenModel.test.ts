import { expect, test } from 'vitest';

import type { LogFacets } from '../../../api/queryLog';
import { readView } from './logView';
import { narrowedTo, runCounts, shownSelection } from './screenModel';
import { GROUP, RUN } from './testGroup';

const facets: LogFacets = { status: { ok: 10, truncated: 2, error: 3, timeout: 1, blocked: 4 }, source: { dashboard: 20, explorer: 0, editor: 0, export: 0, drill: 0, public: 0, schedule: 0, alert: 0, question: 0 }, user: [], project: [] };
const view = (query: string) => readView(new URLSearchParams(query));

test('the counts follow the status filter, which the facets themselves leave out', () => {
  expect(runCounts(facets, [])).toEqual({ runs: 20, failed: 8 });
  expect(runCounts(facets, ['ok', 'error'])).toEqual({ runs: 13, failed: 3 });
});

test('a wide screen shows the first row until one is picked, and a sheet waits to be asked', () => {
  const groups = [GROUP, { ...GROUP, key: 'w2' }];
  expect(shownSelection(view(''), false, groups, [])).toEqual({ kind: 'group', group: GROUP });
  expect(shownSelection(view('sel=w2'), false, groups, [])).toMatchObject({ group: { key: 'w2' } });
  expect(shownSelection(view('sel=w9'), false, groups, [])).toEqual({ kind: 'group', group: GROUP });
  expect(shownSelection(view(''), true, groups, [])).toBeNull();
  expect(shownSelection(view('sel=w9'), true, groups, [])).toBeNull();
});

test('a run in the address is shown on either tab, and the run list shows its first run', () => {
  expect(shownSelection(view('sel=r5&from=w31'), true, [], [])).toEqual({ kind: 'run', id: 5, from: 'w31' });
  expect(shownSelection(view('view=runs'), false, [], [RUN])).toEqual({ kind: 'run', id: 7, from: null });
  expect(shownSelection(view('view=runs'), true, [], [RUN])).toBeNull();
});

test('the narrowed group is named from the cards or from a run of it', () => {
  expect(narrowedTo('w31', [GROUP], [])).toBe(GROUP);
  expect(narrowedTo('w31', [], [RUN])).toBe(RUN);
  expect(narrowedTo('w1', [GROUP], [RUN])).toBeNull();
});
