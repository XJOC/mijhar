import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { EmailFrame } from './EmailFrame';

const HTML = '<p>hello</p><script>alert(1)</script>';

test('the message sits in an iframe with an empty sandbox, so no script, form or navigation can run from it', () => {
  const html = renderToStaticMarkup(<EmailFrame html={HTML} title="subject" width="desktop" />);
  expect(html).toMatch(/<iframe[^>]*\ssandbox=""/);
  // Not even `allow-same-origin`: the message must not reach the page's storage or cookies.
  expect(html).not.toContain('allow-');
});

test('the message goes in srcdoc, never in the page itself, and the frame has a name for screen readers', () => {
  const html = renderToStaticMarkup(<EmailFrame html={HTML} title="the subject" width="phone" />);
  expect(html).toContain('title="the subject"');
  expect(html).toContain('srcDoc=');
  // The script tag is only ever inside the escaped attribute.
  expect(html).not.toContain('<script>');
});

test('the phone width is 375px and the desktop 600px, never wider than the space it has', () => {
  expect(renderToStaticMarkup(<EmailFrame html="" title="x" width="phone" />)).toContain('width:min(100%, 375px)');
  expect(renderToStaticMarkup(<EmailFrame html="" title="x" width="desktop" />)).toContain('width:min(100%, 600px)');
});
