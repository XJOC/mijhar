import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { LabelField } from './LabelField';

function render(value: string) {
  return renderToStaticMarkup(<LabelField original="status" value={value} readOnly={false} onChange={() => undefined} />);
}

it('limits the field to 60 characters and names it by the original', () => {
  const html = render('');
  expect(html).toContain('maxLength="60"');
  expect(html).toContain('status');
  expect(html).not.toContain('/60');
});

it('counts characters only near the limit', () => {
  expect(render('x'.repeat(49))).not.toContain('/60');
  expect(render('x'.repeat(52))).toContain('52/60');
});
