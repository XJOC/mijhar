import { act, useLayoutEffect } from 'react';
import { expect, test, vi } from 'vitest';

import type { DashboardView, FilterValues } from '../../api/types';
import { t } from '../../i18n';
import { DashboardContent } from './DashboardContent';
import { FilterBar } from './FilterBar';
import { linkedPair } from './linkedFilters';
import { list, mount } from './linkedFixtures';
import { useLinkedFilters, type LinkedFilters } from './useLinkedFilters';
import { useWidgetRun } from './useWidgetRun';

const east = { region: ['east'], city: ['khobar'] };
const west = { region: ['west'], city: [] };
const conflict = () => Response.json({ code: 'conflict' }, { status: 409 });

function Card({ id, values }: { id: number; values: FilterValues }) {
  const query = useWidgetRun(id, values);
  return <span>{query.data?.rows[0]?.[0]}</span>;
}

function Scenario({ dashboard, observe }: { dashboard: DashboardView; observe: (view: LinkedFilters) => void }) {
  const pair = linkedPair(dashboard.filters);
  if (!pair) throw new Error('Fixture needs a pair');
  const view = useLinkedFilters(dashboard, pair, 'A');
  useLayoutEffect(() => observe(view));
  const { applied } = view;
  if (view.denied) return <p role="alert">{t('filterView.denied')}</p>;
  return (
    <>
      <FilterBar owner={{ kind: 'dashboards', id: 42 }} filters={dashboard.filters} applied={view.input} linked={view} onApply={view.apply} />
      {applied && dashboard.widgets.map(({ id }) => <Card key={id} id={id} values={applied} />)}
    </>
  );
}

async function settle() {
  await act(async () => { await vi.advanceTimersByTimeAsync(5); });
}

async function render(count: number, respond: (url: string) => Response | Promise<Response>, input = 'region=east&city=khobar') {
  let current: LinkedFilters;
  const runs: FilterValues[] = [];
  const page = await mount(input, {}, (board) => {
    const [sample] = board.widgets;
    if (!sample) throw new Error('Missing widget');
    const dashboard: DashboardView = {
      ...board,
      widgets: Array.from({ length: count }, (_, i) => ({ ...sample, id: i + 1 })),
      filters: [...board.filters, { name: 'tag', label: 'Tag', kind: 'text', multiple: false, allowed_values: [] }],
    };
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      if (typeof init.body === 'string') runs.push(JSON.parse(init.body).filters);
      return Promise.resolve(respond(url));
    });
    return <Scenario dashboard={dashboard} observe={(view) => { current = view; }} />;
  });
  for (let i = 0; i < 6; i++) await settle();
  return { ...page, runs, current: () => current };
}

test.each([1, 10])('coalesces expired evidence across %i cards and retries only refused queries', async (count) => {
  const calls = new Map<string, number>();
  const view = await render(count, (url) => {
    const attempt = (calls.get(url) ?? 0) + 1;
    calls.set(url, attempt);
    if (url.includes('/region/')) return list('region');
    if (url.includes('/city/')) return list('east');
    if (url.endsWith('/10/run') || attempt > 1) return Response.json({ rows: [[13]], columns: ['orders'], truncated: false });
    return conflict();
  });
  expect(calls.get('/api/v1/dashboards/42/filters/region/values')).toBe(1);
  expect(calls.get('/api/v1/dashboards/42/filters/city/values?parent=east')).toBe(2);
  expect(view.runs).toHaveLength(count === 1 ? 2 : 19);
  expect(view.host.textContent).toContain('13');
  view.address();
});

test('a second eviction stops before any further retries until requested', async () => {
  let cities = 0;
  const view = await render(1, (url) => {
    if (url.includes('/region/')) return list('region');
    if (url.includes('/city/')) {
      cities++;
      return list('east');
    }
    return cities < 3 ? conflict() : Response.json({ rows: [[13]], columns: ['orders'], truncated: false });
  });
  expect(cities).toBe(2);
  expect(view.current().applied).toBeNull();
  expect(view.runs).toHaveLength(2);
  await view.press(t('action.retry'));
  await settle();
  expect(cities).toBe(3);
  expect(view.runs).toHaveLength(3);
  expect(view.host.textContent).toContain('13');
});

