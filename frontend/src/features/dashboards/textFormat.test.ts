import { describe, expect, it } from 'vitest';

import { firstLineOf, hasUnsafeLink, parseRichText, type Inline } from './textFormat';

function text(value: string): Inline {
  return { type: 'text', text: value };
}

describe('parseRichText paragraphs and inline marks', () => {
  it('reads text with no mark as one paragraph', () => {
    expect(parseRichText('الإيرادات تشمل الضريبة')).toEqual([{ type: 'paragraph', children: [text('الإيرادات تشمل الضريبة')] }]);
  });

  it('reads nothing from empty or blank text', () => {
    expect(parseRichText('')).toEqual([]);
    expect(parseRichText('  \n\n \n')).toEqual([]);
  });

  it('starts a paragraph after a blank line and breaks the line inside one', () => {
    expect(parseRichText('a\nb\n\nc')).toEqual([
      { type: 'paragraph', children: [text('a'), { type: 'break' }, text('b')] },
      { type: 'paragraph', children: [text('c')] },
    ]);
  });

  it('reads Windows line ends like any other', () => {
    expect(parseRichText('a\r\n\r\nb')).toHaveLength(2);
  });

  it('reads bold', () => {
    expect(parseRichText('x **y** z')).toEqual([
      { type: 'paragraph', children: [text('x '), { type: 'strong', children: [text('y')] }, text(' z')] },
    ]);
  });

  it('reads italic', () => {
    expect(parseRichText('x *y* z')).toEqual([
      { type: 'paragraph', children: [text('x '), { type: 'em', children: [text('y')] }, text(' z')] },
    ]);
  });

  it('keeps stars that do not close or that have spaces inside as typed', () => {
    expect(parseRichText('2 * 3 * 4')).toEqual([{ type: 'paragraph', children: [text('2 * 3 * 4')] }]);
    expect(parseRichText('**open')).toEqual([{ type: 'paragraph', children: [text('**open')] }]);
  });

  it('reads italic inside bold', () => {
    expect(parseRichText('**a *b* c**')).toEqual([
      { type: 'paragraph', children: [{ type: 'strong', children: [text('a '), { type: 'em', children: [text('b')] }, text(' c')] }] },
    ]);
  });

  it('reads a link to https, http and mailto', () => {
    for (const href of ['https://example.org/a?b=1', 'http://example.org', 'mailto:team@example.org', 'HTTPS://EXAMPLE.ORG']) {
      expect(parseRichText(`[دليل](${href})`)).toEqual([{ type: 'paragraph', children: [{ type: 'link', href, label: 'دليل' }] }]);
    }
  });

  it('shows a link to any other target as typed', () => {
    for (const target of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.org', '/relative', '//example.org', 'https://']) {
      const source = `[x](${target})`;
      expect(parseRichText(source)).toEqual([{ type: 'paragraph', children: [text(source)] }]);
    }
  });

});

describe('parseRichText lists and headings', () => {
  it('reads bulleted items with a dash or a star, and numbered items', () => {
    expect(parseRichText('- a\n* b')).toEqual([{ type: 'list', ordered: false, items: [[text('a')], [text('b')]] }]);
    expect(parseRichText('1. a\n2. b')).toEqual([{ type: 'list', ordered: true, items: [[text('a')], [text('b')]] }]);
  });

  it('starts a new list when the kind changes, and ends it at a blank line or a text line', () => {
    expect(parseRichText('- a\n1. b')).toEqual([
      { type: 'list', ordered: false, items: [[text('a')]] },
      { type: 'list', ordered: true, items: [[text('b')]] },
    ]);
    expect(parseRichText('- a\nnote')).toEqual([
      { type: 'list', ordered: false, items: [[text('a')]] },
      { type: 'paragraph', children: [text('note')] },
    ]);
    expect(parseRichText('- a\n\n- b')).toHaveLength(2);
  });

  it('does not take bold at the start of a line for a bullet', () => {
    expect(parseRichText('**a** b')[0]?.type).toBe('paragraph');
  });

  it('reads one to three hashes as the larger heading and four as the smaller one', () => {
    expect(parseRichText('# a')).toEqual([{ type: 'heading', level: 3, children: [text('a')] }]);
    expect(parseRichText('## a')).toEqual([{ type: 'heading', level: 3, children: [text('a')] }]);
    expect(parseRichText('### a')).toEqual([{ type: 'heading', level: 3, children: [text('a')] }]);
    expect(parseRichText('#### a')).toEqual([{ type: 'heading', level: 4, children: [text('a')] }]);
  });

  it('shows five hashes, and hashes with no space, as typed', () => {
    expect(parseRichText('##### a')).toEqual([{ type: 'paragraph', children: [text('##### a')] }]);
    expect(parseRichText('#a')).toEqual([{ type: 'paragraph', children: [text('#a')] }]);
  });

});

describe('parseRichText marks outside the set', () => {
  it('keeps an HTML tag as text, never as an element', () => {
    expect(parseRichText('<script>alert(1)</script> <b>x</b>')).toEqual([
      { type: 'paragraph', children: [text('<script>alert(1)</script> <b>x</b>')] },
    ]);
  });

  it('keeps an image or table mark as typed', () => {
    expect(parseRichText('![alt](https://example.org/a.png)')).toEqual([
      { type: 'paragraph', children: [text('![alt](https://example.org/a.png)')] },
    ]);
    expect(parseRichText('| a | b |')).toEqual([{ type: 'paragraph', children: [text('| a | b |')] }]);
  });
});

describe('hasUnsafeLink', () => {
  it('is true only when a link has a target the reader would not open', () => {
    expect(hasUnsafeLink('[a](javascript:alert(1))')).toBe(true);
    expect(hasUnsafeLink('[a](ftp://example.org)')).toBe(true);
    expect(hasUnsafeLink('[a](https://example.org) and [b](mailto:x@example.org)')).toBe(false);
    expect(hasUnsafeLink('no link, (just) [brackets]')).toBe(false);
  });
});

describe('firstLineOf', () => {
  it('is the first line without its marks', () => {
    expect(firstLineOf('### كيف تُحسب **الأرقام**\nالتفاصيل')).toBe('كيف تُحسب الأرقام');
    expect(firstLineOf('\n\n- [دليل](https://example.org) *مهم*')).toBe('دليل مهم');
    expect(firstLineOf('')).toBe('');
  });
});
