import { describe, expect, it } from 'vitest';

import { isBlank, isEmail, isEnvKey, isSlug, parsePositiveInt } from './validate';

describe('isBlank', () => {
  it('treats whitespace alone as blank', () => {
    expect(isBlank('')).toBe(true);
    expect(isBlank(' \t\n')).toBe(true);
    expect(isBlank(' a ')).toBe(false);
  });
});

describe('isEmail', () => {
  it('accepts one @ between two non-empty parts', () => {
    expect(isEmail('a@x.com')).toBe(true);
    expect(isEmail('a@x')).toBe(true);
  });

  it('rejects a missing part, a second @ or whitespace', () => {
    expect(isEmail('@x.com')).toBe(false);
    expect(isEmail('a@')).toBe(false);
    expect(isEmail('ax.com')).toBe(false);
    expect(isEmail('a@b@c')).toBe(false);
    expect(isEmail('a b@x.com')).toBe(false);
    expect(isEmail('a@x.com ')).toBe(false);
  });
});

describe('isSlug', () => {
  it('accepts lowercase letters, digits and dashes only', () => {
    expect(isSlug('sales-2024')).toBe(true);
    expect(isSlug('')).toBe(false);
    expect(isSlug('Sales')).toBe(false);
    expect(isSlug('sales_db')).toBe(false);
    expect(isSlug('مبيعات')).toBe(false);
  });
});

describe('isEnvKey', () => {
  it('accepts uppercase letters, digits and underscores only', () => {
    expect(isEnvKey('SALES_DB_URL')).toBe(true);
    expect(isEnvKey('')).toBe(false);
    expect(isEnvKey('sales_db_url')).toBe(false);
    expect(isEnvKey('SALES-DB')).toBe(false);
    expect(isEnvKey('mysql://u:p@h/db')).toBe(false);
  });
});

describe('parsePositiveInt', () => {
  it('reads whole numbers above zero', () => {
    expect(parsePositiveInt('5000')).toBe(5000);
    expect(parsePositiveInt(' 3 ')).toBe(3);
  });

  it('rejects zero, negatives, fractions, text and numbers past the safe range', () => {
    expect(parsePositiveInt('0')).toBeNull();
    expect(parsePositiveInt('-1')).toBeNull();
    expect(parsePositiveInt('1.5')).toBeNull();
    expect(parsePositiveInt('1e3')).toBeNull();
    expect(parsePositiveInt('')).toBeNull();
    expect(parsePositiveInt('abc')).toBeNull();
    expect(parsePositiveInt('9007199254740993')).toBeNull();
  });
});
