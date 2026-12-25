import { expect, test } from 'vitest';

import type { Identity } from '../../api/identity';
import { t } from '../../i18n';
import { brandParts, tabIconHref } from './brand';
import { identityCss, FIXED_SERIES } from './identityStyle';

const square = { url: '/api/v1/identity/logo/light?v=1', width: 64, height: 64, wide: false };
const dark = { ...square, url: '/api/v1/identity/logo/dark?v=2' };
const mijhar: Identity = {
  product_name: t('identity.default_name'),
  primary_color: null,
  second_color: null,
  chart_mode: 'follow',
  currency: 'SAR',
  tokens: null,
  logos: { light: null, dark: null },
};

test('Mijhar has its mark and its own name, and a client has neither', () => {
  expect(brandParts(mijhar, 'dark')).toEqual({ name: t('app.name'), logo: null, mark: true });
  expect(brandParts({ ...mijhar, primary_color: '#2747A8' }, 'dark').mark).toBe(false);
  expect(brandParts({ ...mijhar, product_name: 'Rawasi' }, 'dark')).toEqual({ name: 'Rawasi', logo: null, mark: false });
});

test('the dark theme takes the dark logo when there is one', () => {
  const logos = { light: square, dark };
  expect(brandParts({ ...mijhar, logos }, 'dark').logo).toBe(dark);
  expect(brandParts({ ...mijhar, logos }, 'light').logo).toBe(square);
  expect(brandParts({ ...mijhar, logos: { light: square, dark: null } }, 'dark').logo).toBe(square);
});

test('the tab icon follows the rule the server writes the page with', () => {
  expect(tabIconHref(mijhar)).toBe('/favicon.svg');
  expect(tabIconHref({ ...mijhar, logos: { light: square, dark: null } })).toBe(square.url);
  const letter = tabIconHref({ ...mijhar, product_name: 'Rawasi' });
  expect(letter).toMatch(/^\/identity-icon\.svg\?v=/);
  expect(tabIconHref({ ...mijhar, product_name: 'Rawasi', primary_color: '#2747A8' })).not.toBe(letter);
  expect(tabIconHref({ ...mijhar, product_name: 'Rawasi', logos: { light: { ...square, wide: true }, dark: null } })).toBe(letter);
});

test('the style element holds the tokens of both themes, and the series only where they differ', () => {
  expect(identityCss(null, null)).toBe('');
  const tokens = {
    dark: { accent: '#486ED3', accent_text: '#648DF5', on_accent: '#FFFFFF' },
    light: { accent: '#2747A8', accent_text: '#2747A8', on_accent: '#FFFFFF' },
  };
  expect(identityCss(tokens, null)).toBe(
    ":root{--color-accent:#486ED3;--color-accent-text:#648DF5;--color-on-accent:#FFFFFF}:root[data-theme='light'],[data-theme='light']{--color-accent:#2747A8;--color-accent-text:#2747A8;--color-on-accent:#FFFFFF}",
  );
  // The fixed palette over Mijhar's own colour: series alone, in both themes.
  const fixed = identityCss(null, FIXED_SERIES);
  expect(fixed.match(/--color-series-1:var\(--color-chart-1\)/g)).toHaveLength(2);
  expect(fixed).not.toContain('--color-accent:');
});
