import { expect, test } from 'vitest';

import type { LogGroup } from '../../../api/queryLog';
import { actorName, causeWord, errorSentence, runGroupKey, runSubject, stateLine, stateOf, subjectTitle } from './logWords';
import { GROUP, RUN } from './testGroup';

const NOW = new Date('2026-12-07T10:00:00Z');
const cardless = (source: 'dashboard' | 'explorer' | 'editor' | 'export'): LogGroup => ({ ...GROUP, source, card: null });

test('a run without a user is told by its source', () => {
  expect(actorName(RUN)).toBe('Sara');
  expect(actorName({ user: null, source: 'public' })).toBe('زائر برابط عام');
  expect(actorName({ user: null, source: 'schedule' })).toBe('تقرير مجدول');
  expect(actorName({ user: null, source: 'alert' })).toBe('تنبيه');
  expect(actorName({ user: null, source: 'dashboard' })).toBe('مستخدم محذوف');
});

test('a run names its group as the server writes it', () => {
  expect(runGroupKey(RUN)).toBe('w31');
  expect(runGroupKey({ ...RUN, card: null, source: 'explorer' })).toBe('explorer:1');
  expect(runGroupKey({ ...RUN, card: null, source: 'editor' })).toBe('editor:1');
  expect(runGroupKey({ ...RUN, card: null, source: 'export' })).toBe('export:1');
  expect(runGroupKey({ ...RUN, card: null, source: 'dashboard' })).toBe('deleted:1');
  expect(runGroupKey({ ...RUN, card: null, source: 'drill' })).toBe('deleted:1');
});

test('runs with no card and no group of their own are not called deleted cards alone', () => {
  expect(subjectTitle(runSubject({ ...RUN, card: null }))).toBe('بطاقات محذوفة وقوائم الفلاتر');
  expect(subjectTitle(runSubject(RUN))).toBe('Revenue');
});

test('a group that needs no attention says only what it knows', () => {
  expect(stateOf(GROUP).word).toBe('سليمة');
  expect(stateOf({ ...GROUP, failed: 2 }).word).toBe('فشل عابر');
  expect(stateOf({ ...cardless('editor'), failed: 9 }).word).toBe('بلا تنبيه');
  expect(stateOf(cardless('dashboard')).word).toBe('بلا بطاقة');
  expect(stateOf({ ...GROUP, state: 'slow' })).toEqual({ word: 'بطيئة', tone: 'warn' });
});

test('the line under the state follows the rule that named it', () => {
  expect(stateLine({ ...GROUP, state: 'slow' }, NOW)).toBe('فوق نصف المهلة');
  expect(stateLine({ ...GROUP, state: 'cut' }, NOW)).toBe('عند حد الصفوف أو الحجم');
  expect(stateLine({ ...GROUP, state: 'failing', streak_started_at: '2026-12-01 09:00:00' }, NOW)).toBe('منذ 1 ديسمبر');
  expect(stateLine(GROUP, NOW)).toBe('قبل ساعة');
});

test('an error code is shown only as its sentence', () => {
  expect(causeWord('query_failed')).toBe('رفضته القاعدة');
  expect(causeWord('query_timeout')).toBeNull();
  expect(causeWord(null)).toBeNull();
  expect(errorSentence('query_timeout')).toContain('وقتاً أطول');
  expect(errorSentence('no_such_code')).toBeNull();
});
