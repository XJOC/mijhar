import { describe, expect, it } from 'vitest';

import { loginPageUrl, oidcStartUrl } from './loginUrls';

/** What the login page reads back from its own address, as useSearchParams does. */
function returnToOf(url: string): string | null {
  return new URL(url, 'http://localhost').searchParams.get('return_to');
}

describe('loginPageUrl', () => {
  it('keeps a path with its query', () => {
    const url = loginPageUrl('/dashboards/3?city=x&from=2024-01-01');
    expect(url).toBe('/login?return_to=%2Fdashboards%2F3%3Fcity%3Dx%26from%3D2024-01-01');
    expect(returnToOf(url)).toBe('/dashboards/3?city=x&from=2024-01-01');
  });

  it('keeps Arabic text, raw or already percent-encoded by the browser', () => {
    for (const path of ['/dashboards/3?city=الرياض', `/dashboards/3?city=${encodeURIComponent('الرياض')}`]) {
      expect(returnToOf(loginPageUrl(path))).toBe(path);
    }
  });

  it('sends nothing without a path, for the login page itself, or for what is not a local path', () => {
    for (const path of [undefined, '', '/login', '/login?error=oidc_failed', 'https://evil.example/x', '//evil.example', '/\\evil.example']) {
      expect(loginPageUrl(path)).toBe('/login');
    }
  });
});

describe('oidcStartUrl', () => {
  it('passes return_to on, encoded once', () => {
    const path = '/dashboards/3?city=الرياض&from=2024-01-01';
    const url = oidcStartUrl(path);
    expect(url.startsWith('/api/v1/auth/oidc/start?return_to=')).toBe(true);
    expect(returnToOf(url)).toBe(path);
  });

  it('survives the whole trip from the ended session to the start link', () => {
    const path = `/explore/1/orders?search=${encodeURIComponent('محمد')}`;
    expect(returnToOf(oidcStartUrl(returnToOf(loginPageUrl(path))))).toBe(path);
  });

  it('sends nothing without a usable path', () => {
    for (const path of [null, '', '/login', 'evil.example']) {
      expect(oidcStartUrl(path)).toBe('/api/v1/auth/oidc/start');
    }
  });
});
