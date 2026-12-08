import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { CardHeader } from './WidgetHeader';

function header(projectName: string | null): string {
  return renderToStaticMarkup(
    <CardHeader
      title="Visits"
      headingId="h"
      truncated={false}
      compact={false}
      selected={false}
      stamp={null}
      tools={[]}
      projectName={projectName}
    />,
  );
}

test("the header names the card's project when the board passes one", () => {
  const html = header('Analytics');
  expect(html).toContain('Analytics');
  expect(html).toContain(t('widget.from_project'));
});

test('the header names no project otherwise', () => {
  expect(header(null)).not.toContain(t('widget.from_project'));
});
