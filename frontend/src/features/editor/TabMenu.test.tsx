import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Tab } from '../../api/types';
import { t } from '../../i18n';
import { TabMenuPanel } from './TabMenu';

const tabs: Tab[] = [
  { id: 11, name: 'نظرة عامة', position: 0 },
  { id: 12, name: 'المدن', position: 1 },
  { id: 13, name: 'ملاحظات', position: 2 },
];

function menuOf(tab: Tab): string {
  const noop = () => undefined;
  return renderToStaticMarkup(<TabMenuPanel tab={tab} tabs={tabs} offset={0} onClose={noop} onRename={noop} onMove={noop} onDelete={noop} />);
}

test('a middle tab can move before and after its neighbours, named', () => {
  const html = menuOf(tabs[1] as Tab);
  expect(html).toContain(t('tabs.move_before').replace('{name}', 'نظرة عامة'));
  expect(html).toContain(t('tabs.move_after').replace('{name}', 'ملاحظات'));
});

test('the first tab has no move before, and the last no move after, rather than an item with no name', () => {
  const first = menuOf(tabs[0] as Tab);
  expect(first).not.toContain('نقل قبل');
  expect(first).toContain('نقل بعد «المدن»');
  const last = menuOf(tabs[2] as Tab);
  expect(last).not.toContain('نقل بعد');
  expect(last).toContain('نقل قبل «المدن»');
});

test('every tab can be renamed and deleted from its menu, and delete is last', () => {
  const html = menuOf(tabs[0] as Tab);
  expect(html.indexOf(t('tabs.rename'))).toBeLessThan(html.indexOf(t('tabs.delete')));
  expect(html).toContain('role="menu"');
});
