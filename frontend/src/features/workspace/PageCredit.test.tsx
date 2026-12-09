import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { PageCredit } from './PageCredit';
import { ShellContext } from './shell';

const credit = 'بواسطة مجهر';

it('shows at the foot of a page that has no column', () => {
  const html = renderToStaticMarkup(<PageCredit />);
  expect(html).toContain(credit);
  expect(html).not.toContain('hidden');
});

it('leaves the credit to the column on desktop, and keeps it on phones', () => {
  const html = renderToStaticMarkup(
    <ShellContext value={{ columnShown: true, showColumn: null }}>
      <PageCredit />
    </ShellContext>,
  );
  expect(html).toContain('hidden max-phone:block');
});
