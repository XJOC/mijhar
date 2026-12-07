import { autocompletion, type CompletionSource } from '@codemirror/autocomplete';
import { history, defaultKeymap, historyKeymap } from '@codemirror/commands';
import { MySQL, sql } from '@codemirror/lang-sql';
import { bracketMatching, defaultHighlightStyle, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
  MatchDecorator,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';

import { variableCompletion } from './completion';

// The default style's tag groups are kept and its colours swapped for tokens,
// because naming tags directly needs @lezer/highlight, a package outside the
// approved list. A group whose colour is not listed keeps the text colour.
const TOKEN_FOR_DEFAULT_COLOR: Record<string, string> = {
  '#708': 'var(--color-accent)', // keywords
  '#219': 'var(--color-chart-3)', // atoms and booleans
  '#085': 'var(--color-chart-3)', // type names
  '#164': 'var(--color-chart-5)', // numbers
  '#a11': 'var(--color-chart-2)', // strings
  '#256': 'var(--color-chart-4)', // special names
  '#940': 'var(--color-text-muted)', // comments
  '#f00': 'var(--color-negative)', // invalid
};

const sqlHighlight = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) =>
    typeof spec.color === 'string' ? { ...spec, color: TOKEN_FOR_DEFAULT_COLOR[spec.color] ?? 'inherit' } : spec,
  ),
);

// Marks `{{name}}` and the `[[`/`]]` of optional blocks so they stand out from
// plain SQL. Only for colour: the server's template parser decides what they mean.
const templateMatcher = new MatchDecorator({
  regexp: /\{\{[^{}\n]*\}\}|\[\[|\]\]/g,
  decoration: (match) => Decoration.mark({ class: match[0].startsWith('{{') ? 'cm-template-variable' : 'cm-template-block' }),
});

const templateMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = templateMatcher.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = templateMatcher.updateDeco(update, this.decorations);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

// Filter names after `{{`. Keywords come from lang-sql itself. Table and
// column names wait for a schema shape in PROJECT_PLAN.md section 8.
function filterNameSource(filterNames: () => readonly string[]): CompletionSource {
  return (context) => {
    const line = context.state.doc.lineAt(context.pos);
    const found = variableCompletion(line.text.slice(0, context.pos - line.from), filterNames());
    if (found === null) {
      return null;
    }
    const closed = context.state.sliceDoc(context.pos, context.pos + 2) === '}}';
    return {
      from: line.from + found.from,
      options: found.names.map((name) => ({ label: name, type: 'variable', apply: closed ? name : `${name}}}` })),
      validFor: /^[^{}\s]*$/,
    };
  };
}

const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--color-surface-raised)',
    color: 'var(--color-text)',
    border: '1px solid var(--color-border)',
    borderRadius: '0.25rem',
  },
  // On the content, not the frame, so a click anywhere in the empty area lands in the text.
  '.cm-content, .cm-gutter': { minHeight: '12rem' },
  '&.cm-focused': { outline: '2px solid var(--color-accent)' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.5', maxHeight: '28rem' },
  '.cm-gutters': {
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text-muted)',
    borderInlineEnd: '1px solid var(--color-border)',
  },
  '.cm-activeLine': { backgroundColor: 'var(--color-surface)' },
  '.cm-template-variable': { color: 'var(--color-chart-4)', fontWeight: '600' },
  '.cm-template-block': { color: 'var(--color-chart-2)', fontWeight: '600' },
  '.cm-tooltip': { backgroundColor: 'var(--color-surface-raised)', border: '1px solid var(--color-border)' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    backgroundColor: 'var(--color-accent)',
    color: 'var(--color-on-accent)',
  },
});

/**
 * Everything the SQL editor needs except the document and the change listener.
 * `filterNames` is read on each completion, so the editor is not rebuilt when they change.
 */
export function sqlEditorExtensions(labelId: string, filterNames: () => readonly string[]): Extension[] {
  return [
    lineNumbers(),
    history(),
    drawSelection(),
    highlightActiveLine(),
    bracketMatching(),
    EditorView.lineWrapping,
    // Tab stays a focus move, so keyboard users can leave the editor.
    keymap.of([...defaultKeymap, ...historyKeymap]),
    sql({ dialect: MySQL, upperCaseKeywords: true }),
    MySQL.language.data.of({ autocomplete: filterNameSource(filterNames) }),
    autocompletion(),
    syntaxHighlighting(sqlHighlight),
    templateMarks,
    editorTheme,
    EditorView.contentAttributes.of({ 'aria-labelledby': labelId }),
  ];
}
