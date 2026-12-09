import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { Me, WorkspaceTree } from '../../api/types';
import { Rail } from './Rail';

const admin: Me = { id: 1, email: 'a@x.com', name: 'A', role: 'admin' };
const viewer: Me = { id: 2, email: 'v@x.com', name: 'V', role: 'viewer' };
const tree: WorkspaceTree = {
  projects: [{ id: 1, name: 'Shop', slug: 'shop', can_browse_tables: true, folders: [] }],
};

function render(user: Me, current: 'home' | 'dashboards' | 'data' | 'settings' | null, bare = false) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <Rail user={user} tree={tree} current={current} bare={bare} />
    </MemoryRouter>,
  );
}

it('lists the four sections to an admin in order, each leading to its first page', () => {
  const html = render(admin, 'home');
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
  expect(hrefs).toEqual(['/', '/dashboards', '/data', '/settings']);
});

it('marks the current section once and no other', () => {
  const html = render(admin, 'data');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-current="page"[^>]*href="\/data"|href="\/data"[^>]*aria-current="page"/);
});

it('marks nothing on a page no section owns', () => {
  expect(render(admin, null)).not.toContain('aria-current');
});

it('keeps settings from a viewer', () => {
  expect(render(viewer, 'home')).not.toContain('href="/settings"');
});

it('drops the rail above 760px on a bare page, and only there', () => {
  expect(render(admin, 'dashboards', true)).toContain('phone:hidden');
  expect(render(admin, 'dashboards')).not.toContain('phone:hidden');
});
