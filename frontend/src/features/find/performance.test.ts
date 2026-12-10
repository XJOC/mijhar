// The matching runs in the browser on the whole index, so its time on the
// largest answer the server sends (20,000 cards) is recorded here.
import { describe, expect, it } from 'vitest';

import type { SearchIndex } from '../../api/search';
import { prepareIndex } from './indexModel';
import { findMatches } from './matches';
import { listRows } from './rows';

const NOUNS = ['الطلبات', 'المبيعات', 'المرتجعات', 'العملاء', 'الإيرادات', 'الشحنات', 'المخزون', 'القسائم', 'الحملات', 'الموردين'];
const KINDS = ['حسب المدينة', 'اليومية', 'الشهرية', 'حسب القناة', 'لكل فرع', 'حسب السبب'];
const name = (at: number) => `${NOUNS[at % NOUNS.length] ?? ''} ${KINDS[at % KINDS.length] ?? ''} ${String(at)}`;
const times = <T>(count: number, make: (at: number) => T) => Array.from({ length: count }, (_, at) => make(at));

/** 10 projects of 20 folders, 2,000 dashboards, 20,000 cards, and 4 databases of 500 tables. */
const LARGE: SearchIndex = {
  folders: times(200, (at) => ({ id: at + 1, parent_id: at < 10 ? null : (at % 10) + 1, name: `مجلد ${name(at)}` })),
  dashboards: times(2000, (at) => ({ id: at + 1, folder_id: (at % 200) + 1, title: name(at) })),
  cards: times(20_000, (at) => ({ id: at + 1, dashboard_id: (at % 2000) + 1, title: name(at + 7), chart_type: 'kpi' as const })),
  databases: times(4, (database) => ({
    id: database + 1,
    name: `قاعدة ${String(database)}`,
    tables: times(500, (at) => ({ name: `order_items_${String(at)}`, approx_rows: at })),
    tables_unavailable: false as const,
  })),
  questions: [],
  truncated: false,
};

function timed<T>(run: () => T): [T, number] {
  const start = performance.now();
  const value = run();
  return [value, performance.now() - start];
}

describe('on an index of 20,000 cards', () => {
  it('prepares it once and answers a keystroke without a wait', () => {
    const [prepared, prepare] = timed(() => prepareIndex(LARGE));
    const here = { dashboardId: 5, folderId: null, databaseId: null };
    const report = [`prepare ${prepare.toFixed(0)} ms`];
    // One letter matches nearly everything, which is the slowest case; then a word, two words, and nothing.
    for (const query of ['ا', 'مرتجعات', 'مبيعات اليومية', 'ضريبة']) {
      const [matches, match] = timed(() => findMatches(prepared, query, here));
      const [listing, draw] = timed(() => listRows(matches, 'all', new Set()));
      report.push(`${query}: ${String(matches.counts.all)} found, match ${match.toFixed(0)} ms, rows ${draw.toFixed(0)} ms`);
      expect(listing.rows.length).toBeLessThanOrEqual(100);
      // Generous on purpose: a slow machine must not fail it, a quadratic step would.
      expect(match + draw).toBeLessThan(1000);
    }
    console.info(report.join('\n'));
  });
});
