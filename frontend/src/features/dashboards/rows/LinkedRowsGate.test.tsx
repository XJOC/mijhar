import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, useLayoutEffect } from 'react';
import { expect, it, onTestFinished, vi } from 'vitest';

import { denyAccess, trackAccess } from '../../../api/session';
import type { DashboardView } from '../../../api/types';
import { t } from '../../../i18n';
import { entries, links, list, mount } from '../linkedFixtures';
import { RowsScreen } from './RowsScreen';

const row = () => Response.json({ columns: ['branch'], rows: [['private-row']], truncated: false });
const region = '/api/v1/dashboards/42/filters/region/values';
const cities = (parent: string) => `/api/v1/dashboards/42/filters/city/values?parent=${parent}`;
const selected = links.east;
const mark = { column: 'branch', value: 'private-mark' };
const rowsEndpoint = '/api/v1/widgets/9/rows';
const conflict = () => Response.json({ code: 'conflict' }, { status: 409 });
const forbidden = () => Response.json({ code: 'forbidden' }, { status: 403 });

function Fixture({ source, observe }: { source: DashboardView; observe: (client: QueryClient) => void }) {
  const client = useQueryClient();
  useLayoutEffect(() => {
    observe(client);
    // The in-memory table needs a scroll position to render its virtual rows.
    const create = document.createElement.bind(document);
    const factory = vi.spyOn(document, 'createElement').mockImplementation(tag => Object.assign(create(tag), { scrollTop: 0 }));
    return () => { factory.mockRestore(); };
  }, [client, observe]);
  const widgets = source.widgets.map(widget => ({ ...widget, rows: true }));
  return <RowsScreen dashboard={{ ...source, widgets }} />;
}

async function openRows(query: string, defaults = false, immediate?: () => Response) {
  let client: QueryClient;
  const requests: string[] = [];
  const bodies: unknown[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  const waiting: ((response: Response) => void)[] = [];
  const page = await mount(`col=branch&value=private-mark&${query}`, { defaults }, source => {
    if (immediate) {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      onTestFinished(() => { clock.mockRestore(); });
    }
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      requests.push(url);
      signals.push(init.signal);
      if (typeof init.body === 'string') bodies.push(JSON.parse(init.body));
      if (immediate) return Promise.resolve(immediate());
      return new Promise<Response>(resolve => waiting.push(resolve));
    });
    return <Fixture source={source} observe={current => { client = current; }} />;
  });
  return {
    ...page, requests, bodies, signals,
    cachedLists: () => client.getQueriesData({ queryKey: ['dashboards', 42, 'filters'] }).filter(([, data]) => data !== undefined),
    revoke() {
      trackAccess(client);
      act(() => denyAccess(client));
    },
    async reply(index: number, response: Response) {
      const release = waiting[index];
      if (!release) throw new Error(`Missing request ${String(index)}`);
      release(response);
      await act(async () => { await vi.advanceTimersByTimeAsync(5); });
      await act(async () => { await vi.advanceTimersByTimeAsync(5); });
    },
  };
}

type Page = Awaited<ReturnType<typeof openRows>>;

function hidden(page: Page) {
  expect(page.host.textContent).not.toMatch(/private-|الرياض|الخبر|الشرقية|khobar|east|west|CSV|Total orders/);
  expect(page.button(t('rows.refresh'))).toBeUndefined();
  expect(page.button(t('dashboard.copy_link'))).toBeUndefined();
  expect(page.host.find(node => node.tagName === 'TABLE')).toHaveLength(0);
  page.address();
}

function blocked(page: Page) {
  hidden(page);
  expect(page.host.role('alert')).toHaveLength(1);
  const links = page.host.find(node => node.tagName === 'A');
  expect(links.map(node => node.attributes.get('href'))).toEqual(['/dashboards/42']);
  expect(links[0]?.textContent).toBe(t('rows.back'));
}

async function checked(query = selected, defaults = false) {
  const page = await openRows(query, defaults);
  expect(page.requests).toEqual([region]);
  hidden(page);
  await page.reply(0, list('region'));
  expect(page.requests).toEqual([region, cities('east')]);
  hidden(page);
  await page.reply(1, list('east'));
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint]);
  expect(page.bodies).toEqual([{ filters: { region: ['east'], city: ['khobar'] }, by: mark }]);
  hidden(page);
  return page;
}

it.each([
  [selected, false],
  ['', true],
  ['region=&region=east&region=west&city=khobar&city=other', false],
] as const)('verifies both keys in order and displays the labels for %s', async (query, defaults) => {
  const page = await checked(query, defaults);
  await page.reply(2, row());
  expect(page.host.textContent).toContain('الخبر');
  expect(page.host.textContent).toContain('الشرقية');
  expect(page.host.textContent).toContain('CSV');
  expect(page.host.textContent).not.toMatch(/east|khobar/);
  page.address();
});

it.each(entries.withCity)('%s never widens a rows query even when the board could drop the city', async (_, defaults, query, parent, city) => {
  const page = await openRows(query, defaults);
  await page.reply(0, list('region'));
  await page.reply(1, list(parent));
  if (city) {
    expect(page.requests).toEqual([region, cities(parent), rowsEndpoint]);
    expect(page.bodies).toEqual([{ filters: { region: [parent], city: [city] }, by: mark }]);
  } else {
    expect(page.requests).toEqual([region, cities(parent)]);
    blocked(page);
  }
  page.address();
});

it.each([['city=khobar', false], ['region=', true]] as const)('refuses an orphan city in %s', async (query, defaults) => {
  const page = await openRows(query, defaults);
  expect(page.requests).toEqual([]);
  blocked(page);
});

