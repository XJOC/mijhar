import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, FilterValues, Widget, WidgetUpdate } from '../../api/types';
import { builderSql } from '../builder/builderSql';
import { emptyDef, withTable } from '../builder/defOps';
import { useAdminMutation } from '../admin/adminQueries';
import { settleSize } from '../dashboards/arrange/resize';
import { cardOf } from '../dashboards/cardKind';
import { resolveOpenTab, TAB_PARAM } from '../dashboards/tabs';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { builderStatus, editorStatus, type EditorStatus } from './editorStatus';
import { saveLastDatabase } from './startingDatabase';
import { holdSave } from './typeConfig';
import { useBuilderCard, type BuilderCard, type CardAccess } from './useBuilderCard';
import { useCardRuns } from './useCardRuns';
import { usePreview, type Preview } from './usePreview';
import { emptyWidget, setupProblem, toNewWidget, toWidgetBody, validateWidget, widgetToForm, withoutSql, type WidgetForm } from './widgetInput';

/** How the editor was opened when there is no card yet. */
export interface CardEntry {
  /** A new card on a MySQL project starts in the question builder. */
  builder: boolean;
  /** A table to start the question from, when the explorer sent one. */
  table: string | null;
  /** The card has no dashboard yet: one must be picked before it is saved. */
  needsDashboard: boolean;
}

/** POST for a new widget, PUT for a saved one. */
function useSaveWidget(dashboard: DashboardView, widget: Widget | null, newCardTab: number | null, writesSql: boolean) {
  const sent = <T extends WidgetUpdate>(body: T) => (writesSql ? body : withoutSql(body));
  return useAdminMutation(
    async (body: WidgetForm) => {
      if (widget === null) {
        return apiSend<Widget>('POST', '/admin/widgets', sent(toNewWidget(dashboard.id, body, dashboard.widgets, newCardTab)));
      }
      await settleSize(dashboard.id, dashboard.widgets, widget.id, body);
      return apiSend<Widget>('PUT', `/admin/widgets/${String(widget.id)}`, sent(toWidgetBody(widget, body)));
    },
    // The viewer's cached runs of this widget (widgetRunKey) would show the old SQL's answer.
    [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY, ...(widget === null ? [] : [['widgets', widget.id]])],
  );
}

/** The card as saved: a saved card as it is, a new one empty, in the builder when it starts there. */
function startingForm(widget: Widget | null, databaseId: number, entry: CardEntry): WidgetForm {
  const card = widget === null ? null : cardOf(widget);
  if (card?.kind === 'query') {
    return widgetToForm(card.widget);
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
  saved: WidgetForm;
  preview: Preview;
  builder: BuilderCard;
  entry: CardEntry;
  sqlNewerThanRun: boolean;
  access: CardAccess;
}

/** One primary at a time: the builder's rule for a builder card, the editor's for a SQL one. */
function draftStatus({ form, saved, preview, builder, entry, sqlNewerThanRun, access }: StatusInput): EditorStatus {
  const invalid = validateWidget(form);
  const state = {
    // Both come from the same constructors, so their keys are in the same order.
    dirty: JSON.stringify(form) !== JSON.stringify(saved),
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
  return holdSave(plain, setupProblem(form));
}

/**
 * The card being edited, its trial filter values, its preview, and saving it.
 * `databaseId` is where a new card starts.
 */
export function useCardDraft(dashboard: DashboardView, widget: Widget | null, databaseId: number, entry: CardEntry, access: CardAccess) {
  const navigate = useNavigate();
  // A new card goes into the tab the editor was opened from; a saved card keeps its own.
  const openTab = resolveOpenTab(dashboard.tabs, useSearchParams()[0].get(TAB_PARAM)).tab;
  const [saved] = useState<WidgetForm>(() => {
    const starting = startingForm(widget, databaseId, entry);
    // Without the saved SQL, the question's own text is what the card opens with, and nothing has changed yet.
    return access === 'sql' ? starting : openedForm(starting);
  });
  const [form, setForm] = useState<WidgetForm>(() => openedForm(saved));
  const [values, setValues] = useState<FilterValues>({});
  const preview = usePreview();
  const widgetId = widget?.id ?? null;
  const builder = useBuilderCard({ form, setForm, isNew: widget === null, preview, filters: dashboard.filters, values, access, widgetId });
  const save = useSaveWidget(dashboard, widget, openTab?.id ?? null, access === 'sql');
  // Back to the tab the card is on, or the tab the new card was added to.
  const tabId = widget === null ? (openTab?.id ?? null) : widget.tab_id;
  const backTo = `/dashboards/${String(dashboard.id)}/edit${tabId === null ? '' : `?${TAB_PARAM}=${String(tabId)}`}`;
  // The text a run sent is compared with the text now: a builder card sends its own, capped when it shows rows.
  const shownSql = builder.active ? (builder.previewSql ?? '') : form.sql_query;
  // With looks alone there is no SQL here to move on from the run.
  const sqlNewerThanRun = access !== 'looks' && preview.ranSql !== null && preview.ranSql !== shownSql;
  const status = draftStatus({ form, saved, preview, builder, entry, sqlNewerThanRun, access });
  const { run, runOn } = useCardRuns({ widget, saved, form, access, builder, preview, filters: dashboard.filters, values });
  return {
    form,
    setForm,
    status,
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
      if (access === 'sql' && form.sql_query.trim() !== '' && !builder.active) {
        runOn(database);
      }
    },
    save,
    backTo,
    submit: () => {
      if (!status.saveDisabled) {
        save.mutate(form, {
          onSuccess: () => {
            saveLastDatabase(form.project_id);
            void navigate(backTo);
          },
        });
      }
    },
  };
}

export type CardDraft = ReturnType<typeof useCardDraft>;
