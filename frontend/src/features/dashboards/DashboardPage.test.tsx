import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useContext } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test, vi } from 'vitest';

import { accessKey } from '../../api/session';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { boardEntry, rememberBoardJump } from './boardReturn';
import { DashboardPage } from './DashboardPage';
import { BoardReturnContext, CardContext, DrillContext, NoteContext } from './drillContext';
import { DrillNote } from './DrillNote';
import { DrillProvider } from './DrillProvider';
import { MarkTable } from './MarkTable';
import { dashboardQueryKey } from './useDashboard';
import { FilterStripContext } from './useFilterNote';

test('a cold board shows its skeleton before the screen module arrives', () => {
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboards/12']}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain(t('state.loading'));
  client.clear();
});

test('a linked entry never mounts the previous dashboard content before an access check', () => {
  const client = new QueryClient();
  client.setQueryData(['dashboard-screen'], () => () => <div>private dashboard</div>);
  client.setQueryData(['dashboards', 42], { title: 'private dashboard' });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/dashboards/42', state: { boardJump: 'old' } }]}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).not.toContain('private dashboard');
  client.clear();
});

function table(off: boolean, saved = true) {
  const link = { dashboard_id: 42, column: 'city', target: 'delivery_city', filters: [] };
  const links = new Map([[5, link]]);
  const result = { columns: ['city', 'region'], rows: [['جدة', 'جدة'], [null, 'غرب'], ['', 'شرق']], truncated: false };
  return renderToStaticMarkup(
    <DrillContext value={{ links, filters: [], applied: {}, pick: () => undefined }}>
      <CardContext value={{ id: saved ? 5 : null, title: 'Orders', off, rows: false }}>
        <MarkTable result={result} category="city" money={[]} />
      </CardContext>
    </DrillContext>,
  );
}

test('only the linked nonempty cell offers a menu without rows or a local filter', () => {
  const html = table(false);
  expect(html.match(/data-mark=/g)).toHaveLength(1);
  expect(html).toContain('aria-haspopup="menu"');
  expect(html).toContain('data-column="city"');
  expect(html).toContain('data-value="جدة"');
  expect(table(true)).not.toContain('data-mark');
  expect(table(false, false)).not.toContain('data-mark');
});

test('Back and Forward cover both warm screens, while a direct address has no source action', () => {
  const client = new QueryClient();
  const reader = { id: 1, role: 'viewer' as const, name: '', email: '', access_revision: 'a' };
  client.setQueryData(ME_QUERY_KEY, reader);
  client.setQueryData(['dashboard-screen'], () => () => <div>old title or value</div>);
  const state = rememberBoardJump({
    client, sourceKey: 'origin', sourceId: 41, destinationId: 42, cardId: 5, column: 'city',
    value: 'جدة', filters: { delivery_city: ['جدة'] }, access: accessKey(reader),
  });
  const render = (id: number, key: string, data: unknown) => renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: `/dashboards/${String(id)}`, key, state: data }]}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  for (const page of [render(42, 'next', state), render(41, 'origin', null), render(42, 'next', state)]) {
    expect(page).toContain('aria-busy="true"');
    expect(page).not.toContain('old title or value');
    expect(page).not.toContain('جدة');
  }
  const direct = render(42, 'direct', null);
  expect(direct).toContain('old title or value');
  expect(direct).not.toContain(t('linkReturn.back'));
  client.clear();
});

const city = { name: 'city', label: 'المدينة', kind: 'text' as const, multiple: false, allowed_values: [] };
const title = 'الطلبات حسب المدينة';

type SummaryOptions = {
  closed?: boolean;
  direct?: boolean;
  differentCard?: boolean;
  applied?: string[];
  dismiss?: boolean;
  disabled?: boolean;
};

function filterSummary(options: SummaryOptions = {}) {
  const client = new QueryClient();
  const reader = { id: 1, role: 'viewer' as const, name: '', email: '', access_revision: 'a' };
  client.setQueryData(ME_QUERY_KEY, reader);
  const board_link = { dashboard_id: 42, column: 'city', target: 'delivery_city', filters: [] };
  const widget = { id: 5, title, visual_config: { x: 'city', y: ['n'], money: [], board_link, click: options.disabled ? 'off' : undefined } };
  client.setQueryData(dashboardQueryKey(41), { widgets: [widget] });
  const strip = { dataset: { drillFilter: 'city', drillCard: options.differentCard ? '9' : '5' } };
  vi.stubGlobal('document', {
    querySelector: (selector: string) => !options.closed && selector === 'main [data-drill-filter]' ? strip : null,
  });
  try {
    rememberBoardJump({
      client, sourceKey: 'origin', sourceId: 41, destinationId: 42, cardId: 5, column: 'city',
      value: 'جدة', filters: { delivery_city: ['جدة'] }, access: accessKey(reader),
    });
  } finally {
    vi.unstubAllGlobals();
  }
  const key = options.direct ? 'other' : 'origin';
  const entry = boardEntry(client, 41, key, null);
  const mark = entry && entry !== 'expired' ? entry.jump.mark : null;
  const applied = { city: options.applied ?? ['جدة'], order_month: ['2026-11'], channel: ['web'] };
  const onChange = vi.fn();
  const actions = vi.fn<(clear: (() => void) | undefined, close: () => void) => void>();
  function Capture() {
    actions(useContext(FilterStripContext)?.current?.clear, useContext(NoteContext).close);
    return <DrillNote />;
  }
  const render = () => renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/dashboards/41', key, search: '?tab=2&city=جدة' }]}>
        <BoardReturnContext value={mark}>
          <DrillProvider dashboardId={41} filters={[city]} applied={applied} onChange={onChange}>
            <Capture />
          </DrillProvider>
        </BoardReturnContext>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  let html = render();
  const captured = actions.mock.calls[0];
  if (!captured) throw new Error('Missing note context');
  const [clear, close] = captured;
  if (options.dismiss) {
    close();
    html = render();
  }
  client.clear();
  return { html, clear, onChange };
}

test('Back keeps the filtered board in place with a current clear action, never a replayed undo', () => {
  const before = renderToStaticMarkup(
    <NoteContext value={{
      note: { filter: city, value: 'جدة', source: title, before: ['أبها'] },
      undo: () => undefined, close: () => undefined, announcement: '',
    }}>
      <DrillNote />
    </NoteContext>,
  );
  const { html: after } = filterSummary();
  expect(before).toContain(t('drill.undo'));
  expect(after).not.toContain(t('drill.undo'));
  expect(after).not.toContain('أبها');
  expect(after).toContain(t('browse.clear_filter'));
  expect(after).toContain(title);
  expect(after).toContain('جدة');
  expect(after.match(/class="[^"]+"/g)).toEqual(before.match(/class="[^"]+"/g));
});

test('the current clear action removes just the city and never replays earlier values', () => {
  const { clear, onChange } = filterSummary();
  if (!clear) throw new Error('Missing clear action');
  clear();
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ city: [], order_month: ['2026-11'], channel: ['web'] });
});

test('no strip or reserved space on direct entry, after dismissal or when the live filter no longer matches', () => {
  for (const options of [
    { direct: true }, { closed: true }, { differentCard: true }, { disabled: true }, { dismiss: true },
    { applied: ['أبها'] }, { applied: [] }, { applied: ['جدة', 'أبها'] },
  ]) {
    const { html } = filterSummary(options);
    expect(html).not.toContain('data-drill-filter');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<div');
  }
});
