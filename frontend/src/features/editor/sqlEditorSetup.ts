import { autocompletion, type CompletionContext, type CompletionSource } from '@codemirror/autocomplete';
import { history, defaultKeymap, historyKeymap } from '@codemirror/commands';
import { keywordCompletionSource, MySQL, schemaCompletionSource, sql } from '@codemirror/lang-sql';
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

import type { Schema } from '../../api/types';
import { schemaNamespace, variableCompletion } from './completion';

// The default style's tag groups are kept and its colours swapped for the
// syntax tokens, because naming tags directly needs @lezer/highlight, a
// package outside the approved list. DESIGN.md colours keywords, functions,
// parameters and comments only; every other group keeps the text colour.
const TOKEN_FOR_DEFAULT_COLOR: Record<string, string> = {
  '#708': 'var(--color-syntax-keyword)', // keywords
  '#256': 'var(--color-syntax-function)', // special names
  '#940': 'var(--color-syntax-comment)', // comments
  '#f00': 'var(--color-down)', // invalid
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

/** Where the cursor sits inside an open `{{`, with the filter names that fit; null outside one. */
function variableAt(context: CompletionContext, names: readonly string[]) {
  const line = context.state.doc.lineAt(context.pos);
  const found = variableCompletion(line.text.slice(0, context.pos - line.from), names);
  return found === null ? null : { ...found, from: line.from + found.from };
}

function filterNameSource(filterNames: () => readonly string[]): CompletionSource {
  return (context) => {
    const found = variableAt(context, filterNames());
    if (found === null) {
      return null;
    }
    const closed = context.state.sliceDoc(context.pos, context.pos + 2) === '}}';
    return {
      from: found.from,
      options: found.names.map((name) => ({ label: name, type: 'variable', apply: closed ? name : `${name}}}` })),
      validFor: /^[^{}\s]*$/,
    };
  };
}

// Inside `{{` only a filter name is valid, so keywords and tables stay out of the list there.
function outsideVariables(source: CompletionSource): CompletionSource {
  return (context) => (variableAt(context, []) === null ? source(context) : null);
}

// lang-sql builds its lookup tables once per schema, so the source is rebuilt
// only when a new schema object arrives. Without a schema (still loading, or
// the catalog is out of reach) only keywords and filter names are offered.
function tableSource(schema: () => Schema | undefined): CompletionSource {
  let built: { from: Schema; source: CompletionSource } | null = null;
  return (context) => {
    const current = schema();
    if (current === undefined) {
      return null;
    }
    if (built?.from !== current) {
      built = { from: current, source: schemaCompletionSource({ dialect: MySQL, schema: schemaNamespace(current) }) };
    }
    return built.source(context);
  };
}

// The SQL block of DESIGN.md: 13px mono on the ground, line numbers in the
// comment colour. The frame, its height and the focus ring belong to the
// resizable box around the editor, which would clip an outline drawn here.
const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--color-panel)',
    color: 'var(--color-ink)',
  },
  // On the content, not the frame, so a click anywhere in the empty area lands in the text.
  '.cm-content, .cm-gutter': { minHeight: '100%' },
  '.cm-content': { caretColor: 'var(--color-accent)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    fontVariantLigatures: 'none',
    fontSize: 'var(--text-code)',
    lineHeight: 'var(--text-code--line-height)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--color-panel)',
    color: 'var(--color-syntax-comment)',
    border: 'none',
  },
  '.cm-activeLine': { backgroundColor: 'var(--color-cell-hover)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--color-cell-hover)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklab, var(--color-accent) 35%, transparent)',
  },
  '.cm-template-variable': { color: 'var(--color-syntax-param)' },
  '.cm-template-block': { color: 'var(--color-syntax-comment)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--color-panel-2)',
    color: 'var(--color-ink)',
    border: '1px solid var(--color-seam-strong)',
    borderRadius: 'var(--radius-md)',
  },
  // The library sets its list in the browser's own monospace.
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', fontSize: 'var(--text-code)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '4px 10px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    backgroundColor: 'var(--color-accent)',
    color: 'var(--color-on-accent)',
  },
});

/** Read when used, so the editor is not rebuilt when they change. */
export interface EditorData {
  filterNames: () => readonly string[];
  schema: () => Schema | undefined;
  /** Mod-Enter runs the preview. */
  run: () => void;
}

function runPreview(run: () => void): () => boolean {
  return () => {
    run();
    return true;
  };
}

/** Everything the SQL editor needs except the document and the change listener. */
export function sqlEditorExtensions(labelId: string, data: EditorData): Extension[] {
  return [
    lineNumbers(),
    history(),
    drawSelection(),
    highlightActiveLine(),
    bracketMatching(),
    // Tab stays a focus move, so keyboard users can leave the editor. Run comes
    // first, because the default keymap binds Mod-Enter to a blank line.
    keymap.of([{ key: 'Mod-Enter', run: runPreview(data.run), preventDefault: true }, ...defaultKeymap, ...historyKeymap]),
    sql({ dialect: MySQL, upperCaseKeywords: true }),
    // The override replaces lang-sql's own sources, so each is listed here.
    autocompletion({
      // The library draws a kind as an emoji.
      icons: false,
      override: [
        filterNameSource(data.filterNames),
        outsideVariables(keywordCompletionSource(MySQL, true)),
        outsideVariables(tableSource(data.schema)),
      ],
    }),
    syntaxHighlighting(sqlHighlight),
    templateMarks,
    editorTheme,
    EditorView.contentAttributes.of({ 'aria-labelledby': labelId }),
  ];
}
