import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import type { CardTool } from './cardTools';
import { CardHeader } from './WidgetHeader';

function header(databaseName: string | null, period: string | null = null, compact = true): string {
  return renderToStaticMarkup(
    <CardHeader
      title="Visits"
      headingId="h"
      truncated={false}
      compact={compact}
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

test("a chart's period, which may carry its unit, stays whole at any width", () => {
  const html = header(null, '2026، بالريال', false);
  expect(html).toContain('2026، بالريال');
  expect(html).not.toContain('@max-[240px]:hidden');
});

test('a card with no period shows none', () => {
  expect(header(null)).not.toContain('@max-[240px]:hidden');
});

const REFRESH = { id: 'refresh', label: t('widget.refresh'), icon: 'refresh', onSelect: () => undefined, disabled: false, spinning: false } as const;

function toolsHeader(tools: CardTool[], onEnlarge?: () => void): string {
  return renderToStaticMarkup(
    <CardHeader title="Visits" headingId="h" truncated={false} compact stamp={null} tools={tools} onEnlarge={onEnlarge} />,
  );
}

test('a card shows enlarge and its menu at all times, the other actions inside the menu', () => {
  const html = toolsHeader([REFRESH], () => undefined);
  expect(html.match(/data-card-tools=/g)).toHaveLength(1);
  expect(html).toMatch(new RegExp(`aria-label="${t('board.enlarge').split(' ')[0] ?? ''} «[^»]+»"`));
  expect(html).toContain(`aria-label="${t('widget.menu')}"`);
  expect(html).toContain('data-card-tool="refresh"');
  expect(html).not.toContain('opacity-0');
});

test('a card with nothing to act on, such as a public one, has no buttons', () => {
  expect(toolsHeader([])).not.toContain('data-card-tools');
});

test.each([0, 2])('the bell stands before the two buttons only when the card has alerts (%s)', (count) => {
  const bell: CardTool = {
    id: 'alert', label: t('alert.bell'), icon: 'bell', widgetId: 1, cardTitle: 'x',
    summary: { count, met: 0, failed: 0 }, newTo: '/new', filtersNote: '',
  };
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <CardHeader title="Visits" headingId="h" truncated={false} compact stamp={null} tools={[REFRESH, bell]} onEnlarge={() => undefined} />
    </MemoryRouter>,
  );
  // With alerts it leaves the menu; without, it is a row of it.
  expect(html.includes('data-card-tool="alert"')).toBe(count === 0);
  if (count > 0) {
    expect(html.indexOf('aria-haspopup="menu"')).toBeLessThan(html.indexOf('data-card-enlarge'));
  }
});

test('a two-up phone cell keeps "…" alone on the title\'s row, and its menu opens the card large', () => {
  const html = toolsHeader([REFRESH], () => undefined);
  expect(html).toMatch(/data-card-enlarge=""[^>]*max-phone:@max-\[200px\]:hidden/);
  expect(html).toMatch(/data-card-tool="enlarge"[^>]*max-phone:@max-\[200px\]:flex/);
  expect(html.indexOf('data-card-tool="enlarge"')).toBeLessThan(html.indexOf('data-card-tool="refresh"'));
});

test('a card with no menu keeps its enlarge button at every width', () => {
  const html = toolsHeader([], () => undefined);
  expect(html).toContain('data-card-enlarge');
  expect(html).not.toContain('max-phone:@max-[200px]:hidden');
});
