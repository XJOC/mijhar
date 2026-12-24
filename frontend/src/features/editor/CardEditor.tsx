import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import type { DashboardView, Widget, WorkspaceDatabase } from '../../api/types';
import type { Crumb } from '../../components/Breadcrumbs';
import { t } from '../../i18n';
import { orderWidgets } from '../dashboards/grid';
import { resolveOpenTab, TAB_PARAM, tabWidgets } from '../dashboards/tabs';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { cardOf, firstCard } from '../dashboards/cardKind';
import { DeleteCardGroup } from './DeleteCardGroup';
import { EditorHeader, suggestedTitle, updatedAt } from './EditorHeader';
import { PreviewBoard } from './PreviewBoard';
import type { SourceTab } from './SourceTabs';
import type { CardAccess } from './useBuilderCard';
import { useCardDraft, type CardEntry } from './useCardDraft';
import { useSaveCard } from './useSaveCard';
import type { SavedContent } from './widgetInput';
import { WidgetEditor } from './WidgetEditor';

interface CardEditorProps {
  dashboard: DashboardView;
  /** null for a new widget. */
  widget: Widget | null;
  /** The database a new card starts on. */
  databaseId: number;
  databases: readonly WorkspaceDatabase[];
  /** What the person may write of the card; the server holds them to it. */
  access: CardAccess;
  looksReason?: string | undefined;
  /** How a new card starts: in the question builder, from which table, and whether it still needs a dashboard. */
  entry: CardEntry;
  /** For a card opened from the table explorer: where it came from, where cancel goes, and the dashboard select. */
  chrome?: { crumbs: Crumb[]; cancelTo: string; dashboardPick: ReactNode };
}

/** The saved card's content; a text card never opens here. */
function savedContent(widget: Widget | null): SavedContent | null {
  const card = widget === null ? null : cardOf(widget);
  return card?.kind === 'query' ? card.widget : null;
}

/** The card editor: the shared workbench over a card of a dashboard. */
export function CardEditor({ dashboard, widget, databaseId, databases, access, looksReason, entry, chrome }: CardEditorProps) {
  // A new card goes into the tab the editor was opened from; a saved card keeps its own.
  const openTab = resolveOpenTab(dashboard.tabs, useSearchParams()[0].get(TAB_PARAM)).tab;
  // Back to the tab the card is on, or the tab the new card was added to.
  const tabId = widget === null ? (openTab?.id ?? null) : widget.tab_id;
  const backTo = `/dashboards/${String(dashboard.id)}/edit${tabId === null ? '' : `?${TAB_PARAM}=${String(tabId)}`}`;
  const save = useSaveCard(dashboard, widget, openTab?.id ?? null, access, backTo);
  const runPath = widget === null ? null : `/widgets/${String(widget.id)}/run`;
  const draft = useCardDraft({ saved: savedContent(widget), filters: dashboard.filters, backTo, runPath, save }, databaseId, entry, access);
  const [tab, setTab] = useState<SourceTab>('sql');
  const first = firstCard(tabWidgets(orderWidgets(dashboard.widgets), dashboard.tabs.find((item) => item.id === tabId) ?? null));
  // The project is in the top bar already; the folder and the dashboard say where the card lives.
  const folder = useDashboardCrumbs(dashboard.id).slice(-1);

  const header = (
    <EditorHeader
      crumbs={chrome?.crumbs ?? [...folder, { label: dashboard.title, to: backTo }]}
      cancelTo={chrome?.cancelTo ?? backTo}
      title={draft.form.title}
      onTitle={(title) => draft.setForm({ ...draft.form, title })}
      note={t(draft.status.note)}
      noteWarn={draft.status.noteWarn}
      updatedAt={updatedAt(draft)}
      suggestedTitle={suggestedTitle(draft)}
      savePrimary={draft.status.primary === 'save'}
      saveDisabled={draft.status.saveDisabled}
      saving={save.pending}
      saveError={save.error}
      beside={chrome?.dashboardPick}
    />
  );
  const footer = access === 'looks' && widget !== null ? <DeleteCardGroup widgetId={widget.id} dashboardId={dashboard.id} backTo={backTo} /> : undefined;
  return (
    <WidgetEditor
      draft={draft}
      databases={databases}
      looksReason={looksReason}
      header={header}
      settings={{ footer, sized: true, clicks: true }}
      tab={tab}
      onTab={setTab}
      preview={{
        // A new card goes last, so it leads only a board that has none.
        leads: first === (widget?.id ?? null),
        render: (card) => (
          <PreviewBoard dashboard={dashboard} widgetId={widget?.id ?? null} form={draft.form} card={card} needsDashboard={entry.needsDashboard} />
        ),
      }}
    />
  );
}
