import { expect, test } from 'vitest';

import { sentenceText } from '../alerts/alertSentence';
import { reportSentence, type ReportSentenceInput } from './reportSentence';

const WEEKLY: ReportSentenceInput = { cadence: 'weekly', weekdays: [0], month_day: null, hour: 8, people: 6, period: 'آخر 7 أيام حتى أمس', paused: false };
const say = (change: Partial<ReportSentenceInput>) => sentenceText(reportSentence({ ...WEEKLY, ...change }));

test('a weekly report is one sentence built from its settings', () => {
  expect(say({})).toBe('يصل كل يوم أحد الساعة 8:00 صباحاً إلى 6 أشخاص، بأرقام آخر 7 أيام حتى أمس.');
});

test('a daily report names every day, a run of days, or each chosen day', () => {
  expect(say({ cadence: 'daily', weekdays: [0, 1, 2, 3, 4, 5, 6], hour: 7, people: 1, period: null })).toBe('يصل كل يوم الساعة 7:00 صباحاً إلى شخص واحد.');
  expect(say({ cadence: 'daily', weekdays: [0, 1, 2, 3, 4], people: 2, period: null })).toBe('يصل كل يوم من الأحد إلى الخميس الساعة 8:00 صباحاً إلى شخصين.');
  expect(say({ cadence: 'daily', weekdays: [1, 4], people: 3, period: null })).toBe('يصل أيام الاثنين والخميس الساعة 8:00 صباحاً إلى 3 أشخاص.');
  // One day is the same rhythm as a weekly report.
  expect(say({ cadence: 'daily', weekdays: [6], period: null })).toBe('يصل كل يوم سبت الساعة 8:00 صباحاً إلى 6 أشخاص.');
});

test('a monthly report names its day of the month, or the last one', () => {
  expect(say({ cadence: 'monthly', weekdays: [], month_day: 1, hour: 12, period: 'الشهر الماضي' })).toBe('يصل في اليوم 1 من كل شهر الساعة 12:00 ظهراً إلى 6 أشخاص، بأرقام الشهر الماضي.');
  expect(say({ cadence: 'monthly', weekdays: [], month_day: -1, hour: 0, period: null })).toBe('يصل في آخر يوم من كل شهر الساعة 12:00 منتصف الليل إلى 6 أشخاص.');
  expect(say({ hour: 19, period: null })).toBe('يصل كل يوم أحد الساعة 7:00 مساءً إلى 6 أشخاص.');
});

test('a paused report says it used to arrive', () => {
  expect(say({ paused: true })).toBe('موقوف. كان يصل كل يوم أحد الساعة 8:00 صباحاً إلى 6 أشخاص، بأرقام آخر 7 أيام حتى أمس.');
});

test('with no recipients the sentence drops them and says nobody was added', () => {
  expect(say({ people: 0 })).toBe('يصل كل يوم أحد الساعة 8:00 صباحاً، بأرقام آخر 7 أيام حتى أمس. لم يُضف إليه أحد بعد.');
});

test('a draft with no day yet says so instead of a rhythm', () => {
  expect(say({ cadence: 'daily', weekdays: [], period: null })).toBe('يصل في يوم لم يُحدد الساعة 8:00 صباحاً إلى 6 أشخاص.');
});

test('the settings are strong and the joining words are not', () => {
  const strong = reportSentence(WEEKLY).filter((part) => part.strong).map((part) => part.text);
  expect(strong).toEqual(['كل يوم أحد', '8:00 صباحاً', '6 أشخاص', 'آخر 7 أيام حتى أمس']);
});
