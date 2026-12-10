import { expect, test } from 'vitest';

import type { LogGroup } from '../../../api/queryLog';
import { editBeforeStreak, groupVerdict } from './groupVerdict';
import { CARD, GROUP } from './testGroup';

const NOW = new Date('2026-12-07T10:00:00Z');
const verdict = (changes: Partial<LogGroup>) => groupVerdict({ ...GROUP, ...changes } as LogGroup, NOW, 'في آخر 7 أيام');

test('a card that fails every time says since when and whether it ever worked', () => {
  const failing = { state: 'failing', streak: 14, failed: 14, streak_started_at: '2026-12-01 09:00:00' } as const;
  expect(verdict({ ...failing, last_ok_at: null })).toBe('فشل كل تشغيل منذ 1 ديسمبر، وعددها 14. لم تنجح في هذه الفترة.');
  expect(verdict({ ...failing, last_ok_at: '2026-11-30 09:00:00' })).toContain('آخر تشغيل ناجح 30 نوفمبر.');
});

test('a card that times out says how often, against which limit', () => {
  const text = verdict({ state: 'timeout', timeouts: 3, last_timeout_at: '2026-12-01 09:00:00' });
  expect(text).toBe('انتهت مهلة 3 من 20 تشغيلاً، آخرها 1 ديسمبر. مهلة قاعدة البيانات 10 ث. الناجحة منها تأخذ 0.42 ث في المتوسط.');
});

test('errors say whether runs have succeeded since', () => {
  const errors = { state: 'errors', errors: 5, last_failure_at: '2026-12-01 09:00:00' } as const;
  expect(verdict(errors)).toBe('فشل 5 من 20 تشغيلاً، آخرها 1 ديسمبر، ونجح كل ما بعده.');
  expect(verdict({ ...errors, streak: 1 })).toBe('فشل 5 من 20 تشغيلاً، آخرها 1 ديسمبر.');
});

test('only a card has a dashboard that waits for it', () => {
  const slow = { state: 'slow', avg_ok_ms: 6100 } as const;
  expect(verdict(slow)).toContain('من يفتح لوحتها ينتظرها.');
  expect(verdict({ ...slow, source: 'explorer', card: null })).not.toContain('لوحتها');
});

test('a group with no state claims no problem', () => {
  expect(verdict({})).toBe('نجحت كل تشغيلاتها في آخر 7 أيام.');
  expect(verdict({ failed: 2, last_failure_at: '2026-12-01 09:00:00' })).toContain('ونجح كل ما بعده.');
  expect(verdict({ failed: 2, streak: 2, last_failure_at: '2026-12-01 09:00:00' })).toContain('ولم تبلغ حد التنبيه.');
  expect(verdict({ source: 'editor', card: null, failed: 9 })).toContain('كُتبت في المحرر');
});

test('an edit shortly before a failing streak is pointed out', () => {
  const failing: LogGroup = { ...GROUP, source: null, card: { ...CARD, updated_at: '2026-12-07 09:08:00' }, state: 'failing', streak_started_at: '2026-12-07 09:12:00' };
  expect(editBeforeStreak(failing)).toBe('2026-12-07 09:08:00');
  expect(editBeforeStreak({ ...failing, streak_started_at: '2026-12-07 09:00:00' })).toBeNull();
  expect(editBeforeStreak({ ...failing, streak_started_at: '2026-12-08 09:12:00' })).toBeNull();
  expect(editBeforeStreak({ ...failing, state: 'errors' })).toBeNull();
});
