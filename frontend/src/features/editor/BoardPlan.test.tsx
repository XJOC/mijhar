import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Layout, Tab, Widget } from '../../api/types';
import { t } from '../../i18n';
import { SETTINGS_KEY } from '../dashboards/useBoardLayout';
import { BoardPlan } from './BoardPlan';
import { TileTools } from './TileTools';

const tabs: Tab[] = [{ id: 1, name: 'One', position: 0 }, { id: 2, name: 'Two', position: 1 }];

function card(id: number, extra: Partial<Widget> = {}): Widget {
  return {
    id, dashboard_id: 3, tab_id: 1, title: `Card ${String(id)}`, chart_type: 'bar', project_id: 1, body: null,
    visual_config: { x: null, y: [], money: [] }, position: id, width: 12, height: 2, col: null, row: null, ...extra,
  };
}

function render(widgets: Widget[], { layout = 'spaced', foreign = [] }: { layout?: Layout; foreign?: number[] } = {}): string {
  const client = new QueryClient();
  client.setQueryData(SETTINGS_KEY, { board_layout: layout });
  const idle = () => undefined;
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BoardPlan
          widgets={widgets}
          foreign={(widget) => foreign.includes(widget.id)}
          tools={(widget) => <TileTools widget={widget} tabs={tabs} moving={false} onMoveToTab={idle} invalidate={[]} onDeleted={idle} />}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tiles = (html: string) => html.match(/<li\b.*?<\/li>/gs) ?? [];
const deleteName = (name: string) => `aria-label="${t('widgets.delete_named').replace('{name}', name)}"`;

test('each card stands where the board has it, at its own size', () => {
  const [first, second] = tiles(render([card(1, { col: 1, row: 1, width: 8, height: 1 }), card(2, { col: 9, row: 1, width: 16, height: 3 })]));
  expect(first).toContain('--card-col:1;--card-row:1');
  expect(first).toMatch(/class="[^"]*\bcol-span-8\b[^"]*\brow-span-1\b/);
  expect(second).toContain('--card-col:9;--card-row:1');
  expect(second).toMatch(/class="[^"]*\bcol-span-16\b[^"]*\brow-span-3\b/);
});

test('cards with no saved place flow in their order, as on the board', () => {
  const html = render([card(1), card(2)]);
  expect(html).not.toContain('--card-col');
  expect(html.indexOf('Card 1')).toBeLessThan(html.indexOf('Card 2'));
});

test('the number that leads the board is coloured here too, and no other card', () => {
  const colour = (row: string | undefined) => row?.includes('bg-field') === true;
  expect(tiles(render([card(1, { chart_type: 'kpi' }), card(2, { chart_type: 'kpi' })])).map(colour)).toEqual([true, false]);
  expect(tiles(render([card(1), card(2, { chart_type: 'kpi' })])).map(colour)).toEqual([false, false]);
});

test('a card opens its editor, and a saved question its own page once it is open to them', () => {
  const html = render([card(1), card(2, { question: { id: 7, open: true } }), card(3, { question: { id: 8, open: false } })]);
  expect(html).toContain('href="/cards/1/edit?dashboard=3"');
  expect(html).toContain('href="/questions/7"');
  expect(html).not.toContain('/questions/8');
  expect(html.split(`>${t('question.saved')}</span>`)).toHaveLength(3);
});

test('a card with an alert stands with its lock in place of every tool', () => {
  const [locked, free] = tiles(render([card(1, { locked: true }), card(2)]));
  expect(locked).toContain(t('lock.has_alert'));
  expect(locked).toContain(`aria-label="${t('lock.card_label')}"`);
  expect(locked).not.toMatch(/<select|href=/);
  expect(locked).not.toContain(deleteName('Card 1'));
  expect(free).toMatch(/<select/);
  expect(free).toContain(deleteName('Card 2'));
});

test('a card on a database they do not use says so and still opens, for its looks', () => {
  const [tile] = tiles(render([card(1)], { foreign: [1] }));
  expect(tile).toContain(t('build.other_database'));
  expect(tile).toContain('href="/cards/1/edit?dashboard=3"');
});

test('deleting asks in words what goes with the card', () => {
  const html = render([card(1, { alerts: { count: 2, failed: 0, met: 0 } }), card(2, { question: { id: 7, open: true } })]);
  expect(html).toContain(t('widgets.delete_question'));
  expect(html).toContain(t('widgets.delete_alerts.two'));
  expect(html).toContain(t('question.remove_card'));
});

test('a heading stands between the grids, and the cards under it start their own', () => {
  const heading = card(2, { chart_type: 'heading', title: '', body: 'المدن', width: 24, height: 1 });
  const html = render([card(1), heading, card(3)]);
  expect(html.match(/<ol\b/g)).toHaveLength(2);
  expect(tiles(html)).toHaveLength(2);
  expect(html.indexOf('</ol>')).toBeLessThan(html.indexOf('>المدن<'));
});

test('both card shapes are drawn: apart on the ground, or joined in one frame', () => {
  expect(render([card(1)])).toMatch(/<ol class="[^"]*\bgap-3\b/);
  expect(render([card(1)], { layout: 'seamed' })).toMatch(/<ol class="[^"]*\bgap-px\b/);
});
