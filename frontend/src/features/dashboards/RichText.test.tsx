import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { RichText } from './RichText';

function render(source: string): string {
  return renderToStaticMarkup(<RichText source={source} />);
}

test('draws each mark as its element', () => {
  const html = render('### عنوان\nنص **غامق** و*مائل* و[رابط](https://example.org)\nسطر ثانٍ\n\n- أ\n- ب\n\n1. ج');
  expect(html).toContain('<h3');
  expect(html).toContain('<strong');
  expect(html).toContain('<em>مائل</em>');
  expect(html).toContain('<ul');
  expect(html).toContain('<ol');
  expect(html.match(/<li/g)).toHaveLength(3);
  expect(html).toContain('<br/>');
});

test('opens a web link in a new tab without handing over the opener, and a mail link as it is', () => {
  const web = render('[a](https://example.org)');
  expect(web).toContain('href="https://example.org"');
  expect(web).toContain('target="_blank"');
  expect(web).toContain('rel="noopener noreferrer"');
  const mail = render('[a](mailto:team@example.org)');
  expect(mail).toContain('href="mailto:team@example.org"');
  expect(mail).not.toContain('target=');
});

test('shows an HTML tag as text', () => {
  const html = render('<script>alert(1)</script> <img src=x onerror=alert(1)>');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
});

test('shows a link to a target that is not http, https or mailto as text, with no anchor', () => {
  const html = render('[x](javascript:alert(1)) [y](data:text/html,z) [w](ftp://example.org)');
  expect(html).not.toContain('<a');
  expect(html).not.toContain('href=');
  expect(html).toContain('[x](javascript:alert(1))');
});

test('draws text with no mark as one paragraph', () => {
  expect(render('مجرد نص')).toBe(
    '<div class="max-w-[68ch] text-body leading-[1.7] text-ink-2 text-pretty"><p class="mt-2 first:mt-0">مجرد نص</p></div>',
  );
});
