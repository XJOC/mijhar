import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { BoardLink, DashboardFilter } from '../../api/types';
import { boardPreview } from './boardJump';
import type { BoardLinkState } from './BoardLinkAction';
import { actionsOf, columnTargets, drillTarget, opensMenu, splitTargets, type MarkTarget } from './drill';
import { BoardReturnContext, CardContext, DrillContext, useMarks, type PickRequest } from './drillContext';
import { DrillProvider } from './DrillProvider';
import { MarkButton } from './MarkButton';
import { MarkMenu } from './MarkMenu';
import { dashboardQueryKey, peekQueryKey } from './useDashboard';

const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };
const link: BoardLink = { dashboard_id: 42, column: 'city', target: 'delivery_city', filters: [] };

function menu(target: MarkTarget, applied: Record<string, string[]> = {}, board?: BoardLinkState): string {
  const request: PickRequest = { target, source: 'الطلبات', cardId: 5, point: { x: 100, y: 100, touch: false }, figure: '1,500', returnTo: null };
  return renderToStaticMarkup(<MarkMenu request={request} applied={applied} board={board} onChoose={() => undefined} onClose={() => undefined} />);
}

describe('the mark menu', () => {
  it('lists the filter first and the rows second, under the value and the card figure', () => {
    const html = menu(drillTarget('city', 'الرياض', [city], true) as MarkTarget);
    expect(html.indexOf('فلترة اللوحة بـ «الرياض»')).toBeGreaterThan(-1);
    expect(html.indexOf('عرض الصفوف')).toBeGreaterThan(html.indexOf('فلترة اللوحة'));
    expect(html).toContain('1,500');
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
  });

  it('reads "remove" for a filter that already holds the value', () => {
    const html = menu(drillTarget('city', 'الرياض', [city], true) as MarkTarget, { city: ['الرياض'] });
    expect(html).toContain('إزالة فلتر «الرياض»');
    expect(html).not.toContain('فلترة اللوحة بـ');
  });

  it('names both values of a split mark, and offers a filter for each', () => {
    const pay: DashboardFilter = { ...city, name: 'pay', label: 'الدفع' };
    const [mark] = splitTargets({ columns: ['city'], rows: [['جدة']], truncated: false }, 'city', { column: 'pay', cells: ['نقدي'] }, [city, pay], true);
    const html = menu(mark as MarkTarget, { pay: ['نقدي'] });
    expect(html).toContain('جدة، نقدي');
    expect(html).toContain('فلترة اللوحة بـ «جدة»');
    expect(html).toContain('إزالة فلتر «نقدي»');
    expect(html).toContain('صفوف «جدة، نقدي»');
    expect(html.match(/role="menuitem"/g)).toHaveLength(3);
  });

  it('has one item when the mark has one action', () => {
    expect(menu(drillTarget('city', 'الرياض', [city]) as MarkTarget).match(/role="menuitem"/g)).toHaveLength(1);
    const rowsOnly = menu(drillTarget('region', 'x', [city], true) as MarkTarget);
    expect(rowsOnly.match(/role="menuitem"/g)).toHaveLength(1);
    expect(rowsOnly).toContain('عرض الصفوف');
    expect(rowsOnly).not.toContain('فلترة');
  });
});

const result = { columns: ['city', 'n'], rows: [['جدة', 900], ['أخرى', 500]], truncated: false };

function LinkedMark() {
  const marks = useMarks(result, 'city');
  return <MarkButton marks={marks} index={0} name="جدة" figure="900" />;
}

function drawing(off: boolean) {
  return renderToStaticMarkup(
    <DrillContext value={{ filters: [], applied: {}, pick: () => undefined, links: new Map([[5, link]]) }}>
      <CardContext value={{ id: 5, title: 'الطلبات', rows: false, off }}>
        <LinkedMark />
      </CardContext>
    </DrillContext>,
  );
}

describe('the board context', () => {
  it('reads only the source widget and does not expose a title from an old peek', () => {
    const client = new QueryClient();
    const widget = { id: 5, visual_config: { x: 'city', y: ['n'], money: [], board_link: link } };
    client.setQueryData(dashboardQueryKey(41), { widgets: [widget] });
    client.setQueryData(peekQueryKey(42), { title: 'Old title' });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/dashboards/41?tab=2']}>
          <DrillProvider dashboardId={41} filters={[]} applied={{}} onChange={() => undefined}>
            <CardContext value={{ id: 5, title: 'الطلبات', rows: false, off: false }}>
              <LinkedMark />
            </CardContext>
            <CardContext value={{ id: 6, title: 'غير مرتبطة', rows: false, off: false }}>
              <LinkedMark />
            </CardContext>
          </DrillProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html.match(/data-mark=/g)).toHaveLength(1);
    expect(html).not.toContain('Old title');
    expect(html).not.toContain('role="menu"');
    client.clear();
  });

  it('enters a plot at the returning value even when another mark is lit', () => {
    function Start() {
      const marks = useMarks(result, 'city');
      return <span>{marks.start}</span>;
    }
    const html = renderToStaticMarkup(
      <BoardReturnContext value={{ cardId: 5, column: 'city', value: 'أخرى' }}>
        <DrillContext value={{ filters: [city], applied: { city: ['جدة'] }, pick: () => undefined }}>
          <CardContext value={{ id: 5, title: 'الطلبات', rows: false, off: false }}>
            <Start />
          </CardContext>
        </DrillContext>
      </BoardReturnContext>,
    );
    expect(html).toBe('<span>1</span>');
  });
});

