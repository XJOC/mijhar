import { describe, expect, test } from 'vitest';

import table from '../../../../crates/bi-server/tests/fixtures/identity_vectors.json';
import { normalizeHex, parseHex } from './colorMath';
import { brandTokens, checkColors, secondFills } from './derive';

// The server's own table: the browser calculation and the Rust one must give
// the same tokens, fills and refusals for every case.
describe('the shared identity vectors', () => {
  test('there are as many as the server holds itself to', () => {
    expect(table.cases.length).toBeGreaterThanOrEqual(30);
  });

  test.each(table.cases)('$name', (vector) => {
    const got = checkColors(vector.primary, vector.second, 'follow');
    if ('error' in got) {
      expect(got.error).toBe(vector.error);
      expect(vector.second_fills).toBeNull();
    } else {
      expect(vector.error).toBeNull();
      expect(got.tokens).toEqual(vector.tokens);
      expect(got.fills).toEqual(vector.second_fills);
    }
  });

  test('a refused second colour still shows the brand tokens', () => {
    const refused = table.cases.filter((vector) => vector.error?.startsWith('identity_second_color') === true);
    expect(refused.length).toBeGreaterThanOrEqual(5);
    for (const vector of refused) {
      const brand = vector.primary === null ? null : parseHex(vector.primary);
      expect(brand === null ? null : brandTokens(brand), vector.name).toEqual(vector.tokens);
    }
  });
});

test('the second colour is not judged while charts use the fixed palette', () => {
  expect(checkColors('#2747A8', '#2747A8', 'follow')).toEqual({ error: 'identity_second_color_close' });
  expect(checkColors('#2747A8', '#2747A8', 'fixed')).toMatchObject({ fills: null });
  // It must still be a colour.
  expect(checkColors('#2747A8', 'blue', 'fixed')).toEqual({ error: 'identity_color_invalid' });
});

test('beside Mijhar colour the second one is judged against its two fills', () => {
  expect(secondFills('#B8862B', null)).toEqual({ dark: '#B8862B', light: '#B58428' });
  expect(secondFills('#4CB5D5', null)).toBe('identity_second_color_close');
});

test('a colour field takes the short form and no sign, and sends #RRGGBB', () => {
  expect(normalizeHex('2747a8')).toBe('#2747A8');
  expect(normalizeHex(' #abc ')).toBe('#AABBCC');
  expect(normalizeHex('ABC')).toBe('#AABBCC');
  for (const text of ['', '#', '#2747A8FF', '#GGG', '12345', 'rgb(0,0,0)']) {
    expect(normalizeHex(text), text).toBeNull();
  }
});
