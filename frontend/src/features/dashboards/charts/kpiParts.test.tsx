import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { KpiCard } from './KpiCard';

const html = renderToStaticMarkup(<KpiCard result={{ columns: ['current_value', 'previous_value'], rows: [[110, 100]], truncated: false }} money={[]} />);

test('the figure follows its title and is not pushed to the foot of its card', () => {
  expect(html).not.toContain('mt-auto');
});

test('"than" and its amount move to the next line together, and so does the change', () => {
  expect(html).toContain(`<span class="whitespace-nowrap">${t('kpi.than')} <span`);
  expect(html).toMatch(/whitespace-nowrap text-(up|down)/);
});
