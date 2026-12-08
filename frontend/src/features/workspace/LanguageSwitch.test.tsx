import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { LanguageSwitch } from './LanguageSwitch';

it('names each language in itself and marks the current one', () => {
  const html = renderToStaticMarkup(<LanguageSwitch />);
  expect(html).toContain('>العربية<');
  expect(html).toContain('>English<');
  expect(html.match(/aria-current="true"/g)).toHaveLength(1);
});
