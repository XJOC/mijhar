import { describe, expect, it } from 'vitest';

import { isFindShortcut } from './shortcut';

const press = (extra: Partial<Parameters<typeof isFindShortcut>[0]>) => ({
  key: 'k',
  code: 'KeyK',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...extra,
});

describe('the search shortcut', () => {
  it('is ⌘K on Apple and Ctrl K elsewhere', () => {
    expect(isFindShortcut(press({ metaKey: true }), true)).toBe(true);
    // Ctrl K in a Mac text field cuts the line; it stays the field's.
    expect(isFindShortcut(press({ ctrlKey: true }), true)).toBe(false);
    expect(isFindShortcut(press({ ctrlKey: true }), false)).toBe(true);
    expect(isFindShortcut(press({}), false)).toBe(false);
  });

  it('works on an Arabic layout, and not on another Latin letter in that place', () => {
    expect(isFindShortcut(press({ key: 'ن', ctrlKey: true }), false)).toBe(true);
    expect(isFindShortcut(press({ key: 't', ctrlKey: true }), false)).toBe(false);
  });

  it('is not Ctrl Shift K, nor a held key', () => {
    expect(isFindShortcut(press({ ctrlKey: true, shiftKey: true }), false)).toBe(false);
    expect(isFindShortcut(press({ ctrlKey: true, repeat: true }), false)).toBe(false);
  });
});
