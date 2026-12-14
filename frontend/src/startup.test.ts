import { expect, test } from 'vitest';

import { initialScreen } from './startup';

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
