import { RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';

/** Which lines of the generated SQL (0-based) carry which mark. */
export interface LineMarks {
  /** Lines the hovered or focused pill wrote: the accent wash. */
  lit: readonly number[];
  /** Lines a choice just wrote: a wash that fades over 1.4 seconds. */
  fresh: readonly number[];
  /** Lines whose column is gone: the wavy coral underline. */
  gone: readonly number[];
}

export const NO_MARKS: LineMarks = { lit: [], fresh: [], gone: [] };

export const setMarks = StateEffect.define<LineMarks>();

const LIT = Decoration.line({ class: 'cm-builder-lit' });
const FRESH = Decoration.line({ class: 'cm-builder-wash' });
const GONE = Decoration.line({ class: 'cm-builder-gone' });

function decorate(state: EditorView['state'], marks: LineMarks): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (let index = 0; index < state.doc.lines; index += 1) {
    const line = state.doc.line(index + 1);
    // Line decorations at one position must be added in order of their precedence; the classes combine in the DOM.
    if (marks.gone.includes(index)) {
      builder.add(line.from, line.from, GONE);
    }
    if (marks.lit.includes(index)) {
      builder.add(line.from, line.from, LIT);
    }
    if (marks.fresh.includes(index)) {
      builder.add(line.from, line.from, FRESH);
    }
  }
  return builder.finish();
}

const marksField = StateField.define<{ marks: LineMarks; decorations: DecorationSet }>({
  create: (state) => ({ marks: NO_MARKS, decorations: decorate(state, NO_MARKS) }),
  update(value, transaction) {
    const effect = transaction.effects.find((item) => item.is(setMarks));
    const marks = effect?.value ?? value.marks;
    // The text is replaced as a whole when the question changes, so the marks are redrawn with it.
    return effect === undefined && !transaction.docChanged
      ? value
      : { marks, decorations: decorate(transaction.state, marks) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

// The wash and the underline use the tokens; the wavy underline is the one DESIGN.md gives a line that cannot run.
const theme = EditorView.theme({
  '.cm-line': { transition: 'background-color 160ms var(--ease-standard)' },
  '.cm-builder-lit': { backgroundColor: 'var(--color-accent-wash)' },
  '.cm-builder-gone': {
    textDecoration: 'wavy underline var(--color-down)',
    textUnderlineOffset: '4px',
  },
});

export const lineMarks: Extension = [marksField, theme];

/** The lines of `next` whose text is new: not among the lines of `previous`, counting repeats. */
export function newLines(previous: readonly string[], next: readonly string[]): number[] {
  const left = new Map<string, number>();
  for (const text of previous) {
    left.set(text, (left.get(text) ?? 0) + 1);
  }
  const fresh: number[] = [];
  next.forEach((text, index) => {
    const count = left.get(text) ?? 0;
    if (count > 0) {
      left.set(text, count - 1);
    } else {
      fresh.push(index);
    }
  });
  return fresh;
}
