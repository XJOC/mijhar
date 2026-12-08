import { afterEach, describe, expect, it, vi } from 'vitest';

import { joinList, joinWith } from './list';

describe('joinWith', () => {
  it('joins with the language own conjunction', () => {
    expect(joinWith('ar', ['أ', 'ب'])).toBe('أ وب');
    expect(joinWith('ar', ['أ', 'ب', 'ج'])).toBe('أ وب وج');
    expect(joinWith('en', ['a', 'b'])).toBe('a and b');
    expect(joinWith('en', ['a', 'b', 'c'])).toBe('a, b, and c');
  });

  it('writes one item as it is, and nothing as empty', () => {
    expect(joinWith('en', ['a'])).toBe('a');
    expect(joinWith('ar', [])).toBe('');
  });
});

describe('joinList', () => {
  it('follows the page language, which the tests pin to Arabic', () => {
    expect(joinList(['a', 'b'])).toBe('a وb');
  });
});

describe('sizeWords', () => {
  afterEach(() => {
    vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
    vi.resetModules();
  });

  it('writes a card size in Arabic', async () => {
    const { sizeWords } = await import('./list');
    expect(sizeWords(3, 2)).toBe('3 من 4 أعمدة وصفان');
  });

  it('writes it in English with no Arabic left in it', async () => {
    vi.stubGlobal('navigator', { languages: ['en'], language: 'en' });
    vi.resetModules();
    const { sizeWords } = await import('./list');
    expect(sizeWords(2, 2)).toBe('2 of 4 columns and 2 rows');
  });
});