describe('an internal board action', () => {
  it('makes the raw category a menu trigger with neither a local filter nor rows', () => {
    const html = drawing(false);
    expect(html).toContain('data-value="جدة"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('900');
    expect(html).toContain('aria-description="انقر لمعاينة الانتقال إلى لوحة أخرى"');
    expect(html).not.toContain('متابعة الشحن');
    expect(drawing(true)).not.toContain('data-mark');
  });

  it('keeps the link last, omits folded categories and never uses a measure or blank', () => {
    const marks = columnTargets(result, 'city', [city], 1, true, link);
    expect(marks[0]?.value).toBe('جدة');
    expect(actionsOf(marks[0] as MarkTarget)).toEqual(['filter', 'rows', 'board']);
    expect(marks[1]).toBeNull();
    expect(columnTargets(result, 'n', [], undefined, false, link)).toEqual([]);
    const ambiguous = { ...result, columns: ['city', 'city'] };
    expect(columnTargets(ambiguous, 'city', [], undefined, false, link)).toEqual([]);
    expect(drillTarget('city', 'x'.repeat(1001), [], false, link)).toBeNull();
    expect(drillTarget('city', ' ', [], false, link)).toBeNull();
    expect(drillTarget('city', null, [], false, link)).toBeNull();
  });

  it('requires an explicit choice for links and touch but preserves direct local clicks', () => {
    const local = drillTarget('city', 'جدة', [city]) as MarkTarget;
    const board = drillTarget('city', 'جدة', [], false, link) as MarkTarget;
    expect(actionsOf(board)).toEqual(['board']);
    expect(opensMenu(board, false)).toBe(true);
    expect(opensMenu(local, true)).toBe(true);
    expect(opensMenu(local, false)).toBe(false);
    expect(opensMenu({ ...local, rows: true }, false)).toBe(true);
  });
});

describe('board link preview', () => {
  const target = { column: 'city', value: 'جدة', filter: city, rows: true, link };
  const destination = {
    id: 42, title: 'متابعة الشحن',
    filters: [
      { ...city, name: 'delivery_city', label: 'مدينة التسليم', default_values: ['الرياض'] },
      { ...city, name: 'purchase_month', label: 'شهر الشراء', default_values: ['2026-11'] },
    ],
  };

  it('places the authorized action last with the overrides and the untouched month', () => {
    const preview = boardPreview(link, target, {}, [], destination);
    if (!preview) throw new Error('Expected a preview');
    const html = menu(target, {}, { kind: 'ready', preview });
    expect(html.match(/role="menuitem"/g)).toHaveLength(3);
    expect(html.indexOf('فتح لوحة متابعة الشحن')).toBeGreaterThan(html.indexOf('عرض الصفوف'));
    expect(html).toContain('مدينة التسليم');
    expect(html).toContain('شهر الشراء');
    expect(html).toContain('الافتراضي');
    expect(html).toContain('2026-11');
    expect(html).not.toContain('الرياض');
  });

  it('removes the destination and preview on failure and keeps the local actions', () => {
    for (const kind of ['loading', 'opening', 'failed', 'invalid', 'unavailable'] as const) {
      const html = menu(target, {}, { kind });
      expect(html).not.toContain('متابعة الشحن');
      expect(html).not.toContain('مدينة التسليم');
      expect(html).not.toContain('فتح لوحة');
      expect(html).toContain('فلترة اللوحة');
      expect(html).toContain('عرض الصفوف');
    }
    expect(menu(target, {}, { kind: 'unavailable' })).toContain('الوجهة غير متاحة');
    expect(menu(target, {}, { kind: 'failed' })).toContain('إعادة المحاولة');
    expect(menu(target, {}, { kind: 'loading' })).toContain('aria-busy');
    expect(menu(target, {}, { kind: 'invalid' })).toContain('اطلب من مدير اللوحة مراجعة ربط البطاقة');
    const only = { ...target, rows: false, filter: null };
    expect(menu(only, {}, { kind: 'unavailable' })).toContain('إغلاق');
  });
});
