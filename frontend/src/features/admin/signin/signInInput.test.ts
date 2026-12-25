import { describe, expect, it } from 'vitest';

import { domainsError, isDomainName, parseDomains } from './signInInput';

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

describe('domainsError', () => {
  it('has nothing to say about domains that can be sent, nor about none while no account is made by itself', () => {
    expect(domainsError(['x.com'], true)).toBeUndefined();
    expect(domainsError([], false)).toBeUndefined();
  });

  it('keeps one domain while accounts are made by themselves', () => {
    expect(domainsError(parseDomains(' \n'), true)).toBe('signin.domains_needed');
  });

  it('names a line that is not a domain, and a list that is too long', () => {
    expect(domainsError(parseDomains('x.com\nnot a domain'), false)).toBe('signin.domain_invalid');
    expect(domainsError(Array.from({ length: 51 }, (_, n) => `d${String(n)}.com`), false)).toBe('signin.domains_many');
  });
});
