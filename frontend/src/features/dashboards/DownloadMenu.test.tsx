import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { cardTools, type DownloadTool } from './cardTools';
import { DownloadMenu } from './DownloadMenu';

const state = {
  editTo: undefined,
  onRefresh: () => undefined,
  refreshing: false,
  fetching: false,
  onExport: () => undefined,
  exporting: false,
  forbidden: false,
};

function download(exporting: boolean): DownloadTool {
  const tool = cardTools({ ...state, exporting }).find((one) => one.id === 'download');
  if (tool?.id !== 'download') {
    throw new Error('no download tool');
  }
  return tool;
}

test('the button carries its Arabic name and says it opens a menu', () => {
  const html = renderToStaticMarkup(<DownloadMenu tool={download(false)} />);
  expect(html).toContain(`aria-label="${t('download.menu')}"`);
  expect(html).toContain('aria-haspopup="menu"');
});

test('the menu lists each format by name with its extension, as menu items', () => {
  const html = renderToStaticMarkup(<DownloadMenu tool={download(false)} />);
  expect(html).toContain('role="menu"');
  expect(html.match(/role="menuitem"/g)).toHaveLength(3);
  expect(html).toMatch(/CSV<\/span><span[^>]*>\.csv/);
  expect(html).toMatch(/Excel<\/span><span[^>]*>\.xlsx/);
  expect(html).toMatch(/PDF<\/span><span[^>]*>\.pdf/);
});

test('while a download runs the button is disabled and says so', () => {
  const html = renderToStaticMarkup(<DownloadMenu tool={download(true)} />);
  expect(html).toContain(`aria-label="${t('widget.exporting')}"`);
  expect(html).toMatch(/<button[^>]*disabled/);
});

test('on a page the button says what it does, and the menu says how much it takes', () => {
  const html = renderToStaticMarkup(<DownloadMenu page tool={{ ...download(false), label: t('result.download_menu') }} />);
  expect(html.replace(/<[^>]+>/g, ' ')).toContain(t('result.download'));
  expect(html).toContain(t('result.download_note'));
  expect(html).not.toContain(t('download.menu'));
});

test('on a page a running download keeps the button focusable, and it opens nothing', () => {
  const html = renderToStaticMarkup(<DownloadMenu page busy tool={download(false)} />);
  const button = /<button[^>]*aria-haspopup="menu"[^>]*>/.exec(html)?.[0] ?? '';
  expect(button).toContain('aria-disabled="true"');
  expect(button).not.toContain(' disabled=""');
  expect(button).not.toMatch(/popovertarget/i);
});
