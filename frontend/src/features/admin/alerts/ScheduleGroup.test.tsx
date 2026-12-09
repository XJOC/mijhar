import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { blankDraft } from './alertDraft';
import { ScheduleGroup } from './ScheduleGroup';

test('the hint under the hour keeps the sign of the offset in front', () => {
  const html = renderToStaticMarkup(<ScheduleGroup draft={blankDraft(1)} now={new Date('2026-12-09T10:00:00Z')} offset="+03:00" onChange={() => undefined} />);
  expect(html).toContain('<bdi dir="ltr" class="whitespace-nowrap">+03:00</bdi>');
});
