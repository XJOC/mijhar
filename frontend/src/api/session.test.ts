import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { endSession } from './session';

const client = new QueryClient();
const replace = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { location: { replace } });
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  replace.mockClear();
});

test('a refusal that arrives while the sign-in page loads does not start that load over', () => {
  endSession(client, '/dashboards/1');
  endSession(client, '/dashboards/1');
  expect(replace.mock.calls).toEqual([['/login?return_to=%2Fdashboards%2F1']]);
});

test('signing out brings nobody back to the page they left, even when a late request is refused', () => {
  endSession(client);
  endSession(client, '/dashboards/1');
  expect(replace.mock.calls).toEqual([['/login']]);
});

test('whoever stayed with unsaved work is sent to sign in at their next try', () => {
  endSession(client, '/cards/5/edit');
  vi.runAllTimers();
  client.setQueryData(['widgets', 5], 'on screen');
  endSession(client, '/cards/5/edit');
  expect(replace).toHaveBeenCalledTimes(2);
  expect(client.getQueryData(['widgets', 5])).toBeUndefined();
});
