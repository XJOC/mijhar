import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import type { DashboardFilter, QueryResult } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { filterValuesKey, useFilterValues } from './useFilterValues';
import { ValueListFilter } from './ValueListFilter';
import { ValueListPanel } from './ValueListPanel';

const OWNER = { kind: 'dashboards', id: 7 } as const;

function filter(extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return {
    name: 'city',
    label: 'المدينة',
    kind: 'text',
    multiple: true,
    allowed_values: [],
    values_query: { project_id: 1, sql: 'SELECT id, name FROM cities' },
    ...extra,
  };
}

function rows(count: number): QueryResult['rows'] {
  return Array.from({ length: count }, (_, index) => [index + 1, `مدينة ${String(index + 1)}`]);
}

function result(count: number, truncated = false): QueryResult {
  return { columns: ['id', 'name'], rows: rows(count), truncated };
}

type Seed = { kind: 'data'; result: QueryResult } | { kind: 'error'; error: Error } | { kind: 'pending' };

interface PanelCase {
  extra: Partial<DashboardFilter>;
  applied: string[];
  admin: boolean;
}

function PanelUnderTest({ extra, applied, admin }: PanelCase) {
  const query = useFilterValues(OWNER, 'city', true);
  return (
    <ValueListPanel
      id="panel"
      filter={filter(extra)}
      applied={applied}
      query={query}
      setupFor={admin ? OWNER : null}
      onApply={() => undefined}
      onClose={() => undefined}
    />
  );
}

function renderPanel(seed: Seed, extra: Partial<DashboardFilter> = {}, applied: string[] = [], admin = true): string {
  // A failed entry is retried when a viewer first mounts; the test keeps it failed to draw the state.
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const key = filterValuesKey(OWNER, 'city');
  if (seed.kind === 'data') {
    client.setQueryData(key, seed.result);
  } else if (seed.kind === 'error') {
    // `defaultQueryOptions` adds the query hash, which `build` needs to find the entry the hook will read.
    client
      .getQueryCache()
      .build(client, client.defaultQueryOptions({ queryKey: key }))
      .setState({ status: 'error', error: seed.error, fetchStatus: 'idle' });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PanelUnderTest extra={extra} applied={applied} admin={admin} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const optionCount = (html: string) => (html.match(/role="option"/g) ?? []).length;

describe('the value panel states', () => {
  it('shows skeleton rows and a disabled search while the list loads', () => {
    const html = renderPanel({ kind: 'pending' });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('disabled=""');
    expect(optionCount(html)).toBe(0);
  });

  it('shows the cause and a retry when the list fails, and never a code', () => {
    const html = renderPanel({ kind: 'error', error: new ApiError(500, 'query_timeout') });
    const shown = text(html);
    expect(shown).toContain('تعذّر تحميل قائمة «المدينة»');
    expect(shown).toContain('إعادة المحاولة');
    expect(shown).not.toContain('query_timeout');
  });

  it('offers a retry for a refused query and for a project that is gone, with their sentences and no code', () => {
    const refused = text(renderPanel({ kind: 'error', error: new ApiError(422, 'template_undefined_variable') }));
    expect(refused).toContain('الاستعلام يستعمل متغيراً لا يقابله فلتر');
    expect(refused).toContain('إعادة المحاولة');
    expect(refused).not.toContain('template_undefined_variable');
    const gone = text(renderPanel({ kind: 'error', error: new ApiError(404, 'not_found') }));
    expect(gone).toContain('تعذّر تحميل قائمة «المدينة»');
    expect(gone).toContain('إعادة المحاولة');
    expect(gone).not.toContain('not_found');
  });

  it('gives an admin the way to the setup, and a viewer the advice to ask', () => {
    const empty: Seed = { kind: 'data', result: result(0) };
    expect(text(renderPanel(empty))).toContain('فتح إعداد الفلتر');
    const viewer = renderPanel(empty, {}, [], false);
    expect(text(viewer)).toContain('أخبر مدير اللوحة');
    expect(text(viewer)).not.toContain('فتح إعداد الفلتر');
  });

  it('says what the query must return when it has the wrong number of columns', () => {
    const wrong: QueryResult = { columns: ['a', 'b', 'c'], rows: [[1, 2, 3]], truncated: false };
    expect(text(renderPanel({ kind: 'data', result: wrong }))).toContain('عموداً واحداً للقيمة، أو عمودين');
  });

});

describe('the value panel list', () => {
  it('draws at most 100 rows of a long list and points to the search for the rest', () => {
    const html = renderPanel({ kind: 'data', result: result(250) });
    expect(optionCount(html)).toBe(100);
    expect(text(html)).toContain('تظهر أول 100 من 250');
    expect(html).toContain('role="combobox"');
  });

  it('names the cut in the footer when the server cut the list', () => {
    expect(text(renderPanel({ kind: 'data', result: result(1000, true) }))).toContain('أول 1,000 قيمة');
  });

  it('gives a short list no search and a multiple choice its chosen pane and a disabled apply', () => {
    const html = renderPanel({ kind: 'data', result: result(5) }, {}, ['2']);
    expect(html).not.toContain('role="combobox"');
    expect(html).toContain('aria-multiselectable="true"');
    expect(text(html)).toContain('المختارة');
    expect(text(html)).toContain('مدينة 2');
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>\s*تطبيق/);
  });

  it('starts a single choice with "all", applies on a pick and has no apply button', () => {
    const html = renderPanel({ kind: 'data', result: result(5) }, { multiple: false });
    expect(text(html)).toContain('الكل');
    expect(optionCount(html)).toBe(6);
    expect(text(html)).not.toContain('تطبيق');
    expect(text(html)).not.toContain('المختارة');
  });

  it('marks a chosen value the list does not have, in words and with the value as it is', () => {
    const shown = text(renderPanel({ kind: 'data', result: result(5) }, {}, ['99']));
    expect(shown).toContain('99');
    expect(shown).toContain('ليست في القائمة الآن');
  });

  it('does not mark a value of a list cut at its limit, since it may sit past the cut', () => {
    const shown = text(renderPanel({ kind: 'data', result: result(1000, true) }, {}, ['99999']));
    expect(shown).not.toContain('ليست في القائمة الآن');
  });
});

describe('the chip', () => {
  function renderChip(value: string[], cached?: QueryResult): string {
    const client = new QueryClient();
    client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'v@x.com', name: '', role: 'viewer' });
    if (cached !== undefined) {
      client.setQueryData(filterValuesKey(OWNER, 'city'), cached);
    }
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ValueListFilter owner={OWNER} filter={filter()} value={value} onApply={() => undefined} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it('is closed with the name and "all" when nothing is chosen, and opens no panel', () => {
    const html = renderChip([]);
    expect(text(html)).toContain('المدينة الكل');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="dialog"');
  });

  it('shows a lone ID in mono until the list has been opened and knows its label', () => {
    expect(renderChip(['2'])).toContain('font-mono');
    const labelled = renderChip(['2'], result(5));
    expect(text(labelled)).toContain('مدينة 2');
    expect(labelled).not.toContain('font-mono text-figure');
  });

  it('warns under the bar when the cached list no longer has a value of the link', () => {
    const html = renderChip(['2', '99'], result(5));
    const shown = text(html);
    expect(shown).toContain('القيمة');
    expect(shown).toContain('99');
    expect(shown).toContain('إزالتها من الفلتر');
    expect(html).toContain('aria-label="فيها قيمة ليست في القائمة"');
  });
});
