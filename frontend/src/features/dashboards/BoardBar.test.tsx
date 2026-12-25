import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { BoardBar } from './BoardBar';

it('lets a press through to the actions its lifted name row lies over', () => {
  const html = renderToStaticMarkup(<BoardBar title="أداء المتجر"><button type="button">المدينة</button></BoardBar>);
  const [bar = '', lifted = ''] = [...html.matchAll(/<div[^>]*class="([^"]*)"/g)].map((match) => match[1] ?? '');
  expect(lifted.split(' ')).toEqual(expect.arrayContaining(['invisible', '-mt-8']));
  // The box is stretched by the row; what it draws, the filters, still takes a press.
  expect(bar.split(' ')).toEqual(expect.arrayContaining(['pointer-events-none', '*:pointer-events-auto']));
});
