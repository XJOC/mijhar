import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { DashboardContent } from './DashboardContent';
import { entries, links, list, mount, stopped, type Region, type Scenario } from './linkedFixtures';

const region = '/api/v1/dashboards/42/filters/region/values';
const cities = (parent: Region) => `/api/v1/dashboards/42/filters/city/values?parent=${parent}`;

function open(input: string, scenario: Scenario = {}) {
  return mount(input, scenario, dashboard => <DashboardContent dashboard={dashboard} />);
}

const { east, west, repeated, cleared, eastOnly, north } = links;
const skipCity = t('filterView.skip').replace('{child}', 'المدينة');
const timeout = () => Response.json({ code: 'query_timeout' }, { status: 504 });

function run(parent?: Region, child?: string) {
  return { filters: { region: parent ? [parent] : [], city: child ? [child] : [] } };
}

async function verifying(input: string, parent: Region, scenario: Scenario = {}) {
  const page = await open(input, scenario);
  expect(page.requests).toEqual([region]);
  stopped(page);
  await page.reply(0, list('region'));
  expect(page.requests).toEqual([region, cities(parent)]);
  stopped(page);
  expect(page.host.role('status').map(node => node.textContent)).toContain(t('filterView.checking'));
  expect(page.history).toEqual([]);
  page.address();
  return page;
}

test('L03 never runs west with khobar, even before the correcting replace', async () => {
  const page = await verifying(west, 'west');
  await page.reply(1, list('west'));
  expect(page.requests).toEqual([region, cities('west'), run('west')]);
  expect(page.shows(41)).toBe(true);
  expect(page.host.textContent).not.toMatch(/khobar|الخبر/);
  expect(page.history).toEqual(['REPLACE']);
  page.address('region=west');
});

test.each(['chart', 'bar'])('L03 without depends_on leaves the two fields independent via %s', async source => {
  const chart = source === 'chart';
  const page = await open(chart ? east : west, { independent: true, chart });
  const before = chart ? 'east' : 'west';
  const after = chart ? 'west' : 'east';
  const requests = [region, '/api/v1/dashboards/42/filters/city/values', run(before, 'khobar')];
  expect(page.requests).toEqual(requests);
  await page.reply(0, list('region'));
  await page.reply(1, list('east'));
  expect(page.shows(chart ? 13 : 0)).toBe(true);
  expect(page.search().get('region')).toBe(before);
  expect(page.search().get('city')).toBe('khobar');
  if (chart) await page.mark('west');
  else await page.choose('المنطقة', 'الشرقية');
  expect(page.requests).toEqual([...requests, run(after, 'khobar')]);
  expect(page.shows(chart ? 0 : 13)).toBe(true);
});

test.each(entries.noParent)('%s no effective parent means no lists or child, including explicit clears', async (_, defaults, input, output) => {
  const page = await open(input, { defaults });
  expect(page.requests).toEqual([run()]);
  expect(page.shows(59)).toBe(true);
  expect(page.button('المدينة')?.disabled).toBe(true);
  expect(page.history).toEqual(input === output ? [] : ['REPLACE']);
  page.address(output);
});

test.each(entries.withCity)('%s verifies by full key before the only run and canonicalizes in place', async (_, defaults, input, parent, child, orders, output) => {
  const page = await verifying(input, parent, { defaults });
  await page.reply(1, list(parent));
  expect(page.requests).toEqual([region, cities(parent), run(parent, child)]);
  expect(page.shows(orders), page.host.textContent).toBe(true);
  const label = child === 'khobar' ? 'الخبر' : 'الميناء';
  if (child) expect(page.button('المدينة')?.textContent).toContain(label);
  expect(page.history).toEqual(input === output ? [] : ['REPLACE']);
  page.address(output);
});

