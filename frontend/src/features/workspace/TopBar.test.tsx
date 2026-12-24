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

it('drops the name on a small phone only beside the five buttons of an admin', () => {
  const bar = (role: Me['role']) => render('/', role).match(/<header[^>]*>/)?.[0];
  expect(bar('admin')).toContain('max-[360px]:[&amp;&gt;a_*+span]:hidden');
  expect(bar('viewer')).not.toContain('span]:hidden');
});

it('reserves phone touch targets and moves actions below navigation on narrow screens', () => {
  const html = render('/', 'admin');
  const bar = html.match(/<header[^>]*>/)?.[0];
  expect(bar).toContain('max-phone:[&amp;&gt;button]:min-w-11');
  expect(bar).toContain('max-phone:[&amp;&gt;button]:min-h-11');
  expect(bar).toContain('max-phone:[&amp;&gt;a]:min-w-11');
  expect(bar).toContain('max-phone:[&amp;&gt;a]:min-h-11');
  expect(bar).toContain('max-[320px]:grid');
  expect(bar).toContain('max-[320px]:grid-cols-[auto_minmax(0,1fr)_auto]');
  expect(bar).not.toContain('max-phone:h-13');
  expect(html).toContain('max-[320px]:col-span-full');
  expect(button(html)).toContain('max-phone:size-11');
});
