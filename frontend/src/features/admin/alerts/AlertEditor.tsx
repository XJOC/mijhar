import { useState } from 'react';

import type { DashboardView, Me, User } from '../../../api/types';
import { fill } from '../../dashboards/drill';
import { t } from '../../../i18n';
import { nextChecks } from '../../mail/alertTime';
import { EmailPreview } from '../../mail/EmailPreview';
import { GoneFiltersNotice } from '../../mail/GoneFiltersNotice';
import type { Reach } from '../../mail/recipients';
import { todayIn } from '../../mail/relativeDates';
import { useNow } from '../../public/useNow';
import { EditorBar, EditorHeader, EditorTabs, type EditorTab } from '../EditorHeader';
import type { AlertDraft } from './alertDraft';
import { draftSentence } from './alertView';
import { folderOf } from '../../workspace/treeModel';
import type { CardPlace, DashboardPlace } from './cardIndex';
import { EditorSettings } from './EditorSettings';
import { NumberNow, holdsNow } from './NumberNow';
import { useAlertPreview } from './useAlertPreview';
import { useEditorModel } from './useEditorModel';
import { useEditorSave } from './useEditorSave';

export interface AlertEditorProps {
  initial: AlertDraft;
  initialCardId: number | null;
  /** The saved alert's id when editing; null for a new one. */
  editingId: number | null;
  /** Card and dashboard are known and do not change: the editor opened from a card, or edits an alert. */
  fixedCard: boolean;
  dashboards: readonly DashboardPlace[];
  index: ReadonlyMap<number, CardPlace>;
  views: ReadonlyMap<number, DashboardView>;
  users: readonly User[];
  me: Me;
  offset: string;
}

function reachOf(place: CardPlace | undefined): Reach | null {
  if (place === undefined) {
    return null;
  }
  const folder = folderOf(place.path);
  return { folderId: folder.id, folderName: folder.name };
}

function titleOf(editingId: number | null, draft: AlertDraft, place: CardPlace | undefined): string {
  if (editingId !== null) {
    return draft.name;
  }
  return place === undefined ? t('alert.new') : fill(t('alert.title_new'), { card: place.card.title });
}

interface PreviewColumnProps {
  hidden: boolean;
  preview: ReturnType<typeof useAlertPreview>;
  draft: AlertDraft;
  now: Date;
  offset: string;
  onTest: () => void;
  testing: boolean;
  canTest: boolean;
}

/** The right side: the number now, then the email. On a phone it is the second tab. */
function PreviewColumn({ hidden, preview, draft, now, offset, onTest, testing, canTest }: PreviewColumnProps) {
  const value = preview.query.data?.value;
  return (
    <div className={`flex min-w-0 flex-col gap-4 p-5 max-phone:p-4 ${hidden ? 'max-phone:hidden' : ''}`}>
      <NumberNow
        query={preview.query}
        idle={preview.idle}
        draft={draft}
        firstCheck={nextChecks(draft.frequency, draft.frequency === 'daily' ? draft.hour : null, now, offset, 1)[0] ?? now}
        now={now}
        offset={offset}
      />
      <EmailPreview
        message={preview.query.data}
        note={value !== undefined && !holdsNow(draft, value) ? t('alert.preview_note_not') : t('alert.preview_note')}
        updating={preview.waiting || preview.query.isFetching}
        testLabel={t('alert.test_send')}
        onTest={onTest}
        testing={testing}
        canTest={!preview.idle && canTest}
      />
    </div>
  );
}

/**
 * The alert editor: a workbench of settings beside the number now and the email as it will arrive. Every change
 * re-fits the sentence under the title at once; the preview follows after the draft has held still for 800 ms.
 */
export function AlertEditor(props: AlertEditorProps) {
  const { editingId, me, offset } = props;
  const now = new Date(useNow());
  const [tab, setTab] = useState<EditorTab>('settings');
  const model = useEditorModel(props);
  const { draft, place } = model;
  const preview = useAlertPreview(model.previewBody);
  const saving = useEditorSave({ editingId, body: model.saveBody, problem: model.problem, email: me.email, offset });
  const defs = place?.view.filters ?? model.dashboardView?.filters ?? [];
  const header = {
    note: saving.note,
    cancelTo: editingId === null ? '/settings/alerts' : `/settings/alerts/${String(editingId)}`,
    canSave: model.problem === null,
    saving: saving.saving,
    saveLabel: t('alert.save'),
    onSave: saving.save,
  };

  return (
    <div className="flex min-h-full flex-col">
      <EditorHeader {...header} list={{ label: t('alert.title'), to: '/settings/alerts' }} title={titleOf(editingId, draft, place)} sentence={draftSentence(draft, place?.card ?? null, defs)} />
      <EditorTabs label={t('alert.title')} tab={tab} onTab={setTab} />
      <div className="grid flex-1 grid-cols-[25rem_minmax(0,1fr)] max-sheet:grid-cols-[21.25rem_minmax(0,1fr)] max-phone:block">
        <form onSubmit={(event) => event.preventDefault()} className={`border-e border-seam bg-panel ${tab === 'settings' ? '' : 'max-phone:hidden'}`}>
          {model.dashboardView !== undefined && <GoneFiltersNotice filters={model.dashboardView.filters} values={draft.filters} />}
          <EditorSettings
            draft={draft}
            card={place?.card ?? null}
            dashboards={props.dashboards}
            dashboardId={model.dashboardId}
            view={model.dashboardView}
            defs={defs}
            fixedCard={props.fixedCard}
            users={props.users}
            me={me}
            reach={reachOf(place)}
            today={todayIn(offset, now)}
            now={now}
            offset={offset}
            onDashboard={model.chooseDashboard}
            onCard={model.chooseCard}
            onName={model.setName}
            onPatch={model.patch}
            onFilters={model.setFilters}
          />
        </form>
        <PreviewColumn
          hidden={tab !== 'preview'}
          preview={preview}
          draft={draft}
          now={now}
          offset={offset}
          onTest={saving.sendTest}
          testing={saving.testing}
          canTest={model.problem !== 'alert.problem_card'}
        />
      </div>
      <EditorBar {...header} />
    </div>
  );
}