test('L08 an unknown parent holds the address and never falls back to defaults', async () => {
  const page = await open('region=gone', { defaults: true });
  expect(page.requests).toEqual([region]);
  await page.reply(0, list('region'));
  expect(page.requests).toEqual([region]);
  stopped(page);
  expect(page.history).toEqual([]);
  page.address();
});

test.each(entries.clearedCity)('%s an explicit empty city suppresses its default and skips its list', async (_, input, parent, orders, output) => {
  const page = await open(input, { defaults: true });
  expect(page.requests).toEqual([region]);
  stopped(page);
  await page.reply(0, list('region'));
  expect(page.requests).toEqual([region, run(parent)]);
  expect(page.shows(orders)).toBe(true);
  expect(page.history).toEqual(input === output ? [] : ['REPLACE']);
  page.address(output);
});

const firstRun = [region, cities('east'), run('east', 'khobar')];

test.each(['chart', 'bar'])('T1 switching via %s commits once, Back and Forward never push', async source => {
  const page = await verifying(east, 'east', { chart: source === 'chart' });
  await page.reply(1, list('east'));
  expect(page.shows(13)).toBe(true);
  if (source === 'chart') await page.mark('west');
  else await page.choose('المنطقة', 'الغربية');
  expect(page.requests).toEqual([...firstRun, cities('west')]);
  stopped(page);
  expect(page.host.textContent).not.toContain('الخبر');
  expect(page.history).toEqual([]);
  page.address();
  await page.reply(2, list('west'));
  const committed = [...firstRun, cities('west'), run('west')];
  expect(page.requests).toEqual(committed);
  const removed = t('filterView.removed').replace('{child}', 'المدينة').replace('{parent}', 'المنطقة');
  expect(page.host.role('status').map(node => node.textContent)).toContain(removed);
  expect(page.shows(41)).toBe(true);
  expect(page.history).toEqual(['PUSH']);
  page.address('region=west');

  await page.go(-1);
  page.address(east);
  expect(page.requests).toEqual([...committed, cities('east')]);
  stopped(page);
  await page.reply(3, list('east'));
  expect(page.shows(13)).toBe(true);
  await page.go(1);
  page.address('region=west');
  expect(page.shows(41)).toBe(true);
  expect(page.history).toEqual(['PUSH', 'POP', 'POP']);
  expect(page.requests).toEqual([...committed, cities('east')]);
});

test('T2 the shared key survives the switch and picking it again has no effect', async () => {
  const page = await verifying(repeated, 'west');
  await page.reply(1, list('west'));
  expect(page.shows(7)).toBe(true);
  await page.choose('المنطقة', 'الشرقية');
  stopped(page);
  page.address('region=west&city=shared');
  await page.reply(2, list('east'));
  expect(page.shows(5)).toBe(true);
  await page.choose('المدينة', 'الميناء');
  expect(page.requests).toEqual([region, cities('west'), run('west', 'shared'), cities('east'), run('east', 'shared')]);
  expect(page.history).toEqual(['REPLACE', 'PUSH']);
  page.address('region=east&city=shared');
});

test.each(['oldest', 'newest'])('T3 east, west, east with the %s city list arriving first', async first => {
  const page = await verifying(east, 'east');
  await page.choose('المنطقة', 'الغربية');
  stopped(page);
  await page.choose('المنطقة', 'الشرقية');
  const queries = [region, cities('east'), cities('west'), cities('east')];
  expect(page.requests).toEqual(queries);
  expect(page.history).toEqual([]);
  stopped(page);
  const order = first === 'newest' ? [3, 2, 1] : [1, 2, 3];
  let resolved = false;
  for (const index of order) {
    await page.reply(index, index === 2 ? timeout() : list(index === 3 ? 'east' : 'north'));
    resolved ||= index === 3;
    if (!resolved) stopped(page);
    else expect(page.shows(13)).toBe(true);
    expect(page.requests).toEqual(resolved ? [...queries, run('east', 'khobar')] : queries);
    expect(page.host.role('alert')).toHaveLength(0);
    expect(page.history).toEqual([]);
    page.address();
  }
  await page.press('المدينة');
  expect(page.host.role('option').map(node => node.textContent)).toEqual([t('filters.all'), 'الخبر', 'الميناء']);
  expect(page.requests).toEqual([...queries, run('east', 'khobar')]);
});

