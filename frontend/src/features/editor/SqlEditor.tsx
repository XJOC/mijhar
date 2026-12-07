import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useEffect, useRef } from 'react';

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
}

/** CodeMirror owns the text while it is open; React hears every change and can replace the text. */
export function SqlEditor({ value, onChange, labelId, filterNames, schema }: SqlEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const initial = useRef(value);
  const latestOnChange = useRef(onChange);
  const latestNames = useRef(filterNames);
  const latestSchema = useRef(schema);

  useEffect(() => {
    latestOnChange.current = onChange;
    latestNames.current = filterNames;
    latestSchema.current = schema;
  }, [onChange, filterNames, schema]);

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
    const completion = { filterNames: () => latestNames.current, schema: () => latestSchema.current };
    const extensions = [...sqlEditorExtensions(labelId, completion), listener];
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
  return <div ref={host} dir="ltr" className="text-control" />;
}
