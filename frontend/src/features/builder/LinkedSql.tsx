import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, placeholder as placeholderText } from '@codemirror/view';
import { useEffect, useRef, type CSSProperties } from 'react';

import type { SqlLine } from './generate';
import { sqlEditorExtensions } from '../editor/sqlEditorSetup';
import { lineMarks, setMarks } from './linkedSqlMarks';
import { sourceKey } from './missing';

interface LinkedSqlProps {
  /** The generated lines; their text joined is the document. */
  lines: readonly SqlLine[];
  labelId: string;
  /** The key of the lit choice: its lines take the accent wash. */
  lit: string | null;
  onLit: (key: string | null) => void;
  /** Lines (0-based) that a choice just wrote. */
  fresh: readonly number[];
  /** Keys of the choices whose column is gone. */
  goneKeys: ReadonlySet<string>;
  /** A key press, a paste or a drop in the read-only text: the person wants to write SQL. */
  onEditAttempt: () => void;
  placeholder: string;
}

// Printable keys and the keys that delete or break a line: the ones that would edit if the text could be edited.
const EDITING_KEY = /^(.|Backspace|Delete|Enter)$/;

function keyOf(line: SqlLine | undefined): string | null {
  return line === undefined || line.source === null ? null : sourceKey(line.source);
}

interface Latest {
  current: { lines: readonly SqlLine[]; onLit: (key: string | null) => void; onEditAttempt: () => void };
}

/** The placeholder is a sentence in the page's language, so it keeps its own direction inside the left-to-right block. */
function placeholderNode(text: string): HTMLElement {
  const node = document.createElement('span');
  node.dir = 'auto';
  node.textContent = text;
  return node;
}

/** Hovering a line lights its choice; a key, a paste or a drop in the read-only text asks to edit it. */
function linkHandlers(latest: Latest): Extension {
  let hovered: number | null = null;
  const hover = (index: number | null) => {
    if (index !== hovered) {
      hovered = index;
      latest.current.onLit(index === null ? null : keyOf(latest.current.lines[index]));
    }
  };
  const attempt = () => {
    latest.current.onEditAttempt();
    return false;
  };
  return EditorView.domEventHandlers({
    mousemove: (event, editor) => {
      const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY });
      hover(pos === null ? null : editor.state.doc.lineAt(pos).number - 1);
    },
    mouseleave: () => hover(null),
    keydown: (event) => (!event.metaKey && !event.ctrlKey && !event.altKey && EDITING_KEY.test(event.key) ? attempt() : false),
    paste: attempt,
    drop: attempt,
  });
}

/**
 * The generated SQL, read-only, with its lines tied to the choices that wrote them (docs/design/builder.md,
 * "The pill-to-SQL link"): a lit choice washes its lines, hovering a line lights its choice, a choice that just
 * changed washes its new lines once, and a line whose column is gone takes the wavy coral underline.
 */
export function LinkedSql({ lines, labelId, lit, onLit, fresh, goneKeys, onEditAttempt, placeholder }: LinkedSqlProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latest = useRef({ lines, onLit, onEditAttempt });
  const text = lines.map((line) => line.text).join('\n');
  const initial = useRef({ text, placeholder });

  useEffect(() => {
    latest.current = { lines, onLit, onEditAttempt };
  }, [lines, onLit, onEditAttempt]);

  useEffect(() => {
    const parent = host.current;
    if (parent === null) {
      return undefined;
    }
    const handlers = linkHandlers(latest);
    const extensions = [
      ...sqlEditorExtensions(labelId, { filterNames: () => [], schema: () => undefined, run: () => undefined }),
      EditorState.readOnly.of(true),
      EditorView.contentAttributes.of({ 'aria-readonly': 'true' }),
      lineMarks,
      handlers,
      placeholderText(placeholderNode(initial.current.placeholder)),
    ];
    const editor = new EditorView({ parent, state: EditorState.create({ doc: initial.current.text, extensions }) });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [labelId]);

  // The question changed: the text is replaced as a whole, as the SQL editor does for a reset.
  useEffect(() => {
    const editor = view.current;
    if (editor !== null && editor.state.doc.toString() !== text) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } });
    }
  }, [text]);

  useEffect(() => {
    const litLines = lines.flatMap((line, index) => (lit !== null && keyOf(line) === lit ? [index] : []));
    const goneLines = lines.flatMap((line, index) => {
      const key = keyOf(line);
      return key !== null && goneKeys.has(key) ? [index] : [];
    });
    view.current?.dispatch({ effects: setMarks.of({ lit: litLines, fresh, gone: goneLines }) });
  }, [lines, lit, fresh, goneKeys, text]);

  const height = Math.min(236, Math.max(70, lines.length * 22.75 + 22));
  // SQL reads left to right whatever the page direction. The height fits the lines up to 236px and stays resizable.
  return (
    <div
      ref={host}
      dir="ltr"
      style={{ '--sql-height': `${String(height)}px` } as CSSProperties}
      className="h-(--sql-height) min-h-20 resize-y overflow-hidden rounded-md border border-seam-strong bg-panel focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent max-phone:h-65 max-phone:resize-none"
    />
  );
}