test('T4 clearing a pending switch suppresses both defaults even after a late success', async () => {
  const page = await verifying('', 'east', { defaults: true });
  await page.reply(1, list('east'));
  page.address(east);
  await page.choose('المنطقة', 'الغربية');
  expect(page.requests).toEqual([...firstRun, cities('west')]);
  stopped(page);
  await page.press(t('filters.clear'));
  const requests = [...firstRun, cities('west'), run()];
  expect(page.requests).toEqual(requests);
  expect(page.shows(59)).toBe(true);
  await page.reply(2, list('west'));
  expect(page.shows(59)).toBe(true);
  expect(page.requests).toEqual(requests);
  expect(page.history).toEqual(['REPLACE', 'PUSH']);
  page.address(cleared);
  await page.choose('المنطقة', 'الشرقية');
  expect(page.requests).toEqual([...requests, run('east')]);
  page.address(eastOnly);
  expect(page.shows(18)).toBe(true);
});

test('T5 previewing a west draft leaves the east result intact until Apply', async () => {
  const page = await verifying(east, 'east', { draft: true });
  await page.reply(1, list('east'));
  const initial = { filters: { region: ['east'], city: ['khobar'], kind: [] } };
  const requests = [region, cities('east'), initial];
  for (const index of [2, 3]) {
    await page.startDraft();
    await page.choose('المنطقة', 'الغربية');
    requests.push(cities('west'));
    expect(page.requests).toEqual(requests);
    expect(page.shows(13)).toBe(true);
    await page.reply(index, list('west'));
    await page.press('المدينة');
    expect(page.host.role('option').map(node => node.textContent)).toEqual([t('filters.all'), 'جدة', 'الميناء', 'الميناء']);
    await page.press('المدينة');
    page.address(east);
    expect(page.shows(13)).toBe(true);
    if (index === 2) {
      await page.press(t('action.cancel'));
      expect(page.button('المدينة')?.textContent).toContain('الخبر');
    }
  }
  expect(page.history).toEqual([]);
  await page.submit();
  expect(page.requests).toEqual([...requests, { filters: { region: ['west'], city: [], kind: ['sample'] } }]);
  expect(page.shows(41)).toBe(true);
  page.address('region=west&kind=sample');
  expect(page.history).toEqual(['PUSH']);
});

test('E1 reopening a pending list shares the request, retry keeps the region result', async () => {
  const page = await open('city=', { defaults: true });
  await page.reply(0, list('region'));
  expect(page.shows(18)).toBe(true);
  await page.press('المدينة');
  await page.press('المدينة');
  await page.press('المدينة');
  const requests = [region, run('east'), cities('east')];
  expect(page.requests).toEqual(requests);
  await page.reply(1, timeout());
  expect(page.host.role('alert')).toHaveLength(1);
  expect(page.host.role('option')).toHaveLength(0);
  expect(page.shows(18)).toBe(true);
  expect(page.requests).toEqual(requests);
  await page.press(t('action.retry'));
  await page.reply(2, list('east'));
  expect(page.host.role('option').map(node => node.textContent)).toContain('الخبر');
  expect(page.requests).toEqual([...requests, cities('east')]);
  expect(page.shows(18)).toBe(true);
  page.address(eastOnly);
});

