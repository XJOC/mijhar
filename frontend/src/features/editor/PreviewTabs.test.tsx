import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { PreviewTabs } from './PreviewTabs';

test('one run action is reachable outside both preview panels and the tab list', () => {
  const html = renderToStaticMarkup(
    <PreviewTabs rowCount={37} card="Plot" rows="Data" runButton={<button type="button">{t('editor.run')}</button>} notice={null} />,
  );
  const run = html.indexOf(t('editor.run'));
  expect(html.split(t('editor.run'))).toHaveLength(2);
  expect(run).toBeGreaterThan(html.indexOf('</div>'));
  expect(run).toBeLessThan(html.indexOf('role="tabpanel"'));
  expect(html).toContain('37');
});
