import { t } from '../../i18n';

export type FormatAction = 'heading' | 'bold' | 'italic' | 'link' | 'bullets' | 'numbers';

/** The text after a toolbar action, and what to select in it. */
export interface Edit {
  value: string;
  start: number;
  end: number;
}

const LINK_TARGET = 'https://';

function wrap(value: string, start: number, end: number, mark: string, placeholder: string): Edit {
  const inner = value.slice(start, end) === '' ? placeholder : value.slice(start, end);
  const next = `${value.slice(0, start)}${mark}${inner}${mark}${value.slice(end)}`;
  return { value: next, start: start + mark.length, end: start + mark.length + inner.length };
}

/** `[label](https://)` with the target selected, so the author types over it. */
function link(value: string, start: number, end: number): Edit {
  const label = value.slice(start, end) === '' ? t('text_editor.placeholder_link') : value.slice(start, end);
  const next = `${value.slice(0, start)}[${label}](${LINK_TARGET})${value.slice(end)}`;
  const targetStart = start + label.length + 3;
  return { value: next, start: targetStart, end: targetStart + LINK_TARGET.length };
}

/** The mark each line action puts at a line's start, and how to tell a line has it. */
const LINE_MARKS: Record<'heading' | 'bullets' | 'numbers', { pattern: RegExp; mark: (number: number) => string }> = {
  heading: { pattern: /^#{1,4}\s+/, mark: () => '### ' },
  bullets: { pattern: /^[-*]\s+/, mark: () => '- ' },
  numbers: { pattern: /^\d+\.\s+/, mark: (number) => `${String(number)}. ` },
};

// Any line mark, so a line changes from one kind to another instead of stacking them.
const ANY_MARK = /^(?:#{1,4}\s+|[-*]\s+|\d+\.\s+)/;

/** Marks the lines the selection reaches, or takes the mark off when every one of them has it. */
function markLines(value: string, start: number, end: number, action: 'heading' | 'bullets' | 'numbers'): Edit {
  const from = value.lastIndexOf('\n', start - 1) + 1;
  const to = value.indexOf('\n', end) === -1 ? value.length : value.indexOf('\n', end);
  const lines = value.slice(from, to).split('\n');
  const { pattern, mark } = LINE_MARKS[action];
  const filled = lines.filter((line) => line.trim() !== '');
  const remove = filled.length > 0 && filled.every((line) => pattern.test(line));
  let number = 0;
  const changed = lines.map((line) => {
    if (line.trim() === '') {
      return line;
    }
    number += 1;
    const bare = line.replace(ANY_MARK, '');
    return remove ? bare : `${mark(number)}${bare}`;
  });
  const block = changed.join('\n');
  return { value: `${value.slice(0, from)}${block}${value.slice(to)}`, start: from, end: from + block.length };
}

/** One toolbar button: bold and italic wrap the selection, a link wraps it with a target, the rest mark lines. */
export function applyFormat(value: string, start: number, end: number, action: FormatAction): Edit {
  switch (action) {
    case 'bold':
      return wrap(value, start, end, '**', t('text_editor.placeholder_bold'));
    case 'italic':
      return wrap(value, start, end, '*', t('text_editor.placeholder_italic'));
    case 'link':
      return link(value, start, end);
    default:
      return markLines(value, start, end, action);
  }
}
