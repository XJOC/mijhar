import { expect, it } from 'vitest';

import { LANGUAGES } from './languages';

it('offers each language code only once', () => {
  const codes = LANGUAGES.map(({ code }) => code);
  expect(new Set(codes).size).toBe(codes.length);
});
