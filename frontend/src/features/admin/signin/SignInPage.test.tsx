import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { SignInSettings } from '../../../api/types';
import { t } from '../../../i18n';
import { adminKeys } from '../adminQueries';
import { SignInPage } from './SignInPage';

const SAVED: SignInSettings = { auto_create: true, domains: ['a.org', 'x.com'], domains_from_env: false, oidc_configured: true };

function render(settings: SignInSettings | null): string {
  const client = new QueryClient();
  if (settings !== null) {
    client.setQueryData(adminKeys.signIn, settings);
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SignInPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('waits for the saved settings and offers nothing to change meanwhile', () => {
  const html = render(null);
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain('<textarea');
  expect(html).not.toContain('type="checkbox"');
});

test('shows the saved domains one to a line, left to right, and the switch as saved', () => {
  const html = render(SAVED);
  expect(html).toContain('>a.org\nx.com</textarea>');
  expect(html).toMatch(/<textarea[^>]*dir="ltr"/);
  expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*checked=""/);
  expect(html).toContain(t('signin.auto_label'));
  expect(html).not.toContain(t('signin.oidc_off'));
  expect(html).not.toContain(t('signin.needs_domains'));
});

test('the switch cannot be started while no domain is listed, and says why', () => {
  const html = render({ ...SAVED, auto_create: false, domains: [] });
  expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*disabled=""/);
  expect(html).toContain(t('signin.needs_domains'));
});

test('a list the server file sets is shown as read-only text, with the reason', () => {
  const html = render({ ...SAVED, domains: ['env.com'], domains_from_env: true });
  expect(html).not.toContain('<textarea');
  expect(html).toContain('env.com');
  expect(html).toContain(t('signin.domains_env'));
  expect(html).toContain(t('signin.domains_env_label'));
  // The switch still works: the list in force is not empty.
  expect(html).not.toMatch(/<input[^>]*type="checkbox"[^>]*disabled=""/);
});

test('says so when the server has no identity provider yet, and still lets the admin save', () => {
  const html = render({ ...SAVED, oidc_configured: false });
  expect(html).toContain(t('signin.oidc_off'));
  expect(html).toContain('<textarea');
});
