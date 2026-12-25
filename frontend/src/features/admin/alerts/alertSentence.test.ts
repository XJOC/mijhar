import { afterEach, expect, test, vi } from 'vitest';

import { alertSentence, filterWords, savedFilterWords, sentenceText, type SentenceInput } from './alertSentence';

const BASE: SentenceInput = {
  cardTitle: 'الطلبات الملغاة',
  column: null,
  pick: 'last',
  op: 'gt',
  limit: '50',
  people: 6,
  filters: [],
  frequency: 'hourly',
  hour: null,
  repeat: 'once',
  paused: false,
};

test('an alert on a number is one sentence built from its settings', () => {
  expect(sentenceText(alertSentence(BASE))).toBe('يصل بريد إلى 6 أشخاص حين يزيد «الطلبات الملغاة» على 50. يُفحص كل ساعة، ولا يتكرر حتى يعود الرقم إلى 50 أو أقل.');
});

test('the settings are the strong parts and the joining words are not', () => {
  const strong = alertSentence(BASE).filter((part) => part.strong).map((part) => part.text);
  expect(strong).toEqual(['6 أشخاص', '«الطلبات الملغاة»', '50', 'كل ساعة', '50']);
});

test('below, daily with an hour, and a reminder each day', () => {
  const text = sentenceText(alertSentence({ ...BASE, op: 'lt', limit: '280000', frequency: 'daily', hour: 8, repeat: 'daily', people: 1 }));
  expect(text).toBe('يصل بريد إلى شخص واحد حين يقل «الطلبات الملغاة» عن 280,000. يُفحص يومياً الساعة 8:00 ص، ويتكرر يومياً ما دام الشرط متحققاً.');
});

test('a limit is written as every other number is, however it was typed', () => {
  for (const limit of ['280000', '280,000']) {
    expect(sentenceText(alertSentence({ ...BASE, limit })).split('280,000')).toHaveLength(3);
  }
});

test('a card with a column names the rule and the column', () => {
  const text = sentenceText(alertSentence({ ...BASE, column: 'amount', pick: 'sum', cardTitle: 'المبيعات' }));
  expect(text).toContain('حين يزيد مجموع «amount» في «المبيعات» على 50');
});

test('rows appear has no limit and says when it goes quiet', () => {
  const text = sentenceText(alertSentence({ ...BASE, op: 'rows', limit: '', cardTitle: 'طلبات عالقة' }));
  expect(text).toBe('يصل بريد إلى 6 أشخاص حين تظهر صفوف في «طلبات عالقة». يُفحص كل ساعة، ولا يتكرر حتى لا تبقى صفوف.');
});

test('filter values are said after the condition', () => {
  const text = sentenceText(alertSentence({ ...BASE, filters: [{ label: 'من', value: 'قبل 7 أيام' }, { label: 'المدينة', value: 'الرياض' }] }));
  expect(text).toContain('على 50، بالفلاتر من قبل 7 أيام، المدينة الرياض.');
});

test('a paused alert says it was', () => {
  expect(sentenceText(alertSentence({ ...BASE, paused: true })).startsWith('موقوف. كان يصل بريد إلى 6 أشخاص')).toBe(true);
});

test('an empty limit leaves the sentence readable', () => {
  expect(sentenceText(alertSentence({ ...BASE, limit: '' }))).toContain('على الحد');
});

test('filters are said by label, with a relative date in words and a list joined', () => {
  const defs = [
    { name: 'from', label: 'من', kind: 'date' as const, multiple: false, allowed_values: [] },
    { name: 'to', label: 'إلى', kind: 'date' as const, multiple: false, allowed_values: [] },
    { name: 'city', label: 'المدينة', kind: 'text' as const, multiple: true, allowed_values: [] },
    { name: 'empty', label: 'فارغ', kind: 'text' as const, multiple: false, allowed_values: [] },
  ];
  expect(filterWords(defs, { from: ['@day:7'], to: ['@day:1'], city: ['الرياض', 'جدة'], empty: [''] })).toEqual([
    { label: 'من', value: 'قبل 7 أيام' },
    { label: 'إلى', value: 'أمس' },
    { label: 'المدينة', value: 'الرياض، جدة' },
  ]);
  expect(filterWords(defs, {})).toEqual([]);
});

test('a saved alert is worded from its labels, and a relative value says it is a date', () => {
  const labels = { from: 'من', to: 'إلى', city: 'المدينة', handle: 'الحساب' };
  const values = { from: ['@day:7'], to: ['2026-12-01'], city: ['', 'الرياض', 'جدة'], handle: ['@omar', '@sara'], unlabelled: ['x'] };
  expect(savedFilterWords(labels, values)).toEqual([
    { label: 'من', value: 'قبل 7 أيام' },
    { label: 'إلى', value: '2026-12-01' },
    { label: 'المدينة', value: 'الرياض، جدة' },
    { label: 'الحساب', value: '@omar، @sara' },
  ]);
  expect(savedFilterWords({ to: 'إلى' }, { to: ['@month_end:1'] })).toEqual([{ label: 'إلى', value: 'آخر يوم في الشهر الماضي' }]);
});

afterEach(() => {
  vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
  vi.resetModules();
});

test('the condition follows the order of its language', async () => {
  vi.stubGlobal('navigator', { languages: ['en'], language: 'en' });
  vi.resetModules();
  const english = await import('./alertSentence');
  const text = english.sentenceText(english.alertSentence({ ...BASE, cardTitle: 'Orders', column: 'amount', pick: 'sum', op: 'lt' }));
  expect(text).toContain('6 people when the sum of «amount» in «Orders» falls below 50. It is checked every hour');
});