test.each(['retry', 'skip'])('E2 a child failure blocks all results until manual %s', async recovery => {
  const page = await verifying(east, 'east');
  await page.reply(1, timeout());
  expect(page.requests).toEqual([region, cities('east')]);
  expect(page.host.role('alert')).toHaveLength(1);
  stopped(page);
  page.address();
  if (recovery === 'retry') {
    await page.press(t('action.retry'));
    stopped(page);
    await page.reply(2, list('east'));
    expect(page.requests).toEqual([region, cities('east'), cities('east'), run('east', 'khobar')]);
    expect(page.shows(13)).toBe(true);
    page.address();
  } else {
    await page.press(skipCity);
    expect(page.requests).toEqual([region, cities('east'), run('east')]);
    expect(page.shows(18)).toBe(true);
    expect(page.history).toEqual(['PUSH']);
    page.address('region=east');
  }
});

test('E2 a failed parent prevents child queries until the parent retry succeeds', async () => {
  const page = await open(east);
  await page.reply(0, timeout());
  expect(page.requests).toEqual([region]);
  stopped(page);
  await page.press(t('action.retry'));
  expect(page.requests).toEqual([region, region]);
  await page.reply(1, list('region'));
  expect(page.requests).toEqual([region, region, cities('east')]);
  stopped(page);
  await page.reply(2, list('east'));
  expect(page.requests).toEqual([region, ...firstRun]);
  expect(page.shows(13)).toBe(true);
});

// Both row and byte limits use the same truncated response, without a membership proof.
test.each(['shared', 'jeddah'])('E3 even a visible key needs proof on a cut list (%s)', async key => {
  const page = await verifying(`region=west&city=${key}`, 'west');
  await page.reply(1, list('west', true));
  expect(page.requests).toEqual([region, cities('west')]);
  expect(page.host.role('alert')[0]?.textContent).toContain(t('filterView.cut'));
  stopped(page);
  page.address();
  await page.press(skipCity);
  expect(page.requests).toEqual([region, cities('west'), run('west')]);
  expect(page.shows(41)).toBe(true);
  page.address('region=west');
});

test('E3 an absent parent on a cut list never starts a child query', async () => {
  const page = await open(west);
  await page.reply(0, list('region', true));
  expect(page.requests).toEqual([region]);
  stopped(page);
  page.address();
});

test('E4 a confirmed empty list clears the candidate once, without restoring it in the east', async () => {
  const page = await verifying(north, 'north');
  await page.reply(1, list('north'));
  await page.press('المدينة');
  expect(page.shows(0)).toBe(true);
  expect(page.host.role('option')).toHaveLength(0);
  await page.press(t('filterView.change').replace('{parent}', 'المنطقة'));
  await page.choose('المنطقة', 'الشرقية');
  expect(page.requests).toEqual([region, cities('north'), run('north'), run('east')]);
  expect(page.shows(18)).toBe(true);
  page.address('region=east');
});

test.each(['access', 'definition'] as const)('T3 changing the %s revision discards a late success after denial', async change => {
  const page = await verifying(east, 'east');
  await page.revise(change);
  expect(page.requests).toEqual([region, cities('east'), region]);
  await page.reply(2, list('region'));
  await page.reply(3, Response.json({ code: 'forbidden' }, { status: 403 }));
  stopped(page);
  await page.reply(1, list('east'));
  expect(page.requests).toEqual([region, cities('east'), region, cities('east')]);
  expect(page.host.role('alert')[0]?.textContent).toBe(t('filterView.denied'));
  expect(page.host.textContent).not.toMatch(/الخبر|الشرقية/);
  stopped(page);
  page.address();
});

test.each([1, 2])('a 409 renews proof only once before manual recovery (%i conflicts)', async conflicts => {
  const page = await verifying(east, 'east', { conflicts });
  await page.reply(1, list('east'));
  expect(page.requests).toEqual([...firstRun, cities('east')]);
  stopped(page);
  await page.reply(2, list('east'));
  expect(page.requests).toEqual([...firstRun, cities('east'), run('east', 'khobar')]);
  if (conflicts === 1) expect(page.shows(13)).toBe(true);
  else {
    stopped(page);
    expect(page.button(t('action.retry'))?.disabled).toBe(false);
  }
});
