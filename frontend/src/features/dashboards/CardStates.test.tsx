import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import { t } from '../../i18n';
import { CardEmpty, CardError, CardSkeleton } from './CardStates';

const EDITOR = '/admin/widgets/4?dashboard=3';

function render(node: ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
}

test('the bar-list skeleton carries both row shapes, so a narrow cell does not change shape when the rows arrive', () => {
  const html = renderToStaticMarkup(<CardSkeleton kind="bar" bars />);
  const widths = [...html.matchAll(/style="--bar-inline:([\d.]+)%;--bar-stacked:([\d.]+)%"/g)].map(([, inline, stacked]) => [inline, stacked]);
  // Beside the value the longest bar is 76% of its column; under the label and value it spans the row.
  expect(widths).toEqual([
    ['76.0', '100.0'],
    ['55.0', '72.4'],
    ['30.0', '39.5'],
    ['25.0', '32.9'],
    ['23.0', '30.3'],
  ]);
  // The same 292px content box as the list, where the bar drops to 8px under its label.
  expect(html).toContain('@max-[292px]:h-2');
});

test('a failed card says why in Arabic and never shows the machine code', () => {
  const html = render(<CardError kind="line" error={new ApiError(504, 'query_timeout')} onRetry={() => undefined} actions={{}} />);
  expect(html).toContain(t('errors.query_timeout'));
  expect(html).toContain(t('action.retry'));
  expect(html).not.toContain('query_timeout');
});

test('an admin can open a failed card in the editor; a viewer cannot', () => {
  const error = new ApiError(422, 'sql_syntax');
  const admin = render(<CardError kind="line" error={error} onRetry={() => undefined} actions={{ editTo: EDITOR }} />);
  expect(admin).toContain(t('widget.open_editor'));
  expect(admin).toContain(`href="${EDITOR}"`);
  const viewer = render(<CardError kind="line" error={error} onRetry={() => undefined} actions={{}} />);
  expect(viewer).not.toContain(t('widget.open_editor'));
});

test('an admin can open an empty card in the editor; a viewer cannot', () => {
  const admin = render(<CardEmpty kind="table" actions={{ editTo: EDITOR }} />);
  expect(admin).toContain(t('widget.empty'));
  expect(admin).toContain(`href="${EDITOR}"`);
  expect(render(<CardEmpty kind="table" actions={{}} />)).not.toContain(t('widget.open_editor'));
});

test("a card whose project the viewer may not read says so in the card, with no retry", () => {
  const html = render(<CardError kind="bar" error={new ApiError(403, 'forbidden')} onRetry={() => undefined} actions={{}} />);
  expect(html).toContain(t('widget.forbidden'));
  expect(html).not.toContain(t('errors.forbidden'));
  expect(html).not.toContain(t('action.retry'));
});
