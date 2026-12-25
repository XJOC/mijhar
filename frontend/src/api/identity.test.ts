import { expect, test } from 'vitest';

import type { Identity, IdentityInput, IdentityLogos } from './identity';

// The type check is the test here: it holds the shapes the server's own tests expect.
test('Mijhar has no tokens and no logos, and a client identity has both themes', () => {
  const mijhar = {
    product_name: 'مِجهَر',
    primary_color: null,
    second_color: null,
    chart_mode: 'follow',
  currency: 'SAR',
    tokens: null,
    logos: { light: null, dark: null },
  } satisfies Identity;
  const logos = {
    light: { url: '/api/v1/identity/logo/light?v=0', width: 512, height: 128, wide: true },
    dark: null,
  } satisfies IdentityLogos;
  const input = { product_name: 'ours', primary_color: '#2747A8', second_color: null, chart_mode: 'fixed', currency: 'USD' } satisfies IdentityInput;
  const client = {
    ...input,
    tokens: {
      dark: { accent: '#486ED3', accent_text: '#648DF5', on_accent: '#FFFFFF' },
      light: { accent: '#2747A8', accent_text: '#2747A8', on_accent: '#FFFFFF' },
    },
    logos,
  } satisfies Identity;
  expect([mijhar, client].map((identity) => identity.tokens === null)).toEqual([true, false]);
});
