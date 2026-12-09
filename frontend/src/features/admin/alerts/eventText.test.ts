import { expect, test } from 'vitest';

import type { Alert, AlertEvent } from '../../../api/types';
import { eventLines } from './eventText';

const ALERT: Pick<Alert, 'op' | 'limit'> = { op: 'gt', limit: '50' };

function event(partial: Partial<AlertEvent> & { kind: AlertEvent['kind'] }): AlertEvent {
  return { value: null, error_code: null, manual: false, sent_count: 0, recipient_count: 0, rejected_user_ids: [], created_at: '2026-12-06 16:00:00', ...partial };
}

test('a fired event says the number, how it stands against the limit, and who it reached', () => {
  expect(eventLines(event({ kind: 'fired', value: '53', sent_count: 6, recipient_count: 6 }), ALERT)).toEqual({
    title: 'تحقق الشرط',
    tone: 'met',
    detail: '53، فوق الحد 50. أُرسل إلى 6 من 6',
  });
});

test('below the limit is said as below', () => {
  expect(eventLines(event({ kind: 'fired', value: '3', sent_count: 1, recipient_count: 2 }), { op: 'lt', limit: '10' }).detail).toBe('3، تحت الحد 10. أُرسل إلى 1 من 2');
});

test('rows appearing is a count, with no limit to stand against', () => {
  expect(eventLines(event({ kind: 'fired', value: '12', sent_count: 2, recipient_count: 2 }), { op: 'rows', limit: null }).detail).toBe('12 صفاً. أُرسل إلى 2 من 2');
});

test('rejected addresses are counted in the detail', () => {
  const lines = eventLines(event({ kind: 'fired', value: '53', sent_count: 5, recipient_count: 6, rejected_user_ids: [4] }), ALERT);
  expect(lines.detail).toBe('53، فوق الحد 50. أُرسل إلى 5 من 6، ورُفض عنوان واحد');
});

test('a reminder is a fired event with its own title', () => {
  expect(eventLines(event({ kind: 'reminded', value: '55', sent_count: 6, recipient_count: 6 }), ALERT).title).toBe('تذكير');
});

test('recovered says the number is back inside the limit and that nothing was sent', () => {
  expect(eventLines(event({ kind: 'recovered', value: '0' }), ALERT)).toEqual({ title: 'عاد طبيعياً', tone: 'ok', detail: 'عاد الرقم إلى 0، ضمن الحد. لم يُرسل شيء' });
});

test('a failed check names its cause in plain words, never the code', () => {
  const lines = eventLines(event({ kind: 'failed', error_code: 'alert_column_missing' }), ALERT);
  expect(lines.tone).toBe('failed');
  expect(lines.detail).toBe('لم يعد في البطاقة العمود الذي يقرؤه التنبيه');
  expect(eventLines(event({ kind: 'failed', error_code: 'something_new' }), ALERT).detail).toBe('حدث خطأ غير متوقع');
  expect(eventLines(event({ kind: 'failed', error_code: null }), ALERT).detail).toBe('حدث خطأ غير متوقع');
});

test('the check that follows a failure says the number it found', () => {
  expect(eventLines(event({ kind: 'resumed', value: '41' }), ALERT)).toEqual({ title: 'عاد الفحص', tone: 'ok', detail: 'الرقم 41' });
});
