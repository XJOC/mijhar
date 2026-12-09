import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { NumberPanel } from './NumberPanel';

const draw = (props: Partial<Parameters<typeof NumberPanel>[0]>) =>
  renderToStaticMarkup(<NumberPanel value="57" op="gt" limit="50" note="فُحص الآن" {...props} />);

test('a number past its limit shows the distance in words with the track as one sentence', () => {
  const html = draw({});
  expect(html).toContain('57');
  expect(html).toContain('فوق الحد بـ 7');
  expect(html).toContain('role="img"');
  expect(html).toContain('57، والحد فوق 50، الشرط متحقق');
});

test('a check that failed draws no number and no track, so an old value cannot look live', () => {
  const html = draw({ failed: true });
  expect(html).not.toContain('role="img"');
  expect(html).toContain(t('alert.no_number'));
  expect(html).not.toContain('فوق الحد بـ');
});

test('rows appear is a count with no limit and no track', () => {
  const html = draw({ op: 'rows', limit: null, value: '3' });
  expect(html).toContain('3 صفوف');
  expect(html).toContain(t('alert.limit_none'));
  expect(html).not.toContain('role="img"');
});

test('a number inside its limit has no amber and no warning glyph', () => {
  const html = draw({ value: '48' });
  expect(html).toContain('أقل من الحد بـ 2');
  expect(html).not.toContain('bg-warn');
  expect(html).not.toContain('text-warn');
});
