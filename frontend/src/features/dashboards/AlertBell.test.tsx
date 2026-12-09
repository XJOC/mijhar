import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { AlertBell } from './AlertBell';
import { CardMenu } from './CardMenu';
import { cardTools, type AlertTool, type CardToolState } from './cardTools';

const idle: CardToolState = {
  editTo: '/cards/41/edit?dashboard=11',
  onRefresh: () => undefined,
  refreshing: false,
  fetching: false,
  onExport: () => undefined,
  exporting: false,
  forbidden: false,
};

const NEW_TO = '/settings/alerts/new?card=41&dashboard=11';

function bell(count: number, met = 0, failed = 0): AlertTool {
  const tools = cardTools({ ...idle, alert: { widgetId: 41, cardTitle: 'الطلبات', summary: { count, met, failed }, newTo: NEW_TO, filtersNote: '' } });
  const tool = tools.find((item) => item.id === 'alert');
  if (tool === undefined) {
    throw new Error('the bell is missing');
  }
  return tool;
}

const draw = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

test('the bell is the last tool of an admin card, after edit, refresh and download', () => {
  const tools = cardTools({ ...idle, alert: { widgetId: 41, cardTitle: 'x', summary: { count: 0, met: 0, failed: 0 }, newTo: NEW_TO, filtersNote: '' } });
  expect(tools.map((tool) => tool.id)).toEqual(['edit', 'refresh', 'download', 'alert']);
  expect(cardTools(idle).map((tool) => tool.id)).toEqual(['edit', 'refresh', 'download']);
});

test('a card with no alert gets a link that opens the editor straight away', () => {
  const html = draw(<AlertBell tool={bell(0)} />);
  expect(html).toContain(`href="${NEW_TO.replace('&', '&amp;')}"`);
  expect(html).toContain(`aria-label="${t('alert.bell_new')}"`);
});

test('a card with alerts gets a button that opens a menu, named by its loudest state in words', () => {
  const html = draw(<AlertBell tool={bell(2, 1, 1)} />);
  expect(html).toContain('<button');
  expect(html).toContain(`aria-label="${t('alert.bell_state').replace('{state}', t('alert.state.failed'))}"`);
  expect(html).toMatch(/popovertarget/i);
  // The list of alerts is asked for when the menu opens, not before: a board draws many bells.
  expect(html).not.toContain(t('alert.bell_none'));
});

test('the phone menu carries the bell as its last row, with the state mark on the button', () => {
  const html = draw(<CardMenu tools={cardTools({ ...idle, alert: { widgetId: 41, cardTitle: 'x', summary: { count: 1, met: 1, failed: 0 }, newTo: NEW_TO, filtersNote: '' } })} />);
  expect(html).toContain('data-card-tool="alert"');
  expect(html.lastIndexOf('data-card-tool="alert"')).toBeGreaterThan(html.lastIndexOf('data-card-tool="pdf"'));
});
