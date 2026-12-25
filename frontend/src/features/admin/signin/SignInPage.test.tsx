import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { SignInSettings } from '../../../api/types';
import { t } from '../../../i18n';
import { adminKeys } from '../adminQueries';
import { GoogleClientForm } from './GoogleClientForm';
import { SignInPage } from './SignInPage';

/** Google and passwords, set up from the server's file. */
const SERVER: SignInSettings = {
  auto_create: true, domains: ['a.org', 'x.com'], domains_from_env: false, oidc_configured: true, oidc_google: true, password_enabled: true,
  provider_from_env: true, google_verified: false, has_password: true,
  callback_url: 'https://bi.example.com/api/v1/auth/oidc/callback',
};
/** The same, set up on this page. */
const HERE: SignInSettings = { ...SERVER, provider_from_env: false };
const PASSWORDS_ONLY: SignInSettings = { ...HERE, oidc_configured: false, oidc_google: false };
const TRIAL = '/api/v1/auth/oidc/start?return_to=%2Fsettings%2Fsign-in';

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
  expect(html).not.toContain('<button');
  expect(html).not.toContain('<dl');
});

test('where passwords are the only way in, connecting Google is the one thing to press', () => {
  const html = render(PASSWORDS_ONLY);
  expect(html).toContain(t('signin.on'));
  expect(html).toContain(t('signin.not_connected'));
  expect(html.match(/<button/g)).toHaveLength(1);
  expect(html).toContain(t('signin.connect'));
  // What rules the provider's sign-in alone is named, and comes once there is one.
  expect(html).toContain(t('signin.oidc_off'));
  expect(html).not.toContain(`>${t('signin.domains_title')}</dt>`);
  expect(html).not.toContain(`>${t('signin.auto_title')}</dt>`);
  expect(html).not.toContain('OIDC_');
});

test('each way in says for itself whether it is on', () => {
  const cases = [
    [true, true, 'signin.google_title'],
    [true, false, 'signin.google_title'],
    [false, true, 'signin.provider'],
    [false, false, 'signin.provider'],
  ] as const;
  for (const [google, password, label] of cases) {
    const html = render({ ...SERVER, oidc_google: google, password_enabled: password });
    expect(html).toContain(`>${t(label)}</dt>`);
    expect(html).toContain(`>${t(password ? 'signin.on' : 'signin.off')}</span>`);
    expect(html).toContain(t('signin.connected'));
    expect(html.includes('OIDC_ONLY=true')).toBe(password);
    if (password) expect(html).toMatch(/<bdi dir="ltr"[^>]*>OIDC_ONLY=true<\/bdi>/);
    else expect(html).toContain(t('signin.only_active'));
  }
});

test('a provider that the server sets is shown as it is, with nothing to change about it', () => {
  const html = render(SERVER);
  expect(html).toContain(t('signin.server_managed'));
  for (const key of ['signin.verify', 'signin.replace', 'signin.disconnect', 'signin.require_google'] as const) {
    expect(html).not.toContain(t(key));
  }
});

test('passwords can be turned off only once the admin has come in through Google in this session', () => {
  const before = render(HERE);
  expect(before).toContain(TRIAL);
  expect(before).toContain(t('signin.verify_help'));
  expect(before).not.toContain(t('signin.require_google'));
  expect(before).not.toContain('OIDC_ONLY');
  const after = render({ ...HERE, google_verified: true });
  expect(after).toContain(t('signin.require_google'));
  expect(after).toContain(t('signin.verified'));
});

test('with Google alone, passwords come back before the connection or the domains can change', () => {
  const only = render({ ...HERE, password_enabled: false });
  expect(only).toContain(t('signin.off'));
  expect(only).toContain(t('signin.allow_password'));
  expect(only).toContain(t('signin.only_help_local'));
  expect(only).not.toContain(t('signin.replace'));
  expect(only).not.toContain(t('signin.disconnect'));
  // A list without the admin's own domain would shut them out, so they show first that they get in.
  expect(only).toContain(t('signin.domains_verify'));
  expect(only).not.toContain(t('signin.change_domains'));
  expect(only).toContain(TRIAL);
  const shown = render({ ...HERE, password_enabled: false, google_verified: true });
  expect(shown).toContain(t('signin.change_domains'));
  expect(shown).not.toContain(t('signin.domains_verify'));
});

test('an admin without a password of their own cannot take Google away', () => {
  const html = render({ ...HERE, has_password: false });
  expect(html).toContain(t('signin.need_password'));
  expect(html).not.toContain(t('signin.disconnect'));
  expect(html).not.toContain(t('signin.replace'));
});

test('shows the domains in force, left to right, and writes over them only when asked', () => {
  const html = render(HERE);
  expect(html).toMatch(/<li dir="ltr"[^>]*>a\.org<\/li><li dir="ltr"[^>]*>x\.com<\/li>/);
  expect(html).toContain(t('signin.change_domains'));
  expect(html).not.toContain('<textarea');
});

test('without a domain every account is let in, and none can be made by itself', () => {
  for (const auto_create of [false, true]) {
    const html = render({ ...HERE, domains: [], auto_create });
    expect(html).toContain(t('signin.any_email'));
    expect(html).toContain(t('signin.set_domains'));
    expect(html).toContain(t('signin.auto_off'));
    expect(html).toContain(t('signin.needs_domains'));
    expect(html).not.toContain(`>${t('signin.auto_start')}</button>`);
    // Left on from before, it makes nothing, and can still be turned off.
    expect(html.includes(t('signin.auto_stop'))).toBe(auto_create);
  }
});

test('a list that the server file sets cannot be changed here, and new accounts still can', () => {
  const html = render({ ...SERVER, domains: ['env.com'], domains_from_env: true });
  expect(html).toContain('env.com');
  expect(html).toContain(t('signin.domains_env'));
  expect(html).not.toContain(t('signin.change_domains'));
  expect(html).toContain(t('signin.auto_stop'));
});

test('says what becomes of someone without an account, and what a new account sees', () => {
  const on = render(HERE);
  expect(on).toContain(t('signin.auto_on'));
  expect(on).toContain(t('signin.auto_hint'));
  expect(on).toContain(t('signin.auto_warning'));
  const off = render({ ...HERE, auto_create: false });
  expect(off).toContain(t('signin.auto_off'));
  expect(off).toContain(`>${t('signin.auto_start')}</button>`);
  expect(off).toContain(t('signin.auto_hint'));
  expect(off).not.toContain(t('signin.auto_warning'));
});

test('the steps to connect Google show the whole address to copy, and never a saved secret', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <GoogleClientForm callback={HERE.callback_url} replacing onCancel={() => {}} onSaved={() => {}} />
    </QueryClientProvider>,
  );
  expect(html).toMatch(/<bdi dir="ltr"[^>]*>https:\/\/bi\.example\.com\/api\/v1\/auth\/oidc\/callback<\/bdi>/);
  expect(html.match(/<li>/g)).toHaveLength(3);
  expect(html).toContain('type="password"');
  expect(html).not.toContain('value=');
});
