import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { CardHeader } from './WidgetHeader';

function header(databaseName: string | null, period: string | null = null): string {
  return renderToStaticMarkup(
    <CardHeader
      title="Visits"
      headingId="h"
      truncated={false}
      compact={false}
      stamp={null}
      tools={[]}
      databaseName={databaseName}
      period={period}
    />,
  );
}

test("the header names the card's project when the board passes one", () => {
  const html = header('Analytics');
  expect(html).toContain('Analytics');
  expect(html).toContain(t('widget.from_database'));
});

test('the header names no project otherwise', () => {
  expect(header(null)).not.toContain(t('widget.from_database'));
});

test('a KPI series names its period in muted text after the title', () => {
  const html = header(null, 'ديسمبر 2026');
  expect(html).toContain('ديسمبر 2026');
  expect(html.indexOf('Visits')).toBeLessThan(html.indexOf('ديسمبر 2026'));
  expect(html).toContain('text-muted');
});

test('the period gives way when the cell is narrower than 240px, because the comparison line names it', () => {
  expect(header(null, 'ديسمبر 2026')).toContain('@max-[240px]:hidden');
});

test('a card with no period shows none', () => {
  expect(header(null)).not.toContain('@max-[240px]:hidden');
});
