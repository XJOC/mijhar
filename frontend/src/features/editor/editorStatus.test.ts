import { describe, expect, it } from 'vitest';

import { builderStatus, editorStatus, type BuilderFacts, type EditorState } from './editorStatus';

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
    { primary: 'run', saveDisabled: true, note: 'editor.note_blank', noteWarn: false },
  ],
  [
    'the last run failed: save stays open',
    { dirty: true, lastRunFailed: true },
    { primary: 'run', saveDisabled: false, note: 'editor.note_failed', noteWarn: true },
  ],
  [
    'the SQL is newer than the last run',
    { dirty: true, sqlNewerThanRun: true },
    { primary: 'run', saveDisabled: false, note: 'editor.note_stale', noteWarn: false },
  ],
  [
    'nothing ran yet',
    { dirty: true, ran: false },
    { primary: 'run', saveDisabled: false, note: 'editor.note_not_run', noteWarn: false },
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

describe('builderStatus', () => {
  const facts: BuilderFacts = { auto: true, broken: false, needsDashboard: false };
  const built: [string, Partial<EditorState>, Partial<BuilderFacts>, ReturnType<typeof builderStatus>][] = [
    ['unsaved changes, the preview runs by itself', { dirty: true }, {}, { primary: 'save', saveDisabled: false, note: 'editor.note_dirty', noteWarn: false }],
    ['nothing ran yet but it will, by itself', { dirty: true, ran: false }, {}, { primary: 'save', saveDisabled: false, note: 'editor.note_dirty', noteWarn: false }],
    ['the SQL differs from the last run, which is not stale for a builder', { dirty: true, sqlNewerThanRun: true }, {}, { primary: 'save', saveDisabled: false, note: 'editor.note_dirty', noteWarn: false }],
    ['the last run failed: run is primary and save stays open', { dirty: true, lastRunFailed: true }, {}, { primary: 'run', saveDisabled: false, note: 'editor.note_failed', noteWarn: true }],
    ['a big table: run is primary until it ran', { dirty: true, ran: false }, { auto: false }, { primary: 'run', saveDisabled: false, note: 'editor.note_not_run', noteWarn: false }],
    ['a big table, changed after the run', { dirty: true, sqlNewerThanRun: true }, { auto: false }, { primary: 'run', saveDisabled: false, note: 'editor.note_stale', noteWarn: false }],
    ['a big table, ran and current', { dirty: true }, { auto: false }, { primary: 'save', saveDisabled: false, note: 'editor.note_dirty', noteWarn: false }],
    ['a gone column holds the run and the save', { dirty: true }, { broken: true }, { primary: null, saveDisabled: true, note: 'builder.note_broken', noteWarn: true }],
    ['no table yet', { dirty: true, sqlBlank: true }, { broken: true }, { primary: null, saveDisabled: true, note: 'builder.note_blank', noteWarn: true }],
    ['a card from the explorer waits for its dashboard', { dirty: true }, { needsDashboard: true }, { primary: null, saveDisabled: true, note: 'builder.note_dashboard', noteWarn: true }],
    ['no changes', {}, {}, { primary: null, saveDisabled: false, note: 'editor.note_saved', noteWarn: false }],
  ];

  it.each(built)('%s', (_name, change, more, expected) => {
    expect(builderStatus({ ...current, ...change }, { ...facts, ...more })).toEqual(expected);
  });
});
