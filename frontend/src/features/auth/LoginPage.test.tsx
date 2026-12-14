import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { AuthMethods } from '../../api/types';
import { t } from '../../i18n';
import { LoginPage } from './LoginPage';

function page(methods: AuthMethods, url = '/login') {
  const client = new QueryClient();
  client.setQueryData(['auth', 'methods'], methods);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <LoginPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('provider-only sign-in preserves the destination and displays provider errors without a password form', () => {
  const html = page({ setup: false, oidc: true, password: false }, '/login?return_to=%2Fdashboards%2F3&error=email_domain_not_allowed');
  expect(html).toContain('/auth/oidc/start?return_to=%2Fdashboards%2F3');
  expect(html).toContain(t('login.oidc_only'));
  expect(html).toContain('role="alert"');
  expect(html).not.toContain('<form');
  expect(html).not.toContain('type="password"');
});

test('local sign-in shows the form and only offers the provider when configured', () => {
  for (const oidc of [false, true]) {
    const html = page({ setup: false, oidc, password: true });
    expect(html).toContain('type="password"');
    expect(html.includes('/auth/oidc/start')).toBe(oidc);
  }
});
