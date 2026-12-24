import { afterEach, expect, test, vi } from 'vitest';

import { capturePosition, restorePosition } from './boardReturnFocus';

function reading() {
  const page = { scrollTop: 640 };
  const board = { scrollTop: 920 };
  const table = { scrollTop: 360, scrollLeft: -120 };
  const heading = { tabIndex: 0, closest: () => board, focus: vi.fn() };
  const other = { dataset: { value: 'جدة', column: 'region' }, focus: vi.fn() };
  const match = Object.assign(new EventTarget(), {
    dataset: { value: 'جدة', column: 'city' }, focus: vi.fn(),
    classList: { add: vi.fn(), remove: vi.fn() },
  });
  const buttons = [other];
  const card = {
    querySelectorAll: () => buttons,
    querySelector: (selector: string) => selector === 'table' ? { parentElement: table } : null,
  };
  const main = {};
  const doc = Object.assign(new EventTarget(), {
    scrollingElement: page,
    querySelector: (selector: string) => selector === 'main h1' ? heading : selector === 'main' ? main : card,
  });
  vi.stubGlobal('document', doc);
  vi.useFakeTimers();
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  let notify = () => { /* Empty until the board needs to wait. */ };
  const disconnect = vi.fn();
  vi.stubGlobal('MutationObserver', class {
    constructor(fn: () => void) { notify = fn; }
    observe = vi.fn();
    disconnect = disconnect;
  });
  const position = capturePosition(8);
  page.scrollTop = board.scrollTop = table.scrollTop = table.scrollLeft = 0;
  const mark = { cardId: 8, column: 'city', value: 'جدة' };
  const stop = restorePosition({ mark, position });
  return { page, board, table, heading, other, match, buttons, stop, disconnect, render: () => notify() };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('restores mobile, desktop and table offsets before focusing the matching virtual cell', () => {
  const ui = reading();
  expect([ui.page.scrollTop, ui.board.scrollTop, ui.table.scrollTop, ui.table.scrollLeft]).toEqual([640, 920, 360, -120]);
  expect(ui.other.focus).not.toHaveBeenCalled();
  ui.buttons.push(ui.match);
  ui.render();
  expect(ui.match.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  expect(ui.disconnect).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5000);
  expect(ui.heading.focus).not.toHaveBeenCalled();
});

test('a missing mark falls back to the heading, never an unrelated mark', () => {
  const ui = reading();
  vi.advanceTimersByTime(5000);
  expect(ui.heading.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  expect(ui.other.focus).not.toHaveBeenCalled();
  expect(ui.disconnect).toHaveBeenCalledOnce();
});

test('leaving while results load cancels the pending heading fallback', () => {
  const ui = reading();
  ui.stop?.();
  vi.advanceTimersByTime(5000);
  expect(ui.heading.focus).not.toHaveBeenCalled();
  expect(ui.disconnect).toHaveBeenCalledOnce();
});

test('a touch return keeps a visible focus indicator until focus leaves the mark', () => {
  const ui = reading();
  const target = ui.match;
  ui.buttons.push(target);
  ui.render();
  expect(target.classList.add).toHaveBeenCalledWith('outline-2', 'outline-accent', '-outline-offset-2');
  target.dispatchEvent(new Event('blur'));
  expect(target.classList.remove).toHaveBeenCalledWith('outline-2', 'outline-accent', '-outline-offset-2');
});
