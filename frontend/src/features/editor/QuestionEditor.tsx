import { useMemo, useState } from 'react';

import type { Question, WorkspaceDatabase } from '../../api/types';
import { runPath } from '../../api/questions';
import { plural, t } from '../../i18n';
import { CatalogFolderContext } from '../catalog/catalogFolder';
import { formatNumber } from '../dashboards/charts/format';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { questionPath } from '../questions/path';
import { SaveError } from '../questions/SaveError';
import type { FolderPath } from '../workspace/treeModel';
import { EditorHeader } from './EditorHeader';
import { toFilters } from './filterInput';
import { previewLeads } from './FiltersSection';
import { FolderPick } from './FolderPick';
import { questionContent, questionSize, toQuestionBody } from './questionInput';
import { QuestionFilters } from './QuestionFilters';
import { QuestionPreview } from './QuestionPreview';
import { SaveQuestionDialog } from './SaveQuestionDialog';
import type { SourceTab } from './SourceTabs';
import type { CardAccess } from './useBuilderCard';
import { useCardDraft, type CardEntry } from './useCardDraft';
import { useQuestionFilters, type QuestionFilterList } from './useQuestionFilters';
import { useSaveQuestion } from './useSaveQuestion';
import { WidgetEditor } from './WidgetEditor';

interface QuestionEditorProps {
  /** Null for a new question. */
  question: Question | null;
  /** The folder it is in, or the one a new question starts in. */
  folderId: number;
  /** The folders it may be saved in. */
  folders: readonly FolderPath[];
  databaseId: number;
  databases: readonly WorkspaceDatabase[];
  admin: boolean;
  access: CardAccess;
  entry: CardEntry;
  directSql: boolean;
}

/** What a save reaches: every dashboard showing the question. */
function Reaches({ question }: { question: Question }) {
  const trashed = question.trashed_dashboards;
  const boards = question.dashboards.length + question.hidden_dashboards + trashed;
  return boards === 0 ? null : (
    <p className="text-label text-ink-2">
      {plural('question.changes_boards', boards, formatNumber(boards))}
      {trashed > 0 && ` ${plural('question.trashed_boards', trashed, formatNumber(trashed))}`}
    </p>
  );
}

/** Whether the values preview of the open filter is the next step, which then leads the save. */
function valuesLead(tab: SourceTab, filters: QuestionFilterList): boolean {
  const { preview } = filters;
  return tab === 'extra' && previewLeads(filters.drafts[filters.selected], preview.ranSql, preview.error !== null);
}

/** The question's state: where it will be saved, its filters, and the shared draft over both. */
function useQuestionDraft({ question, folderId: startFolder, databaseId, admin, access, entry }: QuestionEditorProps) {
  const [folderId, setFolderId] = useState(startFolder);
  const [tab, setTab] = useState<SourceTab>('sql');
  const filters = useQuestionFilters(question, admin);
  // With looks alone the filters are not theirs, and go back as they were read.
  const looks = access === 'looks';
  // Refused filters hold the save and open their panel.
  const ready = () => {
    const fine = looks || filters.check();
    if (!fine) {
      setTab('extra');
    }
    return fine;
  };
  const save = useSaveQuestion(question, (form) => toQuestionBody(form, folderId, looks ? (question?.filters ?? []) : toFilters(filters.drafts), access), ready);
  const backTo = question === null ? `/folders/${String(folderId)}` : questionPath(question.id);
  const draft = useCardDraft(
    {
      saved: question === null ? null : questionContent(question),
      filters: looks ? (question?.filters ?? []) : filters.named,
      backTo,
      runPath: question === null ? null : runPath(question.id),
      save,
      alsoChanged: filters.dirty || (question !== null && folderId !== question.folder_id),
      asksName: question === null,
    },
    databaseId,
    entry,
    access,
  );
  return { draft, filters, ready, folderId, setFolderId, tab, setTab, looks, backTo };
}

type QuestionDraft = ReturnType<typeof useQuestionDraft>;

interface HeaderProps {
  question: Question | null;
  folders: readonly FolderPath[];
  state: QuestionDraft;
  /** The values preview leads, so save does not. */
  leads: boolean;
}

function QuestionEditorHeader({ question, folders, state, leads }: HeaderProps) {
  const { draft, filters, folderId, setFolderId, looks, backTo } = state;
  return (
    <EditorHeader
      draft={draft}
      cancelTo={backTo}
      refusal={filters.refused ? t('question.note_filters') : undefined}
      waits={leads}
      // A new question's save has a dialog, which says why it failed and holds the folder.
      failure={question === null ? null : <SaveError error={draft.save.error} conflict="question.limit" />}
      beside={question !== null && (
        <>
          {!looks && <FolderPick folders={folders} value={folderId} onChange={setFolderId} />}
          <Reaches question={question} />
        </>
      )}
    />
  );
}

/** The question's editor: the shared workbench with the question's folder and filters, and no size. */
export function QuestionEditor(props: QuestionEditorProps) {
  const { question, folders, databases } = props;
  const layout = useBoardLayout();
  const state = useQuestionDraft(props);
  const { draft, filters, folderId, setFolderId, tab, setTab, looks } = state;
  const leads = valuesLead(tab, filters);
  const place = useMemo(() => ({ folderId, onFolder: setFolderId }), [folderId, setFolderId]);
  const editor = (
    <WidgetEditor
      draft={draft}
      directSql={props.directSql}
      databases={databases}
      looksReason={looks ? t('question.lock_database') : undefined}
      header={<QuestionEditorHeader question={question} folders={folders} state={state} leads={leads} />}
      asking={question === null ? {
        // The server refuses a question whose filters are wrong, so they are said before its name is asked for.
        ready: state.ready,
        dialog: (onSave, onClose) => <SaveQuestionDialog draft={draft} folders={folders} folderId={folderId} onFolder={setFolderId} onSave={onSave} onClose={onClose} />,
      } : undefined}
      settings={{ sized: false, clicks: !looks }}
      tab={tab}
      onTab={setTab}
      extra={{
        label: t('question.filters_tab'),
        count: filters.drafts.length,
        panel: <QuestionFilters filters={filters} projectId={draft.form.project_id} previewPrimary={leads} queryLocked={draft.builder.limited} />,
      }}
      preview={{
        size: questionSize(draft.form.chart_type),
        bare: true,
        leads: true,
        render: (card) => <QuestionPreview card={card} layout={layout} />,
      }}
    />
  );
  return <CatalogFolderContext value={place}>{editor}</CatalogFolderContext>;
}
