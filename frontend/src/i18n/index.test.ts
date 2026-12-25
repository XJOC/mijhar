import { describe, expect, it } from 'vitest';

import { chooseLanguage, plural } from '.';
import { LANGUAGES, withFallback } from './languages';

describe('plural', () => {
  const rows = (count: number) => plural('explorer.rows_about', count, String(count));

  it('picks the Arabic form for each count', () => {
    expect(rows(0)).toBe('لا صفوف تقريباً');
    expect(rows(1)).toBe('نحو صف واحد');
    expect(rows(2)).toBe('نحو صفين');
    expect(rows(3)).toBe('نحو 3 صفوف');
    expect(rows(11)).toBe('نحو 11 صفاً');
    expect(rows(100)).toBe('نحو 100 صف');
  });

  it('writes the count as the caller shows it', () => {
    expect(plural('explorer.rows_about', 1200, '1,200')).toBe('نحو 1,200 صف');
  });
});

describe('chooseLanguage', () => {
  it('prefers the saved choice, then the browser, then English', () => {
    expect(chooseLanguage('ar', ['xx']).code).toBe('ar');
    expect(chooseLanguage('ar', ['en-GB']).code).toBe('ar');
    expect(chooseLanguage('en', ['ar-SA']).code).toBe('en');
    expect(chooseLanguage(null, ['xx-YY', 'ar-SA']).code).toBe('ar');
    expect(chooseLanguage(null, ['en-GB', 'ar']).code).toBe('en');
    expect(chooseLanguage('zz', ['xx']).code).toBe('en');
    expect(chooseLanguage(null, []).code).toBe('en');
  });

  it('gives the default language its own direction', () => {
    expect(chooseLanguage(null, ['xx']).dir).toBe('ltr');
    expect(chooseLanguage(null, ['ar']).dir).toBe('rtl');
  });
});

describe('withFallback', () => {
  it('shows English for a key the language lacks', () => {
    const merged = withFallback({ a: 'one', b: 'two' }, { a: 'uno' });
    expect(merged).toEqual({ a: 'uno', b: 'two' });
  });
});

const files = import.meta.glob<Record<string, string>>('./*.json', { import: 'default' });

describe('a language file as the page loads it', () => {
  it.each(LANGUAGES.map(({ code }) => code))('%s has a text for every key', async (code) => {
    const english = Object.keys((await files['./en.json']?.()) ?? {});
    const loaded = (await files[`./${code}.json`]?.()) ?? {};
    // A language may hold more plural forms than English has.
    expect(english.filter((key) => !Object.hasOwn(loaded, key))).toEqual([]);
    expect(english.length).toBeGreaterThan(0);
  });

  it('keeps the words a partial language does have', async () => {
    const german = await files['./de.json']?.();
    expect(german?.['action.home']).not.toBe((await files['./en.json']?.())?.['action.home']);
  });
});
