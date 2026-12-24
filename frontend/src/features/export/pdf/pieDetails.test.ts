import { expect, test } from 'vitest';

import type { PrintedPie } from './pie';
import { pieDetails } from './pieDetails';

const paint = {
  colors: { bg: '', pale: '', grid: '', field: '', onField: '', fieldMass: '', panel: '', panel2: '', ink: '', ink2: '', muted: '', seam: '', seamStrong: '', up: '', down: '', warn: '', accent: '', prev: '', chart: [] },
};

function sample(count: number): PrintedPie {
  const slices = Array.from({ length: count }, (_, i) => ({
    name: `city-${String(i)}!`, color: '#888888', value: '100', share: '1.0%',
  }));
  return { total: '10,000', money: false, other: false, slices };
}

test('a hundred slices fit in two detail pages without skipping or repeating any entry', () => {
  const pages = pieDetails('Cities <store>', sample(100), paint);
  expect(pages).toHaveLength(2);
  for (const page of pages) {
    expect(page).toContain('Cities &lt;store&gt;');
    expect(page).toContain('10,000');
  }
  expect(pages.join('').match(/city-\d+!/g)).toEqual(sample(100).slices.map((row) => row.name));
});

test('long category names use the full page width and are treated as text', () => {
  const pie = sample(26);
  const [first] = pie.slices;
  if (first) first.name = 'City <north> with a name wider than the half page column';
  const pages = pieDetails('Stores', pie, paint);
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain('&lt;north&gt;');
  expect(pages[1]).toContain('city-25!');
});
