import { describe, expect, it } from 'vitest';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { readFilterValues } from './filters';
import { linkedAddress, linkedPair, resolveLinked, type ListEvidence } from './linkedFilters';

const parent: DashboardFilter = {
  name: 'region', label: 'Region', kind: 'text', multiple: false, allowed_values: [], values_query: { project_id: 3 },
};
const child = { ...parent, name: 'city', label: 'City', depends_on: 'region' };
const pair = { parent, child };
const waiting: ListEvidence = { kind: 'checking' };

function list(keys: string[], truncated = false): ListEvidence {
  const options = keys.map((value) => ({ value, label: value.toUpperCase() }));
  return { kind: 'list', list: { labelled: true, options, truncated } };
}

const regions = list(['east', 'north', 'west']);
const cities = { east: list(['khobar', 'shared']), west: list(['jeddah', 'shared', 'wharf']), north: list([]) };

it('withholds the incoming pair before either list, including a warm child without its parent', () => {
  const values = { region: ['west'], city: ['khobar'] };
  expect(resolveLinked(pair, values, waiting, cities.east).applied).toBeNull();
  expect(resolveLinked(pair, values, regions, waiting).applied).toBeNull();
  const result = resolveLinked(pair, values, regions, cities.west);
  expect(result.applied).toEqual({ region: ['west'], city: [] });
  expect(result.removed).toBe(true);
});

describe('incoming links and defaults', () => {
  const cases = [
    [false, '', '', ''],
    [false, 'region=east&city=khobar', 'east', 'khobar'],
    [false, 'region=west&city=khobar', 'west', ''],
    [false, 'city=khobar', '', ''],
    [true, '', 'east', 'khobar'],
    [true, 'region=west', 'west', ''],
    [true, 'region=&city=', '', ''],
    [true, 'region=gone', null, null],
    [false, 'region=&region=west&region=east&city=shared&city=shared&city=wharf', 'west', 'shared'],
    [false, 'region=north&city=shared', 'north', ''],
    [true, 'city=', 'east', ''],
    [false, 'region=west&city=wharf', 'west', 'wharf'],
    [false, 'region=west&city=share', 'west', ''],
    [true, 'region=', '', ''],
  ] as const;

  it.each(cases)('defaults %s, link %s → %s / %s', (defaults, query, region, city) => {
    const filters = defaults ? [{ ...parent, default_values: ['east'] }, { ...child, default_values: ['khobar'] }] : [parent, child];
    const params = new URLSearchParams(query);
    const rest = 'tab=7&card=9&source=demo';
    new URLSearchParams(rest).forEach((value, name) => params.append(name, value));
    const input = readFilterValues(filters, params);
    const options = cities[input.region?.[0] as keyof typeof cities] ?? waiting;
    const { applied } = resolveLinked(pair, input, regions, options);
    if (region === null) {
      expect(applied).toBeNull();
      return;
    }
    const expected = { region: region ? [region] : [], city: city ? [city] : [] };
    expect(applied).toEqual(expected);
    const address = linkedAddress(filters, expected, params);
    expect(address.get('region')).toBe(region || (defaults ? '' : null));
    expect(address.get('city')).toBe(city || (defaults ? '' : null));
    expect(readFilterValues(filters, address)).toEqual(expected);
    expect(address.getAll('region').length).toBeLessThanOrEqual(1);
    expect(address.getAll('city').length).toBeLessThanOrEqual(1);
    expect(address.toString()).toContain(rest);
    expect(linkedAddress(filters, expected, address)).toBe(address);
  });
});

describe('membership evidence', () => {
  const chosen: FilterValues = { region: ['west'], city: ['shared'] };

  it('keeps a shared key, never a partial match or an earlier label', () => {
    const result = resolveLinked(pair, chosen, regions, cities.west);
    expect(result.applied).toEqual(chosen);
    expect(result.child?.label).toBe('SHARED');
    expect(resolveLinked(pair, chosen, regions, list(['shared2'])).applied?.city).toEqual([]);
  });

  it('never treats an error, denial or missing row on a cut list as a negative membership proof', () => {
    for (const evidence of [waiting, { kind: 'failed' }, { kind: 'denied' }, list(['jeddah'], true)] as const) {
      expect(resolveLinked(pair, chosen, regions, evidence).applied).toBeNull();
      expect(resolveLinked(pair, chosen, evidence, cities.west).applied).toBeNull();
    }
    const visible = { region: ['west'], city: ['jeddah'] };
    expect(resolveLinked(pair, visible, regions, list(['jeddah'], true)).applied).toBeNull();
    expect(resolveLinked(pair, visible, regions, cities.west).applied).toEqual(visible);
  });

  it('keeps a region without a city on an optional list failure, but stops on denial', () => {
    const values = { region: ['east'], city: [] };
    expect(resolveLinked(pair, values, regions, { kind: 'failed' }).applied).toEqual(values);
    const denied = resolveLinked(pair, values, regions, { kind: 'denied' });
    expect(denied.applied).toBeNull();
    expect(denied.parent).toBeUndefined();
  });

  it('leaves independent lists alone and fails closed on malformed bindings', () => {
    expect(linkedPair([parent, { ...child, depends_on: undefined }])).toBeUndefined();
    expect(linkedPair([child, parent])).toEqual(pair);
    expect(linkedPair([child])).toBeNull();
    expect(linkedPair([{ ...child, multiple: true }, parent])).toBeNull();
    expect(linkedPair([child, parent, { ...child, name: 'another' }])).toBeNull();
  });
});
