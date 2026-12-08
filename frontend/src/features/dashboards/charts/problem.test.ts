import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { problemMessage, type ChartProblem } from './problem';

// The sentences docs/design/charts.md writes under "New card problems".
const SENTENCES: [ChartProblem, string][] = [
  [{ kind: 'kpi_series_columns' }, 'المؤشر بسلسلة زمنية يحتاج عمود تاريخ وعمود قيمة واحداً.'],
  [{ kind: 'progress_goal' }, 'هدف شريط التقدم يجب أن يكون أكبر من صفر.'],
  [{ kind: 'gauge_range' }, 'حدود النطاقات يجب أن تقع بين بداية المدى ونهايته، بالترتيب.'],
  [{ kind: 'combo_kinds' }, 'المركّب يحتاج سلسلة أعمدة وسلسلة خط على الأقل.'],
  [{ kind: 'funnel_first_zero' }, 'المرحلة الأولى في القمع صفر، فلا تُحسب نسب المراحل.'],
];

test.each(SENTENCES)('the %j problem says its sentence in Arabic', (problem, sentence) => {
  expect(t(problemMessage(problem))).toBe(sentence);
});

test('a progress or gauge with no value column asks for one', () => {
  expect(t(problemMessage({ kind: 'no_value' }))).toBe('اختر عمود القيمة');
});
