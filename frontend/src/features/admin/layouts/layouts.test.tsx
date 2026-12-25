import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { SETTINGS_MENU } from '../../workspace/settingsPages';
import { LayoutReview } from './LayoutReview';
import { ManualMatches } from './ManualMatches';
import MetabaseLayoutsPage from './MetabaseLayoutsPage';
import { number, selection, type Manual, type Review } from './layouts';

function render(search = '') {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/settings/metabase-layouts' + search]}>
        <MetabaseLayoutsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('settings starts with all dashboards and no apply action', () => {
  expect(SETTINGS_MENU.flatMap((group) => group.items).map((item) => item.to)).toContain('/settings/metabase-layouts');
  const html = render();
  expect(html).toContain(t('layouts.switch'));
  expect(html).toContain('type="file"');
  expect(html).toContain(t('layouts.file_pick'));
  expect(html).toContain('type="password"');
  expect(html).toContain(t('layouts.preview'));
  expect(html).not.toContain('type="checkbox"');
});

test('a dashboard shortcut scopes the review and offers a deliberate switch to all', () => {
  const html = render('?dashboard=19');
  expect(html).toContain(t('layouts.single'));
  expect(html).toContain('href="/settings/metabase-layouts"');
  expect(render('?dashboard=bad')).not.toContain(t('layouts.preview'));
});

function item(id: number, status: Review['status']): Review {
  return {
    id, title: 'Report ' + String(id), status, labels: [], tab_names: [],
    coverage: { matched: 0, source_only: [], local_only: [] },
    plan: status === 'ready' ? {
      id, fingerprint: 'hash' + String(id),
      tabs: [{ tab_id: null, widgets: [{ id: id + 1, col: 1, row: 1, width: 12, height: 2 }] }],
    } : null,
  };
}

const items = [item(1, 'ready'), item(2, 'missing'), item(3, 'ready'), item(4, 'unchanged'), item(5, 'ambiguous')];

test('one batch includes all ready dashboards apart from explicit exclusions', () => {
  expect(selection(items, new Set()).map((plan) => plan.id)).toEqual([1, 3]);
  expect(selection(items, new Set([3]))).toEqual([items[0]?.plan]);
  expect(selection(items, new Set([1, 3]))).toEqual([]);
});

test('only ready dashboards offer a selection and expandable review', () => {
  const html = renderToStaticMarkup(<LayoutReview items={items} saving={false} onApply={() => undefined} onReset={() => undefined} />);
  expect(html.match(/<details/g)).toHaveLength(2);
  expect(html.match(/type="checkbox"/g)).toHaveLength(3);
  expect(html).toContain(t('layouts.missing'));
  expect(html).toContain(t('layouts.ambiguous'));
  expect(html).not.toContain('hash1');
});

test('partial previews disclose counts before expansion and only offer safe changes', () => {
  const reviews = (['ready', 'unchanged', 'collision'] as const).map((status, i) => ({
    ...item(i + 1, status),
    coverage: {
      matched: 17,
      source_only: [{ tab_id: null, name: 'Extra' }],
      local_only: [{ tab_id: null, name: 'Local' }],
    },
  }));
  const html = renderToStaticMarkup(<LayoutReview items={reviews} saving={false} onApply={() => undefined} onReset={() => undefined} />);
  expect(html.match(/<details/g)).toHaveLength(3);
  expect(html.match(/type="checkbox"/g)).toHaveLength(1);
  expect(html).toContain(t('layouts.matched') + ' · ' + number(17));
  expect(html).toContain(t('layouts.source_only'));
  expect(html).toContain(t('layouts.local_only'));
  expect(html).toContain(t('layouts.collision'));
  expect(selection(reviews, new Set())).toEqual([reviews[0]?.plan]);
});

const manual: Manual = {
  fingerprint: 'private-fingerprint',
  sources: [
    { tab_id: 3, name: 'طلبات <سنة>', kind: 'question', row: 0, col: 4, size_x: 12, size_y: 4 },
    { tab_id: 3, name: 'Revenue', kind: 'question', row: 4, col: 0, size_x: 6, size_y: 4 },
  ],
  targets: [
    { tab_id: 3, name: 'Total', id: 15, kind: 'question' },
    { tab_id: 3, name: 'Total', id: 16, kind: 'question' },
    { tab_id: 3, name: 'Wrong kind', id: 17, kind: 'text' },
    { tab_id: 8, name: 'Other tab', id: 18, kind: 'question' },
  ],
  matches: [15, null],
};

test('only boards with a manual review offer matching, even when placement is blocked', () => {
  const reviews = [item(1, 'missing'), { ...item(2, 'collision'), manual }];
  const html = renderToStaticMarkup(<LayoutReview items={reviews} saving={false} onApply={() => undefined} onReset={() => undefined} />);
  expect(html).toContain(t('layouts.manual'));
  expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(1);
  expect(html).not.toContain('type="checkbox"');
  expect(html).not.toContain(manual.fingerprint);
});

test('matching shows tab names, human positions and only available local cards of the same type', () => {
  const board: Review = {
    ...item(1, 'cards'), manual, tab_names: [[3, 'Sales']],
    labels: [{ id: 15, name: 'Total', col: 6, row: 2, width: 8, height: 1 }],
  };
  const html = renderToStaticMarkup(<ManualMatches item={board} manual={manual} onCancel={() => undefined} onReview={() => undefined} />);
  expect(html).toContain('Sales');
  expect(html).toContain('طلبات &lt;سنة&gt;');
  expect(html).toContain(t('layouts.row') + ' ' + number(1));
  expect(html).toContain(t('layouts.column') + ' ' + number(5));
  expect(html).toContain(t('layouts.column') + ' ' + number(6));
  expect(html.match(/value="15"/g)).toHaveLength(1);
  expect(html.match(/value="16"/g)).toHaveLength(2);
  expect(html).not.toContain('Other tab');
  expect(html).not.toContain('Wrong kind');
  expect(html).toContain(t('action.cancel'));
  expect(html).toContain(t('layouts.match_preview'));
  expect(html).not.toContain(manual.fingerprint);
});
