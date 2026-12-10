import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { Me } from '../../api/types';
import { t } from '../../i18n';
import { TopBar } from './TopBar';

function render(path: string, role: Me['role']) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <TopBar user={{ id: 1, email: 'a@example.com', name: '', role }} menuId="drawer" menuOpen={false} onMenu={() => undefined} menuButtonRef={null} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const button = (html: string) => html.match(/<a [^>]*href="\/settings\/identity"[^>]*>/)?.[0];

it('gives an admin a named settings button before the account button', () => {
  const html = render('/', 'admin');
  expect(button(html)).toContain(`aria-label="${t('nav.settings')}"`);
  expect(button(html)).not.toContain('aria-current');
  expect(html.indexOf('href="/settings/identity"')).toBeLessThan(html.indexOf(`aria-label="${t('workspace.account')}"`));
});

it('keeps it marked on every settings page', () => {
  expect(button(render('/settings/alerts/4', 'admin'))).toContain('aria-current="true"');
});

it('gives nobody else a way into the settings', () => {
  expect(render('/', 'viewer')).not.toContain('href="/settings');
});
