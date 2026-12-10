import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { Me } from '../../api/types';
import { t } from '../../i18n';
import { Sidebar } from './Sidebar';
import type { useWorkspaceTree } from './useWorkspaceTree';

// Pending: the places show as a skeleton, which is enough to tell the two modes apart.
const tree = { isPending: true } as unknown as ReturnType<typeof useWorkspaceTree>;

function render(path: string, role: Me['role']) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar user={{ id: 1, email: 'a@example.com', name: '', role }} tree={tree} onHide={() => undefined} hidden={false} />
    </MemoryRouter>,
  );
}

it('names no settings outside the settings pages, for an admin too', () => {
  const html = render('/', 'admin');
  expect(html).toContain(t('nav.home'));
  expect(html).not.toContain('href="/settings');
  expect(html).not.toContain(t('nav.settings'));
});

it('holds the settings alone on their pages, under a way back home', () => {
  const html = render('/settings/people', 'admin');
  expect(html).toContain(t('action.home'));
  expect(html).toContain('href="/settings/query-log"');
  expect(html).not.toContain('aria-busy="true"');
  expect(html.indexOf(t('action.home'))).toBeLessThan(html.indexOf('href="/settings/identity"'));
  // Home is the way out here, not a place in the list.
  expect(html.match(/href="\/"/g)).toHaveLength(1);
});

it('keeps the places for someone who is not an admin, whatever the address', () => {
  const html = render('/settings/people', 'viewer');
  expect(html).not.toContain('href="/settings');
  expect(html).toContain(t('nav.home'));
});
