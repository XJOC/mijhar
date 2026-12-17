import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { SettingsLayout } from '../features/workspace/SettingsLayout';
import { t } from '../i18n';

it('keeps the connection list link readable and touchable on narrow field settings pages', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={['/settings/databases/7/fields']}>
      <SettingsLayout />
    </MemoryRouter>,
  );
  const link = html.match(/<a [^>]*href="\/settings\/databases"[^>]*>[^<]*<\/a>/)?.[0];
  expect(link).toContain(t('admin.projects'));
  expect(link).toContain('max-phone:min-h-11');
  expect(link).toContain('max-phone:items-center');
  expect(link).toContain('max-phone:wrap-anywhere');
  expect(link).toContain('max-phone:text-ink');
});
