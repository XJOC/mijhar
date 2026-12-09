import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { displayName } from '../builder/labels';
import { NamePair } from './NamePair';

it('shows the original in mono beside a written name', () => {
  const html = renderToStaticMarkup(<NamePair name={displayName('الطلبات', 'orders')} />);
  expect(html).toContain('الطلبات');
  expect(html).toMatch(/<bdi[^>]*font-mono[^>]*>orders<\/bdi>/);
});

it('shows the original alone when there is no name', () => {
  const html = renderToStaticMarkup(<NamePair name={displayName(null, 'orders')} />);
  expect(html).toBe('orders');
});

it('sets an original that stands alone in mono on request', () => {
  const html = renderToStaticMarkup(<NamePair name={displayName(null, 'orders')} monoAlone />);
  expect(html).toBe('<span class="font-mono text-figure">orders</span>');
});
