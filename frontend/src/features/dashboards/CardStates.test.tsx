import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import { t } from '../../i18n';
import { CardError, CardSkeleton } from './CardStates';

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

test("a card whose project the viewer may not read says so in the card, with no retry", () => {
  const html = renderToStaticMarkup(
    <CardError kind="bar" error={new ApiError(403, 'forbidden')} onRetry={() => undefined} actions={{}} />,
  );
  expect(html).toContain(t('widget.forbidden'));
  expect(html).not.toContain(t('errors.forbidden'));
  expect(html).not.toContain(t('action.retry'));
});
