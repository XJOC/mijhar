import { describe, expect, test } from 'vitest';

import type { Identity } from '../../../api/identity';
import { t } from '../../../i18n';
import { blocking, changed, draftOf, inputOf, isChanged, isRestored, isWide, judge, nameLength, restoreEdits, withLayout, type Edits, type PickedLogo } from './draft';

const logo = { url: '/api/v1/identity/logo/light?v=1', width: 128, height: 128, wide: false };
const saved: Identity = {
  product_name: 'Rawasi',
  primary_color: '#2747A8',
  second_color: '#B8862B',
  chart_mode: 'follow',
  currency: 'SAR',
  tokens: null,
  logos: { light: logo, dark: { ...logo, url: '/api/v1/identity/logo/dark?v=2' } },
};
const picked: PickedLogo = { file: new File([], 'a.svg'), url: 'blob:a', width: 236, height: 64 };

const of = (edits: Edits) => draftOf(saved, edits);
const verdict = (edits: Edits) => judge(of(edits), edits);

describe('the draft', () => {
  test('with no edit is the saved identity, and nothing is marked', () => {
    expect(of({})).toMatchObject({ name: 'Rawasi', primary: '#2747A8', mode: 'follow' });
    expect(of({}).light).toEqual({ ...logo, picked: null });
    expect(isChanged(changed(saved, {}))).toBe(false);
  });

  test('marks only the step that changed', () => {
    expect(changed(saved, { name: 'Rawasi ' })).toEqual({ name: false, logo: false, color: false, charts: false, shape: false, currency: false });
    expect(changed(saved, { name: 'Other' })).toMatchObject({ name: true, logo: false });
    expect(changed(saved, { second: null })).toMatchObject({ color: false, charts: true });
    expect(changed(saved, { dark: 'remove' })).toMatchObject({ logo: true });
  });

  test('holds a card shape only while it differs from the saved one, and marks its step', () => {
    expect(withLayout({}, 'spaced', 'seamed')).toEqual({ layout: 'spaced' });
    expect(withLayout({ layout: 'spaced', name: 'Other' }, 'seamed', 'seamed')).toEqual({ name: 'Other' });
    expect(changed(saved, { layout: 'spaced' })).toEqual({ name: false, logo: false, color: false, charts: false, shape: true, currency: false });
    expect(isChanged(changed(saved, { layout: 'spaced' }))).toBe(true);
  });

  test('leaves a chosen card shape as it is when Mijhar is restored', () => {
    expect(restoreEdits('Mijhar', { layout: 'spaced', name: 'Other' })).toMatchObject({ layout: 'spaced', name: 'Mijhar' });
    expect(restoreEdits('Mijhar', { name: 'Other' })).not.toHaveProperty('layout');
  });

  test('takes the dark logo away with the main one', () => {
    expect(of({ light: 'remove' })).toMatchObject({ light: null, dark: null });
  });

  test('shows a picked file as wide or square by the same rule as the server', () => {
    expect(of({ light: picked }).light).toMatchObject({ url: 'blob:a', wide: true, picked });
    expect(isWide(150, 100)).toBe(false);
    expect(isWide(151, 100)).toBe(true);
  });

  test('restores Mijhar as unsaved edits, and then has nothing left to restore', () => {
    const edits = restoreEdits(t('identity.default_name'));
    expect(isRestored(of(edits), edits)).toBe(true);
    expect(isRestored(of({}), {})).toBe(false);
    expect(isChanged(changed(saved, edits))).toBe(true);
    expect(inputOf(of(edits))).toEqual({ product_name: t('identity.default_name'), primary_color: null, second_color: null, chart_mode: 'follow', currency: 'SAR' });
  });

  test('a currency is saved with the identity, and a return to Mijhar keeps it', () => {
    const steps = changed(saved, { currency: 'USD' });
    expect(steps).toMatchObject({ currency: true, name: false, shape: false });
    expect(isChanged(steps)).toBe(true);
    expect(isChanged(changed(saved, { currency: 'SAR' }))).toBe(false);
    expect(restoreEdits(t('identity.default_name'), { currency: 'USD' }).currency).toBe('USD');
    expect(inputOf(of({ currency: 'USD' })).currency).toBe('USD');
  });

  test('sends the name trimmed', () => {
    expect(inputOf(of({ name: '  Two  ' })).product_name).toBe('Two');
  });
});

describe('what blocks a save', () => {
  test('a name is counted in code points after trimming, to 40', () => {
    expect(nameLength(` ${'a'.repeat(40)} `)).toBe(40);
    expect(nameLength('😀😀')).toBe(2);
    expect(verdict({ name: '   ' }).name).toBe('empty');
    expect(verdict({ name: 'a'.repeat(41) }).name).toBe('long');
    expect(blocking(verdict({ name: '' }))).toBe('identity.block_name');
  });

  test('a grey brand colour, and no colour judged after it', () => {
    expect(verdict({ primary: '#6B7280' })).toMatchObject({ primary: 'grey', tokens: null, second: null });
    expect(blocking(verdict({ primary: '#6B7280' }))).toBe('identity.block_color');
  });

  test('text that is not yet a colour, but not an emptied field', () => {
    expect(verdict({ primaryText: '#27' }).primary).toBe('format');
    expect(verdict({ primary: null, primaryText: '' }).primary).toBeNull();
    expect(verdict({ secondText: 'zz' }).second).toBe('format');
  });

  test('a second colour too near the first, only while charts follow the brand', () => {
    expect(verdict({ second: '#3A5BC7' }).second).toBe('close');
    expect(blocking(verdict({ second: '#3A5BC7' }))).toBe('identity.block_second');
    expect(blocking(verdict({ second: '#3A5BC7', mode: 'fixed' }))).toBeNull();
  });

  test('nothing, for the saved identity', () => {
    expect(blocking(verdict({}))).toBeNull();
    expect(verdict({}).tokens?.dark.accent).toBe('#486ED3');
    expect(verdict({}).fills?.light).toBe('#AB7A1A');
  });
});
