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
  /** The note warns of what a save would keep. That a run is the next step is said once, over the answer, beside the run. */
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
  return { primary, saveDisabled: blank, note, noteWarn: !blank && state.lastRunFailed };
}

/** What the builder adds to the editor's facts (docs/design/builder.md, "Card editor (update)"). */
export interface BuilderFacts {
  /** The preview runs by itself after a confirmed change; false for big tables and views. */
  auto: boolean;
  /** The question has no table yet, or names a table, column or filter that is gone: it cannot run. */
  broken: boolean;
  /** A card opened from the table explorer has no dashboard until one is picked. */
  needsDashboard: boolean;
}

/**
 * The builder's own version of the one-primary rule. A builder card has no stale SQL, since the browser
 * writes it, so Save is primary whenever there are unsaved changes and the last run did not fail. Run is
 * primary after a failure, and while the preview waits for it on a big table. A question that cannot run
 * holds both back and says why.
 */
export function builderStatus(state: EditorState, facts: BuilderFacts): EditorStatus {
  const waits = !facts.auto && (!state.ran || state.sqlNewerThanRun);
  const runFirst = state.lastRunFailed || waits;
  const blank = state.titleBlank || state.sqlBlank;
  const saveDisabled = blank || facts.broken || facts.needsDashboard;
  let note: MessageKey = state.dirty ? 'editor.note_dirty' : 'editor.note_saved';
  if (blank) {
    note = 'builder.note_blank';
  } else if (facts.broken) {
    note = 'builder.note_broken';
  } else if (facts.needsDashboard) {
    note = 'builder.note_dashboard';
  } else if (state.lastRunFailed) {
    note = 'editor.note_failed';
  } else if (waits) {
    note = state.ran ? 'editor.note_stale' : 'editor.note_not_run';
  }
  let primary: EditorStatus['primary'] = null;
  if (runFirst && !facts.broken && !state.sqlBlank) {
    primary = 'run';
  } else if (state.dirty && !saveDisabled && !runFirst) {
    primary = 'save';
  }
  return { primary, saveDisabled, note, noteWarn: facts.broken || facts.needsDashboard || (!blank && state.lastRunFailed) };
}
