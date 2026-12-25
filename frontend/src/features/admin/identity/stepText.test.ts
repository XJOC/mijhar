import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { judge, type Draft } from './draft';
import { chartsSummary, colorReport, colorSummary, faviconLine, logoSummary, secondReport, stepsDone } from './stepText';

const draft: Draft = { name: 'Rawasi', primary: '#2747A8', second: '#B8862B', mode: 'follow', currency: 'SAR', light: null, dark: null };
const square = { url: 'blob:a', width: 64, height: 64, wide: false, picked: null };

const colour = (over: Partial<Draft>) => {
  const next = { ...draft, ...over };
  return { report: colorReport(next, judge(next, {})), summary: colorSummary(next, judge(next, {})) };
};

test('says in which theme the colour moved, and which way', () => {
  expect(colour({}).report).toEqual({ tone: 'info', text: t('identity.color_moved_dark') });
  expect(colour({}).summary).toBe(t('identity.sum_lighter').replace('{hex}', '#2747A8'));
  expect(colour({ primary: '#FFE600' }).report.text).toBe(t('identity.color_moved_light'));
  expect(colour({ primary: '#2777BC' })).toEqual({ report: { tone: 'info', text: t('identity.color_fits') }, summary: '#2777BC' });
  expect(colour({ primary: null }).report.text).toBe(t('identity.color_default'));
  expect(colour({ primary: '#6B7280' }).report).toEqual({ tone: 'bad', text: t('identity.color_grey') });
});

test('the second colour shows the shade it took, and is silent with the fixed palette', () => {
  expect(secondReport(draft, judge(draft, {}))).toEqual({ tone: 'info', text: t('identity.second_darker'), shades: ['#AB7A1A'] });
  expect(secondReport({ ...draft, mode: 'fixed' }, judge({ ...draft, mode: 'fixed' }, {}))).toBeNull();
  const close = { ...draft, second: '#3A5BC7' };
  expect(secondReport(close, judge(close, {}))?.tone).toBe('bad');
  expect(chartsSummary(close, judge(close, {}))).toBe(t('identity.sum_second_refused'));
});

test('the logo and the tab icon are described by what users will see', () => {
  expect(logoSummary(draft)).toBe(t('identity.sum_logo_none'));
  expect(faviconLine(draft)).toBe(t('identity.favicon_letter'));
  const mijhar = { ...draft, name: t('identity.default_name'), primary: null };
  expect(logoSummary(mijhar)).toBe(t('identity.sum_logo_mijhar'));
  expect(faviconLine(mijhar)).toBe(t('identity.favicon_mijhar'));
  expect(faviconLine({ ...draft, light: square })).toBe(t('identity.favicon_logo'));
  expect(logoSummary({ ...draft, light: { ...square, wide: true }, dark: square })).toBe(t('identity.sum_logo_wide_dark'));
});

test('a step is ticked when it holds a valid value of the client', () => {
  expect(stepsDone(draft, judge(draft, {}), 'spaced')).toEqual([true, false, true, true, true, false]);
  const mijhar: Draft = { ...draft, name: t('identity.default_name'), primary: null, second: null };
  expect(stepsDone(mijhar, judge(mijhar, {}), 'seamed')).toEqual([false, false, false, false, false, false]);
  expect(stepsDone({ ...draft, currency: 'USD' }, judge(draft, {}), 'seamed').at(-1)).toBe(true);
});
