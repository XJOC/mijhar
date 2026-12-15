import { expect, test, vi } from 'vitest';

import { initialScreen, warmDashboardFont } from './startup';

test('only direct visits to the supported screens warm their code', () => {
  expect(initialScreen('/')).toBe('home');
  expect(initialScreen('/login')).toBe('login');
  expect(initialScreen('/dashboards/42')).toBe('dashboard');
  expect(initialScreen('/dashboards/42/arrange/')).toBe('dashboard');
});

test.each(['/p/example', '/setup', '/settings', '/dashboards', '/dashboards/1/rows', '/dashboards/1/edit'])(
  '%s does not preload a private dashboard or a login screen',
  (path) => expect(initialScreen(path)).toBeUndefined(),
);

test('only an Arabic dashboard warms the page font, even if that font fails to load', () => {
  const load = vi.fn().mockRejectedValue(new Error('Offline'));
  const documentElement = { lang: 'en' };
  vi.stubGlobal('document', { documentElement, body: {}, fonts: { load } });
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: 'Page, Fallback' }));
  try {
    warmDashboardFont('dashboard');
    documentElement.lang = 'ar';
    warmDashboardFont('home');
    warmDashboardFont('login');
    expect(load).not.toHaveBeenCalled();
    warmDashboardFont('dashboard');
    expect(load).toHaveBeenCalledExactlyOnceWith('1em Page, Fallback', '\u0645');
  } finally {
    vi.unstubAllGlobals();
  }
});
