import type { UseQueryResult } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { AlertPreview } from '../../../api/alerts';
import { t } from '../../../i18n';
import { blankDraft, groupLimit, type AlertDraft } from './alertDraft';
import { NumberNow } from './NumberNow';

const NOW = new Date('2026-12-06T17:20:00Z');

function draw(value: string, draft: Partial<AlertDraft>): string {
  const query = { isError: false, data: { value } } as UseQueryResult<AlertPreview>;
  return renderToStaticMarkup(<NumberNow query={query} idle={false} draft={{ ...blankDraft(1), ...draft }} firstCheck={NOW} now={NOW} offset="+03:00" />);
}

test('a limit whose field shows separators is held against the number like any other', () => {
  const html = draw('412350.75', { op: 'lt', limit: groupLimit('500000') });
  expect(html).toContain('تحت الحد بـ 87,649.25');
  expect(html).toContain('role="img"');
  expect(html).not.toContain(t('alert.now_not'));
});

test('a number on the right side of its limit says that no message would go', () => {
  const html = draw('612350.75', { op: 'lt', limit: groupLimit('500000') });
  expect(html).toContain('أعلى من الحد بـ 112,350.75');
  expect(html).toContain(t('alert.now_not'));
});

test('any row at all meets the rows condition', () => {
  expect(draw('3', { op: 'rows', limit: '' })).not.toContain(t('alert.now_not'));
  expect(draw('0', { op: 'rows', limit: '' })).toContain(t('alert.now_not'));
});
