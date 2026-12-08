import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { CardMenu } from './CardMenu';
import { cardTools, type CardToolState } from './cardTools';

const idle: CardToolState = {
  onShowSql: undefined,
  selected: false,
  onRefresh: () => undefined,
  refreshing: false,
  fetching: false,
  onExport: () => undefined,
  exporting: false,
  forbidden: false,
};

/** The labels of the menu's rows, in the order they are drawn. */
function menuRows(state: CardToolState): string[] {
  const html = renderToStaticMarkup(<CardMenu tools={cardTools(state)} />);
  return [...html.matchAll(/<button[^>]*data-card-tool="[a-z]+"[^>]*>.*?<span>([^<]*)<\/span><\/button>/g)].map((match) => match[1] ?? '');
}

test('an admin menu holds the query, refresh and CSV, in that order', () => {
  expect(menuRows({ ...idle, onShowSql: () => undefined })).toEqual([t('widget.show_sql'), t('widget.refresh'), t('widget.export_csv')]);
});

test('anyone else gets refresh and CSV only', () => {
  expect(menuRows(idle)).toEqual([t('widget.refresh'), t('widget.export_csv')]);
});

test('the menu button carries its Arabic name and points at the menu', () => {
  const html = renderToStaticMarkup(<CardMenu tools={cardTools(idle)} />);
  expect(html).toContain(`aria-label="${t('widget.menu')}"`);
  // HTML attribute names ignore case; React writes this one as popoverTarget.
  expect(html).toMatch(/popovertarget="([^"]+)"[\s\S]*id="\1"[^>]*popover="auto"/i);
});

test('busy tools stay in the menu, disabled', () => {
  const tools = cardTools({ ...idle, fetching: true, refreshing: true, exporting: true });
  expect(tools.map((tool) => [tool.id, tool.disabled])).toEqual([
    ['refresh', true],
    ['csv', true],
  ]);
  expect(tools.map((tool) => tool.label)).toEqual([t('widget.refreshing'), t('widget.exporting')]);
});

test('a card the viewer may not read offers neither refresh nor CSV, since both would be refused', () => {
  expect(cardTools({ ...idle, forbidden: true })).toEqual([]);
  expect(renderToStaticMarkup(<CardMenu tools={[]} />)).toBe('');
});
