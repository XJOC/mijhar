import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import type { Question } from '../../api/types';
import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { buttonClass } from '../../components/Button';
import { ChunkFailed } from '../../components/ChunkFailed';
import { Icon } from '../../components/icons';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { RowMenu } from '../browse/RowMenu';
import { modelSetupPath } from '../catalog/catalogRoute';
import { NAMED_ACTION } from '../dashboards/cardTools';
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

/** A phone has room for one word under the icon. The control's name stays whole either way. */
function Words({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="max-phone:hidden">{full}</span>
      <span className="phone:hidden">{short}</span>
    </>
  );
}

// The primary button in the shape the row's other actions take on phones: the icon over its word.
const PRIMARY = `${buttonClass('primary')} me-1.5 no-underline max-phone:me-0 max-phone:h-auto max-phone:min-h-12 max-phone:w-full max-phone:flex-col max-phone:gap-0.5 max-phone:px-1 max-phone:text-label`;

/** "تعديل السؤال", the page's one primary, or its lock when a public link or an alert holds the question. */
function EditAction({ question }: { question: Question }) {
  if (question.lock !== null) {
    return (
      <LockButton reason={lockReason(question)} className={`${NAMED_ACTION} text-muted`}>
        <Words full={t('question.edit')} short={t('question.short_edit')} />
      </LockButton>
    );
  }
  return (
    <Link to={`/questions/${String(question.id)}/edit`} aria-label={t('question.edit')} className={PRIMARY}>
      <Icon name="build" />
      <Words full={t('question.edit')} short={t('question.short_edit')} />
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

interface HeaderProps {
  question: Question;
  /** Copying and downloading the result. */
  result: ReactNode;
  /** What the answer holds and when it arrived. */
  facts: ReactNode;
}

interface ActionsProps extends Pick<HeaderProps, 'question' | 'result'> {
  onAdd: () => void;
  onRemove: () => void;
  onReview: () => void;
}

/** Where the question becomes a model, for an admin; null while who asks is still being read. */
function useModelSetup(question: Question): string | null {
  const me = useMe();
  const tree = useWorkspaceTree();
  return me.isSuccess && !me.isFetching && tree.isSuccess && !tree.isFetching ? modelSetupPath(me.data, tree.data, question) : null;
}

/** The "…" of rare actions: making a model of it, the assistant's edit and the trash. */
function More({ question, onReview, onRemove }: Pick<ActionsProps, 'question' | 'onReview' | 'onRemove'>) {
  const navigate = useNavigate();
  const setup = useModelSetup(question);
  return (
    // The menu's own trigger is sized for a row of a list; here it is one of the page's actions.
    <div className="flex justify-center [&>div>button]:size-10 max-phone:items-stretch max-phone:[&>div]:w-full max-phone:[&>div>button]:h-full max-phone:[&>div>button]:w-full">
      <RowMenu
        label={t('browse.actions_of').replace('{name}', question.title)}
        groups={[[
          ...(setup === null ? [] : [{ label: t('catalogHome.setup'), icon: 'link' as const, run: () => void navigate(setup) }]),
          { label: t('edit_review.title'), icon: 'upload', run: onReview,
            lockedBy: question.lock === null ? undefined : lockReason(question) },
          { label: t('action.move_to_trash'), icon: 'trash', danger: true, run: onRemove },
        ]]}
      />
    </div>
  );
}

/** What can be done with the question: the named actions of a dashboard's head, in one quiet row beside the title. */
function Actions({ question, result, onAdd, onRemove, onReview }: ActionsProps) {
  const mayAdd = useMayAdd(question);
  return (
    <div
      role="group"
      aria-label={t('question.actions')}
      className="flex flex-wrap items-center gap-0.5 max-phone:grid max-phone:w-full max-phone:auto-cols-fr max-phone:grid-flow-col max-phone:items-stretch"
    >
      {question.can_build && <EditAction question={question} />}
      {mayAdd && (
        <button type="button" aria-label={t('question.add_to_board')} onClick={onAdd} className={NAMED_ACTION}>
          <Icon name="gridPlus" />
          <Words full={t('question.add_to_board')} short={t('question.short_add')} />
        </button>
      )}
      {result}
      <button type="button" aria-label={t('question.copy_link')} onClick={() => void copyLink()} className={NAMED_ACTION}>
        <Icon name="link" />
        <Words full={t('question.copy_link')} short={t('question.short_link')} />
      </button>
      {question.can_build && <More question={question} onReview={onReview} onRemove={onRemove} />}
    </div>
  );
}

/** Where the question is, its name, and what can be done with it. */
export function QuestionHeader({ question, result, facts }: HeaderProps) {
  const crumbs = useCrumbs(question);
  const [active, setActive] = useState<'add' | 'review' | null>(null);
  const dismiss = () => setActive(null);
  const [removing, setRemoving] = useState(false);
  return (
    <>
      <div className="mb-1">
        <Breadcrumbs items={crumbs} />
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        {/* A long title takes a second line and the actions keep their place, until too little is left beside them. */}
        <div className="min-w-0 grow basis-80">
          <h1 className="text-board-title font-bold text-balance wrap-anywhere max-phone:text-headline">{question.title}</h1>
          {facts}
        </div>
        <Actions question={question} result={result} onAdd={() => setActive('add')} onReview={() => setActive('review')} onRemove={() => setRemoving(true)} />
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
