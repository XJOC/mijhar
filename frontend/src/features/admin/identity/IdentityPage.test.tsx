import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Identity } from '../../../api/identity';
import type { Layout } from '../../../api/types';
import { t } from '../../../i18n';
import { SETTINGS_KEY } from '../../dashboards/useBoardLayout';
import { IDENTITY_KEY } from '../../identity/brand';
import { IdentityPage } from './IdentityPage';

const identity: Identity = {
  product_name: 'Rawasi',
  primary_color: null,
  second_color: null,
  chart_mode: 'follow',
  currency: 'SAR',
  tokens: null,
  logos: { light: null, dark: null },
};

function render(layout: Layout | null): string {
  const client = new QueryClient();
  client.setQueryData(IDENTITY_KEY, identity);
  if (layout !== null) {
    client.setQueryData(SETTINGS_KEY, { board_layout: layout });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <IdentityPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('the card shape is the fifth step, and the sample board is drawn in it', () => {
  const html = render('spaced');
  expect(html).toContain(t('identity.step_shape'));
  expect(html).toContain(t('layout.seamed'));
  // Seamed is the first of the two, so the checked one is the second.
  expect(html.match(/name="board-layout"( checked="")?/g)).toEqual(['name="board-layout"', 'name="board-layout" checked=""']);
  expect(html).toContain('grid grid-cols-2 gap-3');
  expect(render('seamed')).toContain('gap-px overflow-hidden border-y border-seam');
});

test('waits for the saved shape before offering to change it', () => {
  const html = render(null);
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain('name="board-layout"');
});
