import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { t } from '../../i18n';
import { SettingsGroup } from './SettingsGroup';

function render(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <SettingsGroup />
    </MemoryRouter>,
  );
}

it('shows only the entry outside the settings pages', () => {
  const html = render('/');
  expect(html).toContain('href="/settings/identity"');
  expect(html).not.toContain('href="/settings/people"');
});

it('opens the settings pages under it inside them, with the current one marked once', () => {
  const html = render('/settings/people');
  for (const page of ['identity', 'people', 'databases', 'public-links', 'alerts']) {
    expect(html).toContain(`href="/settings/${page}"`);
  }
  expect(html).not.toContain('href="/settings/general"');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toContain(t('settings.group_people'));
  expect(html).not.toContain('href="/settings/roles"');
});
