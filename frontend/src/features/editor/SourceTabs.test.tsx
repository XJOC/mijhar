import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { ChartType } from '../../api/types';
import { t } from '../../i18n';
import { SourceTabs, type SourceTab } from './SourceTabs';
import type { CardDraft } from './useCardDraft';
import { emptyWidget } from './widgetInput';

function render(type: ChartType, tab: SourceTab = 'sql', rows_sql = '') {
  const draft = { form: { ...emptyWidget(1), chart_type: type, rows_sql }, builder: { limited: false }, preview: { lastGood: null }, filters: [], values: {} };
  return renderToStaticMarkup(
    <SourceTabs draft={draft as unknown as CardDraft} schema={undefined} tab={tab} onTab={() => undefined}
      sql={<p>SELECT</p>} run={<button type="button">{t('editor.run')}</button>} />,
  );
}

test('one run action is reachable outside both panels and the tab list', () => {
  const html = render('bar');
  const run = html.indexOf(t('editor.run'));
  expect(html.split(t('editor.run'))).toHaveLength(2);
  expect(run).toBeGreaterThan(html.indexOf('</div>'));
  expect(run).toBeLessThan(html.indexOf('role="tabpanel"'));
});

test('the tabs wrap within the work area where a phone is too narrow for their one line', () => {
  expect(/<div role="tablist"[^>]*class="([^"]*)"/.exec(render('bar'))?.[1]?.split(' ')).toContain('flex-wrap');
});

test('a type with no marks has its query alone, named, with the run still beside it', () => {
  const html = render('kpi');
  expect(html).not.toContain('role="tab');
  expect(html).toMatch(new RegExp(`<h2[^>]*>${t('editor.sql_tab')}</h2>`));
  expect(html).toContain(t('editor.run'));
  // A rows query that was written keeps its tab, or it could be neither read nor cleared.
  expect(render('kpi', 'sql', 'SELECT 1')).toContain(t('editor.rows_tab'));
});

test('the rows query has its own run, so the question’s is not offered beside it', () => {
  expect(render('bar', 'rows')).not.toContain(`>${t('editor.run')}</button>`);
});
