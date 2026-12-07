import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { ResultPreview } from './ResultPreview';

test('a number column puts its header and values at end, and a text column at start', () => {
  const result = { columns: ['total', 'city'], rows: [['1500.50', 'Tabuk']], truncated: false };
  const html = renderToStaticMarkup(<ResultPreview result={result} />);
  const classes = (tag: string) =>
    [...html.matchAll(new RegExp(`<${tag} class="([^"]*)"`, 'g'))].map(([, cls = '']) => cls.split(' '));
  const [totalHead, cityHead] = classes('th');
  const [totalCell, cityCell] = classes('td');
  expect(totalHead).toContain('text-end');
  expect(totalCell).toContain('text-end');
  expect(cityHead).toContain('text-start');
  expect(cityCell).toContain('text-start');
});
