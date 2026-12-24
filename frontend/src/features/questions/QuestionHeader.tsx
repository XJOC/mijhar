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

/**
 * A phone writes the verb and its thing on two short lines under the icon. Narrow ones keep the verb alone
 * where the words are too long for that, as English ones are. The control's name stays whole either way.
 */
function Words({ full, phone = full, one }: { full: string; phone?: string; one: string }) {
  // Wording of its own is three words, which its column would otherwise squeeze onto three lines.
  const wrapped = phone === full ? '' : 'ltr:min-w-[5.5ch]';
  return (
    <>
      <span className="max-phone:hidden">{full}</span>
      <span className={`hidden max-phone:inline-block max-[340px]:hidden ltr:max-[374px]:hidden ${wrapped}`}>{phone}</span>
      <span className="hidden max-[340px]:inline ltr:max-[374px]:inline">{one}</span>
    </>
  );
}

/** "تعديل السؤال", the page's one primary, or its lock when a public link or an alert holds the question. */
function EditAction({ question }: { question: Question }) {
  if (question.lock !== null) {
    return (
      <LockButton reason={lockReason(question)} className={`${buttonClass()} text-muted`}>
        <Words full={t('question.edit')} one={t('question.short_edit')} />
      </LockButton>
    );
  }
  return (
    <Link to={`/questions/${String(question.id)}/edit`} aria-label={t('question.edit')} className={`${buttonClass('primary')} no-underline ${STACKED}`}>
      <Icon name="build" />
      <Words full={t('question.edit')} one={t('question.short_edit')} />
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

// On phones the actions share one row of equal columns, up to two short lines under each icon.
const STACKED = 'max-phone:text-center max-phone:flex-col max-phone:gap-1 max-phone:px-0.5 max-phone:py-0.5 max-phone:text-label-small max-phone:leading-tight max-phone:whitespace-normal';

// The result's buttons and the menu's trigger come from their own components, so the row dresses them from here:
// quiet until hover, and as large as the rest. Menu rows keep their own look.
const ROW =
  'flex flex-wrap items-center gap-1 max-phone:grid max-phone:w-full max-phone:auto-cols-[minmax(min-content,1fr)] max-phone:grid-flow-col max-phone:items-stretch max-phone:gap-px ' +
  // A link keeps `h-control` from its button class unless the row outranks it.
  '[&>a]:h-10 max-phone:[&>a]:h-16 ' +
  '[&_button:not([role=menuitem])]:h-10 [&_button:not([role=menuitem])]:border-transparent ' +
  'max-phone:[&_button:not([role=menuitem])]:h-16 max-phone:[&_button:not([role=menuitem])]:w-full ' +
  'max-phone:[&_button:not([role=menuitem])]:flex-col max-phone:[&_button:not([role=menuitem])]:gap-1 max-phone:[&_button:not([role=menuitem])]:px-0.5 ' +
  'max-phone:[&_button:not([role=menuitem])]:py-0.5 max-phone:[&_button:not([role=menuitem])]:text-label-small max-phone:[&_button:not([role=menuitem])]:leading-tight ' +
  'max-phone:[&_button:not([role=menuitem])]:whitespace-normal ' +
  // The download button's chevron has no room under a word.
  'max-phone:[&_button>svg:last-child:not(:first-child)]:hidden';

interface ActionsProps {
  question: Question;
  /** The period its labels leave out, as a card's header has it. */
  period: string | null;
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
      className="[&>button]:w-10 max-phone:min-w-10 max-phone:min-[360px]:min-w-11"
    />
  );
}

function Actions({ question, onRefresh, refreshing, result, onAdd, onRemove, onReview }: Omit<ActionsProps, 'period'>) {
  const mayAdd = useMayAdd(question);
  return (
    <div role="group" aria-label={t('question.actions')} className={ROW}>
      {question.can_build && <EditAction question={question} />}
      {mayAdd && (
        <Button aria-label={t('question.add_to_board')} onClick={onAdd}>
          <Icon name="gridPlus" />
          <Words full={t('question.add_to_board')} phone={t('question.phone_add')} one={t('question.short_add')} />
        </Button>
      )}
      <span className="contents max-phone:[&>div]:contents">{result}</span>
      <Button aria-label={t('question.copy_link')} onClick={() => void copyLink()}>
        <Icon name="link" />
        <Words full={t('question.copy_link')} one={t('question.short_link')} />
      </Button>
      <Button aria-label={t(refreshing ? 'widget.refreshing' : 'widget.refresh')} disabled={refreshing} onClick={onRefresh}>
        <Icon name="refresh" className={refreshing ? 'animate-spin' : ''} />
        <span className="max-phone:hidden">{t(refreshing ? 'widget.refreshing' : 'widget.refresh')}</span>
        {/* The spinning icon says it is running; a longer word would change the row's height. */}
        <span className="hidden max-phone:inline">{t('widget.refresh')}</span>
      </Button>
      {question.can_build && <More question={question} onReview={onReview} onRemove={onRemove} />}
    </div>
  );
}

/** Where the question is, its name, and what can be done with it. */
export function QuestionHeader({ question, period, onRefresh, refreshing, result }: Pick<ActionsProps, 'question' | 'period' | 'onRefresh' | 'refreshing' | 'result'>) {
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
            <h1 className="text-board-title font-bold text-balance max-phone:text-headline">{question.title}</h1>
            {period !== null && <span className="text-title text-muted">{period}</span>}
            <span className="inline-flex h-5.5 items-center gap-1.5 rounded-xs border border-seam-strong px-2 text-label-small text-muted">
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
