// `/questions/new?folder=<id>` and `/questions/:id/edit`: what stands before the editor, and who gets it.

import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';

import { questionQuery } from '../../api/questions';
import type { Question, WorkspaceDatabase, WorkspaceTree } from '../../api/types';
import { NotFound } from '../../components/ErrorState';
import { t } from '../../i18n';
import { NotBuilder } from '../admin/AdminGuard';
import { AdminPage } from '../admin/AdminPage';
import { useMe } from '../auth/useMe';
import { NEW_PROJECT_STATE } from '../browse/editing';
import { PagePadding } from '../dashboards/PagePadding';
import { questionFolders } from '../questions/access';
import { questionPath } from '../questions/path';
import { SubjectContext } from '../questions/words';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { folderOf } from '../workspace/treeModel';
import { cardAccess, useCardDatabases } from './cardAccess';
import { ClosedByLock } from './closedPage';
import { QuestionEditor } from './QuestionEditor';
import { readLastDatabase, startingDatabase } from './startingDatabase';
import { NoDatabase, Waiting } from './WidgetEditorPage';

function positiveId(raw: string | null): number | null {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function NewQuestionPage() {
  const [search] = useSearchParams();
  const folder = positiveId(search.get('folder'));
  const database = positiveId(search.get('database'));
  const sql = search.get('sql') === '1';
  return <Loader id={null} folder={folder} database={database} sql={sql} />;
}

export function EditQuestionPage() {
  const id = positiveId(useParams().id ?? null);
  if (id === null) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  return <Loader id={id} folder={null} database={null} sql={false} />;
}

/** Why a question stays closed to them, or null when the editor opens. */
function closed(question: Question) {
  if (!question.can_build) {
    return <NotBuilder />;
  }
  if (question.lock === null) {
    return null;
  }
  const reason = t(question.lock === 'alerts' ? 'question.lock_alerts' : 'question.lock_public_link');
  return <ClosedByLock title={question.title} reason={reason} back={{ to: questionPath(question.id), label: t('question.back') }} />;
}

function FirstProject() {
  return (
    <AdminPage title={t('question.new_title')}>
      <div className="rounded-md border border-seam bg-panel px-4.5 py-5 text-control text-ink-2">
        <p>{t('question.no_project')}</p>
        <Link to="/" state={NEW_PROJECT_STATE} className="mt-2 inline-block text-label text-accent-text">
          {t('browse.new_project')}
        </Link>
      </div>
    </AdminPage>
  );
}

interface ReadyProps {
  question: Question | null;
  /** The folder a new question was asked in. */
  folder: number | null;
  /** The database a new question was asked on, when opened from its page. */
  database: number | null;
  /** Open straight in SQL instead of starting in the builder. */
  sql: boolean;
  tree: WorkspaceTree;
  databases: readonly WorkspaceDatabase[];
  admin: boolean;
}

/** The editor once everything it needs is here, or what stands in its place. */
function Ready({ question, folder, database, sql, tree, databases, admin }: ReadyProps) {
  const [search] = useSearchParams();
  const folders = questionFolders(tree.projects, admin);
  // A new question starts in the folder it was asked from, when they may save there.
  const start = question?.folder_id ?? folders.map(folderOf).find((item) => item.id === folder)?.id ?? (folders[0] === undefined ? undefined : folderOf(folders[0]).id);
  if (start === undefined) {
    const firstProject = admin && question === null && tree.projects.length === 0;
    return <PagePadding>{firstProject ? <FirstProject /> : <NotBuilder />}</PagePadding>;
  }
  const picked = database !== null && databases.some((item) => item.id === database) ? database : null;
  const preferred = sql ? databases.filter((item) => !item.builder_only) : databases;
  const databaseId = question?.project_id ?? picked ?? startingDatabase(preferred.length ? preferred : databases, readLastDatabase());
  if (databaseId === null) {
    return admin ? (
      <NoDatabase />
    ) : (
      <PagePadding>
        <AdminPage title={t('question.new_title')}>
          <p className="text-control text-ink-2">{t('question.no_database')}</p>
        </AdminPage>
      </PagePadding>
    );
  }
  // A new question on a MySQL database starts in the builder unless SQL was asked for directly.
  const source = databases.find((item) => item.id === databaseId);
  const directSql = sql && !source?.builder_only;
  const builder = !directSql && source?.kind === 'mysql';
  const table = question === null && picked !== null && builder && source.is_active ? search.get('table') : null;
  const entry = { builder, table, needsDashboard: false };
  return (
    <SubjectContext value="question">
      <QuestionEditor
        key={question?.id ?? `new:${sql ? 'direct-sql' : entry.builder ? 'builder' : 'sql'}:${String(databaseId)}:${table ?? ''}`}
        question={question}
        folderId={start}
        folders={folders}
        databaseId={databaseId}
        databases={databases}
        admin={admin}
        access={cardAccess(admin, question, databases)}
        entry={entry}
        directSql={directSql}
      />
    </SubjectContext>
  );
}

function Loader({ id, folder, database, sql }: { id: number | null; folder: number | null; database: number | null; sql: boolean }) {
  const admin = useMe().data?.role === 'admin';
  const question = useQuery({ ...questionQuery(id ?? 0), enabled: id !== null });
  const tree = useWorkspaceTree();
  const { query, databases } = useCardDatabases(admin);
  if (id !== null && !question.isSuccess) {
    return <Waiting query={question} />;
  }
  if (!tree.isSuccess) {
    return <Waiting query={tree} />;
  }
  const saved = id === null ? null : (question.data ?? null);
  const shut = saved === null ? null : closed(saved);
  if (shut !== null) {
    return <PagePadding>{shut}</PagePadding>;
  }
  if (databases === null) {
    return <Waiting query={query} />;
  }
  return <Ready question={saved} folder={folder} database={database} sql={sql} tree={tree.data} databases={databases} admin={admin} />;
}
