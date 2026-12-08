import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { CardMenu } from './CardMenu';
import { cardEditorPath, cardTools, type CardToolState } from './cardTools';

const EDITOR = '/admin/widgets/4?dashboard=3';

const idle: CardToolState = {
  editTo: undefined,
  onRefresh: () => undefined,
  refreshing: false,
  fetching: false,
  onExport: () => undefined,
  exporting: false,
  forbidden: false,
};

function renderMenu(state: CardToolState): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <CardMenu tools={cardTools(state)} />
    </MemoryRouter>,
  );
}

/** The labels of the menu's rows, links and buttons alike, in the order they are drawn. */
function menuRows(state: CardToolState): string[] {
  return [...renderMenu(state).matchAll(/<(a|button)[^>]*data-card-tool="[a-z]+"[^>]*>.*?<span>([^<]*)<\/span><\/\1>/g)].map((match) => match[2] ?? '');
}

test('an admin menu holds edit card, refresh and CSV, in that order', () => {
  expect(menuRows({ ...idle, editTo: EDITOR })).toEqual([t('widget.edit'), t('widget.refresh'), t('widget.export_csv')]);
});

test('edit card is a link to the card editor', () => {
  const html = renderMenu({ ...idle, editTo: EDITOR });
  expect(html).toMatch(/<a[^>]*data-card-tool="edit"[^>]*href="\/admin\/widgets\/4\?dashboard=3"|<a[^>]*href="\/admin\/widgets\/4\?dashboard=3"[^>]*data-card-tool="edit"/);
});

test('the card editor opens at the card, beside its dashboard', () => {
  expect(cardEditorPath({ id: 4, dashboard_id: 3 })).toBe(EDITOR);
});

test('anyone else gets refresh and CSV only', () => {
  expect(menuRows(idle)).toEqual([t('widget.refresh'), t('widget.export_csv')]);
});

test('the menu button carries its Arabic name and points at the menu', () => {
  const html = renderMenu(idle);
  expect(html).toContain(`aria-label="${t('widget.menu')}"`);
  // HTML attribute names ignore case; React writes this one as popoverTarget.
  expect(html).toMatch(/popovertarget="([^"]+)"[\s\S]*id="\1"[^>]*popover="auto"/i);
});

test('busy tools stay in the menu, disabled', () => {
  const tools = cardTools({ ...idle, fetching: true, refreshing: true, exporting: true });
  expect(tools.map((tool) => [tool.id, tool.id !== 'edit' && tool.disabled])).toEqual([
    ['refresh', true],
    ['csv', true],
  ]);
  expect(tools.map((tool) => tool.label)).toEqual([t('widget.refreshing'), t('widget.exporting')]);
});

test('a card the viewer may not read offers neither refresh nor CSV, since both would be refused', () => {
  expect(cardTools({ ...idle, forbidden: true })).toEqual([]);
  expect(renderToStaticMarkup(<CardMenu tools={[]} />)).toBe('');
});
