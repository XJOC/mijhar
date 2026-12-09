import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { ThemeChoice } from './ThemeChoice';

it('offers dark, light and auto, with auto checked until a theme is chosen', () => {
  const html = renderToStaticMarkup(<ThemeChoice />);
  expect(html.match(/role="radio"/g)).toHaveLength(3);
  expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-checked="true"[^>]*>تلقائي</);
});

it('lets only the checked option take the tab key', () => {
  const html = renderToStaticMarkup(<ThemeChoice />);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  expect(html.match(/tabindex="-1"/g)).toHaveLength(2);
});
