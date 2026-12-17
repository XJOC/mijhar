import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { ProjectsPage } from './ProjectsPage';

vi.mock('../adminQueries', () => ({
  adminKeys: { projects: ['projects'] },
  useAdminMutation: () => ({ isPending: false, error: null }),
  useProjects: () => ({
    data: [{ id: 7, name: 'Sales', slug: 'sales', kind: 'mysql', is_active: true, connection: null }],
  }),
}));

test('returning from the add form leaves room above both source links for the wrapped header', () => {
  const html = renderToStaticMarkup(<MemoryRouter><ProjectsPage /></MemoryRouter>);
  const links = html.match(/<a [^>]*href="\/settings\/databases\/7(?:\/fields)?"[^>]*>/g) ?? [];
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(link).toContain('scroll-mt-16');
    expect(link).toContain('max-[320px]:scroll-mt-28');
  }
});
