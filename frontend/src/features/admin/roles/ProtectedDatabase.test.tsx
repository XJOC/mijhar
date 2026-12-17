import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { NO_GRANTS } from './grants';
import { ProtectedDatabase, revealSourceLink } from './ProtectedDatabase';

test('keyboard focus reveals the link even when the browser considers it in view', () => {
  // Vitest retains only the string overload, which covers the :focus-visible selector.
  const matches = vi.fn<HTMLElement['matches']>().mockReturnValue(true);
  const link = {
    matches: matches as typeof matches & HTMLElement['matches'],
    scrollIntoView: vi.fn<HTMLElement['scrollIntoView']>(),
  };
  revealSourceLink(link);
  expect(matches).toHaveBeenCalledWith(':focus-visible');
  expect(link.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  matches.mockReturnValue(false);
  revealSourceLink(link);
  expect(link.scrollIntoView).toHaveBeenCalledTimes(1);
});

test('the suspended source link clears the sticky editor and phone save controls', () => {
  const database = { id: 7, name: 'Sales', kind: 'mysql' as const, is_active: true, field_suspended: true };
  const html = renderToStaticMarkup(
    <MemoryRouter><ProtectedDatabase database={database} grants={NO_GRANTS} /></MemoryRouter>,
  );
  expect(html).toContain('href="/settings/databases/7/fields"');
  expect(html).toContain('scroll-mt-[50vh]');
  expect(html).toContain('max-phone:scroll-mb-28');
  expect(html).toContain('wrap-anywhere');
});