it.each([['', false], ['region=&city=', true]] as const)('skips both lists when neither filter applies in %s', async (query, defaults) => {
  const page = await openRows(query, defaults);
  expect(page.requests).toEqual([rowsEndpoint]);
  expect(page.bodies).toEqual([{ filters: { region: [], city: [] }, by: mark }]);
});

it.each(entries.clearedCity)('%s checks only the parent on an explicitly cleared city', async (_, query, parent) => {
  const page = await openRows(query, true);
  expect(page.requests).toEqual([region]);
  await page.reply(0, list('region'));
  expect(page.requests).toEqual([region, rowsEndpoint]);
  expect(page.bodies).toEqual([{ filters: { region: [parent], city: [] }, by: mark }]);
});

it.each(['unknown', 'cut', 'denied'])('stops at a parent that is %s', async problem => {
  const page = await openRows(problem === 'unknown' ? 'region=gone&city=khobar' : selected);
  await page.reply(0, problem === 'denied' ? forbidden() : list('region', problem === 'cut'));
  expect(page.requests).toEqual([region]);
  blocked(page);
});

it('rejects even a visible key in a cut list and retries only the failed list', async () => {
  const page = await openRows(selected);
  await page.reply(0, list('region'));
  await page.reply(1, list('east', true));
  expect(page.requests).toEqual([region, cities('east')]);
  blocked(page);
  expect(page.host.textContent).toContain(t('filterView.cut'));
  await page.press(t('action.retry'));
  await page.reply(2, list('east'));
  expect(page.requests).toEqual([region, cities('east'), cities('east'), rowsEndpoint]);
});

it.each(['denied', 'expired', 'failed'])('withholds rows for a %s city response', async problem => {
  const page = await openRows(selected);
  await page.reply(0, list('region'));
  const response = list('east');
  response.headers.set('x-mijhar-ttl-ms', '0');
  const timeout = Response.json({ code: 'query_timeout' }, { status: 504 });
  await page.reply(1, problem === 'denied' ? forbidden() : problem === 'expired' ? response : timeout);
  expect(page.requests).toEqual([region, cities('east')]);
  blocked(page);
  if (problem === 'denied') expect(page.cachedLists()).toHaveLength(0);
  expect(page.host.textContent).toContain(t(problem === 'denied' ? 'filterView.denied' : 'rowsGate.failed'));
});

it.each(['access', 'definition'] as const)('ignores a late rows reply after the %s changes', async change => {
  const page = await checked();
  await page.revise(change);
  expect(page.signals[2]?.aborted).toBe(true);
  hidden(page);
  await page.reply(3, forbidden());
  await page.reply(2, row());
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint, region]);
  blocked(page);
});

it('clears a visible result on refresh and keeps it hidden after a denial', async () => {
  const page = await checked();
  await page.reply(2, row());
  expect(page.host.textContent).toContain(mark.value);
  await page.press(t('rows.refresh'));
  hidden(page);
  await page.reply(3, forbidden());
  hidden(page);
  expect(page.host.textContent).toContain(t('rows.forbidden_title'));
});

it('discards both labels and rows when the same address is no longer available', async () => {
  const page = await checked();
  await page.reply(2, row());
  expect(page.host.textContent).toContain('private-row');
  await page.revise('access');
  hidden(page);
  await page.reply(3, list('region'));
  await page.reply(4, list('north'));
  blocked(page);
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint, region, cities('east')]);
});

it('ignores the old city list when access is revoked during verification', async () => {
  const page = await openRows(selected);
  await page.reply(0, list('region'));
  await page.revise('access');
  expect(page.signals[1]?.aborted).toBe(true);
  await page.reply(2, forbidden());
  await page.reply(1, list('east'));
  blocked(page);
  expect(page.requests).toEqual([region, cities('east'), region]);
});

it('withdraws the current table and actions as soon as another request revokes access', async () => {
  const page = await checked();
  await page.reply(2, row());
  expect(page.host.textContent).toContain('private-row');
  page.revoke();
  hidden(page);
  expect(page.host.textContent).toContain(t('rows.forbidden_title'));
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint]);
});

it('renews a lost parent once before asking for the city again', async () => {
  const page = await openRows(selected);
  await page.reply(0, list('region'));
  await page.reply(1, conflict());
  hidden(page);
  await page.reply(2, list('region'));
  await page.reply(3, list('east'));
  expect(page.requests).toEqual([region, cities('east'), region, cities('east'), rowsEndpoint]);
});

it('renews missing city evidence once and waits for manual retry on a second conflict', async () => {
  const page = await checked();
  await page.reply(2, conflict());
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint, cities('east')]);
  hidden(page);
  await page.reply(3, list('east'));
  await page.reply(4, conflict());
  blocked(page);
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint, cities('east'), rowsEndpoint]);
  await page.press(t('action.retry'));
  await page.reply(5, list('east'));
  expect(page.requests.slice(5)).toEqual([cities('east'), rowsEndpoint]);
});

it('replays a conflict even when both city replies have the same timestamp', async () => {
  const replies = [list('region'), list('east'), conflict(), list('east'), row()];
  const page = await openRows(selected, false, () => {
    const next = replies.shift();
    if (!next) throw new Error('Unexpected retry');
    return next;
  });
  for (let i = 0; i < 6; i++) await act(async () => { await vi.advanceTimersByTimeAsync(5); });
  expect(page.requests).toEqual([region, cities('east'), rowsEndpoint, cities('east'), rowsEndpoint]);
  expect(page.host.textContent).toContain('private-row');
});
