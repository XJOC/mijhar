import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import type { ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { VALUE_SUGGESTION_LIMIT } from './previewSql';
import type { ValueSuggestions } from './useValueSuggestions';
import { ValuePick } from './ValuePick';

// Typing needs a browser: the search field hands its change over.
let type: (words: string) => void = () => undefined;
vi.mock('./Options', async (original) => ({
  ...await original<typeof import('./Options')>(),
  SearchField: ({ label, onChange }: { label: string; onChange: (words: string) => void }) => {
    type = onChange;
    return label;
  },
}));

const status: ColumnRef = { table: 'orders', name: 'status' };
const typed = vi.fn();

function pick(over: Partial<ValueSuggestions> = {}, { auto = true, chosen = [] as string[], column = status } = {}): string {
  const suggestions: ValueSuggestions = { cached: () => undefined, status: null, load: () => undefined, ...over };
  return renderToStaticMarkup(<ValuePick projectId={1} column={column} suggestions={suggestions} auto={auto} chosen={chosen} onChange={() => undefined} onTyped={typed} />);
}

const boxes = (html: string) => html.match(/type="checkbox"/g)?.length ?? 0;

test('a short list is read at a glance, each value ticked or not, with a way to one it does not have', () => {
  const html = pick({ cached: () => ['paid', 'sent'] }, { chosen: ['paid'] });
  expect(boxes(html)).toBe(2);
  expect(html.match(/checked=""/g)).toHaveLength(1);
  expect(html).not.toContain(t('desk.value_search'));
  expect(html).toContain(t('desk.value_other'));
});

test('a long list is searched, and says when it is not all of them', () => {
  const values = Array.from({ length: VALUE_SUGGESTION_LIMIT }, (_, index) => `v${String(index)}`);
  const html = pick({ cached: () => values });
  expect(html).toContain(t('desk.value_search'));
  expect(html).toContain(t('desk.values_cut').replace('{count}', String(VALUE_SUGGESTION_LIMIT)));
  expect(pick({ cached: () => values.slice(0, 20) })).not.toContain(t('desk.values_cut').slice(0, 10));
});

test('words that find nothing in the list are a value to take along, and words that find something are a search', () => {
  pick({ cached: () => Array.from({ length: 12 }, (_, index) => `branch ${String(index)}`) });
  type(' Riyadh ');
  expect(typed).toHaveBeenLastCalledWith('Riyadh');
  type('BRANCH 1');
  expect(typed).toHaveBeenLastCalledWith('');
  type('   ');
  expect(typed).toHaveBeenLastCalledWith('');
});

test('a value chosen before stays in the list when the column no longer holds it', () => {
  const html = pick({ cached: () => ['paid'] }, { chosen: ['refunded'] });
  expect(html).toContain('refunded');
  expect(boxes(html)).toBe(2);
});

test('a small table is read as the editor opens, and a large one only when asked', () => {
  expect(pick()).not.toContain(t('builder.values_existing'));
  const large = pick({}, { auto: false });
  expect(large).toContain(t('builder.values_existing'));
  expect(large).toContain(t('builder.values_label'));
});

test('a failed read keeps typing open beside the way to try again, and an empty column says so', () => {
  const failed = pick({ status: { key: '1|orders|status', state: 'failed' } });
  expect(failed).toContain(t('builder.values_failed'));
  expect(failed).toContain(t('builder.values_existing'));
  expect(failed).toContain(t('builder.values_label'));
  expect(pick({ cached: () => [] })).toContain(t('builder.values_none'));
});

test('a computed column has no table to read, so its values are typed', () => {
  const html = pick({}, { column: { computed: 'size' } });
  expect(html).toContain(t('builder.values_label'));
  expect(html).not.toContain(t('builder.values_existing'));
});
