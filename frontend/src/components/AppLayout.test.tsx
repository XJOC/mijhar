import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { Me } from '../api/types';
import { AppLayout } from './AppLayout';

// The toast store has no server snapshot, and the frame does not depend on it.
vi.mock('./ToastHost', () => ({ ToastHost: () => null }));

const me: Me = { id: 1, name: '', email: 'a@example.test', role: 'admin', access_revision: 'one' };

function pageClasses(path: string): string[] {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppLayout user={me} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return /<main class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
}

// A hidden label is placed absolutely, so it counts toward whatever frames it. Framed by the document, it scrolls the top bar away.
test.each(['/settings/alerts/new', '/dashboards/4', '/cards/4/edit'])('the page at %s frames its own hidden labels', (path) => {
  expect(pageClasses(path)).toContain('relative');
});
