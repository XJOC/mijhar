import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';

import { txt } from '../features/export/pdf/html';
import { currencyMark } from '../features/export/pdf/sign';
import { Amount, DraftCurrency } from './Amount';
import { CURRENCIES, currency, currencyName, currencySign, namedCurrencies, setCurrency, signEm, writtenUnit } from './currency';

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  return () => vi.unstubAllGlobals();
});

test('amounts are in riyals until the page says otherwise', () => {
  expect(currency()).toBe('SAR');
  expect(renderToStaticMarkup(<Amount>5</Amount>)).toContain('<svg');
  setCurrency('USD');
  const html = renderToStaticMarkup(<Amount>5</Amount>);
  expect(html).toContain(`aria-label="${currencyName('USD')}">$</bdi>`);
  expect(html).not.toContain('<svg');
  expect(writtenUnit()).toBe(currencyName('USD'));
});

test('a preview shows its draft currency over the saved one', () => {
  expect(renderToStaticMarkup(<DraftCurrency value="EUR"><Amount>5</Amount></DraftCurrency>)).toContain('>€</bdi>');
});

test('a bare sign belongs to one currency, and the others that share it say which they are', () => {
  expect(['USD', 'EUR', 'GBP', 'JPY', 'TRY', 'INR'].map(currencySign)).toEqual(['$', '€', '£', '¥', '₺', '₹']);
  expect(currencySign('CAD')).toBe('CA$');
  const bare = CURRENCIES.filter((code) => ['$', '£', '¥'].includes(currencySign(code)));
  expect(bare.sort()).toEqual(['GBP', 'JPY', 'USD']);
});

test('every currency is listed once with a name, a sign free of direction marks, and room for it', () => {
  expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
  expect(namedCurrencies()).toHaveLength(CURRENCIES.length);
  for (const code of CURRENCIES) {
    setCurrency(code);
    expect(currencyName(code), code).not.toBe(code);
    expect(currencySign(code), code).toMatch(/^\P{Cf}+$/u);
    expect(signEm(), code).toBeGreaterThan(0.5);
  }
});

test('a PDF writes the letters of a sign its fonts do not have', () => {
  const marked = (code: string) => {
    setCurrency(code);
    return String(currencyMark('#000', 12));
  };
  expect(marked('EUR')).toContain(String(txt('€')));
  expect(marked('TRY')).toContain('TRY');
  expect(marked('SAR')).toContain('<svg');
});
