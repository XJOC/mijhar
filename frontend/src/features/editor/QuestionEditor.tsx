import { useId, useState } from 'react';

import type { Question, WorkspaceDatabase } from '../../api/types';
import { runPath } from '../../api/questions';
import type { Crumb } from '../../components/Breadcrumbs';
import { inputClass } from '../../components/form';
import { plural, t } from '../../i18n';
import { CatalogFolderContext } from '../catalog/catalogFolder';
import { formatNumber } from '../dashboards/charts/format';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { questionPath } from '../questions/path';
import { SaveError } from '../questions/SaveError';
import { useSubjectText } from '../questions/words';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';
import { EditorHeader } from './EditorHeader';
import { toFilters } from './filterInput';
import { previewLeads } from './FiltersSection';
import { questionContent, questionSize, toQuestionBody } from './questionInput';
import { QuestionFilters } from './QuestionFilters';
import { QuestionPreview } from './QuestionPreview';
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

/** "المجلد" beside the title: where the question is saved. */
function FolderPick({ folders, value, onChange }: { folders: readonly FolderPath[]; value: number; onChange: (folderId: number) => void }) {
  const id = useId();
  return (
    <span className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-label text-muted">
        {t('question.folder')}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))} className={`${inputClass} w-auto max-w-64`}>
        {folders.map((path) => (
          <option key={folderOf(path).id} value={folderOf(path).id}>
            {pathName(path)}
          </option>
        ))}
      </select>
    </span>
  );
}

/** What a save reaches: every dashboard showing the question. */
function Reaches({ question }: { question: Question | null }) {
  const trashed = question?.trashed_dashboards ?? 0;
  const boards = question === null ? 0 : question.dashboards.length + question.hidden_dashboards + trashed;
  return boards === 0 ? null : (
    <p className="mt-1 text-label text-ink-2">
      {plural('question.changes_boards', boards, formatNumber(boards))}
      {trashed > 0 && ` ${plural('question.trashed_boards', trashed, formatNumber(trashed))}`}
    </p>
  );
}

/** The folders down to the question, or to where a new one will be saved. */
function crumbsOf(folders: readonly FolderPath[], folderId: number, question: Question | null): Crumb[] {
  const path = folders.find((item) => folderOf(item).id === folderId) ?? [];
  const here = path.map((folder) => ({ label: folder.name, to: `/folders/${String(folder.id)}` }));
  return question === null ? [...here, { label: t('question.new_title') }] : [...here, { label: question.title, to: questionPath(question.id) }];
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
  const save = useSaveQuestion(
    question,
    (form) => toQuestionBody(form, folderId, looks ? (question?.filters ?? []) : toFilters(filters.drafts), access),
    () => {
      const fine = looks || filters.check();
      if (!fine) {
        setTab('extra');
      }
      return fine;
    },
  );
  const backTo = question === null ? `/folders/${String(folderId)}` : questionPath(question.id);
  const draft = useCardDraft(
    {
      saved: question === null ? null : questionContent(question),
      filters: looks ? (question?.filters ?? []) : filters.named,
      backTo,
      runPath: question === null ? null : runPath(question.id),
      save,
      alsoChanged: filters.dirty || (question !== null && folderId !== question.folder_id),
    },
    databaseId,
    entry,
    access,
  );
  return { draft, filters, folderId, setFolderId, tab, setTab, looks, backTo };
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
  const words = useSubjectText();
  const { draft, filters, folderId, setFolderId, looks, backTo } = state;
  const { note } = draft.status;
  const needsName = draft.form.title.trim() === '' && (
    (note === 'builder.note_blank' && draft.builder.runnable) ||
    (note === 'editor.note_blank' && draft.form.sql_query.trim() !== '')
  );
  return (
    <EditorHeader
      crumbs={crumbsOf(folders, folderId, question)}
      cancelTo={backTo}
      title={draft.form.title}
      onTitle={(title) => draft.setForm({ ...draft.form, title })}
      note={filters.refused ? t('question.note_filters') : words(needsName ? 'build.note_blank_title' : note)}
      noteWarn={filters.refused || draft.status.noteWarn}
      savePrimary={draft.status.primary === 'save' && !leads}
      saveDisabled={draft.status.saveDisabled}
      saving={draft.save.pending}
      saveError={draft.save.error}
      errorLine={<SaveError error={draft.save.error} conflict="question.limit" />}
      beside={looks ? undefined : <FolderPick folders={folders} value={folderId} onChange={setFolderId} />}
      under={<Reaches question={question} />}
    />
  );
}

/** The question's editor: the shared workbench with the question's folder and filters, and no size. */
export function QuestionEditor(props: QuestionEditorProps) {
  const { question, folders, databases } = props;
  const layout = useBoardLayout();
  const state = useQuestionDraft(props);
  const { draft, filters, tab, setTab, looks } = state;
  const leads = valuesLead(tab, filters);
  const editor = (
    <WidgetEditor
      draft={draft}
      directSql={props.directSql}
      databases={databases}
      looksReason={looks ? t('question.lock_database') : undefined}
      header={<QuestionEditorHeader question={question} folders={folders} state={state} leads={leads} />}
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
        render: (card) => <QuestionPreview card={card} layout={layout} />,
      }}
    />
  );
  return <CatalogFolderContext value={state.folderId}>{editor}</CatalogFolderContext>;
}
