import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { t } from '../../i18n';
import { DatabasesLink } from './DatabasesLink';
import { seesDatabases } from './treeModel';

const render = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <DatabasesLink />
    </MemoryRouter>,
  );

it('is one link to the databases, and names no database or table', () => {
  const html = render('/data/1/orders');
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(html).toContain('href="/data"');
  expect(html).toContain(t('nav.data'));
  expect(html).not.toContain('orders');
});

it('is the current page on the list, and the current section on a database or a table', () => {
  expect(render('/data')).toContain('aria-current="page"');
  expect(render('/data/1')).toContain('aria-current="true"');
  expect(render('/data/1/orders')).toContain('aria-current="true"');
  expect(render('/')).not.toContain('aria-current');
});

it('shows to whoever may browse a database, and to an admin before the first one', () => {
  const one = [{ id: 1, name: 'Shop', kind: 'mysql' as const, is_active: true }];
  expect(seesDatabases(one, false)).toBe(true);
  expect(seesDatabases([], false)).toBe(false);
  expect(seesDatabases([], true)).toBe(true);
});
