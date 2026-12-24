import { expect, test, vi } from 'vitest';

import { language, t } from '../../i18n';
import ar from '../../i18n/ar.json';
import en from '../../i18n/en.json';
import { DashboardContent } from './DashboardContent';
import { FILTER_PLACE } from './filterChip';
import { list, mount, stopped } from './linkedFixtures';

const regionName = language.code === 'en' ? 'Region' : 'المنطقة';
const cityName = language.code === 'en' ? 'City' : 'المدينة';

function open(input: string, independent = false) {
  return mount(input, { independent }, dashboard => {
    const filters = dashboard.filters.map(field => ({ ...field, label: field.name === 'region' ? regionName : cityName }));
    return <DashboardContent dashboard={{ ...dashboard, filters }} />;
  });
}

test.each(['', 'region=west&city=jeddah'])('linked names and values can wrap separately on narrow screens (%s)', async input => {
  const page = await open(input);
  if (input) await page.reply(0, list('region'));
  for (const label of [regionName, cityName]) {
    const chip = page.button(label);
    // Two share a phone's row as the other filters do, and what does not fit wraps inside its own half.
    expect(chip?.parentNode?.attributes.get('class')).toContain(FILTER_PLACE);
    expect(chip?.attributes.get('class')).toContain('whitespace-normal!');
    const [name, value] = chip?.find(node => node.tagName === 'BDI') ?? [];
    expect(name?.textContent).toBe(label);
    expect(name?.parentNode).toBe(value?.parentNode);
    expect(name?.parentNode?.attributes.get('class')).toContain('flex-wrap');
    expect(chip?.attributes.get('class')).toContain('min-h-11');
  }
  expect(page.button(cityName)?.textContent).toContain(input
    ? t('filterView.checking') : t('filterView.choose').replace('{parent}', regionName));
});

test('the bar watches the title that stays on the page once the filters are checked', async () => {
  const watched: unknown[] = [];
  vi.stubGlobal('IntersectionObserver', class {
    observe(title: unknown) { watched.push(title); }
    disconnect() {}
  });
  const page = await open('region=west&city=jeddah');
  await page.reply(0, list('region'));
  await page.reply(1, list('west'));
  const titles = page.host.find(node => node.tagName === 'H1');
  expect(titles).toHaveLength(1);
  expect(watched.at(-1)).toBe(titles[0]);
});

test('both translations explain why even a returned entry is blocked', () => {
  expect(ar['filterView.cut']).toContain('لا يمكن اعتماد أي قيمة حتى يعيد المصدر القائمة كاملة');
  expect(en['filterView.cut']).toContain('a complete list before any value can be applied');
});

test.each(['jeddah', 'shared'])('cut list has one explanation and one explicit skip, including inside the panel (%s)', async city => {
  const page = await open(`region=west&city=${city}`);
  await page.reply(0, list('region'));
  await page.reply(1, list('west', true));
  const skip = t('filterView.skip').replace('{child}', cityName);
  function blocked() {
    stopped(page);
    page.address();
    expect(page.requests).toHaveLength(2);
    expect(page.host.role('alert').map(node => node.textContent)).toEqual([t('filterView.cut')]);
    for (const action of [skip, t('action.retry')]) expect(page.host.textContent.split(action)).toHaveLength(2);
    expect(page.button(skip)?.disabled).toBe(false);
    expect(page.host.role('option')).toHaveLength(0);
    expect(page.host.role('combobox')).toHaveLength(0);
  }
  blocked();
  const message = page.host.role('alert')[0]?.attributes.get('id');
  expect(message).toBeTruthy();
  expect(page.button(cityName)?.attributes.get('aria-describedby')).toBe(message);
  await page.press(cityName);
  blocked();
  expect(page.host.role('dialog')[0]?.role('alert')).toHaveLength(1);
  await page.press(skip);
  expect(page.requests).toHaveLength(3);
  expect(page.requests[2]).toEqual({ filters: { region: ['west'], city: [] } });
  expect(page.shows(41)).toBe(true);
  page.address('region=west');
});

test.each([['jeddah', 23], ['shared', 7]] as const)('retry waits for a complete list before accepting %s', async (city, orders) => {
  const page = await open(`region=west&city=${city}`);
  await page.reply(0, list('region'));
  await page.reply(1, list('west', true));
  await page.press(t('action.retry'));
  stopped(page);
  expect(page.requests).toHaveLength(3);
  expect(page.requests[2]).toBe(page.requests[1]);
  expect(page.host.role('alert')).toHaveLength(0);
  expect(page.button(cityName)?.attributes.has('aria-describedby')).toBe(false);
  await page.reply(2, list('west'));
  expect(page.requests).toHaveLength(4);
  expect(page.requests[3]).toEqual({ filters: { region: ['west'], city: [city] } });
  expect(page.shows(orders)).toBe(true);
  page.address();
});

test.each([false, true])('search fits its label without changing the independent control (independent=%s)', async independent => {
  const page = await open(independent ? '' : 'region=east', independent);
  if (!independent) await page.reply(0, list('region'));
  await page.press(cityName);
  const rows = Array.from({ length: 101 }, (_, index) => [String(index + 1), `City ${String(index + 1)}`]);
  await page.reply(independent ? 0 : 1, Response.json(
    { columns: ['id', 'name'], rows, truncated: false },
    { headers: { 'x-mijhar-ttl-ms': '60000' } },
  ));
  const [input] = page.host.role('combobox');
  expect(input?.parentNode?.tagName).toBe('LABEL');
  const frame = input?.parentNode?.attributes.get('class');
  expect(frame).toContain('shrink-0');
  if (independent) {
    expect(frame).toContain('h-9.5');
    expect(frame).toContain('max-phone:h-11');
    expect(input?.attributes.get('class')).toContain('h-full');
  } else {
    expect(frame).not.toMatch(/\bh-(9\.5|11)\b/);
    expect(input?.attributes.get('class')).toContain('min-h-11');
  }
  expect(page.host.role('option')).toHaveLength(101);
});
