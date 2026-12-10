import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { t } from '../../i18n';
import { SettingsMenu } from './SettingsMenu';

function render(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <SettingsMenu />
    </MemoryRouter>,
  );
}

it('lists every settings page under the heading, with the current one marked once', () => {
  const html = render('/settings/people');
  for (const page of ['identity', 'people', 'sign-in', 'databases', 'public-links', 'reports', 'alerts', 'query-log']) {
    expect(html).toContain(`href="/settings/${page}"`);
  }
  expect(html).not.toContain('href="/settings/general"');
  expect(html).not.toContain('href="/settings/roles"');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toContain(t('nav.settings'));
  expect(html).toContain(t('settings.group_people'));
});

it('keeps the section marked on a page under it', () => {
  expect(render('/settings/databases/7')).toMatch(/aria-current="page"[^>]*href="\/settings\/databases"/);
});
