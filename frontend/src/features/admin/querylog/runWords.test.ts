import { expect, test } from 'vitest';

import { runSentence, sqlNote } from './runWords';
import { CARD, RUN } from './testGroup';

const NOW = new Date('2026-12-07T10:00:00Z');

test('a run says what came of it', () => {
  expect(runSentence(RUN)).toBe('أعاد 434 صفاً في 0.27 ث.');
  expect(runSentence({ ...RUN, status: 'timeout', duration_ms: 10_004, row_count: 0 })).toBe('أُوقف عند مهلة قاعدة البيانات، 10 ث، ولم يُعد نتيجة.');
  expect(runSentence({ ...RUN, status: 'error' })).toBe('فشل بعد 0.27 ث، ولم يُعد نتيجة.');
});

test('the note on the query says whether the editor still opens what ran', () => {
  expect(sqlNote(RUN, NOW)).toContain('هو ما شُغّل');
  expect(sqlNote({ ...RUN, card: { ...CARD, updated_at: '2026-12-08 09:00:00' } }, NOW)).toContain('قد يختلف');
  expect(sqlNote({ ...RUN, card: null, source: 'explorer' }, NOW)).toContain('اسم الجدول');
  expect(sqlNote({ ...RUN, card: null, source: 'editor' }, NOW)).toContain('لم يُحفظ في بطاقة');
  expect(sqlNote({ ...RUN, card: null }, NOW)).toContain('قائمة فلتر');
});
