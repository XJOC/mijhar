import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { PieTotal } from './PieTotal';

test('the total is grouped and named, and hides in a narrow card', () => {
  const html = renderToStaticMarkup(<PieTotal total={1284500} money={false} decimals={null} />);
  expect(html).toContain('1,284,500');
  expect(html).toContain(t('chart.pie_total'));
  expect(html).toContain('@max-[240px]:hidden');
  expect(html).not.toContain(t('money.riyal'));
});

test('an amount carries the riyal symbol and its column digits', () => {
  const html = renderToStaticMarkup(<PieTotal total={44906} money decimals={2} />);
  expect(html).toContain('44,906.00');
  expect(html).toContain(t('money.riyal'));
});
