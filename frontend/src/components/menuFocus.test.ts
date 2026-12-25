import type { KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { enterMenu, moveMenuFocus } from './menuFocus';

interface RowState {
  disabled?: boolean;
  drawn?: boolean;
}

/** A menu of rows that say when they take the focus. */
function menuOf(rows: Record<string, RowState>) {
  const focused: { row: string; scrollTop: number; still: boolean }[] = [];
  const menu = { scrollTop: 120, querySelectorAll: () => elements, focus: (options?: FocusOptions) => take('menu', options) };
  const take = (row: string, options?: FocusOptions) => focused.push({ row, scrollTop: menu.scrollTop, still: options?.preventScroll === true });
  const elements = Object.entries(rows).map(([row, { disabled = false, drawn = true }]) => ({
    matches: () => disabled,
    getClientRects: () => (drawn ? [{}] : []),
    focus: (options?: FocusOptions) => take(row, options),
  }));
  return { menu: menu as unknown as HTMLElement, elements, focused };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('enterMenu', () => {
  it('returns to the top before focusing the first row that is there to press', () => {
    const { menu, focused } = menuOf({ hidden: { drawn: false }, off: { disabled: true }, copy: {}, trash: {} });
    enterMenu(menu);
    expect(focused).toEqual([{ row: 'copy', scrollTop: 0, still: true }]);
  });

  it('holds the focus itself while its rows are on their way', () => {
    const { menu, focused } = menuOf({});
    enterMenu(menu);
    expect(focused.map(({ row }) => row)).toEqual(['menu']);
  });
});

describe('moveMenuFocus', () => {
  const ROWS = { copy: {}, off: { disabled: true }, move: {}, trash: {} };
  /** The row a key leads to from the one at `from` among `ROWS`, or from the menu itself. */
  function press(key: string, from: number | null) {
    const { menu, elements, focused } = menuOf(ROWS);
    vi.stubGlobal('document', { activeElement: from === null ? menu : elements[from] });
    const preventDefault = vi.fn();
    moveMenuFocus({ key, currentTarget: menu, preventDefault } as unknown as KeyboardEvent<HTMLElement>);
    return { row: focused[0]?.row, kept: preventDefault.mock.calls.length > 0 };
  }

  it('steps to the next row that can be pressed, and wraps at both ends', () => {
    expect(press('ArrowDown', 0)).toEqual({ row: 'move', kept: true });
    expect(press('ArrowUp', 2)).toEqual({ row: 'copy', kept: true });
    expect(press('ArrowDown', 3).row).toBe('copy');
    expect(press('ArrowUp', 0).row).toBe('trash');
  });

  it('starts from the first row, or the last, while no row has the focus', () => {
    expect(press('ArrowDown', null).row).toBe('copy');
    expect(press('ArrowUp', null).row).toBe('trash');
  });

  it('leaves every other key to the browser', () => {
    expect(press('Tab', 0)).toEqual({ row: undefined, kept: false });
  });
});
