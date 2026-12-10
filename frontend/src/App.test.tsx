import { renderToStaticMarkup } from 'react-dom/server';
import { matchRoutes, MemoryRouter, type RouteObject } from 'react-router';
import { expect, test, vi } from 'vitest';

import { t } from './i18n';

// The app builds its browser router on import; the test keeps the route tree
// it is given and matches paths against it without a browser.
const built = vi.hoisted(() => ({ routes: [] as RouteObject[] }));

vi.mock('./components/theme', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./components/theme')>()),
  initTheme: () => undefined,
}));

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    createBrowserRouter: (routes: RouteObject[]) => {
      built.routes = routes;
      return actual.createMemoryRouter(routes);
    },
  };
});

await import('./App');

test('an unknown path says the page is missing and links back home', () => {
  const matches = matchRoutes(built.routes, '/no/such/page');
  const page = matches?.at(-1)?.route.element;
  const html = renderToStaticMarkup(<MemoryRouter>{page}</MemoryRouter>);
  expect(html).toContain(t('page.not_found'));
  expect(html).toContain('href="/"');
  expect(html).toContain(t('action.home'));
});

test('the old general settings address is redirected, not reported missing', () => {
  expect(matchRoutes(built.routes, '/settings/general')?.at(-1)?.route.path).toBe('settings/general');
});

test('the sign-in settings page is a settings route', () => {
  expect(matchRoutes(built.routes, '/settings/sign-in')?.at(-1)?.route.path).toBe('sign-in');
});