test('previewing a draft parent leaves the applied pair intact until a single commit', async () => {
  const view = await render(1, (url) => {
    if (url.includes('/region/')) return list('region');
    if (url.includes('/city/')) return list(url.endsWith('east') ? 'east' : 'west');
    return Response.json({ rows: [[13]], columns: ['orders'], truncated: false });
  });
  for (const action of ['cancel', 'apply']) {
    act(() => view.current().change({ ...east, tag: ['new'] }));
    if (action === 'cancel') await view.choose('المنطقة', 'الغربية');
    else {
      act(() => view.current().fromMark({ ...east, region: ['west'], tag: [] }));
      await settle();
    }
    expect(view.current().draft).toEqual({ ...west, tag: ['new'] });
    expect(view.runs).toEqual([{ ...east, tag: [] }]);
    view.address();
    if (action === 'cancel') await view.press(t('action.cancel'));
    else act(() => view.current().apply(view.current().draft ?? {}));
    await settle();
  }
  expect(view.runs).toEqual([{ ...east, tag: [] }, { ...west, tag: ['new'] }]);
  view.address('region=west&tag=new');
});

test('revocation clears even the authorized parent and cannot resume on its earlier proof', async () => {
  const view = await render(1, (url) => {
    if (url.includes('/region/')) return list('region');
    return Response.json({ code: 'forbidden' }, { status: 403 });
  });
  expect(view.runs).toEqual([]);
  expect(view.current().applied).toBeNull();
  expect(view.current().denied).toBe(true);
  expect(view.current().parent.evidence.kind).not.toBe('list');
  expect(view.host.textContent).toBe(t('filterView.denied'));
  view.address();
});

test('an optional city failure waits for Retry even after closing and reopening the list', async () => {
  let requests = 0;
  const view = await render(1, (url) => {
    if (url.includes('/region/')) return list('region');
    if (url.includes('/city/')) {
      requests++;
      return Response.json({ code: 'query_timeout' }, { status: 504 });
    }
    return Response.json({ rows: [[18]], columns: ['orders'], truncated: false });
  }, 'region=east');
  await view.press('المدينة');
  await view.press('المدينة');
  await view.press('المدينة');
  expect(requests).toBe(1);
  await view.press(t('action.retry'));
  expect(requests).toBe(2);
  expect(view.runs).toHaveLength(1);
  expect(view.host.textContent).toContain('18');
});

test('renews a lost parent proof before sending the child again', async () => {
  const order: string[] = [];
  const view = await render(1, (url) => {
    if (url.includes('/region/')) {
      order.push('region');
      return list('region');
    }
    if (url.includes('/city/')) {
      order.push('city');
      return order.length === 2 ? conflict() : list('east');
    }
    order.push('run');
    return Response.json({ rows: [[13]], columns: ['orders'], truncated: false });
  });
  expect(order).toEqual(['region', 'city', 'region', 'city', 'run']);
  expect(view.runs).toHaveLength(1);
});

test.each(['access', 'definition'] as const)('a new %s drops warm figures even if the keys are unchanged', async (change) => {
  const page = await mount('region=east&city=khobar', {}, dashboard => <DashboardContent dashboard={dashboard} />);
  await page.reply(0, list('region'));
  await page.reply(1, list('east'));
  expect(page.shows(13)).toBe(true);
  await page.revise(change);
  expect(page.card()).toBeUndefined();
  expect(page.host.textContent).not.toMatch(/الشرقية|الخبر/);
  await page.reply(2, list('region'));
  expect(page.card()).toBeUndefined();
  expect(page.host.textContent).not.toContain('الخبر');
  await page.reply(3, list('east'));
  expect(page.requests.filter(request => typeof request !== 'string')).toEqual([{ filters: east }, { filters: east }]);
  expect(page.shows(13)).toBe(true);
  expect(page.history).toEqual([]);
});

test('clearing before a parent reply prevents its late denial from replacing the cleared board', async () => {
  const page = await mount('region=east&city=khobar', {}, dashboard => <DashboardContent dashboard={dashboard} />);
  await page.press(t('filters.clear'));
  expect(page.shows(59)).toBe(true);
  await page.reply(0, Response.json({ code: 'forbidden' }, { status: 403 }));
  expect(page.shows(59)).toBe(true);
  expect(page.requests).toHaveLength(2);
  expect(page.history).toEqual(['PUSH']);
  page.address('');
});

test('a rejected mark cannot reappear on a later parent change when no URL rewrite was needed', async () => {
  const view = await render(1, (url) => {
    if (url.includes('/region/')) return list('region');
    if (url.includes('/city/')) return list(url.endsWith('east') ? 'east' : 'west');
    return Response.json({ rows: [[18]], columns: ['orders'], truncated: false });
  }, 'region=east');
  act(() => view.current().fromMark({ ...east, city: ['jeddah'], tag: [] }));
  await settle();
  view.address();
  expect(view.history).toEqual([]);
  expect(view.current().input.city).toEqual([]);
  await view.choose('المنطقة', 'الغربية');
  view.address('region=west');
  expect(view.runs).toEqual([{ region: ['east'], city: [], tag: [] }, { ...west, tag: [] }]);
});
