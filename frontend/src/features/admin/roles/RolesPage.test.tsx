import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { indexFolders } from './folderIndex';
import { RolesPage } from './RolesPage';
import { useRoleData } from './useRoleData';

vi.mock('./useRoleData', () => ({ useRoleData: vi.fn() }));

const name = 'Reviewer'.repeat(8);
const email = 'member'.repeat(8) + '@example.test';

function show(empty: boolean) {
  vi.mocked(useRoleData).mockReturnValue({
    status: 'ready',
    data: {
      index: indexFolders([]), databases: [],
      roles: empty ? [] : [{ id: 9, name, is_admin: false, folders: [], databases: [], users: 1 }],
      users: empty ? [] : [{
        id: 1, name: '', email, role: 'viewer', role_id: 9, is_active: true,
        is_linked: false, has_password: true, joined_by_sign_in: false,
      }],
    },
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><RolesPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

test.each([true, false])('all create links allow tall wrapped phone labels when empty is %s', (empty) => {
  const links = show(empty).match(/<a [^>]*href="\/settings\/people\/roles\/new"[^>]*>/g) ?? [];
  expect(links).toHaveLength(empty ? 2 : 1);
  for (const link of links) {
    expect(link).toContain('max-phone:min-h-11');
    expect(link).toContain('max-phone:whitespace-normal');
  }
});

test('narrow rows give long role and holder names the full width above the actions', () => {
  const html = show(false);
  expect(html).toContain(`>${name}</a>`);
  expect(html).toContain(`>${email}</span>`);
  expect(html).not.toContain('truncate');
  expect(html).toContain('wrap-anywhere');
  expect(html).toContain('max-[320px]:grid-cols-1');
  expect(html).toContain('data-delete-role="9"');
});
