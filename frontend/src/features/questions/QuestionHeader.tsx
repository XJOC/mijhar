import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { Question } from '../../api/types';
import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button, buttonClass, IconButton } from '../../components/Button';
import { ChunkFailed } from '../../components/ChunkFailed';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { RowMenu } from '../browse/RowMenu';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { LockButton, LockLine } from '../dashboards/Lock';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { buildsSomewhere, findFolder } from '../workspace/treeModel';
import { usesDatabase } from './access';
import { RemoveQuestion } from './RemoveQuestion';

const EditReview = lazy(() => import('./EditReview').then((module) => ({ default: module.EditReview })));
const AddToDashboardDialog = lazy(() => import('./AddToDashboardDialog').then((module) => ({ default: module.AddToDashboardDialog })));

/** Home, then the folders down to the question's own. */
function useCrumbs(question: Question): Crumb[] {
  const tree = useWorkspaceTree();
  const path = tree.data === undefined ? null : findFolder(tree.data.projects, question.folder_id);
  return [{ label: t('nav.home'), to: '/' }, ...(path ?? []).map((folder) => ({ label: folder.name, to: `/folders/${String(folder.id)}` }))];
}

/** Whether "add to a dashboard" is theirs to try: they build somewhere and use the question's database. */
function useMayAdd(question: Question): boolean {
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree().data;
  return tree !== undefined && (admin || buildsSomewhere(tree.projects)) && usesDatabase(admin, tree.databases, question.project_id);
}

const lockReason = (question: Question) => t(question.lock === 'alerts' ? 'question.lock_alerts' : 'question.lock_public_link');

/** "تعديل", or its lock when a public link or an alert holds the question. */
function EditAction({ question }: { question: Question }) {
  if (question.lock !== null) {
    return (
      <LockButton reason={lockReason(question)} className={`${buttonClass()} text-muted max-phone:h-11`}>
        {t('question.edit')}
      </LockButton>
    );
  }
  return (
    <Link to={`/questions/${String(question.id)}/edit`} className={`${buttonClass()} no-underline max-phone:h-11`}>
      <Icon name="build" />
      {t('question.edit')}
    </Link>
  );
}

interface ActionsProps {
  question: Question;
  onRefresh: () => void;
  refreshing: boolean;
  /** Copying and downloading the result. */
  result: ReactNode;
  onAdd: () => void;
  onRemove: () => void;
  onReview: () => void;
}

function Actions({ question, onRefresh, refreshing, result, onAdd, onRemove, onReview }: ActionsProps) {
  const mayAdd = useMayAdd(question);
  return (
    <div role="group" aria-label={t('question.actions')} className="flex flex-wrap items-center gap-2 max-phone:gap-1.5">
      <IconButton label={t(refreshing ? 'widget.refreshing' : 'widget.refresh')} disabled={refreshing} onClick={onRefresh} className="max-phone:size-11">
        <Icon name="refresh" className={refreshing ? 'animate-spin' : ''} />
      </IconButton>
      {result}
      {mayAdd && (
        <Button onClick={onAdd} className="max-phone:h-11">
          <Icon name="gridPlus" />
          {t('question.add_to_board')}
        </Button>
      )}
      {question.can_build && <EditAction question={question} />}
      {question.can_build && (
        <RowMenu
          label={t('browse.actions_of').replace('{name}', question.title)}
          groups={[[
            { label: t('edit_review.title'), icon: 'upload', run: onReview,
              lockedBy: question.lock === null ? undefined : lockReason(question) },
            { label: t('action.move_to_trash'), icon: 'trash', danger: true, run: onRemove },
          ]]}
          className="[&>button]:size-control max-phone:[&>button]:size-11"
        />
      )}
    </div>
  );
}

/** Where the question is, its name, and what can be done with it. */
export function QuestionHeader({ question, onRefresh, refreshing, result }: Pick<ActionsProps, 'question' | 'onRefresh' | 'refreshing' | 'result'>) {
  const crumbs = useCrumbs(question);
  const [active, setActive] = useState<'add' | 'review' | null>(null);
  const dismiss = () => setActive(null);
  const [removing, setRemoving] = useState(false);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-headline font-semibold text-balance">{question.title}</h1>
          <span className="inline-flex h-5.5 items-center gap-1.5 rounded-sm border border-seam-strong px-2 text-label-small text-muted">
            <Icon name="bookmark" size={14} />
            {t('question.saved')}
          </span>
        </div>
        <Actions question={question} onRefresh={onRefresh} refreshing={refreshing} result={result} onAdd={() => setActive('add')}
          onReview={() => setActive('review')} onRemove={() => setRemoving(true)} />
      </div>
      {question.lock !== null && <LockLine className="mt-3">{lockReason(question)}</LockLine>}
      {removing && <RemoveQuestion question={question} onDismiss={() => setRemoving(false)} />}
      {active !== null && (
        <ErrorBoundary fallback={() => <ChunkFailed message="create.load_failed" onClose={dismiss} />}>
          <Suspense fallback={null}>
            {active === 'add'
              ? <AddToDashboardDialog question={question} onClose={dismiss} />
              : <EditReview question={question} onClose={dismiss} />}
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
