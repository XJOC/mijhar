import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { SignInSettings } from '../../../api/types';
import { t } from '../../../i18n';
import { adminKeys } from '../adminQueries';
import { SignInPage } from './SignInPage';

const SAVED: SignInSettings = { auto_create: true, domains: ['a.org', 'x.com'], domains_from_env: false, oidc_configured: true, oidc_google: true, password_enabled: true,
  provider_from_env: true, google_verified: false, has_password: true,
  callback_url: 'https://bi.example.com/api/v1/auth/oidc/callback',
};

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
  const html = render({ ...SAVED, oidc_configured: false, oidc_google: false, provider_from_env: false });
  expect(html).toContain(t('signin.oidc_off'));
  expect(html).toContain('<textarea');
});

test('the method comes from the server independently of domain and account creation settings', () => {
  const cases = [
    [true, true, 'signin.google_mixed'],
    [true, false, 'signin.google_only'],
    [false, true, 'signin.provider_mixed'],
    [false, false, 'signin.provider_only'],
  ] as const;
  for (const [google, password, label] of cases) {
    const html = render({ ...SAVED, oidc_google: google, password_enabled: password });
    expect(html).toContain(t(label));
    expect(html.includes('OIDC_ONLY=true')).toBe(password);
    if (password) expect(html).toMatch(/<bdi dir="ltr"[^>]*>OIDC_ONLY=true<\/bdi>/);
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
  }
});

test('password-only installations and Google without a domain restriction have distinct guidance', () => {
  const local = render({ ...SAVED, oidc_configured: false, oidc_google: false, provider_from_env: false });
  expect(local).toContain(t('signin.local_only'));
  expect(local).not.toContain('OIDC_ONLY=true');
  const open = render({ ...SAVED, domains: [], auto_create: false, password_enabled: false });
  expect(open).toContain(t('signin.google_unrestricted'));
  expect(render(SAVED)).not.toContain(t('signin.google_unrestricted'));
});

const MANAGED_HERE: SignInSettings = { ...SAVED, provider_from_env: false };

test('new installations offer Google setup without showing a server variable or saved credentials', () => {
  const html = render({ ...MANAGED_HERE, oidc_configured: false, oidc_google: false });
  expect(html).toContain(t('signin.connect'));
  expect(html).not.toContain('OIDC_');
  expect(html).not.toContain(t('signin.require_google'));
  expect(html).not.toContain('type="password"');
});

test('a Google login is required in this session before the option to close local login appears', () => {
  const mixed = render(MANAGED_HERE);
  expect(mixed).toContain('/api/v1/auth/oidc/start?return_to=%2Fsettings%2Fsign-in');
  expect(mixed).not.toContain(t('signin.require_google'));
  expect(mixed).not.toContain('OIDC_ONLY');
  const confirmed = render({ ...MANAGED_HERE, google_verified: true });
  expect(confirmed).toContain(t('signin.require_google'));
  expect(confirmed).toContain(t('signin.verified'));
});

test('Google-only admins can reopen passwords before editing the provider', () => {
  const only = render({ ...MANAGED_HERE, password_enabled: false });
  expect(only).toContain(t('signin.allow_password'));
  expect(only).not.toContain(t('signin.replace'));
  expect(only).not.toContain(t('signin.disconnect'));
  const noPassword = render({ ...MANAGED_HERE, has_password: false });
  expect(noPassword).toContain(t('signin.need_password'));
  expect(noPassword).not.toContain(t('signin.disconnect'));
  expect(noPassword).not.toContain(t('signin.replace'));
});

test('the server-managed provider stays read-only', () => {
  const html = render(SAVED);
  expect(html).toContain(t('signin.server_managed'));
  expect(html).not.toContain(t('signin.disconnect'));
  expect(html).not.toContain(t('signin.verify'));
});
