import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { holdClick } from './menuPlacement';

let page: EventTarget;
const click = () => {
  const event = new Event('click', { cancelable: true });
  page.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => {
  page = new EventTarget();
  vi.stubGlobal('window', page);
});

afterEach(() => vi.unstubAllGlobals());

test('the click of the press that closed a menu goes nowhere, and the one after it does', () => {
  holdClick();
  expect(click()).toBe(true);
  expect(click()).toBe(false);
});

test.each(['pointercancel', 'pointerdown'])('a press that ends without a click holds nothing back: %s', (end) => {
  holdClick();
  page.dispatchEvent(new Event(end));
  expect(click()).toBe(false);
});
