import { expect, test } from 'vitest';

import { followSeries, seriesFor } from './series';
import { parseThemes } from './themeTokens';

const DARK = ['#3fa9c9', '#dd7b2e', '#7b93f0', '#c49117', '#e2689a'];

test('Mijhar colour leads and the near cyan slot is left out', () => {
  expect(followSeries('#4CB5D5', null, DARK)).toEqual(['#4CB5D5', '#dd7b2e', '#7b93f0', '#c49117', '#e2689a']);
});

test('the second colour is the second series, and a slot near either is left out', () => {
  // An orange second colour takes out the orange and amber slots, and the cyan one is far enough from navy to fill in.
  expect(followSeries('#4064C8', '#D9772E', DARK)).toEqual(['#4064C8', '#D9772E', '#7b93f0', '#e2689a', '#3fa9c9']);
});

test('near slots come back only when five series have nothing else', () => {
  // The brand is the orange slot itself and the second colour the periwinkle one.
  expect(followSeries('#DD7B2E', '#7B93F0', DARK)).toEqual(['#DD7B2E', '#7B93F0', '#e2689a', '#3fa9c9', '#dd7b2e']);
});

test('the fixed palette ignores the brand', () => {
  const tokens = { dark: { accent: '#4064C8', accent_text: '#5A82E9', on_accent: '#FFFFFF' }, light: { accent: '#2747A8', accent_text: '#2747A8', on_accent: '#FFFFFF' } };
  expect(seriesFor('dark', 'fixed', tokens, null, DARK)).toEqual(DARK);
  expect(seriesFor('dark', 'follow', tokens, null, DARK)[0]).toBe('#4064C8');
  expect(seriesFor('light', 'follow', null, null, DARK)[0]).toBe('#0E7799');
});

test('both themes are read from the tokens file, light over dark', () => {
  const themes = parseThemes(`
    @theme static {
      /* a comment: --color-no: #000000; */
      --color-bg: #101216;
      --color-accent-wash: color-mix(in oklab, var(--color-accent) 15%, transparent);
    }
    [data-theme='light'] {
      --color-bg: #f3f4f6;
    }
  `);
  expect(themes.dark).toEqual({ '--color-bg': '#101216', '--color-accent-wash': 'color-mix(in oklab, var(--color-accent) 15%, transparent)' });
  expect(themes.light['--color-bg']).toBe('#f3f4f6');
  expect(themes.light['--color-accent-wash']).toBe(themes.dark['--color-accent-wash']);
});
