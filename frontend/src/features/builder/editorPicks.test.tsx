import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';

import type { BuilderBreakdown, BuilderDef, BuilderSort } from '../../api/builder';
import { t } from '../../i18n';
import { BreakdownPanel } from './BreakdownPanel';
import { SortPanel } from './OrderPanels';
import { bareDef } from './testDefs';
import { inBuilder } from './testShelf';

// The portal needs a browser, and so does a press: the switches hand their presses over by their names.
const press = new Map<string, (value: string) => void>();
vi.mock('./Panel', async (original) => ({
  ...await original<typeof import('./Panel')>(),
  Panel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./Options', async (original) => ({
  ...await original<typeof import('./Options')>(),
  FullSegmented: ({ label, onChange }: { label: string; onChange: (value: string) => void }) => {
    press.set(label, onChange);
    return null;
  },
}));

const orders = (name: string) => ({ table: 'orders', name });
const changed = vi.fn();
const closed = vi.fn();
const actions = { anchor: null, onChange: changed, onRemove: () => undefined, onClose: closed };
const draw = (def: BuilderDef, panel: ReactNode) => renderToStaticMarkup(inBuilder(def, panel));

beforeEach(() => {
  changed.mockClear();
  closed.mockClear();
});

test('an order is turned as its other end is pressed, and its editor stays open', () => {
  const sort: BuilderSort = { by: orders('created_at'), dir: 'desc' };
  draw({ ...bareDef(), sort: [sort] }, <SortPanel {...actions} sort={sort} />);
  press.get(t('builder.sort_dir'))?.('asc');
  expect(changed).toHaveBeenCalledWith({ ...sort, dir: 'asc' });
  expect(closed).not.toHaveBeenCalled();
});

test('an order by a column that is gone stands for no other, until one is picked', () => {
  const html = draw(bareDef(), <SortPanel {...actions} sort={{ by: orders('gone'), dir: 'desc' }} />);
  expect(html).toContain('<option value="" disabled="" selected=""></option>');
});

test('a period is read as it is pressed: the name goes with it, unless somebody wrote one', () => {
  const by = (as: string): BuilderBreakdown => ({ column: orders('created_at'), bucket: 'month', as });
  const pressWeek = (breakdown: BuilderBreakdown, more: Partial<BuilderDef> = {}) => {
    draw({ ...bareDef(), breakdowns: [breakdown], ...more }, <BreakdownPanel {...actions} index={0} breakdown={breakdown} />);
    press.get(t('builder.bucket_label'))?.('week');
  };
  pressWeek(by('month'));
  expect(changed).toHaveBeenLastCalledWith({ ...by('week'), bucket: 'week' }, {});
  pressWeek(by('Paid in'), { measures: [{ fn: 'count', as: 'count' }], running: true });
  expect(changed).toHaveBeenLastCalledWith({ ...by('Paid in'), bucket: 'week' }, { running: true });
  expect(closed).not.toHaveBeenCalled();
});
