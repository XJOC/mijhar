import { describe, expect, it } from 'vitest';

import { editorStatus, type EditorState } from './editorStatus';

const current: EditorState = {
  dirty: false,
  sqlNewerThanRun: false,
  ran: true,
  lastRunFailed: false,
  titleBlank: false,
  sqlBlank: false,
};

// One row per note in DESIGN.md, Card editor ("One primary at a time") and its comp.
const cases: [string, Partial<EditorState>, ReturnType<typeof editorStatus>][] = [
  [
    'blank title',
    { dirty: true, titleBlank: true },
    { primary: null, saveDisabled: true, note: 'editor.note_blank', noteWarn: false },
  ],
  [
    'blank SQL on a new card that never ran',
    { dirty: true, sqlBlank: true, titleBlank: true, ran: false },
    { primary: 'run', saveDisabled: true, note: 'editor.note_blank', noteWarn: true },
  ],
  [
    'the last run failed: save stays open',
    { dirty: true, lastRunFailed: true },
    { primary: 'run', saveDisabled: false, note: 'editor.note_failed', noteWarn: true },
  ],
  [
    'the SQL is newer than the last run',
    { dirty: true, sqlNewerThanRun: true },
    { primary: 'run', saveDisabled: false, note: 'editor.note_stale', noteWarn: true },
  ],
  [
    'nothing ran yet',
    { dirty: true, ran: false },
    { primary: 'run', saveDisabled: false, note: 'editor.note_not_run', noteWarn: true },
  ],
  [
    'unsaved changes with a current preview',
    { dirty: true },
    { primary: 'save', saveDisabled: false, note: 'editor.note_dirty', noteWarn: false },
  ],
  ['no changes', {}, { primary: null, saveDisabled: false, note: 'editor.note_saved', noteWarn: false }],
  [
    'a failure outranks newer SQL',
    { dirty: true, lastRunFailed: true, sqlNewerThanRun: true },
    { primary: 'run', saveDisabled: false, note: 'editor.note_failed', noteWarn: true },
  ],
];

describe('editorStatus', () => {
  it.each(cases)('%s', (_name, change, expected) => {
    expect(editorStatus({ ...current, ...change })).toEqual(expected);
  });
});
