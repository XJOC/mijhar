import { describe, expect, it } from 'vitest';

import type { SignInSettings } from '../../../api/types';
import { draftOf, isChanged, isDomainName, parseDomains, toUpdate, validateSignIn } from './signInInput';

const SAVED: SignInSettings = { auto_create: false, domains: ['a.org', 'x.com'], domains_from_env: false, oidc_configured: true, oidc_google: true, password_enabled: true,
  provider_from_env: true, google_verified: false, has_password: true,
  callback_url: 'https://bi.example.com/api/v1/auth/oidc/callback',
};
const FROM_ENV: SignInSettings = { ...SAVED, domains: ['env.com'], domains_from_env: true };

describe('parseDomains', () => {
  it('reads one per line, and also commas and spaces, in lowercase and without the @', () => {
    expect(parseDomains(' X.com\n@y.org, z.net  w.io;v.co\r\n')).toEqual(['x.com', 'y.org', 'z.net', 'w.io', 'v.co']);
  });

  it('keeps each once, in the order typed, and nothing from blank lines', () => {
    expect(parseDomains('b.com\n\n a.com \nB.com')).toEqual(['b.com', 'a.com']);
    expect(parseDomains('  \n ')).toEqual([]);
  });
});

describe('isDomainName', () => {
  it('takes a dotted name of letters, digits and inner hyphens', () => {
    for (const name of ['x.com', 'mail.x-y.co.uk', 'a1.b2']) {
      expect(isDomainName(name)).toBe(true);
    }
  });

  it('refuses what would match no address', () => {
    const bad = ['x', 'x..com', '-x.com', 'x-.com', 'x.com/a', 'http://x.com', 'a@x.com', '*.x.com', 'exämple.com', `${'a'.repeat(64)}.com`, 'x.com.'];
    for (const name of bad) {
      expect(isDomainName(name), name).toBe(false);
    }
  });
});

describe('validateSignIn', () => {
  it('has nothing to say about a list and a switch that agree', () => {
    expect(validateSignIn({ text: 'x.com', autoCreate: true }, SAVED)).toEqual({});
    expect(validateSignIn({ text: '', autoCreate: false }, SAVED)).toEqual({});
  });

  it('will not turn the switch on with no domain, typed or in the server file', () => {
    expect(validateSignIn({ text: ' \n', autoCreate: true }, SAVED)).toEqual({ autoCreate: 'signin.needs_domains' });
    expect(validateSignIn({ text: '', autoCreate: true }, FROM_ENV)).toEqual({});
  });

  it('names a line that is not a domain, and a list that is too long', () => {
    expect(validateSignIn({ text: 'x.com\nnot a domain', autoCreate: false }, SAVED)).toEqual({ domains: 'signin.domain_invalid' });
    const many = Array.from({ length: 51 }, (_, n) => `d${String(n)}.com`).join('\n');
    expect(validateSignIn({ text: many, autoCreate: false }, SAVED)).toEqual({ domains: 'signin.domains_many' });
  });

  it('does not check a list the server file sets', () => {
    expect(validateSignIn({ text: 'not a domain', autoCreate: true }, FROM_ENV)).toEqual({});
  });
});

describe('toUpdate', () => {
  it('sends the switch and the domains typed', () => {
    expect(toUpdate({ text: 'Y.org\nx.com', autoCreate: true }, SAVED)).toEqual({ auto_create: true, domains: ['y.org', 'x.com'] });
  });

  it('sends the list in force when the server file sets it, whatever was typed', () => {
    expect(toUpdate({ text: 'other.com', autoCreate: true }, FROM_ENV)).toEqual({ auto_create: true, domains: ['env.com'] });
  });

  it('is nothing while something is wrong', () => {
    expect(toUpdate({ text: '', autoCreate: true }, SAVED)).toBeNull();
  });
});

describe('isChanged', () => {
  it('compares the domains as a list, not as the text typed', () => {
    expect(isChanged(draftOf(SAVED), SAVED)).toBe(false);
    expect(isChanged({ text: 'A.org, x.com', autoCreate: false }, SAVED)).toBe(false);
    expect(isChanged({ text: 'x.com', autoCreate: false }, SAVED)).toBe(true);
    expect(isChanged({ text: 'a.org\nx.com', autoCreate: true }, SAVED)).toBe(true);
  });

  it('looks at the switch alone when the server file sets the list', () => {
    expect(isChanged({ text: 'other.com', autoCreate: false }, FROM_ENV)).toBe(false);
    expect(isChanged({ text: 'env.com', autoCreate: true }, FROM_ENV)).toBe(true);
  });
});

it('never sends the read-only provider or local sign-in policy on save', () => {
  const only = { ...SAVED, password_enabled: false };
  expect(toUpdate({ text: 'x.com', autoCreate: true }, only)).toEqual({ auto_create: true, domains: ['x.com'] });
});
