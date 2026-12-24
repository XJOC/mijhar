import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import type { Schema } from '../../api/types';
import { sqlEditorExtensions } from './sqlEditorSetup';

interface SqlEditorProps {
  value: string;
  onChange: (sql: string) => void;
  /** The id of the element that names the editor for screen readers. */
  labelId: string;
  /** Offered after `{{` as the user types. */
  filterNames: readonly string[];
  /** Tables and columns to offer; undefined while loading or when the catalog is out of reach. */
  schema: Schema | undefined;
  /** Mod-Enter inside the editor. */
  onRun: () => void;
  /** A short block for a short query, such as a filter's values: 132px, 170px on phones. */
  compact?: boolean;
}

// DESIGN.md, Card editor: the SQL block opens as tall as its lines, from 5 to
// 10, and is resizable vertically; on phones it is 260px and fixed. The frame
// carries the focus ring, because its overflow would clip one drawn on the
// editor inside.
const FRAME =
  'overflow-hidden rounded-md border border-seam-strong bg-panel focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent';
const FULL = 'h-[calc(var(--sql-lines)*1lh_+_0.75rem)] min-h-33 resize-y text-code max-phone:h-65 max-phone:resize-none';
// DESIGN.md, Filter values source: still resizable, and 170px on phones.
const SHORT = 'h-33 min-h-24 resize-y max-phone:h-42.5';

/** A short query leaves the room to its answer; an empty one is about to be written. */
function openLines(sql: string): number {
  return sql.trim() === '' ? 10 : Math.min(Math.max(sql.split('\n').length, 5), 10);
}

/** CodeMirror owns the text while it is open; React hears every change and can replace the text. */
export function SqlEditor({ value, onChange, labelId, filterNames, schema, onRun, compact = false }: SqlEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const initial = useRef(value);
  // Measured once: the reader's own pull on the corner stays, and typing does not push the answer down.
  const [lines] = useState(() => openLines(value));
  const latestOnChange = useRef(onChange);
  const latestNames = useRef(filterNames);
  const latestSchema = useRef(schema);
  const latestRun = useRef(onRun);

  useEffect(() => {
    latestOnChange.current = onChange;
    latestNames.current = filterNames;
    latestSchema.current = schema;
    latestRun.current = onRun;
  }, [onChange, filterNames, schema, onRun]);

  useEffect(() => {
    const parent = host.current;
    if (parent === null) {
      return;
    }
    const listener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        latestOnChange.current(update.state.doc.toString());
      }
    });
    const data = {
      filterNames: () => latestNames.current,
      schema: () => latestSchema.current,
      run: () => latestRun.current(),
    };
    const extensions = [...sqlEditorExtensions(labelId, data), listener];
    const editor = new EditorView({ parent, state: EditorState.create({ doc: initial.current, extensions }) });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [labelId]);

  // A value that did not come from typing, such as a reset, replaces the text.
  useEffect(() => {
    const editor = view.current;
    if (editor !== null && editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
    }
  }, [value]);

  // SQL reads left to right whatever the page direction.
  return <div ref={host} dir="ltr" style={{ '--sql-lines': lines } as CSSProperties} className={`${FRAME} ${compact ? SHORT : FULL}`} />;
}
