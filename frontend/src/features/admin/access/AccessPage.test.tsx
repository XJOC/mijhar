import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { AccessPage } from './AccessPage';

test.each(['/settings/people', '/settings/people/roles'])('access links wrap and keep only %s current', (path) => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><AccessPage /></MemoryRouter>);
  expect(html).toMatch(/<nav [^>]*flex-wrap/);
  const links = html.match(/<a [^>]+>/g) ?? [];
  expect(links).toHaveLength(3);
  expect(links.filter(link => link.includes('aria-current="page"'))).toEqual([expect.stringContaining(`href="${path}"`)]);
});
