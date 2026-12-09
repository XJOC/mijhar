import { expect, test } from 'vitest';

import { displayState } from './alertState';

test('a paused alert shows as paused whatever its last check said', () => {
  expect(displayState({ paused: true, state: 'met' })).toBe('paused');
  expect(displayState({ paused: false, state: 'met' })).toBe('met');
  expect(displayState({ paused: false, state: 'failed' })).toBe('failed');
  expect(displayState({ paused: false, state: 'new' })).toBe('new');
  expect(displayState({ paused: false, state: 'ok' })).toBe('ok');
});

test('a manual check in flight shows as checking, even over paused', () => {
  expect(displayState({ paused: false, state: 'ok' }, true)).toBe('checking');
  expect(displayState({ paused: true, state: 'ok' }, true)).toBe('checking');
});
