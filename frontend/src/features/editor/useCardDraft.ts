import { useState, type Dispatch, type SetStateAction } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { builderSql } from '../builder/builderSql';
import { emptyDef, withTable } from '../builder/defOps';
import { readFilterValues } from '../dashboards/filters';
import { useSubject } from '../questions/words';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { builderStatus, editorStatus, type EditorStatus } from './editorStatus';
import { periodIssue } from './periodEditor';
import { analysisPreview, usesBuilderSummary } from './previewInput';
import { holdForIssue, holdSave, linkIssue } from './typeConfig';
import { useBuilderCard, type BuilderCard, type CardAccess } from './useBuilderCard';
import { useCardRuns } from './useCardRuns';
import { usePreview, type Preview } from './usePreview';
import { emptyWidget, setupProblem, summaryBuilder, validateWidget, widgetToForm, type SavedContent, type WidgetForm } from './widgetInput';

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
  /** The host asks for the name when it saves, so none is needed before. */
  asksName?: boolean;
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
  /** A blank title holds the save: nothing offers a name and nobody will ask for one. */
  nameless: boolean;
  preview: Preview;
  builder: BuilderCard;
  entry: CardEntry;
  sqlNewerThanRun: boolean;
  access: CardAccess;
  dirty: boolean;
  /** What a comparison of periods, a pivot in levels or a link to another dashboard still lacks. */
  issue: MessageKey | null;
}

/** One primary at a time: the builder's rule for a builder card, the editor's for a SQL one. */
function draftStatus({ form, nameless, preview, builder, entry, sqlNewerThanRun, access, dirty, issue }: StatusInput): EditorStatus {
  const invalid = validateWidget(form);
  const state = {
    dirty,
    sqlNewerThanRun,
    ran: preview.ranSql !== null,
    lastRunFailed: preview.error !== null,
    titleBlank: nameless && invalid.title !== undefined,
    // A SQL card whose looks alone are theirs holds no SQL here, and needs none.
    sqlBlank: access !== 'looks' && invalid.sql_query !== undefined,
  };
  const auto = form.visual_config.period ? !builder.runnable : builder.verdict?.auto === true;
  const status = builder.active
    ? builderStatus(state, { auto, broken: builder.broken, needsDashboard: entry.needsDashboard })
    : editorStatus(state);
  // A card taken out of the builder says so until it is saved, since going back is still possible.
  const detached = !builder.active && builder.canReattach && status.note === 'editor.note_dirty';
  const noted: EditorStatus = detached ? { ...status, note: 'builder.note_detached' } : status;
  // One thing missing is asked for by its own name.
  const blank = state.titleBlank !== state.sqlBlank && noted.note === 'editor.note_blank';
  const plain: EditorStatus = blank ? { ...noted, note: state.titleBlank ? 'build.note_blank_title' : 'build.note_blank_sql' } : noted;
  const checked = holdForIssue(plain, issue ?? linkIssue(form.visual_config, form.chart_type, sqlNewerThanRun ? null : preview.result));
  return holdSave(checked, setupProblem(form, preview.result));
}

interface RunInput {
  form: WidgetForm;
  saved: WidgetForm;
  access: CardAccess;
  host: DraftHost;
  values: FilterValues;
  setForm: Dispatch<SetStateAction<WidgetForm>>;
}

function useDraftRuns({ form, saved, access, host, values, setForm }: RunInput) {
  const { filters, runPath } = host;
  const { visual_config: visual } = form;
  const card = useSubject() === 'card';
  const tree = useWorkspaceTree();
  const source = tree.isSuccess ? summaryBuilder(form, tree.data.databases, access) : null;
  const analysis = analysisPreview({ ...form, builder: source }, filters, values);
  const raw = { ...usePreview(), analysis };
  const builder = useBuilderCard({ form, setForm, isNew: !host.saved, preview: raw, filters, values, access });
  const periodSource = card && source && !builder.schema.isError
    ? { builder: source, schema: builder.schema.data, filters, values }
    : undefined;
  let issue: MessageKey | null = null;
  if (visual.pivot_levels && access !== 'looks' && (!analysis || builder.schema.isError)) {
    issue = source ? 'pivotEditor.changed' : 'pivotEditor.locked';
  }
  if (visual.period) issue = periodIssue(visual, periodSource, null);
  const blocked = (access !== 'looks' && !!issue) || (!!visual.period && !card) ||
    (usesBuilderSummary(visual) && builder.active && !builder.runnable);
  const runs = useCardRuns({ runPath, saved, form, access, builder, preview: raw, filters, values, blocked });
  // Neither summary accepts computed SQL, a hand-written rows query or detaching its builder.
  const locked = usesBuilderSummary(visual)
    ? {
        ...builder, limited: true, warning: false, runnable: builder.runnable && runs.runnable,
        verdict: visual.period && !runs.runnable ? null : builder.verdict,
      }
    : builder;
  return { ...runs, builder: locked, issue: issue ?? runs.periodProblem };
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
    return access === 'admin' && !usesBuilderSummary(starting.visual_config) ? starting : openedForm(starting);
  });
  // What the editor holds before anyone touches it: unsaved changes are measured from here, not from the stored
  // text, or a question written by an older generator or an import would open as changed.
  const [opened, setOpened] = useState<WidgetForm>(() => openedForm(saved));
  const [form, setForm] = useState<WidgetForm>(opened);
  const [values, setValues] = useState<FilterValues>(() =>
    saved.visual_config.period ? readFilterValues(filters, new URLSearchParams()) : {},
  );
  const isNew = host.saved === null;
  const { builder, preview, run, runOn, issue } = useDraftRuns({ form, saved, access, host, values, setForm });
  if (builder.opening !== null) {
    // Names that arrived late are not somebody's change.
    if (form === opened) setOpened(builder.opening);
    setForm(builder.opening);
  }
  // Until a name is written the question's own words are its name, shown as an offer and saved with it.
  const name = form.title.trim() === '' ? builder.name : form.title;
  // The text a run sent is compared with the text now: a builder card sends its own, capped when it shows rows.
  const shownSql = builder.active ? (builder.previewSql ?? '') : form.sql_query;
  // With looks alone there is no SQL here to move on from the run, and a stale summary is hidden instead of dimmed.
  const sqlNewerThanRun = access !== 'looks' && !usesBuilderSummary(form.visual_config) && preview.ranSql !== null && preview.ranSql !== shownSql;
  // Both come from the same constructors, so their keys are in the same order.
  const dirty = host.alsoChanged === true || JSON.stringify(form) !== JSON.stringify(opened);
  const nameless = name === '' && host.asksName !== true;
  // A new question with a table is worth saving as it stands.
  const status = draftStatus({ form, nameless, preview, builder, entry, sqlNewerThanRun, access, dirty: dirty || isNew, issue });
  return {
    form,
    setForm,
    /** The title written, or the one the question's words offer. */
    name,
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
    /** What a save sends, under the name given now or the one shown; null while the save is held. */
    toSave: (title = name): WidgetForm | null => (status.saveDisabled ? null : { ...form, title }),
  };
}

export type CardDraft = ReturnType<typeof useCardDraft>;
