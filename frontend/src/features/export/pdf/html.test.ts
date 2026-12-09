import { expect, test } from 'vitest';

import { div, el, fill, isolate, raw, smart, txt } from './html';

test('text is escaped, so a card title can never become markup', () => {
  expect(txt('a < b & "c"')).toBe('a &lt; b &amp; &quot;c&quot;');
});

test('children that are null or false are left out', () => {
  expect(el('div', 'x:y', [txt('a'), null, false, txt('b')])).toBe('<div style="x:y">ab</div>');
});

test('a run with no Arabic is kept in reading order, so a date is never turned around', () => {
  expect(smart('2026-12-06')).toContain('unicode-bidi:isolate;direction:ltr');
  expect(smart('A-17')).toContain('direction:ltr');
});

test('text with Arabic in it is left to the line, with its numbers', () => {
  expect(smart('الإيرادات 2026')).toBe('الإيرادات 2026');
});

test('isolate wraps its children and takes extra style', () => {
  expect(isolate(txt('09:34'), 'font-size:12px')).toBe('<span style="unicode-bidi:isolate;direction:ltr;font-size:12px">09:34</span>');
});

test('a message keeps its words escaped and puts markup only in its holes', () => {
  const out = fill('صُدِّر {when} <b>', { when: div('', raw('<i>x</i>')) });
  expect(out).toBe('صُدِّر <div style=""><i>x</i></div> &lt;b&gt;');
});

test('a hole the caller did not give stays as written', () => {
  expect(fill('a {missing} b', {})).toBe('a {missing} b');
});
