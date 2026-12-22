import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { Question } from '../../api/types';
import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { ChunkFailed } from '../../components/ChunkFailed';
import { Icon } from '../../components/icons';
import { showToast } from '../../components/toast';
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

/** "تعديل السؤال", the page's one primary, or its lock when a public link or an alert holds the question. */
function EditAction({ question }: { question: Question }) {
  if (question.lock !== null) {
    return (
      <LockButton reason={lockReason(question)} className={`${buttonClass()} text-muted`}>
        {t('question.edit')}
      </LockButton>
    );
  }
  return (
    <Link to={`/questions/${String(question.id)}/edit`} className={`${buttonClass('primary')} no-underline ${STACKED}`}>
      <Icon name="build" />
      {t('question.edit')}
    </Link>
  );
}

// The address already holds the applied filters and the view, so it is the link to what is on the screen.
async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    showToast({ text: t('dashboard.link_copied') });
  } catch {
    showToast({ text: t('share.copy_failed') });
  }
}

// On phones the actions share one row of equal columns, the icon over its word.
const STACKED = 'max-phone:flex-col max-phone:gap-1 max-phone:px-0.5 max-phone:py-1.5 max-phone:text-label-small max-phone:leading-tight max-phone:whitespace-normal';

// The result's buttons and the menu's trigger come from their own components, so the row dresses them from here:
// quiet until hover, and as large as the rest. Menu rows keep their own look.
const ROW =
  'flex flex-wrap items-center gap-1 max-phone:grid max-phone:w-full max-phone:auto-cols-[minmax(min-content,1fr)] max-phone:grid-flow-col max-phone:items-stretch max-phone:gap-0.5 ' +
  // The narrowest phones have no room for seven words side by side.
  'max-[360px]:grid-flow-row max-[360px]:grid-cols-4 ' +
  // A link keeps `h-control` from its button class unless the row outranks it.
  '[&>a]:h-10 max-phone:[&>a]:h-auto max-phone:[&>a]:min-h-11 ' +
  '[&_button:not([role=menuitem])]:h-10 [&_button:not([role=menuitem])]:border-transparent ' +
  'max-phone:[&_button:not([role=menuitem])]:h-full max-phone:[&_button:not([role=menuitem])]:min-h-11 max-phone:[&_button:not([role=menuitem])]:w-full ' +
  'max-phone:[&_button:not([role=menuitem])]:flex-col max-phone:[&_button:not([role=menuitem])]:gap-1 max-phone:[&_button:not([role=menuitem])]:px-0.5 ' +
  'max-phone:[&_button:not([role=menuitem])]:py-1.5 max-phone:[&_button:not([role=menuitem])]:text-label-small max-phone:[&_button:not([role=menuitem])]:leading-tight ' +
  'max-phone:[&_button:not([role=menuitem])]:whitespace-normal ' +
  // The download button's chevron has no room under a word.
  'max-phone:[&_button>svg:last-child:not(:first-child)]:hidden';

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

/** The "…" of rare actions: the assistant's edit and the trash. */
function More({ question, onReview, onRemove }: Pick<ActionsProps, 'question' | 'onReview' | 'onRemove'>) {
  return (
    <RowMenu
      label={t('browse.actions_of').replace('{name}', question.title)}
      groups={[[
        { label: t('edit_review.title'), icon: 'upload', run: onReview,
          lockedBy: question.lock === null ? undefined : lockReason(question) },
        { label: t('action.move_to_trash'), icon: 'trash', danger: true, run: onRemove },
      ]]}
      className="[&>button]:w-10"
    />
  );
}

function Actions({ question, onRefresh, refreshing, result, onAdd, onRemove, onReview }: ActionsProps) {
  const mayAdd = useMayAdd(question);
  return (
    <div role="group" aria-label={t('question.actions')} className={ROW}>
      {question.can_build && <EditAction question={question} />}
      {mayAdd && (
        <Button onClick={onAdd}>
          <Icon name="gridPlus" />
          {t('question.add_to_board')}
        </Button>
      )}
      <span className="contents max-phone:[&>div]:contents">{result}</span>
      <Button onClick={() => void copyLink()}>
        <Icon name="link" />
        {t('question.copy_link')}
      </Button>
      <Button disabled={refreshing} onClick={onRefresh}>
        <Icon name="refresh" className={refreshing ? 'animate-spin' : ''} />
        {t(refreshing ? 'widget.refreshing' : 'widget.refresh')}
      </Button>
      {question.can_build && <More question={question} onReview={onReview} onRemove={onRemove} />}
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
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Breadcrumbs items={crumbs} />
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-headline font-semibold text-balance">{question.title}</h1>
            <span className="inline-flex h-5.5 items-center gap-1.5 rounded-sm border border-seam-strong px-2 text-label-small text-muted">
              <Icon name="bookmark" size={14} />
              {t('question.saved')}
            </span>
          </div>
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
