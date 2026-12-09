import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { GoneFiltersNotice } from './GoneFiltersNotice';

const CITY: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };

test('the filters the dashboard lost are named only when they hold a value', () => {
  const html = renderToStaticMarkup(<GoneFiltersNotice filters={[CITY]} values={{ city: ['جدة'], country: ['SA'], region: [''], zone: [] }} />);
  expect(html.match(/<bdi[^>]*>[^<]*<\/bdi>/g)).toEqual(['<bdi class="font-medium text-ink">country</bdi>']);
});

test('nothing is drawn when the dashboard has every filter that holds a value', () => {
  expect(renderToStaticMarkup(<GoneFiltersNotice filters={[CITY]} values={{ city: ['جدة'] }} />)).toBe('');
});
