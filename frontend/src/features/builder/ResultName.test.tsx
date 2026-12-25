import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import type { BuilderBreakdown, BuilderDef, BuilderMeasure } from '../../api/builder';
import { t } from '../../i18n';
import { BreakdownPanel } from './BreakdownPanel';
import { MeasurePanel } from './MeasurePanels';
import { bareDef } from './testDefs';
import { inBuilder } from './testShelf';

// The portal needs a browser: the title and the fields stand in place.
vi.mock('./Panel', async (original) => ({
  ...await original<typeof import('./Panel')>(),
  Panel: ({ title, children }: { title: ReactNode; children: ReactNode }) => <div><h3>{title}</h3>{children}</div>,
}));

const nothing = () => undefined;
const closed = { anchor: null, index: 0, onChange: nothing, onRemove: nothing, onClose: nothing };
const editor = (def: BuilderDef, panel: ReactNode) => renderToStaticMarkup(inBuilder(def, panel));
const measured = (measure: BuilderMeasure) => editor({ ...bareDef(), measures: [measure] }, <MeasurePanel {...closed} measure={measure} />);
const split = (breakdown: BuilderBreakdown, more: Partial<BuilderDef> = {}) =>
  editor({ ...bareDef(), breakdowns: [breakdown], ...more }, <BreakdownPanel {...closed} breakdown={breakdown} />);

const total = { table: 'orders', name: 'total' };
const day = { table: 'orders', name: 'created_at' };

test("a choice's name is its own words, ready to be written over, and not the name SQL has for it", () => {
  const words = `${t('builder.fn.sum')} Order amount`;
  const html = measured({ fn: 'sum', column: total, as: 'sum_total' });
  expect(html).toContain(`value="${words}"`);
  expect(html).not.toContain('sum_total');
  expect(measured({ fn: 'sum', column: total, as: 'Sales' })).toContain('value="Sales"');
});

test('a split says what goes with it alone: the week its first day, and adding up its order', () => {
  const by = (bucket: BuilderBreakdown['bucket']) => split({ column: day, bucket, as: 'month' });
  expect(by('week')).toContain(t('builder.week_starts'));
  expect(by('month')).not.toContain(t('builder.week_starts'));
  const counted: Partial<BuilderDef> = { measures: [{ fn: 'count', as: 'count' }] };
  expect(split({ column: day, bucket: 'month', as: 'month' }, counted)).not.toContain(t('builder.running_hint'));
  expect(split({ column: day, bucket: 'month', as: 'month' }, { ...counted, running: true })).toContain(t('builder.running_hint'));
});
