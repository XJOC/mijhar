import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import { t } from '../../i18n';
import { FilterField } from './FilterField';

// A closed panel draws nothing on the server; this one is drawn open.
vi.mock('../../components/Popover', () => ({
  Popover: ({ sheet, children }: { sheet?: boolean; children: (close: () => void) => ReactNode }) => <div data-sheet={sheet}>{children(() => undefined)}</div>,
}));

test("a fixed list opens as a sheet on a phone and carries the bar's apply with it", () => {
  const html = renderToStaticMarkup(
    <FilterField filter={{ name: 'channel', label: 'Channel', kind: 'text', multiple: true, allowed_values: ['a', 'b'] }} value={['a']} onChange={() => undefined} />,
  );
  expect(html).toContain('data-sheet="true"');
  expect(html).toMatch(new RegExp(`<button type="button"[^>]*phone:hidden[^>]*>${t('filters.apply')}</button>`));
});
