import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { CardMenu } from './CardMenu';
import { cardEditorPath, cardTools, type CardToolState } from './cardTools';

const EDITOR = '/cards/4/edit?dashboard=3';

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

test('an admin menu holds edit card, refresh, then CSV, Excel and PDF, in that order', () => {
  expect(menuRows({ ...idle, editTo: EDITOR })).toEqual([t('widget.edit'), t('widget.refresh'), t('widget.download_csv'), t('widget.download_xlsx'), t('widget.download_pdf')]);
});

test('edit card is a link to the card editor', () => {
  const html = renderMenu({ ...idle, editTo: EDITOR });
  expect(html).toMatch(/<a[^>]*data-card-tool="edit"[^>]*href="\/cards\/4\/edit\?dashboard=3"|<a[^>]*href="\/cards\/4\/edit\?dashboard=3"[^>]*data-card-tool="edit"/);
});

test('the card editor opens at the card, beside its dashboard', () => {
  expect(cardEditorPath({ id: 4, dashboard_id: 3 })).toBe(EDITOR);
});

test('anyone else gets refresh and the three downloads only', () => {
  expect(menuRows(idle)).toEqual([t('widget.refresh'), t('widget.download_csv'), t('widget.download_xlsx'), t('widget.download_pdf')]);
});

test('a card locked against a builder shows its lock where edit would be, with the sentence that says why', () => {
  const locked = { ...idle, locked: t('lock.card') };
  expect(cardTools(locked).map((tool) => tool.id)).toEqual(['locked', 'refresh', 'download']);
  const html = renderMenu(locked);
  expect(html).toContain(t('lock.card'));
  expect(html).toContain('aria-disabled="true"');
  expect(html).not.toContain('/cards/');
});

test('the menu button carries its Arabic name and points at the menu', () => {
  const html = renderMenu(idle);
  expect(html).toContain(`aria-label="${t('widget.menu')}"`);
  // HTML attribute names ignore case; React writes this one as popoverTarget.
  expect(html).toMatch(/popovertarget="([^"]+)"[\s\S]*id="\1"[^>]*popover="auto"/i);
});

test('busy tools stay in the menu, disabled', () => {
  const tools = cardTools({ ...idle, fetching: true, refreshing: true, exporting: true });
  expect(tools.map((tool) => [tool.id, 'disabled' in tool && tool.disabled])).toEqual([
    ['refresh', true],
    ['download', true],
  ]);
  expect(tools.map((tool) => tool.label)).toEqual([t('widget.refreshing'), t('widget.exporting')]);
});

test('a saved question’s card opens its page, and a card of its own may be saved as one', () => {
  const asked = cardTools({ ...idle, editTo: undefined, questionTo: '/questions/7' });
  expect(asked.map((tool) => tool.id)).toEqual(['question', 'refresh', 'download']);
  expect(renderMenu({ ...idle, editTo: undefined, questionTo: '/questions/7' })).toContain('href="/questions/7"');
  const own = cardTools({ ...idle, editTo: EDITOR, onSave: () => undefined });
  expect(own.map((tool) => tool.id)).toEqual(['edit', 'save', 'refresh', 'download']);
});

test('a card the viewer may not read offers neither refresh nor a download, since both would be refused', () => {
  expect(cardTools({ ...idle, forbidden: true })).toEqual([]);
  expect(renderToStaticMarkup(<CardMenu tools={[]} />)).toBe('');
});

test('the download tool lists CSV, Excel then PDF, each with its extension, and a third format would be one more entry', () => {
  const tool = cardTools(idle).find((one) => one.id === 'download');
  expect(tool?.id === 'download' ? tool.formats.map((format) => [format.id, format.name, format.extension]) : []).toEqual([
    ['csv', 'CSV', '.csv'],
    ['xlsx', 'Excel', '.xlsx'],
    ['pdf', 'PDF', '.pdf'],
  ]);
});

test('choosing a format runs that format only', () => {
  const calls: string[] = [];
  const tool = cardTools({ ...idle, onExport: () => calls.push('csv'), onExportXlsx: () => calls.push('xlsx'), onExportPdf: () => calls.push('pdf') }).find((one) => one.id === 'download');
  if (tool?.id === 'download') {
    tool.formats[2]?.onSelect();
    tool.formats[1]?.onSelect();
    tool.formats[0]?.onSelect();
  }
  expect(calls).toEqual(['pdf', 'xlsx', 'csv']);
});
