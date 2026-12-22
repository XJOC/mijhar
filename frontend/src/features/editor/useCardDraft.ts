import { useState } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { builderSql } from '../builder/builderSql';
import { emptyDef, withTable } from '../builder/defOps';
import { builderStatus, editorStatus, type EditorStatus } from './editorStatus';
import { holdSave } from './typeConfig';
import { useBuilderCard, type BuilderCard, type CardAccess } from './useBuilderCard';
import { useCardRuns } from './useCardRuns';
import { usePreview, type Preview } from './usePreview';
import { emptyWidget, setupProblem, validateWidget, widgetToForm, type SavedContent, type WidgetForm } from './widgetInput';

/** How the editor was opened when there is nothing saved yet. */
export interface CardEntry {
  /** A new card on a MySQL project starts in the question builder. */
  builder: boolean;
  /** A table to start the question from, when the explorer sent one. */
  table: string | null;
  /** The card has no dashboard yet: one must be picked before it is saved. */
  needsDashboard: boolean;
}

/** Writing what the editor holds, which is the host's: a card's request or a question's. */
export interface DraftSave {
  run: (form: WidgetForm) => void;
  pending: boolean;
  error: unknown;
}

/** What is being edited, and where it lives. */
export interface DraftHost {
  /** The saved content; null for a new card or question. */
  saved: SavedContent | null;
  /** The filters the SQL and the builder may name: the dashboard's, or the question's. */
  filters: readonly DashboardFilter[];
  /** Where cancel goes. */
  backTo: string;
  /** Where the saved content runs for someone who may not write its SQL. */
  runPath: string | null;
  save: DraftSave;
  /** Something saved with the content but outside the form was changed. */
  alsoChanged?: boolean;
}

/** The content as saved: what was saved as it is, a new one empty, in the builder when it starts there. */
function startingForm(saved: SavedContent | null, databaseId: number, entry: CardEntry): WidgetForm {
  if (saved !== null) {
    return widgetToForm(saved);
  }
  if (!entry.builder) {
    return emptyWidget(databaseId);
  }
  const def = entry.table === null ? emptyDef() : withTable(emptyDef(), entry.table);
  return { ...emptyWidget(databaseId, def), sql_query: builderSql(def) };
}

/**
 * A card that opens in the builder shows the SQL its question writes now, which the saved text may not match
 * (a newer generator): the form carries the new text, so the next save stores it.
 */
function openedForm(saved: WidgetForm): WidgetForm {
  return saved.builder === null ? saved : { ...saved, sql_query: builderSql(saved.builder) };
}

interface StatusInput {
  form: WidgetForm;
  preview: Preview;
  builder: BuilderCard;
  entry: CardEntry;
  sqlNewerThanRun: boolean;
  access: CardAccess;
  dirty: boolean;
}

/** One primary at a time: the builder's rule for a builder card, the editor's for a SQL one. */
function draftStatus({ form, preview, builder, entry, sqlNewerThanRun, access, dirty }: StatusInput): EditorStatus {
  const invalid = validateWidget(form);
  const state = {
    dirty,
    sqlNewerThanRun,
    ran: preview.ranSql !== null,
    lastRunFailed: preview.error !== null,
    titleBlank: invalid.title !== undefined,
    // A SQL card whose looks alone are theirs holds no SQL here, and needs none.
    sqlBlank: access !== 'looks' && invalid.sql_query !== undefined,
  };
  const status = builder.active
    ? builderStatus(state, { auto: builder.verdict?.auto === true, broken: builder.broken, needsDashboard: entry.needsDashboard })
    : editorStatus(state);
  // A card taken out of the builder says so until it is saved, since going back is still possible.
  const detached = !builder.active && builder.canReattach && status.note === 'editor.note_dirty';
  const noted: EditorStatus = detached ? { ...status, note: 'builder.note_detached' } : status;
  // Someone with no query to write is asked for the title alone.
  const plain: EditorStatus = access === 'looks' && noted.note === 'editor.note_blank' ? { ...noted, note: 'build.note_blank_title' } : noted;
  return holdSave(plain, setupProblem(form, preview.result));
}

/**
 * The content being edited, its trial filter values, its preview, and saving it.
 * `databaseId` is where a new one starts.
 */
export function useCardDraft(host: DraftHost, databaseId: number, entry: CardEntry, access: CardAccess) {
  const { filters } = host;
  const [saved] = useState<WidgetForm>(() => {
    const starting = startingForm(host.saved, databaseId, entry);
    // Without the saved SQL, the question's own text is what the card opens with, and nothing has changed yet.
    return access === 'admin' ? starting : openedForm(starting);
  });
  // What the editor holds before anyone touches it: unsaved changes are measured from here, not from the stored
  // text, or a question written by an older generator or an import would open as changed.
  const [opened] = useState<WidgetForm>(() => openedForm(saved));
  const [form, setForm] = useState<WidgetForm>(opened);
  const [values, setValues] = useState<FilterValues>({});
  const preview = usePreview();
  const isNew = host.saved === null;
  const builder = useBuilderCard({ form, setForm, isNew, preview, filters, values, access });
  // The text a run sent is compared with the text now: a builder card sends its own, capped when it shows rows.
  const shownSql = builder.active ? (builder.previewSql ?? '') : form.sql_query;
  // With looks alone there is no SQL here to move on from the run.
  const sqlNewerThanRun = access !== 'looks' && preview.ranSql !== null && preview.ranSql !== shownSql;
  // Both come from the same constructors, so their keys are in the same order.
  const dirty = host.alsoChanged === true || JSON.stringify(form) !== JSON.stringify(opened);
  const status = draftStatus({ form, preview, builder, entry, sqlNewerThanRun, access, dirty });
  const { run, runOn } = useCardRuns({ runPath: host.runPath, saved, form, access, builder, preview, filters, values });
  return {
    form,
    setForm,
    status,
    /** Something would be lost by leaving now. */
    dirty,
    filters,
    isNew,
    /** The saved card has a rows source, which someone who is not sent it cannot see. */
    savedRows: host.saved?.rows === true,
    /** The shown result is older than the SQL, so the preview says so and dims. */
    sqlNewerThanRun,
    values,
    setValues,
    /** Some trial filter value is set. */
    filtered: Object.values(values).some((list) => list.some((value) => value.trim() !== '')),
    preview,
    builder,
    run,
    /**
     * Another database: the shown result came from the old one, so the
     * preview runs again at once when there is SQL to run.
     */
    setDatabase: (database: number) => {
      setForm((current) => ({ ...current, project_id: database }));
      if (access !== 'looks' && form.sql_query.trim() !== '' && !builder.active) {
        runOn(database);
      }
    },
    save: host.save,
    backTo: host.backTo,
    access,
    submit: () => {
      if (!status.saveDisabled) {
        host.save.run(form);
      }
    },
  };
}

export type CardDraft = ReturnType<typeof useCardDraft>;
