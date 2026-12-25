import { afterEach, expect, test, vi } from 'vitest';

import type { Alert } from '../../../api/types';
import { blankDraft } from './alertDraft';
import { checkResult, distanceWords, draftSentence, sentenceOf } from './alertView';

const ALERT: Alert = {
  id: 1, widget_id: 41, name: 'تنبيه الإلغاء', card_title: 'الطلبات الملغاة', dashboard_id: 100, filter_labels: {}, value: {}, op: 'gt', limit: '50', filters: {}, frequency: 'hourly', hour: null, repeat: 'once',
  recipients: [{ user_id: 1, name: 'a', email: 'a@x', left: false }, { user_id: 2, name: 'b', email: 'b@x', left: true }],
  paused: false, state: 'met', state_since: null, last_value: '57', last_checked_at: null, last_error_code: null, next_check_at: null,
};

test('the distance is said in words and says whether the condition holds', () => {
  expect(distanceWords(ALERT)).toEqual({ text: 'فوق الحد بـ 7', holds: true });
  expect(distanceWords({ ...ALERT, last_value: '48' })).toEqual({ text: 'أقل من الحد بـ 2', holds: false });
  expect(distanceWords({ ...ALERT, op: 'lt', limit: '60' })).toEqual({ text: 'تحت الحد بـ 3', holds: true });
  expect(distanceWords({ ...ALERT, op: 'lt', limit: '40' })).toEqual({ text: 'أعلى من الحد بـ 17', holds: false });
  expect(distanceWords({ ...ALERT, last_value: '50' })).toEqual({ text: 'عند الحد تماماً', holds: false });
});

test('a long distance carries its thousands separators', () => {
  expect(distanceWords({ op: 'lt', limit: '900000', last_value: '275650.00' })?.text).toBe('تحت الحد بـ 624,350');
});

test('there is no distance for rows, for a missing number, or for text', () => {
  expect(distanceWords({ ...ALERT, op: 'rows', limit: null })).toBeNull();
  expect(distanceWords({ ...ALERT, last_value: null })).toBeNull();
  expect(distanceWords({ ...ALERT, last_value: 'abc' })).toBeNull();
});

test('the sentence counts the people who have not stopped it, and starts "موقوف" when paused', () => {
  const text = (alert: Alert) => sentenceOf(alert).map((part) => part.text).join('');
  expect(text(ALERT)).toBe('يصل بريد إلى شخص واحد حين يزيد «الطلبات الملغاة» على 50. يُفحص كل ساعة، ولا يتكرر حتى يعود الرقم إلى 50 أو أقل.');
  expect(text({ ...ALERT, paused: true }).startsWith('موقوف. كان يصل بريد إلى')).toBe(true);
});

test('the sentence of a draft writes its limit as it was read, whether or not the field shows the separators', () => {
  const text = (limit: string) => draftSentence({ ...blankDraft(1), limit }, null, []).map((part) => part.text).join('');
  expect(text('1250000.5')).toContain('على 1,250,000.5.');
  expect(text('1250000.5')).toBe(text('1,250,000.5'));
  expect(text('1250,5')).toContain('على 1,250.5.');
  expect(text('12abc')).toContain('على 12abc.');
});

afterEach(() => {
  vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
  vi.resetModules();
});

test('on a German page the sentence reads "1.250" in the field as the thousand it is', async () => {
  vi.stubGlobal('navigator', { languages: ['de'], language: 'de' });
  vi.resetModules();
  const german = await import('./alertView');
  const text = (limit: string) => german.draftSentence({ ...blankDraft(1), limit }, null, []).map((part) => part.text);
  expect(text('1.250')).toContain('1.250');
  expect(text('1250,5')).toContain('1.250,5');
});

test('the sentence of a saved alert writes its limit with the signs of the page', async () => {
  const limitOf = (parts: { text: string }[]) => parts.map((part) => part.text);
  expect(limitOf(sentenceOf({ ...ALERT, limit: '1250000.500' }))).toContain('1,250,000.500');
  vi.stubGlobal('navigator', { languages: ['de'], language: 'de' });
  vi.resetModules();
  const german = await import('./alertView');
  // The server's "10.500" is ten and a half, never ten thousand five hundred.
  expect(limitOf(german.sentenceOf({ ...ALERT, limit: '10.500' }))).toContain('10,500');
  expect(limitOf(german.sentenceOf({ ...ALERT, limit: '1250000.5' }))).toContain('1.250.000,5');
  // Written once: read again, its "1.250" would be one and a quarter.
  expect(limitOf(german.sentenceOf({ ...ALERT, limit: '1250' }))).toContain('1.250');
});

test('the sentence names the set filters with the labels the alert carries', () => {
  const parts = sentenceOf({ ...ALERT, filters: { day: ['@day:0'] }, filter_labels: { day: 'اليوم' } });
  expect(parts.map((part) => part.text).join('')).toContain('على 50، بالفلاتر اليوم اليوم.');
});

test('a manual check says what it found', () => {
  expect(checkResult({ state: 'met', last_value: '59' })).toBe('فُحص الآن: 59. الشرط متحقق.');
  expect(checkResult({ state: 'ok', last_value: '41' })).toBe('فُحص الآن: 41. الشرط غير متحقق.');
});
