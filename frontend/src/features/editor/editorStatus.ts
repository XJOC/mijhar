import type { MessageKey } from '../../i18n';

/** What the editor knows about the card and its preview, as plain values. */
export interface EditorState {
  /** The form differs from the card as it was opened. */
  dirty: boolean;
  /** The SQL changed after the latest run was sent. */
  sqlNewerThanRun: boolean;
  /** A run was sent since the editor opened. */
  ran: boolean;
  lastRunFailed: boolean;
  titleBlank: boolean;
  sqlBlank: boolean;
}

export interface EditorStatus {
  /** The one primary button, or none. */
  primary: 'run' | 'save' | null;
  saveDisabled: boolean;
  /** The status note beside Cancel and Save. */
  note: MessageKey;
  /** The note turns warn while running is the next step. */
  noteWarn: boolean;
}

/**
 * One primary at a time (DESIGN.md, Card editor): Run while the preview is
 * missing, failed or older than the SQL, else Save when there is something to
 * save. Save is never blocked silently: it is off only for a blank title or
 * SQL, which the server refuses, and the note says so. A failed run leaves it
 * on, because the admin may know better.
 */
export function editorStatus(state: EditorState): EditorStatus {
  const runFirst = !state.ran || state.sqlNewerThanRun || state.lastRunFailed;
  const blank = state.titleBlank || state.sqlBlank;
  let note: MessageKey = state.dirty ? 'editor.note_dirty' : 'editor.note_saved';
  if (blank) {
    note = 'editor.note_blank';
  } else if (state.lastRunFailed) {
    note = 'editor.note_failed';
  } else if (state.sqlNewerThanRun) {
    note = 'editor.note_stale';
  } else if (!state.ran) {
    note = 'editor.note_not_run';
  }
  let primary: EditorStatus['primary'] = null;
  if (runFirst) {
    primary = 'run';
  } else if (state.dirty && !blank) {
    primary = 'save';
  }
  return { primary, saveDisabled: blank, note, noteWarn: runFirst };
}
